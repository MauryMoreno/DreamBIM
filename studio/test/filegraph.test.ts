import { describe, expect, it } from 'vitest';
import type { IfcxFile } from '../src/ifcx/types';
import { locateImport } from '../src/model/schemas';
import { buildFileGraph, type GraphReader } from '../src/composer/filegraph';

let n = 0;
const file = (imports: string[], payloadUris: string[] = []): IfcxFile => ({
  header: { id: `h${++n}`, ifcxVersion: '', dataVersion: '', author: '', timestamp: '' },
  imports: imports.map((uri) => ({ uri })),
  schemas: {},
  data: [{ path: '/r', payloads: Object.fromEntries(payloadUris.map((uri, i) => [`p${i}`, { uri }])) }],
});

interface Spy {
  reads: string[];
  existsCalls: string[];
  maxInflight: number;
}

/** Reader over an in-memory map; absent locations reject with `not found`. */
function reader(map: Map<string, IfcxFile>, here = new Set<string>(), opts: { concurrency?: number; deferred?: boolean } = {}) {
  const spy: Spy = { reads: [], existsCalls: [], maxInflight: 0 };
  let inflight = 0;
  const waiting: ((f: IfcxFile) => void)[] = [];
  const r: GraphReader = {
    locate: locateImport,
    concurrency: opts.concurrency,
    async read(location) {
      spy.reads.push(location);
      inflight++;
      spy.maxInflight = Math.max(spy.maxInflight, inflight);
      const finish = () => {
        inflight--;
        return map.get(location) ?? (() => { throw new Error('not found'); })();
      };
      if (opts.deferred) return new Promise<IfcxFile>((res) => waiting.push(() => { finish(); res(map.get(location)!); }));
      return finish();
    },
    async exists(location) {
      spy.existsCalls.push(location);
      return here.has(location);
    },
  };
  return { r, spy, settle: () => waiting.splice(0).forEach((f) => f(file([]))) };
}

const rootFile = (imports: string[], payloads: string[] = []) => ({ path: 'C:/p/F/fed.ifcx', name: 'fed.ifcx', file: file(imports, payloads) });

