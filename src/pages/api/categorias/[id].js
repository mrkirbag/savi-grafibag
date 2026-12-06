import { db } from '../db';
import { verificarToken } from '@/utils/auth';
import { ACCIONES, registrarBitacora } from '@/utils/bitacora.js';
import { ensureFiscalSchema } from '@/utils/ensureFiscalSchema.js';

const jsonHeaders = { 'Content-Type': 'application/json' };

export async function PUT({ request, params }) {
    const usuario = verificarToken(request);
    if (!usuario) {
        return new Response(JSON.stringify({ error: 'No autorizado' }), { status: 401, headers: jsonHeaders });
    }
    if (usuario.rol !== 'admin') {
        return new Response(JSON.stringify({ error: 'Acceso denegado' }), { status: 403, headers: jsonHeaders });
    }

    try {
        await ensureFiscalSchema(db);
        const { id } = params;
        const body = await request.json();
        const nombre = String(body.nombre || '').trim();
        const descripcion = String(body.descripcion || '').trim();

        if (!id || !nombre) {
            return new Response(JSON.stringify({ error: 'El ID y nombre de la categoría son obligatorios' }), { status: 400, headers: jsonHeaders });
        }

        const actual = await db.execute('SELECT id FROM categorias WHERE id = ?', [id]);
        if (!actual.rows?.length) {
            return new Response(JSON.stringify({ error: 'Categoría no encontrada' }), { status: 404, headers: jsonHeaders });
        }

        const duplicado = await db.execute(
            'SELECT id FROM categorias WHERE LOWER(TRIM(nombre)) = LOWER(?) AND id != ?',
            [nombre, id]
        );
        if (duplicado.rows?.length > 0) {
            return new Response(JSON.stringify({ error: 'Ya existe otra categoría con ese nombre' }), { status: 409, headers: jsonHeaders });
        }

        await db.execute(
            'UPDATE categorias SET nombre = ?, descripcion = ? WHERE id = ?',
            [nombre, descripcion, id]
        );

        await registrarBitacora(db, {
            usuario,
            accion: ACCIONES.CATEGORIA_EDITAR,
            entidad: 'categorias',
            entidadId: id,
            detalle: `${nombre}${descripcion ? ` — ${descripcion}` : ''}`,
        });

        return new Response(
            JSON.stringify({ message: 'Categoría actualizada exitosamente' }),
            { status: 200, headers: jsonHeaders }
        );
    } catch (error) {
        console.error('Error updating categoria:', error);
        return new Response(JSON.stringify({ error: 'Error al actualizar la categoría' }), { status: 500, headers: jsonHeaders });
    }
}

export async function DELETE({ request, params }) {
    const usuario = verificarToken(request);
    if (!usuario) {
        return new Response(JSON.stringify({ error: 'No autorizado' }), { status: 401, headers: jsonHeaders });
    }
    if (usuario.rol !== 'admin') {
        return new Response(JSON.stringify({ error: 'Acceso denegado' }), { status: 403, headers: jsonHeaders });
    }

    try {
        await ensureFiscalSchema(db);
        const { id } = params;
        if (!id) {
            return new Response(JSON.stringify({ error: 'Falta el ID de la categoría' }), { status: 400, headers: jsonHeaders });
        }

        const catRes = await db.execute('SELECT id, nombre FROM categorias WHERE id = ?', [id]);
        if (!catRes.rows?.length) {
            return new Response(JSON.stringify({ error: 'Categoría no encontrada' }), { status: 404, headers: jsonHeaders });
        }

        const enUso = await db.execute(
            "SELECT COUNT(*) AS total FROM productos WHERE categoria_id = ? AND estatus = 'activo'",
            [id]
        );
        const totalActivos = Number(enUso.rows?.[0]?.total ?? 0);
        if (totalActivos > 0) {
            return new Response(
                JSON.stringify({
                    error: `No se puede eliminar la categoría porque tiene ${totalActivos} producto(s) asignado(s). Reasígnalos primero.`,
                }),
                { status: 409, headers: jsonHeaders }
            );
        }

        await db.execute('UPDATE productos SET categoria_id = NULL WHERE categoria_id = ?', [id]);
        await db.execute('DELETE FROM categorias WHERE id = ?', [id]);

        await registrarBitacora(db, {
            usuario,
            accion: ACCIONES.CATEGORIA_ELIMINAR,
            entidad: 'categorias',
            entidadId: id,
            detalle: `Categoría "${catRes.rows[0].nombre}" eliminada`,
        });

        return new Response(
            JSON.stringify({ message: 'Categoría eliminada exitosamente' }),
            { status: 200, headers: jsonHeaders }
        );
    } catch (error) {
        console.error('Error deleting categoria:', error);
        return new Response(JSON.stringify({ error: 'Error al eliminar la categoría' }), { status: 500, headers: jsonHeaders });
    }
}
