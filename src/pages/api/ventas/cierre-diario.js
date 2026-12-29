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
        const fecha = (url.searchParams.get('fecha') || '').trim() || fechaHoyCaracas();

        const tasaRes = await db.execute('SELECT bs FROM tasa WHERE id = 1');
        const tasaBcvDia = Number(tasaRes.rows?.[0]?.bs) || 0;

        const condicionVentaCierre = `
            LOWER(v.estado) NOT IN ('anulado', 'anulada', 'cancelado')
            AND v.tipo_pago != 'pendiente de seleccion'
            AND (
                (LOWER(v.tipo_pago) != 'credito' AND v.fecha = ?)
                OR (
                    LOWER(v.tipo_pago) = 'credito'
                    AND (cr.saldo_pendiente <= 0.01 OR LOWER(v.estado) IN ('completado', 'pagado'))
                    AND (
                        SELECT MAX(ac.fecha)
                        FROM abonos_credito ac
                        WHERE ac.id_credito = cr.id
                    ) = ?
                )
            )
        `;

        const ventasRes = await db.execute({
            sql: `
                SELECT
                    v.id,
                    v.tipo_documento,
                    v.nro_factura,
                    v.nro_nota_entrega,
                    v.fecha,
                    v.tipo_pago,
                    v.estado,
                    v.tasa_bcv,
                    v.total,
                    v.total_divisas,
                    c.nombre AS cliente,
                    c.cedula AS cedula_cliente,
                    cr.id AS id_credito
                FROM ventas v
                JOIN clientes c ON c.id = v.cliente_id
                LEFT JOIN creditos cr ON cr.id_venta = v.id
                WHERE ${condicionVentaCierre}
                ORDER BY COALESCE(v.nro_factura, v.nro_nota_entrega, 0) ASC, v.id ASC
            `,
            args: [fecha, fecha],
        });

        const ventasRows = ventasRes.rows || [];

        const detallesRes = await db.execute({
            sql: `
                SELECT
                    dv.id_venta,
                    dv.codigo_producto,
                    dv.nombre_producto,
                    dv.precio_unitario,
                    dv.precio_divisas,
                    dv.cantidad,
                    COALESCE(p.costo, 0) AS costo_producto
                FROM detalle_venta dv
                JOIN ventas v ON v.id = dv.id_venta
                LEFT JOIN creditos cr ON cr.id_venta = v.id
                LEFT JOIN productos p ON p.id = dv.producto_id
                WHERE ${condicionVentaCierre}
                ORDER BY dv.nombre_producto ASC
            `,
            args: [fecha, fecha],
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
                    c.nombre AS cliente,
                    c.cedula AS cedula_cliente,
                    (
                        SELECT MAX(ac2.id)
                        FROM abonos_credito ac2
                        WHERE ac2.id_credito = a.id_credito
                    ) AS ultimo_abono_id
                FROM abonos_credito a
                JOIN creditos cr ON cr.id = a.id_credito
                JOIN ventas v ON v.id = cr.id_venta
                JOIN clientes c ON c.id = v.cliente_id
                WHERE a.fecha = ?
                  AND LOWER(v.estado) NOT IN ('anulado', 'anulada', 'cancelado')
                ORDER BY a.id ASC
            `,
            args: [fecha],
        });

        const abonoFinalPorVenta = new Map();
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

            const item = {
                id: a.id,
                id_credito: a.id_credito,
                id_venta: a.id_venta,
                fecha: a.fecha,
                documento,
                tipo_documento: a.tipo_documento || 'factura',
                cliente: a.cliente || 'Consumidor final',
                cedula_cliente: a.cedula_cliente || '',
                moneda: a.moneda || 'USD',
                metodo: a.metodo || '',
                etiqueta_metodo: etiquetaPago(a.moneda || 'USD', a.metodo),
                monto_recibido: montoRecibido,
                monto_usd: montoUsd,
                saldo_restante: saldoRestante,
                es_abono_final: esAbonoFinal,
            };

            if (esAbonoFinal) {
                abonoFinalPorVenta.set(String(a.id_venta), item);
            }

            return item;
        });

        totalAbonosUsd = +totalAbonosUsd.toFixed(4);

        const detallesPorVenta = new Map();
        for (const d of detallesRes.rows || []) {
            const key = String(d.id_venta);
            if (!detallesPorVenta.has(key)) {
                detallesPorVenta.set(key, []);
            }
            detallesPorVenta.get(key).push(d);
        }

        let costoTotalGeneral = 0;
        let ventaTotalGeneral = 0;
        let gananciaRealGeneral = 0;
        let totalUnidades = 0;
        let totalContadoUsd = 0;
        let totalCreditosLiquidadosUsd = 0;

        const ventas = ventasRows.map((v) => {
            const esNota = v.tipo_documento === 'nota_entrega';
            const esCredito = String(v.tipo_pago || '').toLowerCase() === 'credito';
            const documento = esNota
                ? `NE-${String(v.nro_nota_entrega || 1).padStart(6, '0')}`
                : `#${String(v.nro_factura || 1).padStart(6, '0')}`;
            const rawItems = detallesPorVenta.get(String(v.id)) || [];

            let costoVenta = 0;
            let valorVenta = 0;
            let unidadesVenta = 0;

            const items = rawItems.map((it) => {
                const cantidad = Number(it.cantidad) || 0;
                const costoUnit = Number(it.costo_producto) || 0;
                const precioVentaUnit = esNota
                    ? (Number(it.precio_divisas) > 0 ? Number(it.precio_divisas) : Number(it.precio_unitario) || 0)
                    : (Number(it.precio_unitario) || 0);

                const costoTotal = +(costoUnit * cantidad).toFixed(4);
                const ventaTotal = +(precioVentaUnit * cantidad).toFixed(4);
                const ganancia = +(ventaTotal - costoTotal).toFixed(4);

                costoVenta += costoTotal;
                valorVenta += ventaTotal;
                unidadesVenta += cantidad;

                return {
                    codigo_producto: it.codigo_producto || '',
                    nombre_producto: it.nombre_producto || '',
                    cantidad,
                    costo_unitario: +costoUnit.toFixed(4),
                    costo_total: costoTotal,
                    precio_venta_unitario: +precioVentaUnit.toFixed(4),
                    venta_total: ventaTotal,
                    ganancia,
                };
            });

            costoVenta = +costoVenta.toFixed(4);
            valorVenta = +valorVenta.toFixed(4);
            const gananciaVenta = +(valorVenta - costoVenta).toFixed(4);

            costoTotalGeneral += costoVenta;
            ventaTotalGeneral += valorVenta;
            gananciaRealGeneral += gananciaVenta;
            totalUnidades += unidadesVenta;

            if (esCredito) {
                totalCreditosLiquidadosUsd += valorVenta;
            } else {
                totalContadoUsd += valorVenta;
            }

            const abonoFinal = esCredito ? (abonoFinalPorVenta.get(String(v.id)) || null) : null;

            return {
                id: v.id,
                documento,
                tipo_documento: v.tipo_documento || 'factura',
                fecha: v.fecha,
                cliente: v.cliente || 'Consumidor final',
                cedula_cliente: v.cedula_cliente || '',
                tipo_pago: v.tipo_pago || '',
                estado: v.estado || '',
                tasa_bcv: Number(v.tasa_bcv) || tasaBcvDia,
                costo_total: costoVenta,
                venta_total: valorVenta,
                ganancia_real: gananciaVenta,
                liquidada_con_abono_final: esCredito,
                abono_final: abonoFinal,
                items,
            };
        });

        costoTotalGeneral = +costoTotalGeneral.toFixed(4);
        ventaTotalGeneral = +ventaTotalGeneral.toFixed(4);
        gananciaRealGeneral = +gananciaRealGeneral.toFixed(4);
        totalContadoUsd = +totalContadoUsd.toFixed(4);
        totalCreditosLiquidadosUsd = +totalCreditosLiquidadosUsd.toFixed(4);
        const totalCajaUsd = +(totalContadoUsd + totalAbonosUsd).toFixed(4);
        const margenPorcentaje = ventaTotalGeneral > 0
            ? +((gananciaRealGeneral / ventaTotalGeneral) * 100).toFixed(2)
            : 0;

        return new Response(
            JSON.stringify({
                resumen: {
                    fecha,
                    tasa_bcv: tasaBcvDia,
                    cantidad_ventas: ventas.length,
                    total_unidades: +totalUnidades.toFixed(4),
                    cantidad_abonos: abonos.length,
                    total_contado_usd: totalContadoUsd,
                    total_contado_bs: +(totalContadoUsd * tasaBcvDia).toFixed(4),
                    total_creditos_liquidados_usd: totalCreditosLiquidadosUsd,
                    total_abonos_usd: totalAbonosUsd,
                    total_abonos_bs: +(totalAbonosUsd * tasaBcvDia).toFixed(4),
                    total_caja_usd: totalCajaUsd,
                    total_caja_bs: +(totalCajaUsd * tasaBcvDia).toFixed(4),
                    costo_total_general: costoTotalGeneral,
                    venta_total_general: ventaTotalGeneral,
                    ganancia_real_general: gananciaRealGeneral,
                    margen_porcentaje: margenPorcentaje,
                    costo_total_bs: +(costoTotalGeneral * tasaBcvDia).toFixed(4),
                    venta_total_bs: +(ventaTotalGeneral * tasaBcvDia).toFixed(4),
                    ganancia_real_bs: +(gananciaRealGeneral * tasaBcvDia).toFixed(4),
                },
                ventas,
                abonos,
            }),
            { status: 200, headers: jsonHeaders }
        );
    } catch (error) {
        console.error('Error en cierre diario de ventas:', error);
        return new Response(JSON.stringify({ error: 'Error al generar el cierre diario' }), {
            status: 500,
            headers: jsonHeaders,
        });
    }
}
