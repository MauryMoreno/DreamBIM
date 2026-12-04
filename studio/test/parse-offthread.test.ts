import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const tauri = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: tauri.invoke }));

import * as THREE from 'three';
import type { IfcxFile } from '../src/ifcx/types';
import { packMeshesLossless, revivePacked, unpackMeshes, meshVertexCount } from '../src/ifcx/packed';
import { resolveStack } from '../src/ifcx/layers';
import { handleParse } from '../src/model/parse.worker';
import { createParserClient, documentParser } from '../src/model/parse-client';
import { InvalidModelError, readIfcx, setDocumentParser } from '../src/model/read-ifcx';
import { openPath } from '../src/model/open';
import { ForeignSession } from '../src/modeling/foreign';
import { buildObject } from '../src/render/geometry';
import type { ComposedNode } from '../src/ifcx/types';

const MESH = 'usd::usdgeom::mesh';
// coordinates a Float32 would round: a lossless pack must keep every digit
const POINTS = [[1234567.123456789, -0.1, 3.3333333333333335], [1, 2, 3], [0.000001, 1e-12, 98765.4321]];
const file = (): IfcxFile => ({
  header: { id: 'doc', ifcxVersion: 'ifcx_alpha', dataVersion: '1.0.0', author: 'a', timestamp: 't' },
  imports: [],
  schemas: {},
  data: [
    { path: 'P', children: { w: 'W' }, attributes: { 'bsi::ifc::class': { code: 'IfcProject' } } },
    { path: 'W', attributes: { [MESH]: { points: POINTS, faceVertexIndices: [0, 1, 2], faceVertexCounts: [3] }, 'x::n': 1 } },
  ],
});
const text = (indent?: number) => JSON.stringify(file(), null, indent);

/** What the main thread receives from the worker: packed, cloned across threads (without own props), revived. */
function crossThreads(f: IfcxFile): IfcxFile {
  packMeshesLossless(f);
  const out = structuredClone(f);
  revivePacked(out);
  return out;
}

describe('lossless packing', () => {
  it('packs points as Float64 and serializes back to exactly the same JSON', () => {
    const f = crossThreads(file());
    const m = f.data[1].attributes![MESH] as Record<string, unknown>;
    expect(m.points).toBeInstanceOf(Float64Array);
    expect(m.faceVertexIndices).toBeInstanceOf(Uint32Array);
    expect(JSON.stringify(f)).toBe(text());
    expect(JSON.stringify(f, null, 2)).toBe(text(2));
    expect(meshVertexCount(m)).toBe(3);
  });

  it('leaves alone what would not survive unchanged: a 4-component point, a negative or fractional index', () => {
    const f = file();
    const m = f.data[1].attributes![MESH] as Record<string, unknown>;
    m.points = [[0, 0, 0, 1], [1, 0, 0, 1], [0, 1, 0, 1]];
    m.faceVertexIndices = [0, -1, 2];
    m.faceVertexCounts = [2.5];
    expect(packMeshesLossless(f)).toEqual([]);
    expect(JSON.stringify(f)).toContain('[0,0,0,1]');
    expect(m.faceVertexIndices).toEqual([0, -1, 2]);
  });

  it('unpackMeshes gives plain arrays again (what structuredClone keeps as they are)', () => {
    const f = crossThreads(file());
    unpackMeshes(f);
    expect(JSON.stringify(structuredClone(f))).toBe(text());
  });

  it('a Float64-packed mesh is drawn like the plain one', () => {
    const f = crossThreads(file());
    const node = { name: 'W', path: '/W', origin: 'W', attributes: f.data[1].attributes, children: [], parent: null } as unknown as ComposedNode;
    const g = (buildObject(node, 'mesh') as THREE.Mesh).geometry;
    expect(g.attributes.position.count).toBe(3);
    expect(g.attributes.position.getX(2)).toBeCloseTo(0.000001);
  });
});

describe('parse worker', () => {
  it('decodes transferred bytes, packs losslessly and reports the indentation', () => {
    const bytes = new TextEncoder().encode(text(4)).buffer as ArrayBuffer;
    const { reply, transfer } = handleParse({ id: 7, bytes, lossless: true });
    if ('error' in reply) throw new Error(reply.error);
    expect(reply.indent).toBe(4);
    expect((reply.file.data[1].attributes![MESH] as { points: unknown }).points).toBeInstanceOf(Float64Array);
    expect(transfer).toHaveLength(3);
  });

  it('documentParser revives what it receives: the parsed file saves as it was read', async () => {
    const parse = documentParser(createParserClient(null));
    const { file: f, indent } = await parse(new TextEncoder().encode(text(2)).buffer as ArrayBuffer);
    expect(indent).toBe(2);
    expect(JSON.stringify(f, null, indent)).toBe(text(2));
  });
});

