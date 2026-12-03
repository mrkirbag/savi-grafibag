let tasasCache = null;
let tasasCacheExpira = 0;
const CACHE_MS = 60_000;

function tasasDesdeRespuesta(data) {
    const tasaDivisas = Number(data?.tasa_divisas ?? data?.valor);
    const bs = Number(data?.tasa_bcv ?? data?.bs);
    const iva_porcentaje = data?.iva_porcentaje !== undefined ? Number(data.iva_porcentaje) : 16;
    const retencion_iva_porcentaje = data?.retencion_iva_porcentaje !== undefined ? Number(data.retencion_iva_porcentaje) : 75;

    if (!Number.isFinite(tasaDivisas) || tasaDivisas <= 0) {
        throw new Error('La tasa en divisas del día no es válida. Actualízala en Tasas y Retenciones.');
    }

    const bcvValido = Number.isFinite(bs) && bs > 0 ? bs : 0;

    return {
        valor: tasaDivisas,
        tasa_divisas: tasaDivisas,
        bs: bcvValido,
        tasa_bcv: bcvValido,
        iva_porcentaje: Number.isFinite(iva_porcentaje) ? iva_porcentaje : 16,
        retencion_iva_porcentaje: Number.isFinite(retencion_iva_porcentaje) ? retencion_iva_porcentaje : 75,
    };
}

export async function obtenerTasas({ strict = false } = {}) {
    if (tasasCache !== null && Date.now() < tasasCacheExpira) {
        return tasasCache;
    }

    try {
        const response = await fetch('/api/tasa');

        if (response.status === 204) {
            throw new Error('No hay tasa registrada. Configura la tasa del día primero.');
        }

        if (!response.ok) {
            throw new Error('Error al obtener la tasa de cambio');
        }

        const data = await response.json();
        const tasas = tasasDesdeRespuesta(data);

        tasasCache = tasas;
        tasasCacheExpira = Date.now() + CACHE_MS;

        return tasas;
    } catch (error) {
        console.error('Error fetching tasa:', error);

        if (strict) {
            throw error;
        }

        return tasasCache ?? {
            valor: 0,
            tasa_divisas: 0,
            bs: 0,
            tasa_bcv: 0,
            iva_porcentaje: 16,
            retencion_iva_porcentaje: 75,
        };
    }
}

export function invalidarCacheTasa() {
    tasasCache = null;
    tasasCacheExpira = 0;
}
