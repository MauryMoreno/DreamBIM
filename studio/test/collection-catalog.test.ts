import { describe, expect, it, vi } from 'vitest';
import type { IfcxFile } from '../src/ifcx/types';
import type { LibraryEntry } from '../src/library/librarypanel';
import { createCatalog } from '../src/collection/catalog';
import { cardKey, memoryStore } from '../src/collection/store';
import type { CardRecord } from '../src/collection/store';
import type { IndexerDeps } from '../src/collection/indexer';
import type { ScanResult } from '../src/collection/scan';

const file = (path: string, mtime = 1): LibraryEntry => ({ name: path.split('/').at(-1)!, path, isDir: false, mtime });
const dir = (path: string): LibraryEntry => ({ name: path.split('/').at(-1)!, path, isDir: true, mtime: 1 });

const DISK: Record<string, LibraryEntry[]> = {
  '/lib': [dir('/lib/MEP'), file('/lib/a.ifcx')],
  '/lib/MEP': [file('/lib/MEP/m.ifcx'), file('/lib/MEP/n.ifcx')],
  '/other': [file('/other/z.ifcx')],
};

const ifcx = {} as IfcxFile;

const info = (path: string, over: Partial<CardRecord['info']> = {}): NonNullable<CardRecord['info']> => ({
  path,
  name: path.split('/').at(-1)!.replace('.ifcx', ''),
  ifcClass: 'IfcPipeFitting',
  reference: null,
  description: null,
  discipline: '',
  typeFolder: path.split('/').slice(2, -1).join('/'),
  dims: {},
  extra: [],
  meshes: 1,
  materials: 1,
  lods: [{ level: 0, triangles: 1, error: 0 }],
  ...over,
});

function setup(opts: { scan?: (dir: string) => Promise<ScanResult> } = {}) {
  const store = memoryStore();
  let handlers!: Pick<IndexerDeps, 'onCard' | 'onProgress'>;
  const indexer = { run: vi.fn(), cancel: vi.fn(), load: vi.fn(async (_path: string) => ifcx) };
  const list = vi.fn(async (d: string) => {
    const l = DISK[d];
    if (!l) throw new Error(`Could not read ${d}`);
    return l;
  });
  const renderThumb = vi.fn((_file: IfcxFile): string | null => 'data:t');
  const catalog = createCatalog({
    store,
    createIndexer: (h) => {
      handlers = h;
      return indexer;
    },
    renderThumb,
    list,
    ...(opts.scan ? { scan: opts.scan } : {}),
  });
  return { catalog, store, indexer, list, renderThumb, handlers: () => handlers };
}

const ALL = ['/lib/MEP/m.ifcx', '/lib/MEP/n.ifcx', '/lib/a.ifcx'];

describe('createCatalog: scan and index', () => {
  it('setRoot scans, delivers files and runs the indexer', async () => {
    const s = setup();
    const onFiles = vi.fn();
    s.catalog.subscribe({ onFiles });
    await s.catalog.setRoot('/lib');
    expect(s.catalog.files().map((f) => f.path)).toEqual(ALL);
    expect(s.indexer.run).toHaveBeenCalledWith(s.catalog.files(), '/lib');
    expect(onFiles).toHaveBeenCalled();
    expect(s.catalog.root).toBe('/lib');
    expect(s.catalog.scanError()).toBeNull();
  });

  it('setRoot with the same root does nothing; force rescans', async () => {
    const s = setup();
    await s.catalog.setRoot('/lib');
    expect(s.list).toHaveBeenCalledTimes(2); // /lib and /lib/MEP
    await s.catalog.setRoot('/lib');
    expect(s.list).toHaveBeenCalledTimes(2);
    await s.catalog.setRoot('/lib', true);
    expect(s.list).toHaveBeenCalledTimes(4);
  });

  it('onCard from the indexer reaches record() and every subscriber; unsubscribe stops it', async () => {
    const s = setup();
    await s.catalog.setRoot('/lib');
    const a = vi.fn();
    const b = vi.fn();
    const off = s.catalog.subscribe({ onCard: a });
    s.catalog.subscribe({ onCard: b });
    const rec = { info: info(ALL[0]) };
    s.handlers().onCard(ALL[0], rec);
    expect(s.catalog.record(ALL[0])).toEqual(rec);
    expect(a).toHaveBeenCalledWith(ALL[0], rec);
    expect(b).toHaveBeenCalledWith(ALL[0], rec);
    off();
    s.handlers().onCard(ALL[1], { info: info(ALL[1]) });
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
  });

  it('onProgress tracks completion', async () => {
    const s = setup();
    await s.catalog.setRoot('/lib');
    s.handlers().onProgress(1, 3);
    expect(s.catalog.complete()).toBe(false);
    s.handlers().onProgress(3, 3);
    expect(s.catalog.complete()).toBe(true);
  });

  it('a scan error is reported and nothing is indexed', async () => {
    const s = setup();
    await s.catalog.setRoot('/nope');
    expect(s.catalog.scanError()).toBe('Could not read /nope');
    expect(s.catalog.files()).toEqual([]);
    expect(s.indexer.run).not.toHaveBeenCalled();
  });

  it('uses scan when given', async () => {
    const files = [file('/lib/a.ifcx')];
    const scan = vi.fn(async (): Promise<ScanResult> => ({ files, errors: [] }));
    const s = setup({ scan });
    await s.catalog.setRoot('/lib');
    expect(scan).toHaveBeenCalledWith('/lib');
    expect(s.list).not.toHaveBeenCalled();
    expect(s.indexer.run.mock.calls.at(-1)![0]).toEqual(files);
  });
});

