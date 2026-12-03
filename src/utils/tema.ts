/** Paleta de marca. Cambia solo estos tres valores para un cliente nuevo. */
export const COLORES = {
    primario: '#5a0000',
    secundario: '#4b5563',
    acento: '#000000',
} as const;

type Rgb = { r: number; g: number; b: number };

function hexToRgb(hex: string): Rgb {
    const clean = String(hex || '').replace('#', '').trim();
    const expanded = clean.length === 3
        ? clean.split('').map((char) => char + char).join('')
        : clean;
    const full = expanded.length >= 6 ? expanded.slice(0, 6) : expanded;
    const value = Number.parseInt(full, 16);

    if (!Number.isFinite(value)) {
        return { r: 15, g: 5, b: 41 };
    }

    return {
        r: (value >> 16) & 255,
        g: (value >> 8) & 255,
        b: value & 255,
    };
}

function rgbString(hex: string) {
    const { r, g, b } = hexToRgb(hex);
    return `${r}, ${g}, ${b}`;
}

function mixRgb(from: Rgb, to: Rgb, amount: number): Rgb {
    return {
        r: Math.round(from.r + (to.r - from.r) * amount),
        g: Math.round(from.g + (to.g - from.g) * amount),
        b: Math.round(from.b + (to.b - from.b) * amount),
    };
}

function rgbaFrom(rgb: Rgb, alpha: number) {
    return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

export function getColores() {
    return { ...COLORES };
}

export function estiloTemaInline() {
    const { primario, secundario, acento } = COLORES;

    return [
        `--primary-color: ${primario}`,
        `--primary-rgb: ${rgbString(primario)}`,
        `--secondary-color: ${secundario}`,
        `--secondary-rgb: ${rgbString(secundario)}`,
        `--accent-brand: ${acento}`,
        `--accent-rgb: ${rgbString(acento)}`,
    ].join('; ');
}

export function colorRgba(hex: string, alpha: number) {
    return `rgba(${rgbString(hex)}, ${alpha})`;
}

export function paletaGraficos() {
    return [
        'rgba(139, 0, 35, 0.95)',   // Vinotinto vivo
        'rgba(249, 115, 22, 0.95)', // Naranja vivo
        'rgba(234, 179, 8, 0.95)',  // Dorado vivo
        'rgba(16, 185, 129, 0.95)', // Esmeralda vivo
        'rgba(20, 184, 166, 0.95)', // Turquesa vivo
        'rgba(168, 85, 247, 0.95)', // Violeta vivo
        'rgba(236, 72, 153, 0.95)', // Fucsia vivo
        'rgba(220, 38, 38, 0.95)',  // Rojo carmesí vivo
    ];
}