describe('readIfcx', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => setDocumentParser(null));

  it('without a parser installed it reads the text and parses it here, as always', async () => {
    tauri.invoke.mockResolvedValue(text());
    const { file: f } = await readIfcx('C:/p/a.ifcx');
    expect(tauri.invoke).toHaveBeenCalledWith('read_text_file', { path: 'C:/p/a.ifcx' });
    expect((f.data[1].attributes![MESH] as { points: unknown }).points).toEqual(POINTS);
  });

  it('with the parser installed it reads bytes and hands them to it', async () => {
    tauri.invoke.mockImplementation(async (cmd: string) => (cmd === 'read_ifcx_bytes' ? new TextEncoder().encode(text()).buffer : text()));
    setDocumentParser(documentParser(createParserClient(null)));
    const { file: f } = await readIfcx('C:/p/a.ifcx');
    expect(tauri.invoke).toHaveBeenCalledWith('read_ifcx_bytes', { path: 'C:/p/a.ifcx' });
    expect(tauri.invoke).not.toHaveBeenCalledWith('read_text_file', expect.anything());
    expect((f.data[1].attributes![MESH] as { points: unknown }).points).toBeInstanceOf(Float64Array);
  });

  it('a desktop build without the bytes command falls back to the text', async () => {
    tauri.invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_ifcx_bytes') throw 'unknown command';
      return text();
    });
    setDocumentParser(documentParser(createParserClient(null)));
    const { file: f } = await readIfcx('C:/p/a.ifcx');
    expect(tauri.invoke).toHaveBeenCalledWith('read_text_file', { path: 'C:/p/a.ifcx' });
    expect(f.data).toHaveLength(2);
  });

  it('a file that is not IFCX rejects with InvalidModelError on both paths', async () => {
    tauri.invoke.mockImplementation(async (cmd: string) => (cmd === 'read_ifcx_bytes' ? new TextEncoder().encode('{"data": 3}').buffer : '{"data": 3}'));
    await expect(readIfcx('C:/p/x.ifcx')).rejects.toBeInstanceOf(InvalidModelError);
    setDocumentParser(documentParser(createParserClient(null)));
    await expect(readIfcx('C:/p/x.ifcx')).rejects.toBeInstanceOf(InvalidModelError);
  });

  it('a foreign document opened through the worker saves with its coordinates and indentation intact', async () => {
    let written = '';
    tauri.invoke.mockImplementation(async (cmd: string, args: { contents: string }) => {
      if (cmd === 'read_ifcx_bytes') return new TextEncoder().encode(text(2)).buffer;
      if (cmd === 'write_text_file') written = args.contents;
      return text(2);
    });
    setDocumentParser(documentParser(createParserClient(null)));
    const { session } = await openPath('C:/p/a.ifcx');
    expect(session).toBeInstanceOf(ForeignSession);
    const saved = JSON.parse(await session!.serialize());
    expect(saved.data.find((n: { path: string }) => n.path === 'W').attributes[MESH].points).toEqual(POINTS);
    expect((await session!.serialize()).startsWith('{\n  "header"')).toBe(true);
    expect(written).toBe('');
  });
});

describe('resolveStack', () => {
  it('requests every import of a file at once and still places them in order', async () => {
    const dep = (id: string): IfcxFile => ({ header: { id, ifcxVersion: '', dataVersion: '', author: '', timestamp: '' }, imports: [], schemas: {}, data: [] });
    const started: string[] = [];
    const release = new Map<string, () => void>();
    const fetcher = (uri: string) => {
      started.push(uri);
      return new Promise<IfcxFile>((r) => release.set(uri, () => r(dep(uri))));
    };
    const base: IfcxFile = { ...dep('base'), imports: [{ uri: 'a' }, { uri: 'b' }, { uri: 'c' }] };
    const done = resolveStack([{ id: '1', name: 'base', file: base, enabled: true }], fetcher);
    await Promise.resolve();
    expect(started).toEqual(['a', 'b', 'c']); // all requested before the first one arrives
    for (const u of ['c', 'b', 'a']) release.get(u)!(); // they arrive in reverse order
    const r = await done;
    expect(r.files.map((f) => f.header.id)).toEqual(['a', 'b', 'c', 'base']);
  });
});
