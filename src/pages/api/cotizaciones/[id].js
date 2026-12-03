import { db } from '../db';
import { verificarToken } from '@/utils/auth';
import { ensureFiscalSchema } from '@/utils/ensureFiscalSchema.js';

export async function GET({ request, params }) {
    const usuario = verificarToken(request);
    if (!usuario) {
        return new Response('Unauthorized', { status: 401 });
    }

    try {
        await ensureFiscalSchema(db);
        const { id } = params;

        const cotizacionResult = await db.execute(
            `SELECT
                id,
                fecha,
                cliente_nombre,
                cliente_cedula_rif,
                cliente_telefono,
                cliente_direccion,
                total,
                moneda,
                tasa_bcv
             FROM cotizaciones
             WHERE id = ?`,
            [id]
        );

        if (!cotizacionResult.rows.length) {
            return new Response(JSON.stringify({ message: 'Cotización no encontrada' }), {
                headers: { 'Content-Type': 'application/json' },
                status: 202,
            });
        }

        const cotizacionData = cotizacionResult.rows[0];

        const productosResult = await db.execute(
            `SELECT
                dc.codigo_producto,
                dc.nombre_producto,
                dc.precio_unitario,
                dc.cantidad,
                dc.subtotal,
                COALESCE(p.exento_iva, 0) AS exento_iva
             FROM detalle_cotizacion dc
             LEFT JOIN productos p ON p.id = dc.producto_id
             WHERE dc.id_cotizacion = ?
             ORDER BY dc.nombre_producto ASC`,
            [id]
        );

        if (!productosResult.rows.length) {
            return new Response(JSON.stringify({ message: 'Cotización sin productos' }), {
                headers: { 'Content-Type': 'application/json' },
                status: 202,
            });
        }

        const tasaRes = await db.execute('SELECT iva_porcentaje FROM tasa WHERE id = 1');
        const ivaPorcentaje = tasaRes.rows?.[0]?.iva_porcentaje !== undefined
            ? Number(tasaRes.rows[0].iva_porcentaje)
            : 16;

        const result = {
            cliente: {
                nombre: cotizacionData.cliente_nombre,
                cedula_rif: cotizacionData.cliente_cedula_rif,
                telefono: cotizacionData.cliente_telefono,
                direccion: cotizacionData.cliente_direccion,
            },
            cotizacion: {
                id: cotizacionData.id,
                fecha: cotizacionData.fecha,
                monto_total: parseFloat(cotizacionData.total),
                moneda: cotizacionData.moneda === 'bs' ? 'bs' : 'divisas',
                tasa_bcv: Number(cotizacionData.tasa_bcv) || 0,
                iva_porcentaje: Number.isFinite(ivaPorcentaje) ? ivaPorcentaje : 16,
            },
            productos: productosResult.rows.map((producto) => ({
                codigo_producto: producto.codigo_producto,
                nombre_producto: producto.nombre_producto,
                precio_unitario: parseFloat(producto.precio_unitario),
                cantidad: parseFloat(producto.cantidad),
                subtotal: parseFloat(producto.subtotal),
                exento_iva: Number(producto.exento_iva) ? 1 : 0,
            })),
        };

        return new Response(JSON.stringify(result), {
            headers: { 'Content-Type': 'application/json' },
        });
    } catch (error) {
        console.error('Error interno al consultar cotización:', error);
        return new Response(JSON.stringify({ error: 'Error interno del servidor' }), {
            headers: { 'Content-Type': 'application/json' },
            status: 500,
        });
    }
}
