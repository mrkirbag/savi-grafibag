import { db } from '../db';
import { verificarToken } from '@/utils/auth';
import { ensureFiscalSchema } from '@/utils/ensureFiscalSchema.js';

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

    try {
        await ensureFiscalSchema(db);
        const url = new URL(request.url);
        const fecha = (url.searchParams.get('fecha') || '').trim() || fechaHoyCaracas();

        const tasaRes = await db.execute('SELECT bs FROM tasa WHERE id = 1');
        const tasaBcvDia = Number(tasaRes.rows?.[0]?.bs) || 0;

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
                    c.cedula AS cedula_cliente
                FROM ventas v
                JOIN clientes c ON c.id = v.cliente_id
                WHERE v.fecha = ?
                  AND LOWER(v.estado) NOT IN ('anulado', 'anulada', 'cancelado')
                  AND v.tipo_pago != 'pendiente de seleccion'
                ORDER BY COALESCE(v.nro_factura, v.nro_nota_entrega, 0) ASC, v.id ASC
            `,
            args: [fecha],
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
                LEFT JOIN productos p ON p.id = dv.producto_id
                WHERE v.fecha = ?
                  AND LOWER(v.estado) NOT IN ('anulado', 'anulada', 'cancelado')
                  AND v.tipo_pago != 'pendiente de seleccion'
                ORDER BY dv.nombre_producto ASC
            `,
            args: [fecha],
        });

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

        const ventas = ventasRows.map((v) => {
            const esNota = v.tipo_documento === 'nota_entrega';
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
                items,
            };
        });

        costoTotalGeneral = +costoTotalGeneral.toFixed(4);
        ventaTotalGeneral = +ventaTotalGeneral.toFixed(4);
        gananciaRealGeneral = +gananciaRealGeneral.toFixed(4);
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
                    costo_total_general: costoTotalGeneral,
                    venta_total_general: ventaTotalGeneral,
                    ganancia_real_general: gananciaRealGeneral,
                    margen_porcentaje: margenPorcentaje,
                    costo_total_bs: +(costoTotalGeneral * tasaBcvDia).toFixed(4),
                    venta_total_bs: +(ventaTotalGeneral * tasaBcvDia).toFixed(4),
                    ganancia_real_bs: +(gananciaRealGeneral * tasaBcvDia).toFixed(4),
                },
                ventas,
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
