import { db } from '../db';
import { verificarToken } from '@/utils/auth';
import { ensureFiscalSchema } from '@/utils/ensureFiscalSchema.js';

const jsonHeaders = { 'Content-Type': 'application/json' };

export async function GET({ request }) {
    const usuario = await verificarToken(request);
    if (!usuario) {
        return new Response(JSON.stringify({ error: 'No autorizado' }), { status: 401, headers: jsonHeaders });
    }
    if (usuario.rol !== 'admin') {
        return new Response(JSON.stringify({ error: 'Acceso denegado' }), { status: 403, headers: jsonHeaders });
    }

    const url = new URL(request.url);
    const desde = url.searchParams.get('desde');
    const hasta = url.searchParams.get('hasta');

    if (!desde || !hasta || hasta < desde) {
        return new Response(JSON.stringify({ error: 'Rango de fechas inválido' }), { status: 400, headers: jsonHeaders });
    }

    try {
        await ensureFiscalSchema(db);

        const tasaRes = await db.execute('SELECT bs FROM tasa WHERE id = 1');
        const tasaBcv = Number(tasaRes.rows?.[0]?.bs) || 0;

        const baseSql = `
            SELECT
                c.id AS cliente_id,
                c.nombre,
                c.cedula,
                c.telefono,
                COUNT(v.id) AS cantidad_compras,
                COALESCE(SUM(
                    CASE
                        WHEN v.tipo_documento = 'nota_entrega' AND COALESCE(v.total_divisas, 0) > 0
                            THEN v.total_divisas
                        ELSE v.total
                    END
                ), 0) AS total_gastado_usd,
                MAX(v.fecha) AS ultima_compra
            FROM ventas v
            JOIN clientes c ON c.id = v.cliente_id
            WHERE LOWER(v.estado) NOT IN ('anulado', 'anulada', 'cancelado')
              AND v.tipo_pago != 'pendiente de seleccion'
              AND v.facturada_en_venta_id IS NULL
              AND DATE(v.fecha) BETWEEN ? AND ?
            GROUP BY c.id, c.nombre, c.cedula, c.telefono
        `;

        const res = await db.execute({ sql: baseSql, args: [desde, hasta] });
        const clientes = (res.rows || []).map((r) => {
            const compras = Number(r.cantidad_compras) || 0;
            const gastado = +(Number(r.total_gastado_usd) || 0).toFixed(4);
            const ticketPromedio = compras > 0 ? +(gastado / compras).toFixed(4) : 0;
            return {
                cliente_id: r.cliente_id,
                nombre: r.nombre || 'Sin nombre',
                cedula: r.cedula || '',
                telefono: r.telefono || '',
                cantidad_compras: compras,
                total_gastado_usd: gastado,
                ticket_promedio_usd: ticketPromedio,
                ultima_compra: r.ultima_compra || '',
            };
        });

        const totalClientesActivos = clientes.length;
        const totalCompras = clientes.reduce((acc, c) => acc + c.cantidad_compras, 0);
        const totalGastadoGeneral = +(clientes.reduce((acc, c) => acc + c.total_gastado_usd, 0)).toFixed(4);
        const ticketPromedioGeneral = totalCompras > 0 ? +(totalGastadoGeneral / totalCompras).toFixed(4) : 0;
        const gastoPromedioPorCliente = totalClientesActivos > 0 ? +(totalGastadoGeneral / totalClientesActivos).toFixed(4) : 0;

        const conPorcentaje = clientes.map((c) => ({
            ...c,
            porcentaje_total: totalGastadoGeneral > 0 ? +((c.total_gastado_usd / totalGastadoGeneral) * 100).toFixed(2) : 0,
        }));

        const topGasto = [...conPorcentaje]
            .sort((a, b) => b.total_gastado_usd - a.total_gastado_usd || b.cantidad_compras - a.cantidad_compras)
            .slice(0, 5);

        const topFrecuencia = [...conPorcentaje]
            .sort((a, b) => b.cantidad_compras - a.cantidad_compras || b.total_gastado_usd - a.total_gastado_usd)
            .slice(0, 5);

        return new Response(
            JSON.stringify({
                resumen: {
                    desde,
                    hasta,
                    tasa_bcv: tasaBcv,
                    total_clientes_activos: totalClientesActivos,
                    total_compras: totalCompras,
                    total_gastado_usd: totalGastadoGeneral,
                    ticket_promedio_general: ticketPromedioGeneral,
                    gasto_promedio_por_cliente: gastoPromedioPorCliente,
                },
                top_gasto: topGasto,
                top_frecuencia: topFrecuencia,
            }),
            { status: 200, headers: jsonHeaders }
        );
    } catch (error) {
        console.error('Error en reporte mejoresClientes:', error);
        return new Response(JSON.stringify({ error: 'Error al generar reporte de mejores clientes' }), {
            status: 500,
            headers: jsonHeaders,
        });
    }
}
