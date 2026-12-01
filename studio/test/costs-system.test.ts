// The cost system is read from the composed model: the root, the codes (headings and items) and the price of each
// partida, por referencia a un APU o insumo de un archivo de precios importado, o a mano.
import { describe, expect, it } from 'vitest';
import { compose } from '../src/ifcx/compose';
import type { IfcxFile, IfcxNode, ProvenanceSource } from '../src/ifcx/types';
import { elementCode, K_COST_SYSTEM, readCostSystem } from '../src/costs/system';

const ATTR = 'prj::costs::code';
const file = (id: string, data: IfcxNode[]): IfcxFile => ({
  header: { id, ifcxVersion: '', dataVersion: '', author: '', timestamp: '' }, imports: [], schemas: {}, data,
});
const src = (name: string): ProvenanceSource => ({ role: 'import', name, uri: name, location: `C:/t/${name}` });
const docSrc: ProvenanceSource = { role: 'layer', name: 'doc', uri: null, layerId: 'document' };

const root = (id = 'c', currency = 'EUR'): IfcxNode => ({
  path: `root-${id}`, attributes: { [K_COST_SYSTEM]: { id, name: id.toUpperCase(), attribute: ATTR, currency } },
});
const code = (c: string, over: { name?: string; parent?: string; medicion?: unknown; ref?: string; price?: number } = {}): IfcxNode => ({
  path: `code-${c}`,
  attributes: {
    [ATTR]: { code: c, name: over.name ?? `Name ${c}`, ...(over.parent ? { parent: over.parent } : {}) },
    ...(over.medicion ? { 'prj::measurement': over.medicion } : {}),
    ...(over.ref ? { 'prj::reference': over.ref } : {}),
    ...(over.price !== undefined ? { 'prj::price': over.price } : {}),
  },
});
const m3 = { unit: 'm³', measure: 'volume' };

const prices = file('precios', [
  { path: 'ins-con', attributes: { 'prj::upa::input': { code: 'MAT-CON', description: 'Concrete', unit: 'm³', type: 'material', price: 150 } } },
  { path: 'ins-acr', attributes: { 'prj::upa::input': { code: 'MAT-ACR', description: 'Steel', unit: 'kg', type: 'material', price: 1.15 } } },
  { path: 'ins-x', attributes: { 'prj::upa::input': { code: 'X', description: 'Input X', unit: 'u', type: 'material', price: 7 } } },
  { path: 'ins-sin', attributes: { 'prj::upa::input': { code: 'S', description: 'No price', unit: 'u', type: 'material' } } },
  {
    path: 'apu-1',
    attributes: {
      'studio::cost::price': { code: 'APU-1', description: 'Slab', unit: 'm³', price: 1 },
      'prj::upa::analysis': { inputs: [{ ref: 'ins-con', quantity: 1.05 }, { ref: 'ins-acr', quantity: 63 }] },
    },
  },
  {
    path: 'apu-2',
    attributes: {
      'studio::cost::price': { code: 'APU-2', description: 'Incomplete', unit: 'u', price: 99 },
      'prj::upa::analysis': { inputs: [{ ref: 'ins-sin', quantity: 1 }] },
    },
  },
]);

const cat = (codes: IfcxNode[], r = root()): IfcxFile => file('costos', [r, ...codes]);
const standard = (): IfcxNode[] => [
  code('01'),
  code('01.01', { parent: '01', medicion: m3, ref: 'apu-1' }),
  code('01.02', { parent: '01', medicion: { unit: 'u', measure: 'count' }, price: 12 }),
];
const cls = { 'bsi::ifc::class': { code: 'IfcSlab' } };
const model = file('m', [
  { path: 'E1', inherits: { costs: 'code-01.01' }, attributes: cls },
  { path: 'E2', attributes: { ...cls, [ATTR]: { code: '01.02' } } },
  { path: 'E3', attributes: cls },
]);

