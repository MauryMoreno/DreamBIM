// @vitest-environment node
// The migrated structure budget of the real Snowdon Towers project. Needs the unversioned local folder, so
// vitest.config.ts skips it in CI.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseIfcx } from '../src/ifcx/layers';
import { computeBudget } from '../src/costs/budget';
import { elementCode, readCostSystem } from '../src/costs/system';
import { elementMeasures } from '../src/costs/takeoff';
import { materialNodes } from '../src/materials/nodes';
import { loadFile, quantityRows } from '../../../dreambim-sample/source/00_MANAGEMENT/cantidades_node';

const PROJECT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../dreambim-sample/source');
const STR = join(PROJECT, '02_SHARED', 'STR', 'PRJ-MMA-ZZ-ZZ-M3-S-0001');
/** The total of the budget as the migration script printed it (to the cent). */
const TOTAL = 1_668_126.71;

describe('Snowdon structure budget', () => {
  it('the geometry no longer imports the cost or schedule files', () => {
    const g = parseIfcx(readFileSync(`${STR}.ifcx`, 'utf8'));
    expect(g.imports.map((i) => i.uri).filter((u) => /cost-|cronograma|budget/.test(u))).toEqual([]);
  });

  it('opening the budget prices every item by reference and keeps the total', { timeout: 300_000 }, async () => {
    const m = await loadFile(`${STR}.budget.ifcx`, 'PRJ-MMA-ZZ-ZZ-M3-S-0001.budget.ifcx');
    const r = m.result;
    const sys = readCostSystem(r);
    expect(sys).not.toBeNull();
    const items = sys!.codes.filter((c) => c.medicion);
    expect(items).toHaveLength(19);
    for (const c of items) {
      expect(c.priceFrom, c.code).toBe('reference');
      expect(c.warning, c.code).toBeNull();
    }
    const rows = quantityRows(r);
    const measures = elementMeasures(rows, materialNodes(r, () => false).map((n) => n.def), () => null);
    const els = [...new Map(rows.map((x) => [x.element, { path: x.element, cls: x.cls }])).values()];
    const total = computeBudget(sys!, els, (p) => { const n = r.byPath.get(p); return n ? elementCode(n, sys!) : null; }, measures).total;
    expect(total).toBeCloseTo(TOTAL, 2);
  });
});
