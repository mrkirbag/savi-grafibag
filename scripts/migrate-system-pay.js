import { createClient } from '@libsql/client';
import dotenv from 'dotenv';

dotenv.config();

const DEFAULT_SUSPENSION_ISO = '2026-12-22T22:00:00-04:00';
const DEFAULT_SUSPENSION_MENSAJE =
    'Sistema suspendido temporalmente. Contacte al administrador.';

async function migrate() {
    if (!process.env.DATABASE_URL) {
        throw new Error('Falta DATABASE_URL en .env');
    }

    const db = createClient({
        url: process.env.DATABASE_URL,
        authToken: process.env.DATABASE_AUTH_TOKEN,
    });

    await db.execute(`
        CREATE TABLE IF NOT EXISTS system_pay (
            id               INTEGER PRIMARY KEY CHECK (id = 1),
            estado           TEXT NOT NULL DEFAULT 'active' CHECK (estado IN ('active', 'inactive')),
            fecha_suspension TEXT NOT NULL DEFAULT '${DEFAULT_SUSPENSION_ISO}',
            mensaje          TEXT NOT NULL DEFAULT '${DEFAULT_SUSPENSION_MENSAJE}',
            actualizado_en   TEXT NOT NULL DEFAULT (datetime('now'))
        )
    `);

    await db.execute({
        sql: `
            INSERT OR IGNORE INTO system_pay (id, estado, fecha_suspension, mensaje)
            VALUES (1, 'active', ?, ?)
        `,
        args: [DEFAULT_SUSPENSION_ISO, DEFAULT_SUSPENSION_MENSAJE],
    });

    const check = await db.execute('SELECT * FROM system_pay WHERE id = 1');
    console.log('Tabla system_pay lista:', check.rows);
}

migrate().catch((err) => {
    console.error('Error al migrar system_pay:', err);
    process.exit(1);
});
