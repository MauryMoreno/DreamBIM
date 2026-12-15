// Profile of opening a model in the real web app, with the GPU of the installed Chrome (local; CI has none).
// By default it measures the production build served as the demo is (vite preview of dist/): the dev server
// transforms modules on request and would add its own time to the first frame.
//
//   npm run build:web && npm run sample:web     the build and the sample in dist/ (build empties dist/)
//   npm run perf:browser                        federated Snowdon, 3 runs
//   npm run perf:browser -- --runs 5 --file "/Snowdon Towers Example/02_SHARED/ARCH/PRJ-MMA-ZZ-ZZ-M3-A-0001.ifcx"
//   npm run perf:browser -- --url http://localhost:1420/   against a server already running
//   npm run perf:browser -- --headless
//
// Each run is a fresh browser context (cold cache and storage) that opens `?open=<file>` with perf measurement on.
// It reads the marks the app leaves (src/render/perf.ts perfMark): time to first frame (open-start → first-frame,
// and from navigation) and to full detail (detail-done); the perf spans and long tasks (__ifcxPerf.report()); the JS
// heap of the page via CDP before and after a forced GC; and what the renderer holds on the GPU. The parse
// worker's heap is not in the page's heap. The report goes to perf-reports/ (JSON + Markdown).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from 'playwright-core';
import { preview, type PreviewServer } from 'vite';
import { median } from './check';

const STUDIO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEFAULT_FILE = '/Snowdon Towers Example/02_SHARED/FED/PRJ-MMA-ZZ-ZZ-M3-Z-0002.ifcx';
const TIMEOUT_MS = 10 * 60_000;
/** After the first frame, how long to wait for the progressive detail before giving up on it. */
const DETAIL_TIMEOUT_MS = 5 * 60_000;

const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const runs = Number(option('runs') ?? 3);
const file = option('file') ?? DEFAULT_FILE;
const headless = args.includes('--headless');

interface Run {
  /** ms from open-start to the first frame, and from navigation to it. */
  firstFrameMs: number;
  firstFrameFromNavMs: number;
  /** ms from open-start to the committed detail (null if it never came). */
  detailMs: number | null;
  jsHeapMB: { used: number; total: number; usedAfterGc: number };
  gpu: { geometries: number; textures: number };
  frame: { drawCalls: number; triangles: number; avgFrameMs: number };
  /** A 5 s camera turn without and with ambient occlusion (src/app/perf-orbit.ts). */
  orbit: { off: OrbitResult; on: OrbitResult };
  spans: { name: string; ms: number; count: number }[];
}

interface OrbitResult { gpuMs: number | null; rafMs: number; frames: number }

const ORBIT_S = 5;
const round1 = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10);
/** How much AO adds to the GPU frame while orbiting (the spec's target: at most 25 %). */
const aoCost = (r: Run) => {
  const { off, on } = r.orbit;
  return off.gpuMs && on.gpuMs !== null ? Math.round((on.gpuMs / off.gpuMs - 1) * 1000) / 10 : null;
};

async function profileRun(page: Page, url: string): Promise<Run> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  await page.goto(url, { timeout: TIMEOUT_MS });
  await page.waitForFunction(() => performance.getEntriesByName('ifcx:first-frame').length > 0, null, { timeout: TIMEOUT_MS, polling: 100 });
  const detailCame = await page
    .waitForFunction(() => performance.getEntriesByName('ifcx:detail-done').length > 0, null, { timeout: DETAIL_TIMEOUT_MS, polling: 250 })
    .then(() => true, () => false);
  await page.waitForTimeout(1000); // let the last frames settle
  const marks = await page.evaluate(() => {
    const t = (n: string) => performance.getEntriesByName(`ifcx:${n}`)[0]?.startTime ?? null;
    return { open: t('open-start'), first: t('first-frame'), detail: t('detail-done') };
  });
  const app = await page.evaluate(() => {
    const p = (globalThis as any).__ifcxPerf;
    return { spans: p.report(), gpu: p.memory(), frame: p.frame() };
  });
  const orbit = await page.evaluate(async (seconds) => {
    const p = (globalThis as any).__ifcxPerf;
    return { off: await p.orbit(seconds, false), on: await p.orbit(seconds, true) };
  }, ORBIT_S);
  const metric = async () => Object.fromEntries(((await cdp.send('Performance.getMetrics')).metrics as { name: string; value: number }[]).map((m) => [m.name, m.value]));
  const before = await metric();
  await cdp.send('HeapProfiler.collectGarbage');
  const after = await metric();
  const mb = (v: number) => Math.round((v / 2 ** 20) * 10) / 10;
  const open = marks.open ?? 0;
  return {
    firstFrameMs: Math.round(marks.first! - open),
    firstFrameFromNavMs: Math.round(marks.first!),
    detailMs: detailCame && marks.detail !== null ? Math.round(marks.detail - open) : null,
    jsHeapMB: { used: mb(before.JSHeapUsedSize), total: mb(before.JSHeapTotalSize), usedAfterGc: mb(after.JSHeapUsedSize) },
    gpu: app.gpu,
    frame: app.frame,
    spans: app.spans,
    orbit,
  };
}

