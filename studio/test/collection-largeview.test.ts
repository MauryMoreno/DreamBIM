import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IfcxFile } from '../src/ifcx/types';
import type { CardInfo } from '../src/collection/cardinfo';
import type { CardRecord } from '../src/collection/store';
import { createLargeView, type LargeOpenOptions } from '../src/collection/largeview';
import type { CardViewer } from '../src/collection/view/types';

const PATH = '/lib/MEP/grille.ifcx';

const info = (over: Partial<CardInfo> = {}): CardInfo => ({
  path: PATH,
  name: 'grille',
  ifcClass: 'IfcAirTerminal',
  reference: null,
  description: null,
  discipline: 'MEP',
  typeFolder: 'MEP',
  dims: {},
  extra: [],
  meshes: 1,
  materials: 1,
  lods: [
    { level: 0, triangles: 10, error: 0 },
    { level: 1, triangles: 4, error: 0.002 },
  ],
  ...over,
});

const ifcx: IfcxFile = {
  header: { id: 'x', ifcxVersion: 'ifcx_alpha', dataVersion: '1', author: 'a', timestamp: 't' },
  imports: [],
  schemas: {},
  data: [],
};

let current: ReturnType<typeof setup> | null = null;

function setup(records: Map<string, CardRecord> = new Map([[PATH, { info: info() }]])) {
  document.body.innerHTML = '';
  const host = document.createElement('div');
  document.body.append(host);
  const viewers: ReturnType<typeof fakeViewer>[] = [];
  const load = vi.fn(async (_path: string) => ifcx);
  const createViewer = vi.fn((): CardViewer => {
    const v = fakeViewer();
    viewers.push(v);
    return v as never;
  });
  const catalog = {
    record: (p: string) => records.get(p),
    load,
    peers: () => [{ name: 'grille.ifcx', path: PATH, isDir: false }],
    statMax: () => ({}),
    files: () => [{ name: 'grille.ifcx', path: PATH, isDir: false }],
  };
  const view = createLargeView({ catalog, createViewer, host });
  const s = { host, view, viewers, load, createViewer };
  current = s;
  return s;
}

function fakeViewer() {
  return { setModel: vi.fn(), setLod: vi.fn(), fit: vi.fn(), disposeModel: vi.fn() };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

const options = (over: Partial<LargeOpenOptions> = {}): LargeOpenOptions => ({
  canPlace: true,
  onPlace: vi.fn(),
  onOpen: vi.fn(),
  ...over,
});

beforeEach(() => {
  document.body.innerHTML = '';
});

afterEach(() => {
  current?.view.close();
  current = null;
});

describe('createLargeView', () => {
  it('open shows the big card with Place and Open; Place calls onPlace(path) and closes', async () => {
    const s = setup();
    const o = options();
    s.view.open(PATH, o);
    expect(s.view.isOpen()).toBe(true);
    expect(s.host.querySelector('.card-large')).not.toBeNull();
    expect(s.host.querySelector('.col-place')!.textContent).toBe('Place');
    expect(s.host.querySelector('.col-open')!.textContent).toBe('Open');
    s.host.querySelector<HTMLButtonElement>('.col-place')!.click();
    expect(o.onPlace).toHaveBeenCalledWith(PATH);
    expect(s.view.isOpen()).toBe(false);
    expect(s.host.querySelector('.card-large')).toBeNull();
  });

  it('Place is disabled with the title when canPlace is false; setCanPlace(true) enables it', () => {
    const s = setup();
    s.view.open(PATH, options({ canPlace: false }));
    const place = () => s.host.querySelector<HTMLButtonElement>('.col-place')!;
    expect(place().disabled).toBe(true);
    expect(place().title).toBe('Open a model to place this');
    s.view.setCanPlace(true);
    expect(place().disabled).toBe(false);
  });

  it('Esc closes the overlay and does not reach other keydown listeners', () => {
    const s = setup();
    const spy = vi.fn();
    document.addEventListener('keydown', spy);
    s.view.open(PATH, options());
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(spy).not.toHaveBeenCalled();
    expect(s.view.isOpen()).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(spy).toHaveBeenCalledTimes(1);
    document.removeEventListener('keydown', spy);
  });

  it('one viewer is created across several opens', () => {
    const s = setup();
    s.view.open(PATH, options());
    s.view.close();
    s.view.open(PATH, options());
    expect(s.createViewer).toHaveBeenCalledTimes(1);
  });

  it('a load error shows the message in the card', async () => {
    const s = setup();
    s.load.mockRejectedValue(new Error('bad file'));
    s.view.open(PATH, options());
    await flush();
    expect(s.host.querySelector('.col-viewer-error')!.textContent).toBe('bad file');
  });

  it('open is a no-op without a record with info', () => {
    const s = setup(new Map());
    s.view.open(PATH, options());
    expect(s.view.isOpen()).toBe(false);
    expect(s.host.querySelector('.card-large')).toBeNull();
  });

  it('Open calls onOpen(path) and closes', () => {
    const s = setup();
    const o = options();
    s.view.open(PATH, o);
    s.host.querySelector<HTMLButtonElement>('.col-open')!.click();
    expect(o.onOpen).toHaveBeenCalledWith(PATH);
    expect(s.view.isOpen()).toBe(false);
  });
});
