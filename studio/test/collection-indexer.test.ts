import { describe, expect, it, vi } from 'vitest';
import type { IfcxFile } from '../src/ifcx/types';
import type { LibraryEntry } from '../src/library/librarypanel';
import { createIndexer } from '../src/collection/indexer';
import { cardKey, memoryStore, type CardRecord } from '../src/collection/store';

const entry = (n: string, mtime = 1): LibraryEntry => ({ name: `${n}.ifcx`, path: `/lib/hvac/${n}.ifcx`, isDir: false, mtime });
const fileOf = (name: string): IfcxFile => ({
  header: { id: 'x', ifcxVersion: 'ifcx_alpha', dataVersion: '1', author: 'a', timestamp: 't' },
  imports: [],
  schemas: {},
  data: [{ path: 'r', attributes: { 'bsi::ifc::class': { code: 'IfcAirTerminal' }, 'bsi::ifc::prop::Name': name } }],
});

function setup(opts: { broken?: string } = {}) {
  const store = memoryStore();
  const cards = new Map<string, CardRecord>();
  const progress: [number, number][] = [];
  const readText = vi.fn(async (p: string) => p);
  const parse = vi.fn(async (text: string) => {
    if (opts.broken && text.includes(opts.broken)) throw new Error('Not a valid IFCX file: boom');
    return fileOf(text.split('/').at(-1)!.replace('.ifcx', ''));
  });
  const indexer = createIndexer({
    store,
    readText,
    parse,
    onCard: (p, rec) => cards.set(p, rec),
    onProgress: (d, t) => progress.push([d, t]),
  });
  return { store, cards, progress, readText, parse, indexer };
}
const settle = () => new Promise((r) => setTimeout(r, 20));

describe('createIndexer', () => {
  it('Collection: grid', async () => {
    const s = setup();
    const e = entry('a');
    await s.store.put(cardKey(e), { info: { name: 'guardada' } as never });
    s.indexer.run([e], '/lib');
    await settle();
    expect(s.readText).not.toHaveBeenCalled();
    expect((s.cards.get(e.path)!.info as { name: string }).name).toBe('guardada');
  });

  it('con otro mtime recalcula y guarda bajo la clave nueva', async () => {
    const s = setup();
    await s.store.put(cardKey(entry('a', 1)), { info: { name: 'vieja' } as never });
    const nueva = entry('a', 2);
    s.indexer.run([nueva], '/lib');
    await settle();
    expect(s.readText).toHaveBeenCalledWith(nueva.path);
    expect((await s.store.get(cardKey(nueva)))!.info!.name).toBe('a');
  });

  it('un archivo roto no para la pasada', async () => {
    const s = setup({ broken: 'b.ifcx' });
    const files = [entry('a'), entry('b'), entry('c')];
    s.indexer.run(files, '/lib');
    await settle();
    expect(s.cards.get(files[1].path)!.error).toBe('Not a valid IFCX file: boom');
    expect(s.cards.get(files[0].path)!.info).toBeDefined();
    expect(s.cards.get(files[2].path)!.info).toBeDefined();
    expect(s.progress.at(-1)).toEqual([3, 3]);
    expect((await s.store.get(cardKey(files[1])))!.error).toBeDefined();
  });

  it('cancel corta la pasada', async () => {
    const s = setup();
    s.indexer.run([entry('a'), entry('b'), entry('c')], '/lib');
    s.indexer.cancel();
    await settle();
    expect(s.cards.size).toBe(0);
  });

  it('un run nuevo cancela el anterior', async () => {
    const s = setup();
    s.indexer.run([entry('a'), entry('b')], '/lib');
    s.indexer.run([entry('z')], '/lib');
    await settle();
    expect([...s.cards.keys()]).toEqual(['/lib/hvac/z.ifcx']);
  });

  it('delivers everything cached at once, before reading any file', async () => {
    const s = setup();
    const files = [entry('a'), entry('b'), entry('c')];
    await s.store.put(cardKey(files[2]), { info: { name: 'c guardada' } as never });
    const order: string[] = [];
    s.readText.mockImplementation(async (p: string) => {
      order.push(`read ${p}`);
      return p;
    });
    const getMany = vi.spyOn(s.store, 'getMany');
    const get = vi.spyOn(s.store, 'get');
    const indexer = createIndexer({
      store: s.store,
      readText: s.readText,
      parse: s.parse,
      onCard: (p) => order.push(`card ${p}`),
      onProgress: () => {},
    });
    indexer.run(files, '/lib');
    await settle();
    expect(getMany).toHaveBeenCalledTimes(1);
    expect(get).not.toHaveBeenCalled();
    expect(order[0]).toBe(`card ${files[2].path}`);
    expect(order.filter((o) => o.startsWith('read'))).toHaveLength(2);
  });

  it('load reuses the file the pass just parsed', async () => {
    const s = setup();
    const e = entry('a');
    s.indexer.run([e], '/lib');
    await settle();
    expect(s.parse).toHaveBeenCalledTimes(1);
    const f = await s.indexer.load(e.path);
    expect((f.data[0].attributes as Record<string, unknown>)['bsi::ifc::prop::Name']).toBe('a');
    expect(s.readText).toHaveBeenCalledTimes(1);
    expect(s.parse).toHaveBeenCalledTimes(1);
  });

  it('the pass waits while a load is pending', async () => {
    const s = setup();
    let release!: (t: string) => void;
    s.readText.mockImplementation((p: string) => (p.includes('big') ? new Promise<string>((r) => (release = r)) : Promise.resolve(p)));
    const big = s.indexer.load('/lib/hvac/big.ifcx');
    s.indexer.run([entry('a'), entry('b')], '/lib');
    await settle();
    expect(s.cards.size).toBe(0);
    release('/lib/hvac/big.ifcx');
    await big;
    await settle();
    await settle();
    expect(s.cards.size).toBe(2);
  });
});