function markdown(results: Run[], meta: Record<string, string>): string {
  const med = (f: (r: Run) => number | null) => {
    const xs = results.map(f).filter((v): v is number => v !== null);
    return xs.length ? String(Math.round(median(xs) * 10) / 10) : '—';
  };
  const rows: [string, (r: Run) => number | null][] = [
    ['Time to first frame (ms, from open)', (r) => r.firstFrameMs],
    ['Time to first frame (ms, from navigation)', (r) => r.firstFrameFromNavMs],
    ['Time to full detail (ms, from open)', (r) => r.detailMs],
    ['JS heap used (MB)', (r) => r.jsHeapMB.used],
    ['JS heap used after GC (MB)', (r) => r.jsHeapMB.usedAfterGc],
    ['GPU geometries', (r) => r.gpu.geometries],
    ['GPU textures', (r) => r.gpu.textures],
    ['Draw calls', (r) => r.frame.drawCalls],
    ['Triangles', (r) => r.frame.triangles],
    ['Mean of the last 60 frames, load included (ms)', (r) => Math.round(r.frame.avgFrameMs * 10) / 10],
    ['Orbit GPU frame, AO off (ms)', (r) => round1(r.orbit.off.gpuMs)],
    ['Orbit GPU frame, AO on (ms)', (r) => round1(r.orbit.on.gpuMs)],
    ['AO cost (% of the GPU frame)', (r) => aoCost(r)],
    ['Orbit frame interval, AO off (ms, vsync-capped)', (r) => round1(r.orbit.off.rafMs)],
    ['Orbit frame interval, AO on (ms, vsync-capped)', (r) => round1(r.orbit.on.rafMs)],
  ];
  const spanNames = [...new Set(results.flatMap((r) => r.spans.map((s) => s.name)))];
  const span = (r: Run, n: string) => r.spans.find((s) => s.name === n);
  return [
    `# Browser profile: ${meta.file}`,
    '',
    ...Object.entries(meta).map(([k, v]) => `- ${k}: ${v}`),
    '',
    `| metric | median | ${results.map((_, i) => `run ${i + 1}`).join(' | ')} |`,
    `|---|---:|${results.map(() => '---:').join('|')}|`,
    ...rows.map(([name, f]) => `| ${name} | ${med(f)} | ${results.map((r) => f(r) ?? '—').join(' | ')} |`),
    '',
    '## Perf spans (ms, median; count in the first run)',
    '',
    '| span | ms | count |',
    '|---|---:|---:|',
    ...spanNames.map((n) => `| ${n} | ${med((r) => span(r, n)?.ms ?? null)} | ${span(results[0], n)?.count ?? '—'} |`),
    '',
  ].join('\n');
}

let server: PreviewServer | null = null;
let url = option('url');
if (!url) {
  const dist = join(STUDIO, 'dist');
  const assets = join(dist, 'assets');
  // a build from before the marks never reports a first frame: it would only time out
  const marked = existsSync(assets) && readdirSync(assets).some((f) => f.endsWith('.js') && readFileSync(join(assets, f), 'utf8').includes('ifcx:'));
  if (!existsSync(join(dist, 'index.html')) || !marked) {
    console.error('dist/ has no build with the perf marks: run npm run build:web && npm run sample:web first.');
    process.exit(2);
  }
  if (!existsSync(join(dist, decodeURI(file)))) {
    console.error(`${file} is not in dist/: run npm run sample:web first.`);
    process.exit(2);
  }
  server = await preview({ root: STUDIO, configFile: join(STUDIO, 'vite.config.ts'), mode: 'web', preview: { port: 1431, strictPort: false }, logLevel: 'warn' });
  url = server.resolvedUrls!.local[0];
}
const target = `${url.replace(/\/?$/, '/')}?open=${encodeURIComponent(file)}`;

const browser = await chromium.launch({ channel: 'chrome', headless });
const chrome = browser.version();
const results: Run[] = [];
try {
  for (let i = 0; i < runs; i++) {
    const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    await context.addInitScript(() => localStorage.setItem('ifcx.perf', '1'));
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error('[page error]', e.message));
    const r = await profileRun(page, target);
    results.push(r);
    console.log(`run ${i + 1}/${runs}: first frame ${r.firstFrameMs} ms, detail ${r.detailMs ?? '—'} ms, JS heap ${r.jsHeapMB.used} MB (${r.jsHeapMB.usedAfterGc} after GC)`);
    await context.close();
  }
} finally {
  await browser.close();
  await server?.close();
}

const meta = { file, runs: String(runs), date: new Date().toISOString(), chrome, headless: String(headless), url: target };
const outDir = join(STUDIO, 'perf-reports');
mkdirSync(outDir, { recursive: true });
const stamp = meta.date.replace(/[:.]/g, '-');
writeFileSync(join(outDir, `browser-${stamp}.json`), JSON.stringify({ meta, results }, null, 2));
const md = markdown(results, meta);
writeFileSync(join(outDir, `browser-${stamp}.md`), md);
console.log(`\n${md}\nReport: perf-reports/browser-${stamp}.md`);
