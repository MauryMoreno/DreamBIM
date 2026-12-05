// The performance budget: what a run measured against the stored baseline (scripts/perf/budget.json).

/** What one profile of the open gives, already reduced over the runs (medians). */
export interface Measured {
  /** ms of the in-process calibration workload: the unit the stage times are divided by. */
  calibrationMs: number;
  counts: Record<string, number>;
  heapMB: Record<string, number>;
  /** Stage time ÷ calibrationMs: comparable between a laptop and a slower CI runner. */
  units: Record<string, number>;
  /** Stage times in ms, only to read the report. */
  ms: Record<string, number>;
}

export interface Budget {
  /** Scale of the synthetic federation (1 ≈ Snowdon) and the seed it is generated with. */
  scale: number;
  seed: number;
  /** Runs whose median is compared. */
  runs: number;
  tolerance: {
    /** Heap may grow by this fraction (0.15 = 15 %). */
    heap: number;
    /** A stage may take this many times its baseline... */
    time: number;
    /** ...or the baseline plus this many units, whichever is larger (tiny stages are all noise). */
    timeFloor: number;
  };
  counts: Record<string, number>;
  heapMB: Record<string, number>;
  units: Record<string, number>;
}

export interface BudgetRow {
  metric: string;
  baseline: number;
  measured: number;
  limit: number;
  ok: boolean;
}

/** One row per metric of the budget; a metric the run did not report fails (as NaN). */
export function checkBudget(m: Measured, b: Budget): BudgetRow[] {
  const rows: BudgetRow[] = [];
  const row = (metric: string, baseline: number, measured: number | undefined, limit: number, ok: (v: number) => boolean) => {
    const v = measured ?? NaN;
    rows.push({ metric, baseline, measured: v, limit, ok: !Number.isNaN(v) && ok(v) });
  };
  for (const [k, base] of Object.entries(b.counts)) row(`counts.${k}`, base, m.counts[k], base, (v) => v === base);
  for (const [k, base] of Object.entries(b.heapMB)) {
    const limit = round(base * (1 + b.tolerance.heap), 1);
    row(`heapMB.${k}`, base, m.heapMB[k], limit, (v) => v <= limit);
  }
  for (const [k, base] of Object.entries(b.units)) {
    const limit = round(Math.max(base * b.tolerance.time, base + b.tolerance.timeFloor), 2);
    row(`units.${k}`, base, m.units[k], limit, (v) => v <= limit);
  }
  return rows;
}

/** The budget with this run as its new baseline (scale, seed, runs and tolerances stay). */
export function updatedBudget(m: Measured, b: Budget): Budget {
  const map = (o: Record<string, number>, digits: number) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round(v, digits)]));
  return { ...b, counts: { ...m.counts }, heapMB: map(m.heapMB, 1), units: map(m.units, 2) };
}

export function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function round(v: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}
