// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { checkBudget, median, updatedBudget, type Budget, type Measured } from '../scripts/perf/check';

const budget: Budget = {
  scale: 0.25,
  seed: 1,
  runs: 3,
  tolerance: { heap: 0.15, time: 2, timeFloor: 0.5 },
  counts: { files: 10, nodes: 100 },
  heapMB: { afterCompose: 100 },
  units: { parse: 10, bounds: 0.1 },
};

const measured = (over: Partial<Measured> = {}): Measured => ({
  calibrationMs: 50,
  counts: { files: 10, nodes: 100 },
  heapMB: { afterCompose: 100 },
  units: { parse: 10, bounds: 0.1 },
  ms: { parse: 500, bounds: 5 },
  ...over,
});

const failing = (m: Measured) => checkBudget(m, budget).filter((r) => !r.ok).map((r) => r.metric);

describe('checkBudget', () => {
  it('passes the baseline itself', () => {
    expect(failing(measured())).toEqual([]);
  });

  it('counts must match exactly, in both directions', () => {
    expect(failing(measured({ counts: { files: 10, nodes: 101 } }))).toEqual(['counts.nodes']);
    expect(failing(measured({ counts: { files: 9, nodes: 100 } }))).toEqual(['counts.files']);
  });

  it('a count the run did not report fails', () => {
    expect(failing(measured({ counts: { files: 10 } }))).toEqual(['counts.nodes']);
  });

  it('heap may grow up to the tolerance', () => {
    expect(failing(measured({ heapMB: { afterCompose: 115 } }))).toEqual([]);
    expect(failing(measured({ heapMB: { afterCompose: 116 } }))).toEqual(['heapMB.afterCompose']);
  });

  it('time may grow by the factor', () => {
    expect(failing(measured({ units: { parse: 20, bounds: 0.1 } }))).toEqual([]);
    expect(failing(measured({ units: { parse: 20.1, bounds: 0.1 } }))).toEqual(['units.parse']);
  });

  it('a tiny stage gets the absolute floor instead of the factor', () => {
    // 0.1 × 2 = 0.2, but the floor allows 0.1 + 0.5 = 0.6
    expect(failing(measured({ units: { parse: 10, bounds: 0.6 } }))).toEqual([]);
    expect(failing(measured({ units: { parse: 10, bounds: 0.61 } }))).toEqual(['units.bounds']);
  });

  it('each row says what was measured and its limit', () => {
    const row = checkBudget(measured({ heapMB: { afterCompose: 120 } }), budget).find((r) => r.metric === 'heapMB.afterCompose');
    expect(row).toMatchObject({ measured: 120, limit: 115, ok: false });
  });
});

describe('updatedBudget', () => {
  it('takes the measured values and keeps scale, seed, runs and tolerances', () => {
    const m = measured({ counts: { files: 11, nodes: 120 }, heapMB: { afterCompose: 130.44 }, units: { parse: 12.345, bounds: 0.2 } });
    expect(updatedBudget(m, budget)).toEqual({
      ...budget,
      counts: { files: 11, nodes: 120 },
      heapMB: { afterCompose: 130.4 },
      units: { parse: 12.35, bounds: 0.2 },
    });
  });
});

describe('median', () => {
  it('of an odd and an even list', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});
