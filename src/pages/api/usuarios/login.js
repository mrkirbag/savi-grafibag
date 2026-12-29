import bcrypt from 'bcrypt';
import { db } from '../db.js';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import { ACCIONES, registrarBitacora } from '@/utils/bitacora.js';
import { CLEAR_TOKEN_COOKIE, obtenerEstadoSystemPay } from '@/utils/systemPay.js';
import { ensureFiscalSchema } from '@/utils/ensureFiscalSchema.js';
dotenv.config();

const SESION_SEGUNDOS = 30 * 24 * 60 * 60; // 30 días para app de escritorio local

export async function POST({ request, locals }) {
    const estadoSistema = locals?.systemPay || (await obtenerEstadoSystemPay(db));
    if (estadoSistema?.suspendido) {
        return new Response(
            JSON.stringify({
                error: estadoSistema.mensaje,
                suspendido: true,
            }),
            {
                status: 403,
                headers: {
                    'Set-Cookie': CLEAR_TOKEN_COOKIE,
                    'Content-Type': 'application/json',
                    'Cache-Control': 'no-store',
                },
            }
        );
    }

    const { usuario, clave } = await request.json();

    await ensureFiscalSchema(db);
    const result = await db.execute('SELECT * FROM usuarios WHERE usuario = ?', [usuario]);
    const user = result?.rows?.[0];

    if (!user) {
        return new Response(JSON.stringify({ error: 'Usuario o clave incorrectos' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
        });
    }

    if (String(user.estatus || 'activo').toLowerCase() !== 'activo') {
        return new Response(JSON.stringify({ error: 'Esta cuenta ha sido desactivada. Contacte al administrador.' }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
        });
    }

    const claveValida = await bcrypt.compare(clave, user.clave);
    if (!claveValida) {
        return new Response(JSON.stringify({ error: 'Usuario o clave incorrectos' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
        });
    }

    const sesion = { id: user.id, usuario: user.usuario, rol: user.rol, nombre: user.nombre };

    try {
        await registrarBitacora(db, {
            usuario: sesion,
            accion: ACCIONES.LOGIN,
            entidad: 'usuarios',
            entidadId: user.id,
            detalle: `${user.nombre} (${user.usuario})`,
        });
    } catch (error) {
        console.error('No se pudo registrar el login en bitácora:', error);
    }

    const JWT_SECRET = process.env.JWT_SECRET || import.meta.env.JWT_SECRET;
    const token = jwt.sign(sesion, JWT_SECRET, { expiresIn: `${SESION_SEGUNDOS}s` });

    return new Response(JSON.stringify({ mensaje: 'Login exitoso', rol: user.rol }), {
        status: 200,
        headers: {
            'Set-Cookie': `token=${token}; HttpOnly; Path=/; Max-Age=${SESION_SEGUNDOS}; SameSite=Lax`,
            'Content-Type': 'application/json',
        },
    });
}