describe('buildFileGraph', () => {
  it('imports recursively, each file once', async () => {
    const map = new Map<string, IfcxFile>([
      ['C:/p/A/a.ifcx', file(['../F/base.ifcx'])],
      ['C:/p/F/base.ifcx', file([])],
    ]);
    const { r } = reader(map);
    const g = await buildFileGraph(rootFile(['../A/a.ifcx', 'base.ifcx']), r);
    expect(g.root).toBe('C:/p/F/fed.ifcx');
    expect(g.nodes.map((x) => x.key).sort()).toEqual(['C:/p/A/a.ifcx', 'C:/p/F/base.ifcx', 'C:/p/F/fed.ifcx']);
    expect(g.edges).toEqual([
      { from: 'C:/p/F/fed.ifcx', to: 'C:/p/A/a.ifcx', kind: 'import' },
      { from: 'C:/p/F/fed.ifcx', to: 'C:/p/F/base.ifcx', kind: 'import' },
      { from: 'C:/p/A/a.ifcx', to: 'C:/p/F/base.ifcx', kind: 'import' },
    ]);
    expect(g.nodes.find((x) => x.key === 'C:/p/F/base.ifcx')!.depth).toBe(1);
    expect(g.nodes.find((x) => x.key === 'C:/p/A/a.ifcx')!.label).toBe('../A/a.ifcx');
    expect(g.nodes.find((x) => x.key === 'C:/p/A/a.ifcx')!.name).toBe('a.ifcx');
  });

  it('remote imports collapse into one Schemas node', async () => {
    const map = new Map<string, IfcxFile>([['C:/p/A/a.ifcx', file(['https://ifcx.dev/x/usd@v1.ifcx'])]]);
    const { r, spy } = reader(map);
    const g = await buildFileGraph(rootFile(['../A/a.ifcx', 'https://ifcx.dev/s/ifc.ifcx', 'https://ifcx.dev/s/prop.ifcx']), r);
    const schemas = g.nodes.filter((x) => x.key === 'schemas');
    expect(schemas).toHaveLength(1);
    expect(schemas[0]).toMatchObject({ label: 'Schemas', group: 'schemas' });
    expect(spy.reads.filter((p) => /^https?:/.test(p))).toEqual([]);
    expect(g.edges.filter((e) => e.to === 'schemas')).toHaveLength(2); // root and a.ifcx, one edge each
  });

  it('payloads are edges of kind payload', async () => {
    const map = new Map<string, IfcxFile>([['C:/p/F/r_assets/door.ifcx', file([])]]);
    const { r } = reader(map);
    const g = await buildFileGraph(rootFile([], ['./r_assets/door.ifcx']), r);
    const door = g.nodes.find((x) => x.key === 'C:/p/F/r_assets/door.ifcx')!;
    expect(door).toMatchObject({ name: 'door.ifcx', label: './r_assets/door.ifcx', depth: 1 });
    expect(g.edges).toContainEqual({ from: 'C:/p/F/fed.ifcx', to: 'C:/p/F/r_assets/door.ifcx', kind: 'payload' });
  });

  it('sidecars found by name', async () => {
    const map = new Map<string, IfcxFile>([
      ['C:/p/F/fed.colors.ifcx', file([])],
      ['C:/p/library/architecture/Bed/Bed.ifcx', file([])],
    ]);
    const { r, spy } = reader(map, new Set(['C:/p/F/fed.colors.ifcx', 'C:/p/F/fed.schedule.ifcx']));
    const g = await buildFileGraph(rootFile(['./fed.colors.ifcx', '../library/architecture/Bed/Bed.ifcx']), r);
    expect(g.nodes.filter((x) => x.key === 'C:/p/F/fed.colors.ifcx')).toHaveLength(1);
    expect(g.edges).toContainEqual({ from: 'C:/p/F/fed.ifcx', to: 'C:/p/F/fed.colors.ifcx', kind: 'import' });
    expect(g.edges.filter((e) => e.to === 'C:/p/F/fed.colors.ifcx')).toHaveLength(1); // not added twice
    expect(g.edges).toContainEqual({ from: 'C:/p/F/fed.ifcx', to: 'C:/p/F/fed.schedule.ifcx', kind: 'sidecar' });
    expect(spy.existsCalls.some((p) => /\/library\//.test(p))).toBe(false);
  });

  it('a cycle terminates', async () => {
    const map = new Map<string, IfcxFile>([
      ['C:/p/a.ifcx', file(['./b.ifcx'])],
      ['C:/p/b.ifcx', file(['./a.ifcx'])],
    ]);
    const { r } = reader(map);
    const g = await buildFileGraph({ path: 'C:/p/a.ifcx', name: 'a.ifcx', file: file(['./b.ifcx']) }, r);
    expect(g.nodes).toHaveLength(2);
    expect(g.edges).toHaveLength(2);
  });

  it('an unreadable file is a missing node', async () => {
    const map = new Map<string, IfcxFile>([['C:/p/F/c.ifcx', file([])]]);
    const { r } = reader(map);
    const g = await buildFileGraph(rootFile(['./b.ifcx', './c.ifcx']), r);
    const b = g.nodes.find((x) => x.key === 'C:/p/F/b.ifcx')!;
    expect(b.missing).toBe('not found');
    expect(g.nodes.some((x) => x.key === 'C:/p/F/c.ifcx')).toBe(true);
    expect(g.nodes.find((x) => x.key === 'C:/p/F/fed.ifcx')!.missing).toBeUndefined();
  });

  it('unsaved root', async () => {
    const map = new Map<string, IfcxFile>([['./x.ifcx', file([])]]);
    const { r, spy } = reader(map);
    const g = await buildFileGraph({ path: null, name: 'Untitled.ifcx', file: file(['./x.ifcx']) }, r);
    expect(g.root).toBe('Untitled.ifcx');
    expect(g.nodes).toHaveLength(2);
    const x = g.nodes.find((n2) => n2.key === './x.ifcx')!;
    expect(x.label).toBe('./x.ifcx');
    expect(x.missing).toBeTruthy();
    expect(spy.reads).toEqual([]); // relative imports are not resolved, so nothing is read
  });

  it('reads at most concurrency files at once', async () => {
    const map = new Map<string, IfcxFile>(Array.from({ length: 20 }, (_, i) => [`C:/p/F/f${i}.ifcx`, file([])]));
    const { r, spy, settle } = reader(map, new Set(), { concurrency: 3, deferred: true });
    const done = buildFileGraph(rootFile(Array.from({ length: 20 }, (_, i) => `./f${i}.ifcx`)), r);
    await new Promise((res) => setTimeout(res, 0));
    expect(spy.maxInflight).toBe(3);
    for (let round = 0; round < 10; round++) {
      settle();
      await new Promise((res) => setTimeout(res, 0));
    }
    const g = await done;
    expect(g.nodes).toHaveLength(21);
    expect(spy.maxInflight).toBe(3);
  });
});
