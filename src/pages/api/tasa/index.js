import { db } from '../db';
import { verificarToken } from '@/utils/auth';
import { ACCIONES, registrarBitacora } from '@/utils/bitacora.js';
import { ensureFiscalSchema } from '@/utils/ensureFiscalSchema.js';

function payloadTasa(row) {
    const tasaDivisas = Number(row?.valor) || 0;
    const tasaBcv = Number(row?.bs) || 0;
    const ivaPorcentaje = row?.iva_porcentaje !== undefined && row?.iva_porcentaje !== null
        ? Number(row.iva_porcentaje)
        : 16;
    const retencionIvaPorcentaje = row?.retencion_iva_porcentaje !== undefined && row?.retencion_iva_porcentaje !== null
        ? Number(row.retencion_iva_porcentaje)
        : 75;

    return {
        id: row?.id ?? 1,
        valor: tasaDivisas,
        tasa_divisas: tasaDivisas,
        bs: tasaBcv,
        tasa_bcv: tasaBcv,
        iva_porcentaje: Number.isFinite(ivaPorcentaje) ? ivaPorcentaje : 16,
        retencion_iva_porcentaje: Number.isFinite(retencionIvaPorcentaje) ? retencionIvaPorcentaje : 75,
    };
}

export async function GET({ request }) {
    const usuario = await verificarToken(request);
    if (!usuario) {
        return new Response(JSON.stringify({ error: 'No autorizado' }), { status: 401 });
    }

    try {
        await ensureFiscalSchema(db);
        const tasa = await db.execute('SELECT * FROM tasa WHERE id = 1');

        if (!tasa || !tasa.rows || tasa.rows.length === 0) {
            return new Response(JSON.stringify({ message: 'No hay tasa registrada' }), {
                headers: { 'Content-Type': 'application/json' },
                status: 204
            });
        }

        return new Response(JSON.stringify(payloadTasa(tasa.rows[0])), {
            headers: { 'Content-Type': 'application/json' },
            status: 200
        });
    } catch (error) {
        console.error('Error fetching tasa:', error);
        return new Response('Error fetching tasa', { status: 500 });
    }
}

export async function PUT({ request }) {
    const usuario = await verificarToken(request);
    if (!usuario) {
        return new Response(JSON.stringify({ error: 'No autorizado' }), { status: 401 });
    }

    try {
        await ensureFiscalSchema(db);
        const body = await request.json();
        const tasaDivisas = Number(body.tasa_divisas ?? body.valor ?? body.tasa);
        const tasaBcv = Number(body.tasa_bcv ?? body.bs);
        const ivaPorcentaje = body.iva_porcentaje !== undefined ? Number(body.iva_porcentaje) : 16;
        const retencionIvaPorcentaje = body.retencion_iva_porcentaje !== undefined ? Number(body.retencion_iva_porcentaje) : 75;

        if (!Number.isFinite(tasaDivisas) || tasaDivisas <= 0) {
            return new Response(JSON.stringify({ error: 'La tasa en divisas debe ser un número mayor a 0' }), {
                headers: { 'Content-Type': 'application/json' },
                status: 400
            });
        }

        if (!Number.isFinite(tasaBcv) || tasaBcv <= 0) {
            return new Response(JSON.stringify({ error: 'La tasa BCV (Bs) debe ser un número mayor a 0' }), {
                headers: { 'Content-Type': 'application/json' },
                status: 400
            });
        }

        if (!Number.isFinite(ivaPorcentaje) || ivaPorcentaje < 0 || ivaPorcentaje > 100) {
            return new Response(JSON.stringify({ error: 'El porcentaje de IVA debe estar entre 0 y 100' }), {
                headers: { 'Content-Type': 'application/json' },
                status: 400
            });
        }

        if (!Number.isFinite(retencionIvaPorcentaje) || retencionIvaPorcentaje < 0 || retencionIvaPorcentaje > 100) {
            return new Response(JSON.stringify({ error: 'El porcentaje de retención de IVA debe estar entre 0 y 100' }), {
                headers: { 'Content-Type': 'application/json' },
                status: 400
            });
        }

        await db.execute({
            sql: `
                INSERT INTO tasa (id, valor, bs, iva_porcentaje, retencion_iva_porcentaje)
                VALUES (1, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    valor = excluded.valor,
                    bs = excluded.bs,
                    iva_porcentaje = excluded.iva_porcentaje,
                    retencion_iva_porcentaje = excluded.retencion_iva_porcentaje
            `,
            args: [tasaDivisas, tasaBcv, ivaPorcentaje, retencionIvaPorcentaje],
        });

        await registrarBitacora(db, {
            usuario,
            accion: ACCIONES.TASA,
            entidad: 'tasa',
            entidadId: 1,
            detalle: `Tasa Divisas ${tasaDivisas} Bs · Tasa BCV ${tasaBcv} Bs · IVA ${ivaPorcentaje}% · Ret. IVA ${retencionIvaPorcentaje}%`,
        });

        return new Response(JSON.stringify({ message: 'Tasas y retenciones actualizadas exitosamente' }), {
            headers: { 'Content-Type': 'application/json' },
            status: 200
        });
    } catch (error) {
        console.error('Error updating tasa:', error);
        return new Response(JSON.stringify({ error: 'Error al actualizar tasas y retenciones' }), {
            headers: { 'Content-Type': 'application/json' },
            status: 500
        });
    }
}
