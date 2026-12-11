import { db } from '../db';
import { verificarToken } from '@/utils/auth';
import { ensureFiscalSchema } from '@/utils/ensureFiscalSchema.js';
import { etiquetaPago } from '@/utils/helpers/metodosPago.js';

const jsonHeaders = { 'Content-Type': 'application/json' };

function fechaHoyCaracas() {
    const fmt = new Intl.DateTimeFormat('es-VE', {
        timeZone: 'America/Caracas',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date());
    const [d, m, a] = fmt.split('/');
    return `${a}-${m}-${d}`;
}

export async function GET({ request }) {
    const usuario = verificarToken(request);
    if (!usuario) {
        return new Response(JSON.stringify({ error: 'No autorizado' }), { status: 401, headers: jsonHeaders });
    }
    if (usuario.rol !== 'admin') {
        return new Response(JSON.stringify({ error: 'Acceso denegado' }), { status: 403, headers: jsonHeaders });
    }

    try {
        await ensureFiscalSchema(db);
        const url = new URL(request.url);
        const hoy = fechaHoyCaracas();
        const fechaParam = (url.searchParams.get('fecha') || '').trim();
        const fechaInicio = (url.searchParams.get('fechaInicio') || '').trim() || fechaParam || hoy;
        const fechaFin = (url.searchParams.get('fechaFin') || '').trim() || fechaParam || fechaInicio;

        if (fechaInicio > fechaFin) {
            return new Response(
                JSON.stringify({ error: 'La fecha inicial no puede ser mayor que la fecha final' }),
                { status: 400, headers: jsonHeaders }
            );
        }

        const tasaRes = await db.execute('SELECT valor FROM tasa WHERE id = 1');
        const tasaDivisas = Number(tasaRes.rows?.[0]?.valor) || 0;

        const detallesRes = await db.execute({
            sql: `
                SELECT
                    v.tipo_documento,
                    v.tipo_pago,
                    dv.producto_id,
                    dv.codigo_producto,
                    dv.nombre_producto,
                    dv.precio_unitario,
                    dv.precio_divisas,
                    dv.cantidad,
                    COALESCE(p.costo, 0) AS costo_producto,
                    p.categoria_id,
                    c.nombre AS categoria_nombre
                FROM detalle_venta dv
                JOIN ventas v ON v.id = dv.id_venta
                LEFT JOIN creditos cr ON cr.id_venta = v.id
                LEFT JOIN productos p ON p.id = dv.producto_id
                LEFT JOIN categorias c ON c.id = p.categoria_id
                WHERE LOWER(v.estado) NOT IN ('anulado', 'anulada', 'cancelado', 'devuelto')
                  AND v.tipo_pago != 'pendiente de seleccion'
                  AND (
                      (LOWER(v.tipo_pago) != 'credito' AND v.fecha BETWEEN ? AND ?)
                      OR (
                          LOWER(v.tipo_pago) = 'credito'
                          AND (cr.saldo_pendiente <= 0.01 OR LOWER(v.estado) IN ('completado', 'pagado'))
                          AND (
                              SELECT MAX(ac.fecha)
                              FROM abonos_credito ac
                              WHERE ac.id_credito = cr.id
                          ) BETWEEN ? AND ?
                      )
                  )
                ORDER BY COALESCE(c.nombre, 'ZZZ') ASC, dv.nombre_producto ASC
            `,
            args: [fechaInicio, fechaFin, fechaInicio, fechaFin],
        });

        const abonosRes = await db.execute({
            sql: `
                SELECT
                    a.id,
                    a.id_credito,
                    a.fecha,
                    a.monto,
                    a.moneda,
                    a.metodo,
                    a.monto_recibido,
                    cr.saldo_pendiente,
                    v.id AS id_venta,
                    v.tipo_documento,
                    v.nro_factura,
                    v.nro_nota_entrega,
                    v.estado AS estado_venta,
                    cl.nombre AS cliente,
                    (
                        SELECT MAX(ac2.id)
                        FROM abonos_credito ac2
                        WHERE ac2.id_credito = a.id_credito
                    ) AS ultimo_abono_id
                FROM abonos_credito a
                JOIN creditos cr ON cr.id = a.id_credito
                JOIN ventas v ON v.id = cr.id_venta
                JOIN clientes cl ON cl.id = v.cliente_id
                WHERE a.fecha BETWEEN ? AND ?
                  AND LOWER(v.estado) NOT IN ('anulado', 'anulada', 'cancelado', 'devuelto')
                ORDER BY a.fecha ASC, a.id ASC
            `,
            args: [fechaInicio, fechaFin],
        });

        let totalAbonosUsd = 0;
        const abonos = (abonosRes.rows || []).map((a) => {
            const esNota = a.tipo_documento === 'nota_entrega';
            const documento = esNota
                ? `NE-${String(a.nro_nota_entrega || 1).padStart(6, '0')}`
                : `#${String(a.nro_factura || 1).padStart(6, '0')}`;
            const montoUsd = +(Number(a.monto) || 0).toFixed(4);
            const montoRecibido = +(Number(a.monto_recibido) || montoUsd).toFixed(4);
            const saldoRestante = Math.max(0, +(Number(a.saldo_pendiente) || 0).toFixed(4));
            const esAbonoFinal = (saldoRestante <= 0.01 || ['completado', 'pagado'].includes(String(a.estado_venta || '').toLowerCase()))
                && Number(a.id) === Number(a.ultimo_abono_id);

            totalAbonosUsd += montoUsd;

            return {
                id: a.id,
                fecha: a.fecha,
                documento,
                cliente: a.cliente || 'Consumidor final',
                moneda: a.moneda || 'USD',
                metodo: a.metodo || '',
                etiqueta_metodo: etiquetaPago(a.moneda || 'USD', a.metodo),
                monto_recibido: montoRecibido,
                monto_usd: montoUsd,
                saldo_restante: saldoRestante,
                es_abono_final: esAbonoFinal,
            };
        });
        totalAbonosUsd = +totalAbonosUsd.toFixed(4);

        const categoriasMap = new Map();

        let totalUnidades = 0;
        let totalVendidoUsd = 0;
        let totalContadoUsd = 0;
        let totalCostoUsd = 0;

        for (const row of detallesRes.rows || []) {
            const catId = row.categoria_id ? String(row.categoria_id) : '__sin_categoria__';
            const catNombre = row.categoria_nombre ? String(row.categoria_nombre) : 'Sin categoría';
            const esNota = row.tipo_documento === 'nota_entrega';
            const esCredito = String(row.tipo_pago || '').toLowerCase() === 'credito';

            const cantidad = Number(row.cantidad) || 0;
            const costoUnit = Number(row.costo_producto) || 0;
            const precioVentaUnit = esNota
                ? (Number(row.precio_divisas) > 0 ? Number(row.precio_divisas) : Number(row.precio_unitario) || 0)
                : (Number(row.precio_unitario) || 0);

            const costoLinea = costoUnit * cantidad;
            const ventaLinea = precioVentaUnit * cantidad;
            const gananciaLinea = ventaLinea - costoLinea;

            totalUnidades += cantidad;
            totalVendidoUsd += ventaLinea;
            if (!esCredito) {
                totalContadoUsd += ventaLinea;
            }
            totalCostoUsd += costoLinea;

            if (!categoriasMap.has(catId)) {
                categoriasMap.set(catId, {
                    categoria_id: catId,
                    categoria_nombre: catNombre,
                    cantidad_productos: 0,
                    total_vendido_usd: 0,
                    total_costo_usd: 0,
                    ganancia_usd: 0,
                    productosMap: new Map(),
                });
            }

            const cat = categoriasMap.get(catId);
            cat.cantidad_productos += cantidad;
            cat.total_vendido_usd += ventaLinea;
            cat.total_costo_usd += costoLinea;
            cat.ganancia_usd += gananciaLinea;

            const prodKey = String(row.producto_id || row.codigo_producto || row.nombre_producto);
            if (!cat.productosMap.has(prodKey)) {
                cat.productosMap.set(prodKey, {
                    codigo: row.codigo_producto || '',
                    nombre: row.nombre_producto || '',
                    cantidad: 0,
                    total_vendido_usd: 0,
                    total_costo_usd: 0,
                    ganancia_usd: 0,
                });
            }
            const prod = cat.productosMap.get(prodKey);
            prod.cantidad += cantidad;
            prod.total_vendido_usd += ventaLinea;
            prod.total_costo_usd += costoLinea;
            prod.ganancia_usd += gananciaLinea;
        }

        const categorias = Array.from(categoriasMap.values())
            .map((cat) => {
                const vendido = +cat.total_vendido_usd.toFixed(4);
                const costo = +cat.total_costo_usd.toFixed(4);
                const ganancia = +cat.ganancia_usd.toFixed(4);
                const margen = vendido > 0 ? +((ganancia / vendido) * 100).toFixed(2) : 0;

                const productos = Array.from(cat.productosMap.values()).map((p) => ({
                    codigo: p.codigo,
                    nombre: p.nombre,
                    cantidad: +p.cantidad.toFixed(4),
                    total_vendido_usd: +p.total_vendido_usd.toFixed(4),
                    total_costo_usd: +p.total_costo_usd.toFixed(4),
                    ganancia_usd: +p.ganancia_usd.toFixed(4),
                }));

                return {
                    categoria_id: cat.categoria_id,
                    categoria_nombre: cat.categoria_nombre,
                    cantidad_productos: +cat.cantidad_productos.toFixed(4),
                    total_vendido_usd: vendido,
                    total_costo_usd: costo,
                    ganancia_usd: ganancia,
                    margen_porcentaje: margen,
                    total_vendido_bs: +(vendido * tasaDivisas).toFixed(4),
                    total_costo_bs: +(costo * tasaDivisas).toFixed(4),
                    ganancia_bs: +(ganancia * tasaDivisas).toFixed(4),
                    productos,
                };
            })
            .sort((a, b) => {
                if (a.categoria_id === '__sin_categoria__') return 1;
                if (b.categoria_id === '__sin_categoria__') return -1;
                return b.total_vendido_usd - a.total_vendido_usd;
            });

        const totalGananciaUsd = +(totalVendidoUsd - totalCostoUsd).toFixed(4);
        const totalVendidoFixed = +totalVendidoUsd.toFixed(4);
        const totalContadoFixed = +totalContadoUsd.toFixed(4);
        const totalCostoFixed = +totalCostoUsd.toFixed(4);
        const totalCajaUsd = +(totalContadoFixed + totalAbonosUsd).toFixed(4);

        return new Response(
            JSON.stringify({
                fecha: fechaInicio === fechaFin ? fechaInicio : `${fechaInicio} al ${fechaFin}`,
                fechaInicio,
                fechaFin,
                tasa_divisas: tasaDivisas,
                resumen: {
                    total_categorias: categorias.length,
                    total_unidades: +totalUnidades.toFixed(4),
                    cantidad_abonos: abonos.length,
                    total_contado_usd: totalContadoFixed,
                    total_contado_bs: +(totalContadoFixed * tasaDivisas).toFixed(4),
                    total_abonos_usd: totalAbonosUsd,
                    total_abonos_bs: +(totalAbonosUsd * tasaDivisas).toFixed(4),
                    total_caja_usd: totalCajaUsd,
                    total_caja_bs: +(totalCajaUsd * tasaDivisas).toFixed(4),
                    total_vendido_usd: totalVendidoFixed,
                    total_costo_usd: totalCostoFixed,
                    total_ganancia_usd: totalGananciaUsd,
                    total_vendido_bs: +(totalVendidoFixed * tasaDivisas).toFixed(4),
                    total_costo_bs: +(totalCostoFixed * tasaDivisas).toFixed(4),
                    total_ganancia_bs: +(totalGananciaUsd * tasaDivisas).toFixed(4),
                },
                categorias,
                abonos,
            }),
            { status: 200, headers: jsonHeaders }
        );
    } catch (error) {
        console.error('Error en cierre por categorias:', error);
        return new Response(
            JSON.stringify({ error: 'Error al calcular el cierre por categorías' }),
            { status: 500, headers: jsonHeaders }
        );
    }
}