const build = (codes: IfcxNode[], extra: IfcxFile[] = [], r = root()) => {
  const layers = [prices, cat(codes, r), ...extra, model];
  const sources = [src('precios.ifcx'), src('costos.ifcx'), ...extra.map((_, i) => src(`otro${i}.ifcx`)), docSrc];
  return compose(layers, { sources });
};
const sys = (codes: IfcxNode[], extra: IfcxFile[] = [], r = root()) => readCostSystem(build(codes, extra, r))!;

describe('readCostSystem', () => {
  it('it reads the root, the currency and the codes with their hierarchy', () => {
    const s = sys(standard());
    expect(s.id).toBe('c');
    expect(s.currency).toBe('EUR');
    expect(s.attribute).toBe(ATTR);
    expect(s.codes).toHaveLength(3);
    expect(s.children(null).map((c) => c.code)).toEqual(['01']);
    expect(s.children('01').map((c) => c.code)).toEqual(['01.01', '01.02']);
    expect(s.byCode.get('01')!.medicion).toBeNull();
    expect(s.byCode.get('01.01')!.medicion).toEqual({ unit: 'm³', measure: 'volume' });
    expect(s.byCode.get('01.01')!.path).toBe('code-01.01');
    expect(s.byCode.get('01.01')!.location).toBe('C:/t/costos.ifcx');
    expect(s.warning).toBeNull();
  });

  it('vale el precio escrito', () => {
    const c = sys(standard()).byCode.get('01.02')!;
    expect(c.unitPrice).toBe(12);
    expect(c.priceFrom).toBe('manual');
    expect(c.manualPrice).toBe(12);
    expect(c.warning).toBeNull();
  });

  it('a reference to a UPA gives its resolved price and wins over the written one', () => {
    const c = sys([code('A', { medicion: m3, ref: 'apu-1', price: 10 })]).byCode.get('A')!;
    expect(c.reference).toBe('apu-1');
    expect(c.referenced).toMatchObject({ path: 'apu-1', kind: 'upa', price: 229.95 });
    expect(c.unitPrice).toBe(229.95);
    expect(c.priceFrom).toBe('reference');
    expect(c.warning).toBeNull();
    const d = sys([code('B', { medicion: m3, ref: 'apu-1' })]).byCode.get('B')!;
    expect(d.unitPrice).toBe(229.95);
    expect(d.priceFrom).toBe('reference');
    expect(d.warning).toBeNull();
  });

  it('a reference to an input gives its own price', () => {
    const c = sys([code('A', { medicion: { unit: 'u', measure: 'count' }, ref: 'ins-x' })]).byCode.get('A')!;
    expect(c.referenced).toMatchObject({ kind: 'input', code: 'X', price: 7 });
    expect(c.unitPrice).toBe(7);
    expect(c.priceFrom).toBe('reference');
    expect(c.warning).toBeNull();
  });

  it('a UPA whose input lacks a price falls back to the price written on the UPA', () => {
    const c = sys([code('A', { medicion: { unit: 'u', measure: 'count' }, ref: 'apu-2' })]).byCode.get('A')!;
    expect(c.unitPrice).toBe(99);
    expect(c.priceFrom).toBe('reference');
  });

  it('a reference that does not resolve falls back to the manual price and warns', () => {
    const c = sys([code('A', { medicion: m3, ref: 'nope', price: 10 })]).byCode.get('A')!;
    expect(c.reference).toBe('nope');
    expect(c.referenced).toBeNull();
    expect(c.unitPrice).toBe(10);
    expect(c.priceFrom).toBe('manual');
    expect(c.warning).toBe('Reference not found');
    const d = sys([code('B', { medicion: m3, ref: 'nope' })]).byCode.get('B')!;
    expect(d.unitPrice).toBe(0);
    expect(d.priceFrom).toBe('none');
    expect(d.warning).toBe('Reference not found');
  });

  it('a unit different from the price warns while the referenced price applies', () => {
    const c = sys([code('A', { medicion: { unit: 'm', measure: 'length' }, ref: 'apu-1', price: 5 })]).byCode.get('A')!;
    expect(c.unitPrice).toBe(229.95);
    expect(c.priceFrom).toBe('reference');
    expect(c.warning).toBe('Unit differs from the price (m³)');
  });

  it('an item without reference or price warns', () => {
    const c = sys([code('A', { medicion: m3 })]).byCode.get('A')!;
    expect(c.unitPrice).toBe(0);
    expect(c.priceFrom).toBe('none');
    expect(c.warning).toBe('No price');
  });

  it('a heading line has neither price nor warning', () => {
    const c = sys([code('A', { price: 4 })]).byCode.get('A')!;
    expect(c.medicion).toBeNull();
    expect(c.warning).toBeNull();
  });

  it('a currency that is not in the list falls back to USD', () => {
    expect(sys(standard(), [], root('c', 'XXX')).currency).toBe('USD');
  });

  it('a measure that is not measured in the model leaves the line as a heading', () => {
    const c = sys([code('A', { medicion: { unit: 'u', measure: 'manual' } })]).byCode.get('A')!;
    expect(c.medicion).toBeNull();
  });

  it('with two systems it uses the first and warns; it does not mix their codes', () => {
    const second = file('otro', [root('c2'), code('ZZ', { medicion: m3 })]);
    const s = sys(standard(), [second]);
    expect(s.id).toBe('c');
    expect(s.warning).toContain('c2');
    expect(s.byCode.has('ZZ')).toBe(false);
    expect(s.codes).toHaveLength(3);
  });

  it('a parent that does not exist or forms a cycle leaves the code as a root', () => {
    const s = sys([code('A', { parent: 'NO' }), code('B', { parent: 'C' }), code('C', { parent: 'B' }), code('D', { parent: 'D' })]);
    const reach = (c: string | null): number => s.children(c).reduce((n, k) => n + 1 + reach(k.code), 0);
    expect(reach(null)).toBe(4);
    expect(s.children(null).map((c) => c.code)).toContain('A');
  });

  it('a broken parent higher up in the chain does not hang the calculation, with the child listed earlier', () => {
    const s = sys([code('A', { parent: 'B' }), code('B', { parent: 'Z' })]);
    const reach = (c: string | null): number => s.children(c).reduce((n, k) => n + 1 + reach(k.code), 0);
    expect(reach(null)).toBe(2);
    expect(s.children(null).map((c) => c.code)).toEqual(['B']);
    expect(s.children('B').map((c) => c.code)).toEqual(['A']);
  });

  it('an element is not a code even if it carries the attribute', () => {
    expect(sys(standard()).codes.map((c) => c.code)).not.toContain('E2');
    expect(sys(standard()).byCode.size).toBe(3);
  });

  it('if the system file has no path (unsaved document) the location is null', () => {
    const r = compose([prices, cat(standard()), model], { sources: [src('precios.ifcx'), { role: 'layer', name: 'costos sin guardar', uri: null, layerId: 'x' }, docSrc] });
    const s = readCostSystem(r)!;
    expect(s.codes).toHaveLength(3);
    expect(s.byCode.get('01.01')!.location).toBeNull();
  });

  it('only an import can be written: a code of a layer, even if it has a path, has no location', () => {
    const asLayer = { role: 'layer', name: 'doc', uri: null, layerId: 'document', location: 'C:/t/doc.ifcx' } as ProvenanceSource;
    const r = compose([prices, cat(standard()), model], { sources: [src('precios.ifcx'), asLayer, docSrc] });
    const c = readCostSystem(r)!.byCode.get('01.01')!;
    expect(c.role).toBe('layer');
    expect(c.location).toBeNull();
    expect(sys(standard()).byCode.get('01.01')!.role).toBe('import');
  });

  it('the system knows the path of its root and whether its file can be written', () => {
    const s = sys(standard());
    expect(s.rootPath).toBe('root-c');
    expect(s.role).toBe('import');
    expect(s.location).toBe('C:/t/costos.ifcx');
    const asLayer = { role: 'layer', name: 'doc', uri: null, layerId: 'document', location: 'C:/t/doc.ifcx' } as ProvenanceSource;
    const r = compose([prices, cat(standard()), model], { sources: [src('precios.ifcx'), asLayer, docSrc] });
    expect(readCostSystem(r)!.location).toBeNull();
  });

  it('it reads which document the manual price came from', () => {
    const withOrigin: IfcxNode = {
      path: 'code-A',
      attributes: {
        [ATTR]: { code: 'A', name: 'A' }, 'prj::measurement': m3, 'prj::price': 5,
        'prj::source': { document: 'C:/q/a.pdf', cell: 'p2!r1' },
      },
    };
    const s = sys([withOrigin, code('B', { medicion: m3, price: 1 })]);
    expect(s.byCode.get('A')!.origin).toEqual({ doc: 'C:/q/a.pdf', cell: 'p2!r1' });
    expect(s.byCode.get('B')!.origin).toBeNull();
  });

  it('reads the Spanish format with the same result', () => {
    const legacy = file('costos', [
      { path: 'root-c', attributes: { 'prj::costos::sistema': { id: 'c', name: 'C', attribute: 'prj::costos::codigo', currency: 'EUR' } } },
      { path: 'code-01', attributes: { 'prj::costos::codigo': { code: '01', name: 'Name 01' } } },
      { path: 'code-01.01', attributes: { 'prj::costos::codigo': { code: '01.01', name: 'Name 01.01', parent: '01' }, 'prj::medicion': m3, 'prj::referencia': 'apu-1', 'prj::origen': { documento: 'C:/q/a.pdf', celda: 'p2!r1' } } },
      { path: 'code-01.02', attributes: { 'prj::costos::codigo': { code: '01.02', name: 'Name 01.02', parent: '01' }, 'prj::medicion': { unit: 'u', measure: 'count' }, 'prj::precio': 12 } },
    ]);
    const legacyModel = file('m', [{ path: 'E1', inherits: { costos: 'code-01.01' }, attributes: cls }]);
    const old = readCostSystem(compose([prices, legacy, legacyModel], { sources: [src('precios.ifcx'), src('costos.ifcx'), docSrc] }))!;
    const fresh = sys(standard());
    expect(old.codes.map((c) => [c.code, c.name, c.parent, c.medicion, c.unitPrice, c.priceFrom])).toEqual(fresh.codes.map((c) => [c.code, c.name, c.parent, c.medicion, c.unitPrice, c.priceFrom]));
    expect(old.byCode.get('01.01')!.origin).toEqual({ doc: 'C:/q/a.pdf', cell: 'p2!r1' });
    expect(elementCode(compose([prices, legacy, legacyModel], { sources: [src('precios.ifcx'), src('costos.ifcx'), docSrc] }).byOrigin.get('E1')![0], old)).toBe('01.01');
  });

  it('a half-migrated node gives the new key the win', () => {
    const both: IfcxNode = {
      path: 'code-A',
      attributes: {
        'prj::costs::code': { code: 'A', name: 'New' }, 'prj::costos::codigo': { code: 'A', name: 'Old' },
        'prj::measurement': m3, 'prj::medicion': { unit: 'x', measure: 'area' }, 'prj::price': 5, 'prj::precio': 3,
      },
    };
    const s = sys([both]);
    expect(s.byCode.get('A')!.name).toBe('New');
    expect(s.byCode.get('A')!.medicion).toEqual({ unit: 'm³', measure: 'volume' });
    expect(s.byCode.get('A')!.unitPrice).toBe(5);
  });

  it('sin sistema devuelve null', () => {
    expect(readCostSystem(compose([model], { sources: [docSrc] }))).toBeNull();
  });
});

describe('elementCode', () => {
  const r = build(standard());
  const s = readCostSystem(r)!;
  const of = (origin: string) => elementCode(r.byOrigin.get(origin)![0], s);

  it('the one that inherits the code node has it', () => {
    expect(of('E1')).toBe('01.01');
  });
  it('the written value counts as a code', () => {
    expect(of('E2')).toBe('01.02');
  });
  it('with nothing there is no code', () => {
    expect(of('E3')).toBeNull();
  });
});
