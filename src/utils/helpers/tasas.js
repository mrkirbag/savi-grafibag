export const MONEDAS = Object.freeze({
    USD: 'USD',
    BS: 'BS',
});

const ETIQUETAS = {
    USD: 'USD',
    BS: 'Bs',
};

/**
 * Moneda base en la que el comercio carga sus precios (USD).
 */
export function obtenerMonedaBase() {
    return MONEDAS.USD;
}

export function etiquetaMoneda(moneda) {
    return ETIQUETAS[String(moneda || '').toUpperCase()] || String(moneda || '');
}

export function formatearDecimal(valor, min = 2, max = 4) {
    const n = Math.round((Number(valor) || 0) * 10000) / 10000;
    const fixedMax = n.toFixed(max);
    const trimmed = fixedMax.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
    const [, dec = ''] = trimmed.split('.');
    if (dec.length < min) {
        return n.toFixed(min);
    }
    return trimmed;
}

/** Dólares: hasta 4 decimales exactos para evitar descuadres. */
export function redondearUSD(valor) {
    const n = Number(valor);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.round(n * 10000) / 10000;
}

/** Bolívares: hasta 4 decimales exactos. */
export function redondearBS(valor) {
    const n = Number(valor);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.round(n * 10000) / 10000;
}

export function redondearMoneda(valor, moneda) {
    switch (String(moneda || '').toUpperCase()) {
        case MONEDAS.BS:
            return redondearBS(valor);
        case MONEDAS.USD:
        default:
            return redondearUSD(valor);
    }
}

function tasasValidas(tasas) {
    const divisas = Number(tasas?.tasa_divisas ?? tasas?.valor) > 0
        ? Number(tasas?.tasa_divisas ?? tasas?.valor)
        : 0;
    const bs = Number(tasas?.tasa_bcv ?? tasas?.bs) > 0
        ? Number(tasas?.tasa_bcv ?? tasas?.bs)
        : 0;
    const iva_porcentaje = Number.isFinite(Number(tasas?.iva_porcentaje)) ? Number(tasas.iva_porcentaje) : 16;
    const retencion_iva_porcentaje = Number.isFinite(Number(tasas?.retencion_iva_porcentaje)) ? Number(tasas.retencion_iva_porcentaje) : 75;
    return { divisas, bs, iva_porcentaje, retencion_iva_porcentaje };
}

function aUsd(monto, moneda, tasas) {
    const n = Number(monto);
    const origen = String(moneda || '').toUpperCase();
    const { divisas } = tasasValidas(tasas);

    if (!Number.isFinite(n) || n <= 0) return 0;
    if (origen === MONEDAS.USD) return n;
    if (origen === MONEDAS.BS) return divisas > 0 ? n / divisas : 0;
    return 0;
}

/** Convierte un monto pagado en USD o Bs a la moneda base del comercio (USD) usando tasa_divisas. */
export function convertirAMonedaBase(monto, monedaOrigen, monedaBase, tasas) {
    const n = Number(monto);
    const origen = String(monedaOrigen || '').toUpperCase();
    const base = String(monedaBase || obtenerMonedaBase()).toUpperCase();
    const { divisas } = tasasValidas(tasas);

    if (!Number.isFinite(n) || n <= 0) return 0;
    if (origen === base) return n;

    const usd = aUsd(n, origen, { tasa_divisas: divisas });
    if (base === MONEDAS.USD) return usd;
    return divisas > 0 ? usd * divisas : 0;
}

export function toleranciaPago(monedaBase) {
    const base = String(monedaBase || obtenerMonedaBase()).toUpperCase();
    if (base === MONEDAS.BS) return 0.05;
    return 0.51;
}

/**
 * Calcula precio en Bs y precio en divisas a tasa BCV a partir del precio en divisas:
 * precio_bs = precio_divisas * tasa_divisas
 * precio_bcv = precio_bs / tasa_bcv
 */
export function calcularPreciosDesdeDivisas(precioDivisas, tasas) {
    const usd = redondearUSD(precioDivisas);
    const { divisas: tasaDivisas, bs: tasaBcv } = tasasValidas(tasas);
    const bs = tasaDivisas > 0 ? redondearBS(usd * tasaDivisas) : 0;
    const bcv = tasaBcv > 0 && bs > 0 ? redondearUSD(bs / tasaBcv) : 0;
    return {
        precioDivisas: usd,
        precioBs: bs,
        precioBcv: bcv,
    };
}

/**
 * Convierte el precio_divisas (en USD) a Bs usando tasa_divisas y a USD BCV usando tasa_bcv.
 */
export function convertirPrecioDivisas(precioDivisas, tasas) {
    const { precioDivisas: usd, precioBs: bs, precioBcv: bcv } = calcularPreciosDesdeDivisas(precioDivisas, tasas);
    return { usd, bs, bcv };
}

/**
 * Convierte el precio_bcv (en USD, base imponible) a Bs usando tasa_bcv, y calcula IVA.
 */
export function convertirPrecioBcv(precioBcv, tasas, { exento = false } = {}) {
    const baseUsd = redondearUSD(precioBcv);
    const { bs: tasaBcv, iva_porcentaje } = tasasValidas(tasas);
    const alicuota = exento ? 0 : iva_porcentaje;
    const ivaUsd = redondearUSD(baseUsd * (alicuota / 100));
    const totalUsd = redondearUSD(baseUsd + ivaUsd);
    const baseBs = tasaBcv > 0 ? redondearBS(baseUsd * tasaBcv) : 0;
    const ivaBs = tasaBcv > 0 ? redondearBS(ivaUsd * tasaBcv) : 0;
    const totalBs = tasaBcv > 0 ? redondearBS(totalUsd * tasaBcv) : 0;

    return {
        baseUsd,
        ivaUsd,
        totalUsd,
        baseBs,
        ivaBs,
        totalBs,
        alicuota,
        exento: Boolean(exento),
    };
}