describe('createCatalog: thumbnails', () => {
  it('thumb returns the cached thumb without rendering', async () => {
    const s = setup();
    await s.store.put(cardKey(file(ALL[0])), { thumb: 'data:x' });
    await s.catalog.setRoot('/lib');
    expect(await s.catalog.thumb(ALL[0])).toBe('data:x');
    expect(s.renderThumb).not.toHaveBeenCalled();
    expect(s.indexer.load).not.toHaveBeenCalled();
  });

  it('thumb renders, stores and returns; renders one at a time', async () => {
    const s = setup();
    await s.catalog.setRoot('/lib');
    let active = 0;
    let most = 0;
    s.indexer.load.mockImplementation(async (_path: string) => {
      active++;
      most = Math.max(most, active);
      await Promise.resolve();
      active--;
      return ifcx;
    });
    const urls = await Promise.all([s.catalog.thumb(ALL[0]), s.catalog.thumb(ALL[1])]);
    expect(urls).toEqual(['data:t', 'data:t']);
    expect(most).toBe(1);
    expect((await s.store.get(cardKey(file(ALL[0]))))!.thumb).toBe('data:t');
    expect((await s.store.get(cardKey(file(ALL[1]))))!.thumb).toBe('data:t');
  });

  it('thumb resolves null for a file with no mesh', async () => {
    const s = setup();
    await s.catalog.setRoot('/lib');
    s.handlers().onCard(ALL[0], { info: info(ALL[0], { meshes: 0 }) });
    expect(await s.catalog.thumb(ALL[0])).toBeNull();
    expect(s.indexer.load).not.toHaveBeenCalled();
  });

  it('thumb resolves null after a root change and does not store', async () => {
    const s = setup();
    await s.catalog.setRoot('/lib');
    const pending = s.catalog.thumb(ALL[0]);
    await s.catalog.setRoot('/other');
    expect(await pending).toBeNull();
    expect((await s.store.get(cardKey(file(ALL[0]))))?.thumb).toBeUndefined();
  });

  it('wanted() false skips the render', async () => {
    const s = setup();
    await s.catalog.setRoot('/lib');
    expect(await s.catalog.thumb(ALL[0], () => false)).toBeNull();
    expect(s.indexer.load).not.toHaveBeenCalled();
  });

  it('a failed cache read does not break later thumbnails', async () => {
    const s = setup();
    await s.catalog.setRoot('/lib');
    const get = s.store.get.bind(s.store);
    s.store.get = vi.fn().mockRejectedValueOnce(new Error('quota')).mockImplementation(get);
    expect(await s.catalog.thumb(ALL[0])).toBe('data:t');
    expect(await s.catalog.thumb(ALL[1])).toBe('data:t');
  });

  it('load goes to the indexer', async () => {
    const s = setup();
    expect(await s.catalog.load(ALL[0])).toBe(ifcx);
    expect(s.indexer.load).toHaveBeenCalledWith(ALL[0]);
  });
});

describe('createCatalog: folder helpers', () => {
  it('peers lists the files of the same folder', async () => {
    const s = setup();
    await s.catalog.setRoot('/lib');
    expect(s.catalog.peers(ALL[0]).map((f) => f.path)).toEqual([ALL[0], ALL[1]]);
  });

  it('statMax ignores files without meshes', async () => {
    const s = setup();
    await s.catalog.setRoot('/lib');
    s.handlers().onCard(ALL[0], { info: info(ALL[0], { dims: { width: 2, depth: 3 } }) });
    s.handlers().onCard(ALL[1], { info: info(ALL[1], { meshes: 0, dims: { width: 99, height: 99 } }) });
    s.handlers().onCard(ALL[2], { info: info(ALL[2], { dims: { width: 1, height: 4 } }) });
    expect(s.catalog.statMax()).toEqual({ width: 2, depth: 3, height: 4 });
  });
});
