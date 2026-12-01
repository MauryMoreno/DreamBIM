// Price references: an item points at a UPA or an input of an imported prices file with `prj::reference` (its node
// path). `resolvePrice` prices that path from a composition; `priceOptions` lists every price a composition offers.
import { describe, expect, it } from 'vitest';
import { compose } from '../src/ifcx/compose';
import type { IfcxFile, IfcxNode, ProvenanceSource } from '../src/ifcx/types';
import { priceOptions, resolvePrice } from '../src/costs/reference';

const file = (id: string, data: IfcxNode[]): IfcxFile => ({
  header: { id, ifcxVersion: '', dataVersion: '', author: '', timestamp: '' }, imports: [], schemas: {}, data,
});
const src = (name: string): ProvenanceSource => ({ role: 'import', name, uri: name, location: `C:/t/${name}` });

const priced = file('precios', [
  { path: 'ins-c', attributes: { 'prj::upa::input': { code: 'MAT-CON', description: 'Concrete', unit: 'm³', type: 'material', price: 150 } } },
  { path: 'ins-s', attributes: { 'prj::upa::input': { code: 'MAT-ACR', description: 'Steel', unit: 'kg', type: 'material', price: 1.15 } } },
  { path: 'ins-es', attributes: { 'prj::apu::insumo': { codigo: 'MAT-ES', descripcion: 'Legacy', unidad: 'kg', tipo: 'material', precio: 7 } } },
  {
    path: 'upa-a',
    attributes: {
      'studio::cost::price': { code: 'EST-HA-0001', description: 'Slab', unit: 'm³', price: 999 },
      'prj::upa::analysis': { inputs: [{ ref: 'ins-c', quantity: 1.05 }, { ref: 'ins-s', quantity: 63 }] },
    },
  },
  {
    path: 'upa-es',
    attributes: {
      'studio::cost::price': { code: 'EST-HA-0002', description: 'Wall', unit: 'm²', price: 8 },
      'prj::apu::detalle': { insumos: [{ ref: 'ins-es', cantidad: 2 }] },
    },
  },
  { path: 'nota', attributes: { 'bsi::ifc::class': { code: 'IfcSlab' } } },
]);
const comp = compose([priced], { sources: [src('prices.ifcx')] });

const broken = compose([file('rotos', [
  { path: 'ins-n', attributes: { 'prj::upa::input': { code: 'MAT-NOP', description: 'No price', unit: 'u', type: 'material' } } },
  {
    path: 'upa-a',
    attributes: {
      'studio::cost::price': { code: 'EST-HA-0001', description: 'Slab', unit: 'm³', price: 999 },
      'prj::upa::analysis': { inputs: [{ ref: 'ins-n', quantity: 1 }] },
    },
  },
])], { sources: [src('rotos.ifcx')] });

describe('resolvePrice', () => {
  it('a UPA resolves to the sum of its inputs', () => {
    expect(resolvePrice(comp.provenance, 'upa-a')).toEqual({
      path: 'upa-a', kind: 'upa', code: 'EST-HA-0001', description: 'Slab', unit: 'm³', price: 229.95,
    });
  });

  it('an input resolves to its own price', () => {
    const o = resolvePrice(comp.provenance, 'ins-c')!;
    expect(o.price).toBe(150);
    expect(o.kind).toBe('input');
    expect(o.code).toBe('MAT-CON');
    expect(o.unit).toBe('m³');
  });

  it('a UPA with an input without price uses its written price', () => {
    expect(resolvePrice(broken.provenance, 'upa-a')!.price).toBe(999);
  });

  it('reads the Spanish format of inputs and analysis', () => {
    expect(resolvePrice(comp.provenance, 'ins-es')).toMatchObject({ kind: 'input', code: 'MAT-ES', price: 7 });
    expect(resolvePrice(comp.provenance, 'upa-es')).toMatchObject({ kind: 'upa', code: 'EST-HA-0002', price: 14 });
  });

  it('an unknown path gives null', () => {
    expect(resolvePrice(comp.provenance, 'nope')).toBeNull();
    expect(resolvePrice(comp.provenance, 'nota')).toBeNull();
    expect(resolvePrice(comp.provenance, 'ins-n')).toBeNull();
    expect(resolvePrice(broken.provenance, 'ins-n')).toBeNull();
  });
});

describe('priceOptions', () => {
  it('lists UPAs and inputs sorted by code', () => {
    expect(priceOptions(comp).map((o) => [o.code, o.kind])).toEqual([
      ['EST-HA-0001', 'upa'],
      ['EST-HA-0002', 'upa'],
      ['MAT-ACR', 'input'],
      ['MAT-CON', 'input'],
      ['MAT-ES', 'input'],
    ]);
  });

  it('leaves out what has no price', () => {
    expect(priceOptions(broken).map((o) => o.path)).toEqual(['upa-a']);
  });
});
