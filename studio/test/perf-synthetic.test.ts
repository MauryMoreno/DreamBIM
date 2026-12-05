// @vitest-environment node
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { nodeFetcher } from '../scripts/perf/open-pipeline';
import { writeSyntheticFederation } from '../scripts/perf/synthetic-federation';
import { loadModel } from '../src/model/load';

const dirs: string[] = [];
const fresh = () => {
  const d = mkdtempSync(join(tmpdir(), 'ifcx-synth-'));
  dirs.push(d);
  return d;
};
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** Every file under dir, relative path → text. */
function snapshot(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out.set(relative(dir, p), readFileSync(p, 'utf8'));
    }
  };
  walk(dir);
  return out;
}

describe('synthetic federation', () => {
  const dir = fresh();
  const fed = writeSyntheticFederation(dir, { scale: 0.01, seed: 7 });

  it('is the same bytes for the same scale and seed', () => {
    const again = fresh();
    writeSyntheticFederation(again, { scale: 0.01, seed: 7 });
    expect(snapshot(again)).toEqual(snapshot(dir));
  });

  it('a different seed changes the content', () => {
    const other = fresh();
    writeSyntheticFederation(other, { scale: 0.01, seed: 8 });
    expect(snapshot(other)).not.toEqual(snapshot(dir));
  });

  it('reports the files it wrote and has the Snowdon layout', () => {
    const files = snapshot(dir);
    expect(fed.files).toBe(files.size);
    expect(fed.bytes).toBe([...files.values()].reduce((a, t) => a + Buffer.byteLength(t), 0));
    const names = [...files.keys()].map((k) => k.replaceAll('\\', '/'));
    for (const f of ['02_SHARED/FED/', '02_SHARED/ARCH/', '02_SHARED/STR/', '02_SHARED/MEP/', '06_LIBRARY/MATERIALS/material-catalog.ifcx']) {
      expect(names.some((n) => n.startsWith(f)), f).toBe(true);
    }
    expect(names.filter((n) => n.startsWith('06_LIBRARY/') && !n.includes('MATERIALS')).length).toBeGreaterThan(0);
  });

  it('opens through loadModel without warnings, with library geometry and materials resolved', { timeout: 60_000 }, async () => {
    const m = await loadModel('fed', fed.entry, readFileSync(fed.entry, 'utf8'), nodeFetcher());
    expect(m.result.warnings).toEqual([]);
    const nodes = [...m.result.byPath.values()];
    const meshes = nodes.filter((n) => n.attributes['usd::usdgeom::mesh']);
    expect(meshes.length).toBeGreaterThan(0);
    // mesh nodes inherit their material from the catalog
    expect(meshes.every((n) => n.attributes['bsi::ifc::material'])).toBe(true);
    // the classification overlay lands on elements that have a class
    const classified = nodes.filter((n) => n.attributes['omniclass::Table21']);
    expect(classified.length).toBeGreaterThan(0);
    expect(classified.every((n) => n.attributes['bsi::ifc::class'])).toBe(true);
    // some element carries the geometry of a library type (a child mesh with LODs)
    expect(nodes.some((n) => n.attributes['studio::lod'])).toBe(true);
  });

  it('a larger scale writes more', () => {
    const big = writeSyntheticFederation(fresh(), { scale: 0.03, seed: 7 });
    expect(big.files).toBeGreaterThan(fed.files);
    expect(big.bytes).toBeGreaterThan(2 * fed.bytes);
  });
});
