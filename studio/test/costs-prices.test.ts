import { describe, expect, it } from 'vitest';
import { apuPrice, pricesFromFile, K_UPA, K_UPA_INPUT, K_UPA_INPUT_LEGACY } from '../src/costs/prices';

describe('unit price analysis (UPA)', () => {
  const head = { id: 'apu', ifcxVersion: 'ifcx_alpha', dataVersion: '1', author: '', timestamp: '' };
  const file = (cementPrice: number) => ({
    header: head,
    imports: [],
    schemas: {},
    data: [
      { path: 'ins-cem', attributes: { 'prj::apu::insumo': { codigo: 'MAT-CEM', descripcion: 'Cemento', unidad: 'saco', tipo: 'material', precio: cementPrice } } },
      { path: 'ins-ofi', attributes: { 'prj::apu::insumo': { codigo: 'MO-OF', descripcion: 'Oficial', unidad: 'h', tipo: 'mano de obra', precio: 5 } } },
      {
        path: 'apu-1',
        attributes: {
          'studio::cost::price': { code: 'HA-1', description: 'Hormigón', unit: 'm³', price: 0 },
          'prj::apu::detalle': { insumos: [{ ref: 'ins-cem', cantidad: 8 }, { ref: 'ins-ofi', cantidad: 2.5 }, { descripcion: 'Agua', unidad: 'm³', cantidad: 0.2, precio: 2 }] },
        },
      },
    ],
  });

  it('el precio es la suma de cantidad × precio de sus insumos, referenciados o escritos', () => {
    const [p] = pricesFromFile(file(10));
    expect(p.price).toBe(8 * 10 + 2.5 * 5 + 0.2 * 2);
    expect(p.breakdown!.map((l) => [l.codigo, l.descripcion, l.tipo, l.cantidad, l.precio])).toEqual([
      ['MAT-CEM', 'Cemento', 'material', 8, 10],
      ['MO-OF', 'Oficial', 'mano de obra', 2.5, 5],
      ['', 'Agua', '', 0.2, 2],
    ]);
  });

  it('changing an input changes the price of the APU that uses it', () => {
    expect(pricesFromFile(file(12))[0].price).toBe(8 * 12 + 2.5 * 5 + 0.2 * 2);
  });

  it('if a line lacks the price, the written price applies', () => {
    const f = file(10);
    (f.data[2].attributes['prj::apu::detalle'] as { insumos: unknown[] }).insumos.push({ ref: 'no-existe', cantidad: 1 });
    (f.data[2].attributes['studio::cost::price'] as { price: number }).price = 99;
    expect(pricesFromFile(f)[0].price).toBe(99);
  });

  it('the piles APU that already existed still gives 207.58', () => {
    const pile = {
      header: head, imports: [], schemas: {},
      data: [{
        path: 'p', attributes: {
          'studio::cost::price': { code: 'PIL-PRE-762', description: 'Pilote', unit: 'm', price: 207.58 },
          'prj::apu::detalle': { insumos: [
            { tipo: 'material', ref: '3468fdec-1163-5d95-8eab-6826478c56f2', descripcion: 'Hormigón', unidad: 'm³', cantidad: 0.456, precio: 180 },
            { tipo: 'material', ref: null, descripcion: 'Acero', unidad: 'kg', cantidad: 40, precio: 1.6 },
            { tipo: 'equipo', ref: null, descripcion: 'Perforadora', unidad: 'h', cantidad: 0.15, precio: 350 },
            { tipo: 'mano de obra', ref: null, descripcion: 'Cuadrilla', unidad: 'h', cantidad: 0.2, precio: 45 },
          ] },
        },
      }],
    };
    expect(pricesFromFile(pile)[0].price).toBe(207.58);
  });
});

describe('apuPrice', () => {
  const insumos: Record<string, Record<string, unknown>> = { a: { precio: 10 }, b: { precio: 0.333 } };
  const find = (path: string) => insumos[path] ?? null;
  const apu = (lines: unknown[]) => ({ 'prj::apu::detalle': { insumos: lines } });

  it('it adds quantity × price, with the inputs by ref or written, and rounds to 2 decimals', () => {
    expect(apuPrice(apu([{ ref: 'a', cantidad: 2 }, { ref: 'b', cantidad: 1 }, { cantidad: 3, precio: 1 }]), find)).toBe(23.33);
  });
  it('without inputs or with a line without a price there is no APU price', () => {
    expect(apuPrice({}, find)).toBeNull();
    expect(apuPrice(apu([]), find)).toBeNull();
    expect(apuPrice(apu([{ ref: 'a', cantidad: 1 }, { ref: 'nada', cantidad: 1 }]), find)).toBeNull();
  });
});

