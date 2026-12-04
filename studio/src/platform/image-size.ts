/** The size an image shrinks to so that its longest side is at most `max` (never enlarged, at least 1 px each way). */
export function fitSize(width: number, height: number, max: number): { width: number; height: number } {
  const k = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/** Size of a PNG reading its IHDR header (without decoding it); null if it is not a readable PNG. */
export function pngSize(dataUrl: string): { width: number; height: number } | null {
  const m = /^data:image\/png;base64,(.+)$/.exec(dataUrl);
  if (!m) return null;
  let bytes: string;
  try {
    bytes = atob(m[1].slice(0, 44)); // 33 bytes: la firma, el trozo IHDR y su ancho y alto
  } catch {
    return null;
  }
  if (bytes.length < 24 || bytes.charCodeAt(1) !== 0x50) return null;
  const u32 = (i: number) =>
    ((bytes.charCodeAt(i) << 24) | (bytes.charCodeAt(i + 1) << 16) | (bytes.charCodeAt(i + 2) << 8) | bytes.charCodeAt(i + 3)) >>> 0;
  return { width: u32(16), height: u32(20) };
}

/** Redraws a PNG (data URL) at a smaller size. It needs a real DOM: it is tested by hand in the app. */
export async function scaleDataUrl(
  dataUrl: string,
  w: number,
  h: number,
  max: number,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const { width, height } = fitSize(w, h, max);
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not scale the screenshot');
  ctx.drawImage(img, 0, 0, width, height);
  return { dataUrl: canvas.toDataURL('image/png'), width, height };
}
