import { db } from '../db';
import { verificarToken } from '@/utils/auth';
import { ACCIONES, registrarBitacora } from '@/utils/bitacora.js';
import { ensureFiscalSchema } from '@/utils/ensureFiscalSchema.js';

const jsonHeaders = { 'Content-Type': 'application/json' };

export async function GET({ request }) {
    const usuario = verificarToken(request);
    if (!usuario) {
        return new Response(JSON.stringify({ error: 'No autorizado' }), { status: 401, headers: jsonHeaders });
    }

    try {
        await ensureFiscalSchema(db);
        const result = await db.execute(`
            SELECT
                c.id,
                c.nombre,
                c.descripcion,
                c.estatus,
                c.fecha_creacion,
                COUNT(p.id) AS total_productos
            FROM categorias c
            LEFT JOIN productos p ON p.categoria_id = c.id AND p.estatus = 'activo'
            WHERE c.estatus = 'activo'
            GROUP BY c.id
            ORDER BY c.nombre ASC
        `);

        const filas = (result.rows || []).map((row) => ({
            ...row,
            total_productos: Number(row.total_productos) || 0,
        }));

        return new Response(JSON.stringify(filas), { status: 200, headers: jsonHeaders });
    } catch (error) {
        console.error('Error fetching categorias:', error);
        return new Response(JSON.stringify({ error: 'Error al obtener categorías' }), { status: 500, headers: jsonHeaders });
    }
}

export async function POST({ request }) {
    const usuario = verificarToken(request);
    if (!usuario) {
        return new Response(JSON.stringify({ error: 'No autorizado' }), { status: 401, headers: jsonHeaders });
    }
    if (usuario.rol !== 'admin') {
        return new Response(JSON.stringify({ error: 'Acceso denegado' }), { status: 403, headers: jsonHeaders });
    }

    try {
        await ensureFiscalSchema(db);
        const body = await request.json();
        const nombre = String(body.nombre || '').trim();
        const descripcion = String(body.descripcion || '').trim();

        if (!nombre) {
            return new Response(JSON.stringify({ error: 'El nombre de la categoría es obligatorio' }), { status: 400, headers: jsonHeaders });
        }

        const existe = await db.execute(
            'SELECT id FROM categorias WHERE LOWER(TRIM(nombre)) = LOWER(?)',
            [nombre]
        );
        if (existe.rows?.length > 0) {
            return new Response(JSON.stringify({ error: 'Ya existe una categoría con ese nombre' }), { status: 409, headers: jsonHeaders });
        }

        const inserted = await db.execute(
            'INSERT INTO categorias (nombre, descripcion) VALUES (?, ?) RETURNING id, nombre, descripcion, estatus, fecha_creacion',
            [nombre, descripcion]
        );
        const categoria = inserted.rows?.[0];

        await registrarBitacora(db, {
            usuario,
            accion: ACCIONES.CATEGORIA_NUEVA,
            entidad: 'categorias',
            entidadId: categoria?.id || '',
            detalle: `${nombre}${descripcion ? ` — ${descripcion}` : ''}`,
        });

        return new Response(
            JSON.stringify({ message: 'Categoría creada exitosamente', categoria }),
            { status: 201, headers: jsonHeaders }
        );
    } catch (error) {
        console.error('Error creating categoria:', error);
        return new Response(JSON.stringify({ error: 'Error al crear la categoría' }), { status: 500, headers: jsonHeaders });
    }
}