/**
 * Convierte un precio en la moneda base (USD) a USD y Bs (usando tasa_divisas).
 */
export function convertirPrecio(precio, monedaBase, tasas) {
    const n = Number(precio);
    const { divisas: tasaDivisas } = tasasValidas(tasas);

    if (!Number.isFinite(n) || n <= 0) {
        return { usd: 0, bs: 0 };
    }

    const usd = redondearUSD(n);
    return {
        usd,
        bs: tasaDivisas > 0 ? redondearBS(usd * tasaDivisas) : 0,
    };
}

export function formatearMoneda(valor, moneda) {
    const codigo = String(moneda || '').toUpperCase();
    const n = Number(valor) || 0;
    const etiqueta = etiquetaMoneda(codigo);
    return `${formatearDecimal(n, 2, 4)} ${etiqueta}`;
}

function monedasVisibles(montos, tasas) {
    const { divisas } = tasasValidas(tasas);
    return [
        montos.usd > 0 ? MONEDAS.USD : null,
        divisas > 0 && montos.bs > 0 ? MONEDAS.BS : null,
    ].filter(Boolean);
}

export function textoReferencia(precio, monedaBase, tasas) {
    const n = Number(String(precio).replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) {
        return 'Referencia: —';
    }

    const base = String(monedaBase || obtenerMonedaBase()).toUpperCase();
    const montos = convertirPrecio(n, base, tasas);
    const otras = monedasVisibles(montos, tasas).filter((moneda) => moneda !== base);

    if (otras.length === 0) {
        return 'Referencia: —';
    }

    const partes = otras.map((moneda) => formatearMoneda(montos[moneda.toLowerCase()], moneda));
    return `Referencia: ${partes.join(' · ')}`;
}

export function textoTotal(precio, monedaBase, tasas) {
    const n = Number(precio);
    if (!Number.isFinite(n) || n <= 0) {
        return '—';
    }

    const base = String(monedaBase || obtenerMonedaBase()).toUpperCase();
    const montos = convertirPrecio(n, base, tasas);
    return monedasVisibles(montos, tasas)
        .map((moneda) => formatearMoneda(montos[moneda.toLowerCase()], moneda))
        .join(' · ');
}

export function desgloseMontos(precio, monedaBase, tasas) {
    const base = String(monedaBase || obtenerMonedaBase()).toUpperCase();
    const montos = convertirPrecio(precio, base, tasas);
    const visibles = monedasVisibles(montos, tasas);
    const principal = visibles.includes(base) ? base : (visibles[0] || base);
    const secundarias = visibles.filter((moneda) => moneda !== principal);

    return {
        montos,
        principal: formatearMoneda(montos[principal.toLowerCase()], principal),
        secundarias: secundarias
            .map((moneda) => formatearMoneda(montos[moneda.toLowerCase()], moneda))
            .join(' · '),
    };
}

/**
 * Devuelve los montos y textos formateados en USD divisas, Bolívares y USD a tasa BCV
 * a partir de un monto base en USD divisas.
 */
export function obtenerEquivalenciasDivisas(montoUsd, tasas) {
    const calc = convertirPrecioDivisas(montoUsd, tasas);
    const { divisas, bs: tasaBcv } = tasasValidas(tasas);
    const tieneBs = divisas > 0;
    const tieneBcv = divisas > 0 && tasaBcv > 0;

    return {
        ...calc,
        usdTxt: `$${formatearDecimal(calc.usd, 2, 4)}`,
        bsTxt: tieneBs ? `${formatearDecimal(calc.bs, 2, 4)} Bs` : '—',
        bcvTxt: tieneBcv ? `$${formatearDecimal(calc.bcv, 2, 4)}` : '—',
        tieneBs,
        tieneBcv,
    };
}

/**
 * Renderiza un bloque compacto con el monto en USD divisas y sus equivalentes en Bs y USD BCV.
 */
export function renderMontosHtml(montoUsd, tasas, { color = '' } = {}) {
    const eq = obtenerEquivalenciasDivisas(montoUsd, tasas);
    const styleAttr = color ? ` style="color:${color};"` : '';
    const rows = [
        `<span class="monto-pill is-usd"><em>USD</em><strong${styleAttr}>${eq.usdTxt}</strong></span>`,
    ];
    if (eq.tieneBs) {
        rows.push(`<span class="monto-pill is-bs"><em>Bs</em><b>${eq.bsTxt.replace(/\s*Bs$/, '')}</b></span>`);
    }
    if (eq.tieneBcv) {
        rows.push(`<span class="monto-pill is-bcv"><em>BCV</em><b>${eq.bcvTxt}</b></span>`);
    }
    return `<div class="monto-stack">${rows.join('')}</div>`;
}

/**
 * Renderiza píldoras en línea con equivalentes en Bs y USD BCV para tarjetas KPI.
 */
export function renderEquivalenciasInline(montoUsd, tasas) {
    const eq = obtenerEquivalenciasDivisas(montoUsd, tasas);
    const pills = [];
    if (eq.tieneBs) pills.push(`<span class="kpi-equiv__pill">Bs: <b>${eq.bsTxt}</b></span>`);
    if (eq.tieneBcv) pills.push(`<span class="kpi-equiv__pill is-bcv">BCV: <b>${eq.bcvTxt}</b></span>`);
    return pills.join('');
}
