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
                LEFT JOIN productos p ON p.id = dv.producto_id
                LEFT JOIN categorias c ON c.id = p.categoria_id
                WHERE v.fecha BETWEEN ? AND ?
                  AND LOWER(v.estado) NOT IN ('anulado', 'anulada', 'cancelado', 'devuelto')
                  AND v.tipo_pago != 'pendiente de seleccion'
                ORDER BY COALESCE(c.nombre, 'ZZZ') ASC, dv.nombre_producto ASC
            `,
            args: [fechaInicio, fechaFin],
        });

        const categoriasMap = new Map();

        let totalUnidades = 0;
        let totalVendidoUsd = 0;
        let totalCostoUsd = 0;

        for (const row of detallesRes.rows || []) {
            const catId = row.categoria_id ? String(row.categoria_id) : '__sin_categoria__';
            const catNombre = row.categoria_nombre ? String(row.categoria_nombre) : 'Sin categoría';
            const esNota = row.tipo_documento === 'nota_entrega';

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
        const totalCostoFixed = +totalCostoUsd.toFixed(4);

        return new Response(
            JSON.stringify({
                fecha: fechaInicio === fechaFin ? fechaInicio : `${fechaInicio} al ${fechaFin}`,
                fechaInicio,
                fechaFin,
                tasa_divisas: tasaDivisas,
                resumen: {
                    total_categorias: categorias.length,
                    total_unidades: +totalUnidades.toFixed(4),
                    total_vendido_usd: totalVendidoFixed,
                    total_costo_usd: totalCostoFixed,
                    total_ganancia_usd: totalGananciaUsd,
                    total_vendido_bs: +(totalVendidoFixed * tasaDivisas).toFixed(4),
                    total_costo_bs: +(totalCostoFixed * tasaDivisas).toFixed(4),
                    total_ganancia_bs: +(totalGananciaUsd * tasaDivisas).toFixed(4),
                },
                categorias,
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