describe('English UPA format', () => {
  const head = { id: 'upa', ifcxVersion: 'ifcx_alpha', dataVersion: '1', author: '', timestamp: '' };
  const english = (cementPrice: number) => ({
    header: head,
    imports: [],
    schemas: {},
    data: [
      { path: 'ins-cem', attributes: { [K_UPA_INPUT]: { code: 'MAT-CEM', description: 'Cemento', unit: 'saco', type: 'material', price: cementPrice } } },
      { path: 'ins-ofi', attributes: { [K_UPA_INPUT]: { code: 'MO-OF', description: 'Oficial', unit: 'h', type: 'mano de obra', price: 5 } } },
      {
        path: 'upa-1',
        attributes: {
          'studio::cost::price': { code: 'HA-1', description: 'Hormigón', unit: 'm³', price: 0 },
          [K_UPA]: { inputs: [{ ref: 'ins-cem', quantity: 8 }, { ref: 'ins-ofi', quantity: 2.5 }, { description: 'Agua', unit: 'm³', quantity: 0.2, price: 2 }], classification: ['21-01 10 00'], material: 'CON-C25', class: 'IfcPile', product: ['23-01 10 00'] },
        },
      },
    ],
  });
  const spanish = (cementPrice: number) => ({
    header: head,
    imports: [],
    schemas: {},
    data: [
      { path: 'ins-cem', attributes: { 'prj::apu::insumo': { codigo: 'MAT-CEM', descripcion: 'Cemento', unidad: 'saco', tipo: 'material', precio: cementPrice } } },
      { path: 'ins-ofi', attributes: { 'prj::apu::insumo': { codigo: 'MO-OF', descripcion: 'Oficial', unidad: 'h', tipo: 'mano de obra', precio: 5 } } },
      {
        path: 'upa-1',
        attributes: {
          'studio::cost::price': { code: 'HA-1', description: 'Hormigón', unit: 'm³', price: 0 },
          'prj::apu::detalle': { insumos: [{ ref: 'ins-cem', cantidad: 8 }, { ref: 'ins-ofi', cantidad: 2.5 }, { descripcion: 'Agua', unidad: 'm³', cantidad: 0.2, precio: 2 }], clasificacion: ['21-01 10 00'], material: 'CON-C25', clase: 'IfcPile', producto: ['23-01 10 00'] },
        },
      },
    ],
  });

  it('pricesFromFile gives the same prices from both formats', () => {
    expect(pricesFromFile(english(10))).toEqual(pricesFromFile(spanish(10)));
    const [p] = pricesFromFile(english(10));
    expect(p.price).toBe(8 * 10 + 2.5 * 5 + 0.2 * 2);
    expect(p.breakdown!.map((l) => [l.codigo, l.descripcion, l.tipo, l.cantidad, l.precio])).toEqual([
      ['MAT-CEM', 'Cemento', 'material', 8, 10],
      ['MO-OF', 'Oficial', 'mano de obra', 2.5, 5],
      ['', 'Agua', '', 0.2, 2],
    ]);
    expect([p.classifications, p.material, p.ifcClass, p.products]).toEqual([['21-01 10 00'], 'CON-C25', 'IfcPile', ['23-01 10 00']]);
    expect(pricesFromFile(english(12))[0].price).toBe(8 * 12 + 2.5 * 5 + 0.2 * 2);
  });

  it('in a half-migrated node the new keys win', () => {
    const f = english(10) as unknown as { data: { attributes: Record<string, unknown> }[] };
    f.data[0].attributes[K_UPA_INPUT_LEGACY] = { codigo: 'OTRO', descripcion: 'Viejo', unidad: 'x', tipo: 'x', precio: 999 };
    f.data[2].attributes['prj::apu::detalle'] = { insumos: [{ ref: 'ins-cem', cantidad: 1000 }] };
    expect(pricesFromFile(f as never)).toEqual(pricesFromFile(english(10)));
  });
});
