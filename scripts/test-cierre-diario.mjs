import 'dotenv/config';
import { createClient } from '@libsql/client';

const url = process.env.DATABASE_URL;
const authToken = process.env.DATABASE_AUTH_TOKEN;

if (!url) {
    throw new Error('Falta DATABASE_URL en .env');
}

const db = createClient({ url, authToken });

function fechaHoraCaracas() {
    const ahora = new Date();
    const fechaFmt = new Intl.DateTimeFormat('es-VE', {
        timeZone: 'America/Caracas',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(ahora);
    const [d, m, a] = fechaFmt.split('/');
    const hora = ahora.toLocaleTimeString('en-US', { hour12: false, timeZone: 'America/Caracas' });
    return { fecha: `${a}-${m}-${d}`, hora };
}

async function run() {
    const { fecha, hora } = fechaHoraCaracas();

    // 1. Obtener tasa actual
    const tasaRes = await db.execute('SELECT valor, bs, iva_porcentaje FROM tasa WHERE id = 1');
    const tasaRow = tasaRes.rows?.[0] || {};
    const tasaBcv = Number(tasaRow.bs) > 0 ? Number(tasaRow.bs) : 36.5;
    const ivaPorc = tasaRow.iva_porcentaje !== undefined ? Number(tasaRow.iva_porcentaje) : 16;

    // 2. Obtener cliente y usuario admin
    const cliRes = await db.execute('SELECT id, nombre FROM clientes LIMIT 1');
    if (!cliRes.rows?.length) {
        throw new Error('No hay clientes en la BD. Corre pnpm seed primero.');
    }
    const cliente = cliRes.rows[0];

    const usrRes = await db.execute('SELECT id, nombre FROM usuarios LIMIT 1');
    if (!usrRes.rows?.length) {
        throw new Error('No hay usuarios en la BD. Corre pnpm seed primero.');
    }
    const usuario = usrRes.rows[0];

    // 3. Garantizar caja abierta para hoy
    let cajaId;
    const cajaRes = await db.execute("SELECT id FROM cajas WHERE estado = 'abierta' LIMIT 1");
    if (cajaRes.rows?.length) {
        cajaId = cajaRes.rows[0].id;
    } else {
        const nuevaCaja = await db.execute({
            sql: `INSERT INTO cajas (fecha_apertura, hora_apertura, usuario_apertura_id, usuario_apertura_nombre, estado)
                  VALUES (?, ?, ?, ?, 'abierta') RETURNING id`,
            args: [fecha, hora, String(usuario.id), String(usuario.nombre)],
        });
        cajaId = nuevaCaja.rows[0].id;
        console.log(`Caja abierta creada para hoy (${fecha}).`);
    }

    // 4. Insertar o actualizar 2 productos de prueba
    const productosPrueba = [
        {
            codigo: 'TEST-001',
            nombre: 'Producto Prueba A',
            descripcion: 'Producto de prueba para cierre diario',
            stock: 50,
            costo: 10,
            precio_divisas: 15,
            precio_bcv: 15,
            exento_iva: 0,
            unidad_medida: 'unidades',
        },
        {
            codigo: 'TEST-002',
            nombre: 'Producto Prueba B',
            descripcion: 'Producto exento de prueba para cierre diario',
            stock: 50,
            costo: 20,
            precio_divisas: 30,
            precio_bcv: 30,
            exento_iva: 1,
            unidad_medida: 'unidades',
        },
    ];

    const prodIds = {};
    for (const p of productosPrueba) {
        await db.execute({
            sql: `INSERT INTO productos (codigo, nombre, descripcion, stock, costo, venta, precio_divisas, precio_bcv, exento_iva, unidad_medida, estatus)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'activo')
                  ON CONFLICT(codigo) DO UPDATE SET
                    nombre = excluded.nombre,
                    costo = excluded.costo,
                    venta = excluded.venta,
                    precio_divisas = excluded.precio_divisas,
                    precio_bcv = excluded.precio_bcv,
                    stock = productos.stock + 10`,
            args: [p.codigo, p.nombre, p.descripcion, p.stock, p.costo, p.precio_bcv, p.precio_divisas, p.precio_bcv, p.exento_iva, p.unidad_medida],
        });
        const row = await db.execute({ sql: 'SELECT id FROM productos WHERE codigo = ?', args: [p.codigo] });
        prodIds[p.codigo] = row.rows[0].id;
    }
    console.log('2 productos insertados/actualizados: TEST-001 (costo $10, venta $15) y TEST-002 (costo $20, venta $30).');

    // 5. Obtener correlativos para Factura y Nota de Entrega
    const maxFact = await db.execute("SELECT COALESCE(MAX(nro_factura), 0) AS m FROM ventas WHERE tipo_documento = 'factura'");
    const nroFactura = Number(maxFact.rows[0].m) + 1;

    const maxNe = await db.execute("SELECT COALESCE(MAX(nro_nota_entrega), 0) AS m FROM ventas WHERE tipo_documento = 'nota_entrega'");
    const nroNotaEntrega = Number(maxNe.rows[0].m) + 1;

    // Venta 1: Factura Fiscal (2x TEST-001 + 1x TEST-002)
    const subBase1 = 2 * 15; // 30 (gravado)
    const subExento1 = 1 * 30; // 30 (exento)
    const iva1 = +(subBase1 * (ivaPorc / 100)).toFixed(4);
    const total1 = +(subBase1 + subExento1 + iva1).toFixed(4);
    const total1Bs = +(total1 * tasaBcv).toFixed(4);

    const v1Res = await db.execute({
        sql: `INSERT INTO ventas (
                tipo_documento, nro_factura, caja_id, fecha, cliente_id,
                subtotal_base, subtotal_exento, iva_porcentaje, iva_monto,
                total_divisas, tasa_bcv, total, total_bs, estado, tipo_pago
              ) VALUES ('factura', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completado', 'contado') RETURNING id`,
        args: [nroFactura, cajaId, fecha, cliente.id, subBase1, subExento1, ivaPorc, iva1, total1, tasaBcv, total1, total1Bs],
    });
    const v1Id = v1Res.rows[0].id;

    await db.execute({
        sql: `INSERT INTO detalle_venta (id_venta, producto_id, codigo_producto, nombre_producto, precio_unitario, precio_divisas, exento_iva, alicuota_iva, monto_iva, cantidad, precio_bs, subtotal_bs)
              VALUES (?, ?, 'TEST-001', 'Producto Prueba A', 15, 15, 0, ?, ?, 2, ?, ?)`,
        args: [v1Id, prodIds['TEST-001'], ivaPorc, iva1, +(15 * tasaBcv).toFixed(4), +(30 * tasaBcv).toFixed(4)],
    });
    await db.execute({
        sql: `INSERT INTO detalle_venta (id_venta, producto_id, codigo_producto, nombre_producto, precio_unitario, precio_divisas, exento_iva, alicuota_iva, monto_iva, cantidad, precio_bs, subtotal_bs)
              VALUES (?, ?, 'TEST-002', 'Producto Prueba B', 30, 30, 1, 0, 0, 1, ?, ?)`,
        args: [v1Id, prodIds['TEST-002'], +(30 * tasaBcv).toFixed(4), +(30 * tasaBcv).toFixed(4)],
    });
    await db.execute({
        sql: `INSERT INTO pagos_venta (id_venta, moneda, metodo, monto, monto_base, moneda_base, tasa_cop, tasa_bs)
              VALUES (?, 'USD', 'efectivo', ?, ?, 'USD', 0, ?)`,
        args: [v1Id, total1, total1, tasaBcv],
    });
    await db.execute({ sql: 'UPDATE productos SET stock = stock - 2 WHERE id = ?', args: [prodIds['TEST-001']] });
    await db.execute({ sql: 'UPDATE productos SET stock = stock - 1 WHERE id = ?', args: [prodIds['TEST-002']] });

    // Venta 2: Nota de Entrega en Divisas (3x TEST-001)
    const total2 = 3 * 15; // 45
    const v2Res = await db.execute({
        sql: `INSERT INTO ventas (
                tipo_documento, nro_nota_entrega, caja_id, fecha, cliente_id,
                subtotal_base, subtotal_exento, iva_porcentaje, iva_monto,
                total_divisas, tasa_bcv, total, total_bs, estado, tipo_pago
              ) VALUES ('nota_entrega', ?, ?, ?, ?, 0, 0, 0, 0, ?, ?, ?, 0, 'completado', 'contado') RETURNING id`,
        args: [nroNotaEntrega, cajaId, fecha, cliente.id, total2, tasaBcv, total2],
    });
    const v2Id = v2Res.rows[0].id;

    await db.execute({
        sql: `INSERT INTO detalle_venta (id_venta, producto_id, codigo_producto, nombre_producto, precio_unitario, precio_divisas, exento_iva, alicuota_iva, monto_iva, cantidad, precio_bs, subtotal_bs)
              VALUES (?, ?, 'TEST-001', 'Producto Prueba A', 15, 15, 0, 0, 0, 3, 0, 0)`,
        args: [v2Id, prodIds['TEST-001']],
    });
    await db.execute({
        sql: `INSERT INTO pagos_venta (id_venta, moneda, metodo, monto, monto_base, moneda_base, tasa_cop, tasa_bs)
              VALUES (?, 'USD', 'zelle', ?, ?, 'USD', 0, ?)`,
        args: [v2Id, total2, total2, tasaBcv],
    });
    await db.execute({ sql: 'UPDATE productos SET stock = stock - 3 WHERE id = ?', args: [prodIds['TEST-001']] });

    console.log(`2 ventas creadas para ${fecha}:`);
    console.log(`  - Factura #${String(nroFactura).padStart(6, '0')} (2x TEST-001 + 1x TEST-002) -> Costo $40.00 | Venta $60.00 | Ganancia $20.00`);
    console.log(`  - Nota Entrega NE-${String(nroNotaEntrega).padStart(6, '0')} (3x TEST-001) -> Costo $30.00 | Venta $45.00 | Ganancia $15.00`);
    console.log(`Total General esperado en Cierre Diario: Costo $70.00 | Venta $105.00 | Ganancia Real $35.00`);
}

run().catch((err) => {
    console.error('Error:', err);
    process.exit(1);
});
