import 'dotenv/config';
import { createClient } from '@libsql/client';

const db = createClient({
    url: process.env.DATABASE_URL,
    authToken: process.env.DATABASE_AUTH_TOKEN,
});

function fechaHaceDias(dias) {
    const fmt = new Intl.DateTimeFormat('es-VE', {
        timeZone: 'America/Caracas',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date());
    const [d, m, a] = fmt.split('/');
    const baseMs = Date.parse(`${a}-${m}-${d}T00:00:00Z`);
    return new Date(baseMs - dias * 86400000).toISOString().slice(0, 10);
}

async function run() {
    const tasaRes = await db.execute('SELECT bs FROM tasa WHERE id = 1');
    const tasaBcv = Number(tasaRes.rows?.[0]?.bs) || 36.5;

    const prodRes = await db.execute('SELECT id, codigo, nombre, precio_divisas, precio_bcv FROM productos LIMIT 1');
    if (!prodRes.rows?.length) {
        throw new Error('No hay productos en la BD para asociar a las ventas de prueba.');
    }
    const prod = prodRes.rows[0];

    const cajaRes = await db.execute("SELECT id FROM cajas WHERE estado = 'abierta' LIMIT 1");
    const cajaId = cajaRes.rows?.[0]?.id || null;

    const maxFactRes = await db.execute("SELECT COALESCE(MAX(nro_factura), 0) AS m FROM ventas WHERE tipo_documento = 'factura'");
    let nroFactura = Number(maxFactRes.rows[0].m);

    const casos = [
        {
            nombre: 'María Fernanda Gómez (Prueba Vencida)',
            cedula: 'V-19111222',
            telefono: '04141112233',
            diasAtras: 18,
            monto: 85.0,
        },
        {
            nombre: 'Carlos Alberto Ruiz (Prueba Próxima)',
            cedula: 'V-20222333',
            telefono: '04242223344',
            diasAtras: 13,
            monto: 50.0,
        },
        {
            nombre: 'Distribuidora Los Andes (Prueba En Plazo)',
            cedula: 'J-403334445',
            telefono: '04123334455',
            diasAtras: 5,
            monto: 120.0,
        },
    ];

    for (const c of casos) {
        await db.execute({
            sql: `INSERT INTO clientes (nombre, telefono, cedula, estatus)
                  VALUES (?, ?, ?, 'activo')
                  ON CONFLICT(cedula) DO UPDATE SET nombre = excluded.nombre, telefono = excluded.telefono`,
            args: [c.nombre, c.telefono, c.cedula],
        });
        const cliRow = await db.execute({ sql: 'SELECT id FROM clientes WHERE cedula = ?', args: [c.cedula] });
        const clienteId = cliRow.rows[0].id;

        const fechaVenta = fechaHaceDias(c.diasAtras);
        nroFactura += 1;
        const totalBs = +(c.monto * tasaBcv).toFixed(4);

        const vRes = await db.execute({
            sql: `INSERT INTO ventas (
                    tipo_documento, nro_factura, caja_id, fecha, cliente_id,
                    subtotal_base, subtotal_exento, iva_porcentaje, iva_monto,
                    total_divisas, tasa_bcv, total, total_bs, estado, tipo_pago
                  ) VALUES ('factura', ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?, ?, 'pendiente', 'credito') RETURNING id`,
            args: [nroFactura, cajaId, fechaVenta, clienteId, c.monto, c.monto, tasaBcv, c.monto, totalBs],
        });
        const ventaId = vRes.rows[0].id;

        await db.execute({
            sql: `INSERT INTO detalle_venta (id_venta, producto_id, codigo_producto, nombre_producto, precio_unitario, precio_divisas, exento_iva, alicuota_iva, monto_iva, cantidad, precio_bs, subtotal_bs)
                  VALUES (?, ?, ?, ?, ?, ?, 1, 0, 0, 1, ?, ?)`,
            args: [ventaId, prod.id, prod.codigo, prod.nombre, c.monto, c.monto, totalBs, totalBs],
        });

        await db.execute({
            sql: `INSERT INTO creditos (id_venta, saldo_pendiente) VALUES (?, ?)`,
            args: [ventaId, c.monto],
        });

        console.log(`Creada venta crédito #${String(nroFactura).padStart(6, '0')} | ${c.nombre} | Fecha: ${fechaVenta} (${c.diasAtras}d atrás) | Saldo: $${c.monto}`);
    }

    console.log('Datos de prueba para Cuentas por Cobrar listos.');
}

run().catch((err) => {
    console.error('Error:', err);
    process.exit(1);
});
