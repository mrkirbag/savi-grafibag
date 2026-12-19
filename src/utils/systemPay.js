import { db } from '@/pages/api/db.js';

export const DEFAULT_SUSPENSION_ISO = '2026-12-22T22:00:00-04:00';
export const DEFAULT_SUSPENSION_MENSAJE =
    'Sistema suspendido temporalmente. Contacte al administrador.';

let schemaPromise = null;

/**
 * Garantiza que la tabla `system_pay` exista y tenga el registro único (id = 1).
 */
export async function ensureSystemPaySchema(client = db) {
    if (!schemaPromise) {
        schemaPromise = (async () => {
            await client.execute(`
                CREATE TABLE IF NOT EXISTS system_pay (
                    id               INTEGER PRIMARY KEY CHECK (id = 1),
                    estado           TEXT NOT NULL DEFAULT 'active' CHECK (estado IN ('active', 'inactive')),
                    fecha_suspension TEXT NOT NULL DEFAULT '${DEFAULT_SUSPENSION_ISO}',
                    mensaje          TEXT NOT NULL DEFAULT '${DEFAULT_SUSPENSION_MENSAJE}',
                    actualizado_en   TEXT NOT NULL DEFAULT (datetime('now'))
                )
            `);

            await client.execute({
                sql: `
                    INSERT OR IGNORE INTO system_pay (id, estado, fecha_suspension, mensaje)
                    VALUES (1, 'active', ?, ?)
                `,
                args: [DEFAULT_SUSPENSION_ISO, DEFAULT_SUSPENSION_MENSAJE],
            });
        })().catch((error) => {
            schemaPromise = null;
            throw error;
        });
    }

    return schemaPromise;
}

/**
 * Parsea una fecha ISO o SQL ("YYYY-MM-DD HH:MM:SS") asumiendo hora Venezuela (-04:00)
 * si no trae zona horaria explícita.
 */
export function parseFechaVenezuela(valor) {
    if (!valor) return NaN;
    let texto = String(valor).trim();
    if (!texto) return NaN;

    if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(texto)) {
        texto = texto.replace(/\s+/, 'T');
    }

    const tieneZona = /(Z|[+-]\d{2}:?\d{2})$/i.test(texto);
    const iso = tieneZona ? texto : `${texto}-04:00`;
    return Date.parse(iso);
}

/**
 * Formatea un timestamp en hora oficial de Venezuela (America/Caracas).
 */
export function formatearFechaVenezuela(ms) {
    if (!Number.isFinite(ms)) return '';
    return new Intl.DateTimeFormat('es-VE', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
        timeZone: 'America/Caracas',
    }).format(new Date(ms));
}

/**
 * Consulta `system_pay` y evalúa la suspensión usando exclusivamente el reloj del servidor.
 */
export async function obtenerEstadoSystemPay(client = db) {
    await ensureSystemPaySchema(client);

    const res = await client.execute(
        'SELECT estado, fecha_suspension, mensaje FROM system_pay WHERE id = 1 LIMIT 1'
    );
    const row = res?.rows?.[0];

    const estadoRaw = String(row?.estado || 'active').trim().toLowerCase();
    const estado = estadoRaw === 'inactive' ? 'inactive' : 'active';
    const fechaSuspension = String(row?.fecha_suspension || DEFAULT_SUSPENSION_ISO).trim();
    const mensaje = String(row?.mensaje || DEFAULT_SUSPENSION_MENSAJE).trim();

    const suspensionMs = parseFechaVenezuela(fechaSuspension);
    const serverNowMs = Date.now();
    const vencido = Number.isFinite(suspensionMs) && serverNowMs >= suspensionMs;
    const suspendido = estado === 'inactive' || vencido;

    return {
        estado,
        fechaSuspension,
        fechaFormateada: formatearFechaVenezuela(suspensionMs) || fechaSuspension,
        mensaje,
        suspendido,
        motivo: estado === 'inactive' ? 'inactive' : vencido ? 'expired' : 'active',
        serverNowMs,
        suspensionMs,
    };
}

export const CLEAR_TOKEN_COOKIE = 'token=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax';
