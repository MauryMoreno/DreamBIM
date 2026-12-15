// Performance budget of opening a federated model, for CI (`npm run perf:budget`).
//
// Generates the synthetic federation at the budget's scale (Snowdon's shape, see synthetic-federation.ts),
// opens it as the app does (open-pipeline.ts) `runs` times and compares the medians with scripts/perf/budget.json:
// counts exact, heap within its tolerance, stage times in calibration units (ms ÷ ms of a fixed JSON.parse
// workload run in the same process, so a baseline taken on a laptop holds on a slower CI runner).
//
//   npm run perf:budget                     check (exit 1 naming every metric over budget)
//   npm run perf:budget -- --update         take this run as the new baseline (an intended change)
//   npm run perf:budget -- --runs 5         more runs
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkBudget, median, updatedBudget, type Budget, type BudgetRow, type Measured } from './check';
import { profileOpen, type OpenProfile } from './open-pipeline';
import { writeSyntheticFederation } from './synthetic-federation';

const BUDGET_FILE = join(dirname(fileURLToPath(import.meta.url)), 'budget.json');
const STAGES = ['read', 'parse', 'compose', 'build', 'bounds', 'batches', 'total'] as const;

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

if (!globalThis.gc) {
  console.error('perf:budget needs `node --expose-gc` (use npm run perf:budget): without it the heap includes garbage.');
  process.exit(2);
}

const budget = JSON.parse(readFileSync(BUDGET_FILE, 'utf8')) as Budget;
const runs = Number(option('runs') ?? budget.runs);

/** ms of a fixed workload: JSON.parse of ~6 MB of coordinates, the median of 5. */
function calibrate(): number {
  let a = 12345;
  const rnd = () => ((a = (Math.imul(a, 1103515245) + 12345) >>> 0) / 4294967296);
  const text = JSON.stringify(Array.from({ length: 200_000 }, () => [rnd() * 100, rnd() * 100, rnd() * 10]));
  const times: number[] = [];
  for (let i = 0; i < 5; i++) {
    const t = performance.now();
    JSON.parse(text);
    times.push(performance.now() - t);
  }
  return median(times);
}

const dir = mkdtempSync(join(tmpdir(), 'ifcx-perf-'));
try {
  const fed = writeSyntheticFederation(dir, { scale: budget.scale, seed: budget.seed });
  console.log(`synthetic federation: scale ${budget.scale}, ${fed.files} files, ${(fed.bytes / 2 ** 20).toFixed(1)} MB`);

  const profiles: OpenProfile[] = [];
  const calibrations: number[] = [];
  for (let i = 0; i < runs; i++) {
    calibrations.push(calibrate());
    profiles.push(await profileOpen(fed.entry));
    console.log(`run ${i + 1}/${runs}: ${Math.round(profiles[i].ms.total)} ms`);
  }

  const calibrationMs = median(calibrations);
  const ms = Object.fromEntries(STAGES.map((s) => [s, median(profiles.map((p) => p.ms[s]))]));
  const measured: Measured = {
    calibrationMs,
    counts: { ...profiles[0].counts },
    heapMB: { composed: median(profiles.map((p) => p.heapMB.composed)), built: median(profiles.map((p) => p.heapMB.built)) },
    units: Object.fromEntries(Object.entries(ms).map(([k, v]) => [k, v / calibrationMs])),
    ms,
  };
  // the open is deterministic: counts that change between runs are a bug, not noise
  const unstable = profiles.filter((p) => JSON.stringify(p.counts) !== JSON.stringify(profiles[0].counts));
  if (unstable.length) throw new Error(`the counts changed between runs: ${JSON.stringify(profiles.map((p) => p.counts))}`);

  if (flag('update')) {
    writeFileSync(BUDGET_FILE, `${JSON.stringify(updatedBudget(measured, budget), null, 2)}\n`);
    console.log(`baseline written to ${BUDGET_FILE}`);
    report(checkBudget(measured, updatedBudget(measured, budget)), measured);
  } else {
    const rows = checkBudget(measured, budget);
    report(rows, measured);
    const over = rows.filter((r) => !r.ok);
    if (over.length) {
      console.error(`\n${over.length} metric(s) over budget:`);
      for (const r of over) console.error(`  ${r.metric}: ${fmt(r.measured)} > ${fmt(r.limit)} (baseline ${fmt(r.baseline)})`);
      console.error('If the change is intended, run `npm run perf:budget -- --update` and commit scripts/perf/budget.json.');
      process.exitCode = 1;
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

function fmt(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

/** Console table, and a Markdown table in the job summary when running in GitHub Actions. */
function report(rows: BudgetRow[], m: Measured): void {
  const msOf = (metric: string) => (metric.startsWith('units.') ? Math.round(m.ms[metric.slice(6)]) : null);
  console.table(rows.map((r) => ({ metric: r.metric, baseline: r.baseline, measured: fmt(r.measured), limit: r.limit, ms: msOf(r.metric) ?? '', ok: r.ok ? '✓' : '✗' })));
  console.log(`calibration: ${m.calibrationMs.toFixed(1)} ms per unit`);
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (!summary) return;
  const lines = [
    '### Performance budget: federated open (synthetic, scale ' + budget.scale + ')',
    '',
    '| metric | baseline | measured | limit | ms | |',
    '|---|---:|---:|---:|---:|---|',
    ...rows.map((r) => `| ${r.metric} | ${r.baseline} | ${fmt(r.measured)} | ${r.limit} | ${msOf(r.metric) ?? ''} | ${r.ok ? '✅' : '❌'} |`),
    '',
    `Calibration: ${m.calibrationMs.toFixed(1)} ms per unit. Time is compared in units; heap in MB; counts exactly.`,
    '',
  ];
  appendFileSync(summary, lines.join('\n'));
}
