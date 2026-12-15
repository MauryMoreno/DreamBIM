// @vitest-environment node
// Size budget of the web build. It runs against dist/ (npm run build:web) and is skipped when dist/ is missing.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ASSETS = join(__dirname, '..', 'dist', 'assets');
// 850 until the ambient occlusion controller (render/viewer/ao.ts, ~3 kB) arrived with the entry already at 849.7 kB
const BUDGET_KB = 860;

describe.skipIf(!existsSync(ASSETS))('bundle budget', () => {
  const chunks = existsSync(ASSETS) ? readdirSync(ASSETS).filter((f) => f.endsWith('.js') && !f.includes('.worker')) : [];

  it('no JavaScript chunk is bigger than the budget', () => {
    const big = chunks.map((f) => [f, Math.round(statSync(join(ASSETS, f)).size / 1000)] as const).filter(([, kb]) => kb > BUDGET_KB);
    expect(big.map(([f, kb]) => `${f}: ${kb} kB (budget ${BUDGET_KB} kB)`)).toEqual([]);
  });

  it('the 3D engine libraries have their own chunk', () => {
    expect(chunks.some((f) => f.startsWith('three-'))).toBe(true);
  });

  it('N8AO and postprocessing are loaded on demand, not in the entry chunk', () => {
    expect(chunks.some((f) => f.startsWith('ao-pipeline-'))).toBe(true);
    // several chunks are named index-*: the entry is one of them, none may carry N8AO
    const entries = chunks.filter((f) => f.startsWith('index-'));
    expect(entries.length).toBeGreaterThan(0);
    for (const f of entries) expect(readFileSync(join(ASSETS, f), 'utf8'), f).not.toContain('N8AOPass');
  });

  it('PDF and OCR code are loaded on demand, not in the entry chunk', () => {
    expect(chunks.some((f) => f.startsWith('pdf-'))).toBe(true);
    expect(chunks.some((f) => f.startsWith('ocr-'))).toBe(true);
  });
});
