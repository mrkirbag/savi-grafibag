import { defineMiddleware } from 'astro:middleware';
import { CLEAR_TOKEN_COOKIE, obtenerEstadoSystemPay } from '@/utils/systemPay.js';
import { verificarToken } from '@/utils/auth.js';
import { db } from '@/pages/api/db.js';
import { ensureFiscalSchema } from '@/utils/ensureFiscalSchema.js';

const STATIC_PREFIXES = ['/_astro/', '/assets/', '/favicon'];
const STATIC_EXT_RE = /\.(?:css|js|mjs|map|svg|png|jpe?g|webp|gif|ico|woff2?|ttf|eot|json)$/i;

function esRecursoEstatico(pathname) {
    if (pathname.startsWith('/api/')) return false;
    if (STATIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return true;
    return STATIC_EXT_RE.test(pathname);
}

export const onRequest = defineMiddleware(async (context, next) => {
    const { pathname } = context.url;

    if (esRecursoEstatico(pathname)) {
        return next();
    }

    let systemPay = null;
    try {
        systemPay = await obtenerEstadoSystemPay();
    } catch (error) {
        console.error('Error al verificar system_pay en middleware:', error);
    }

    context.locals.systemPay = systemPay;

    if (!systemPay?.suspendido) {
        const usuarioToken = verificarToken(context.request);
        if (usuarioToken?.id) {
            try {
                await ensureFiscalSchema(db);
                const res = await db.execute(
                    'SELECT estatus FROM usuarios WHERE id = ?',
                    [usuarioToken.id]
                );
                const fila = res.rows?.[0];
                const activo = fila && String(fila.estatus || 'activo').toLowerCase() === 'activo';

                if (!activo) {
                    if (pathname.startsWith('/api/')) {
                        return new Response(
                            JSON.stringify({ error: 'Sesión revocada. Usuario inactivo o eliminado.' }),
                            {
                                status: 401,
                                headers: {
                                    'Content-Type': 'application/json',
                                    'Set-Cookie': CLEAR_TOKEN_COOKIE,
                                    'Cache-Control': 'no-store',
                                },
                            }
                        );
                    }

                    if (pathname === '/login' || pathname === '/login/') {
                        const response = await next();
                        const headers = new Headers(response.headers);
                        headers.append('Set-Cookie', CLEAR_TOKEN_COOKIE);
                        headers.set('Cache-Control', 'no-store');
                        return new Response(response.body, {
                            status: response.status,
                            statusText: response.statusText,
                            headers,
                        });
                    }

                    return new Response(null, {
                        status: 302,
                        headers: {
                            Location: '/login',
                            'Set-Cookie': CLEAR_TOKEN_COOKIE,
                            'Cache-Control': 'no-store',
                        },
                    });
                }
            } catch (error) {
                console.error('Error al verificar estatus de usuario en middleware:', error);
            }
        }

        return next();
    }

    // Si es un endpoint API, bloquear con 403 y limpiar cookie de sesión
    if (pathname.startsWith('/api/')) {
        return new Response(
            JSON.stringify({
                error: systemPay.mensaje,
                suspendido: true,
                motivo: systemPay.motivo,
            }),
            {
                status: 403,
                headers: {
                    'Content-Type': 'application/json',
                    'Set-Cookie': CLEAR_TOKEN_COOKIE,
                    'Cache-Control': 'no-store',
                },
            }
        );
    }

    // Permitir renderizar /login (donde se muestra el bloqueo) y limpiar cookie si existía
    if (pathname === '/login' || pathname === '/login/') {
        const response = await next();
        const headers = new Headers(response.headers);
        headers.append('Set-Cookie', CLEAR_TOKEN_COOKIE);
        headers.set('Cache-Control', 'no-store');
        return new Response(response.body, {
            status: response.status,
            statusText: response.statusText,
            headers,
        });
    }

    // Cualquier otra ruta protegida o raíz: cerrar sesión y redirigir a /login
    return new Response(null, {
        status: 302,
        headers: {
            Location: '/login?suspendido=1',
            'Set-Cookie': CLEAR_TOKEN_COOKIE,
            'Cache-Control': 'no-store',
        },
    });
});
