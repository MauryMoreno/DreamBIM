/** Colour conversions shared by the colours and materials layers: IFCX stores `[r, g, b]` in 0–1. */

const hex2 = (c: number) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, '0');

/** `[r, g, b]` in 0–1 → '#rrggbb'. Extra components (alpha) are ignored. */
export const rgbToHex = (rgb: readonly number[]): string => '#' + rgb.slice(0, 3).map(hex2).join('');

/** '#rrggbb' → `[r, g, b]` in 0–1; with `decimals`, each component is rounded (keeps files readable). */
export function hexToRgb(hex: string, decimals?: number): [number, number, number] {
  const f = decimals === undefined ? 0 : 10 ** decimals;
  const n = (i: number) => {
    const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return f ? Math.round(v * f) / f : v;
  };
  return [n(0), n(1), n(2)];
}
