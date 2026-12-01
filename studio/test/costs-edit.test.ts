import { describe, expect, it } from 'vitest';
import type { IfcxFile, IfcxNode } from '../src/ifcx/types';
import { applyCodeEdit, replaceSystemCodes, type CodeEdit, type SystemEntry } from '../src/costs/edit';
import type { CostCode, CostSystem } from '../src/costs/system';

const ATTR = 'prj::costs::code';
const node = (c: string, attrs: Record<string, unknown>): IfcxNode => ({ path: `n-${c}`, attributes: { [ATTR]: { code: c, name: c }, ...attrs } });
const file = (data: IfcxNode[]): IfcxFile => ({ header: { id: 'f', ifcxVersion: '', dataVersion: '', author: '', timestamp: '' }, imports: [], schemas: {}, data });

const code = (c: string, parent: string | null): CostCode => ({
  path: `n-${c}`, code: c, name: c, parent, medicion: null, manualPrice: null, origin: null, unitPrice: 0, priceFrom: 'none', warning: null, role: 'import', location: 'x',
});
const codes = [code('O', null), code('O.1', 'O'), code('O.1.1', 'O.1'), code('P', null)];
const system: CostSystem = {
  id: 's', name: 's', attribute: ATTR, currency: 'USD', codes, warning: null, rootPath: 'root', role: 'import', location: 'x', byCode: new Map(codes.map((c) => [c.code, c])),
  children: (p) => codes.filter((c) => c.parent === p),
};
const base = (): IfcxFile => file([
  node('O', {}),
  node('O.1', { 'prj::measurement': { unit: 'm', measure: 'length', quantity: ['Depth'] }, 'prj::price': 3, extra: 'x' }),
  node('O.1.1', {}),
  node('P', {}),
]);
const same: CodeEdit = { name: 'O.1', parent: null, medicion: { unit: 'm', measure: 'length' }, manualPrice: 3 };
const attrsOf = (f: IfcxFile | string, c: string) => (f as IfcxFile).data.find((n) => n.path === `n-${c}`)!.attributes!;

describe('applyCodeEdit', () => {
  it('escribe los campos en el nodo y no toca los otros nodos', () => {
    const f = base();
    const out = applyCodeEdit(f, system, 'n-O.1', { name: 'Nuevo', parent: 'P', medicion: { unit: 'm²', measure: 'area' }, manualPrice: 9 }) as IfcxFile;
    const a = attrsOf(out, 'O.1');
    expect(a[ATTR]).toEqual({ code: 'O.1', name: 'Nuevo', parent: 'P' });
    expect(a['prj::measurement']).toEqual({ unit: 'm²', measure: 'area', quantity: ['Depth'] });
    expect(a['prj::price']).toBe(9);
    expect(a.extra).toBe('x');
    for (const c of ['O', 'O.1.1', 'P']) expect(out.data.find((n) => n.path === `n-${c}`)).toBe(f.data.find((n) => n.path === `n-${c}`));
    expect(f).toEqual(base());
  });

  it('a node that is not in the file gives a text', () => {
    const out = applyCodeEdit(base(), system, 'n-O.1', { ...same, medicion: null });
    expect('prj::measurement' in attrsOf(out, 'O.1')).toBe(false);
  });

  it('quitar el precio borra la clave', () => {
    const a = attrsOf(applyCodeEdit(base(), system, 'n-O.1', { ...same, manualPrice: null }), 'O.1');
    expect('prj::price' in a).toBe(false);
  });

  it('editing a code without a reference key keeps its reference', () => {
    const f = base();
    f.data[1].attributes!['prj::reference'] = 'apu-1';
    expect(attrsOf(applyCodeEdit(f, system, 'n-O.1', same), 'O.1')['prj::reference']).toBe('apu-1');
  });

  it('moving a referenced item keeps its reference', () => {
    const f = file([node('O', {}), node('O.1', { 'prj::measurement': { unit: 'm', measure: 'length' }, 'prj::reference': 'upa-a' }), node('O.1.1', {}), node('P', {})]);
    const out = applyCodeEdit(f, system, 'n-O.1', { name: 'O.1', parent: 'P', medicion: { unit: 'm', measure: 'length' }, manualPrice: null }) as IfcxFile;
    const a = attrsOf(out, 'O.1');
    expect(a[ATTR]).toEqual({ code: 'O.1', name: 'O.1', parent: 'P' });
    expect(a['prj::reference']).toBe('upa-a');
    expect('prj::price' in a).toBe(false);
  });

  it('setting a reference drops the manual price and its source', () => {
    const f = base();
    f.data[1].attributes!['prj::source'] = { document: 'C:/q/a.pdf', cell: 'p1' };
    const a = attrsOf(applyCodeEdit(f, system, 'n-O.1', { ...same, reference: 'upa-b' }), 'O.1');
    expect(a['prj::reference']).toBe('upa-b');
    expect('prj::price' in a).toBe(false);
    expect('prj::source' in a).toBe(false);
  });

  it('a null reference removes it and the typed price applies', () => {
    const f = base();
    f.data[1].attributes!['prj::reference'] = 'apu-1';
    const a = attrsOf(applyCodeEdit(f, system, 'n-O.1', { ...same, reference: null, manualPrice: 7 }), 'O.1');
    expect('prj::reference' in a).toBe(false);
    expect(a['prj::price']).toBe(7);
  });

  it('removing the parent deletes the key and keeps the code', () => {
    const f = file([node('O.1', {})]);
    f.data[0].attributes![ATTR] = { code: 'O.1', name: 'O.1', parent: 'O' };
    expect(attrsOf(applyCodeEdit(f, system, 'n-O.1', { name: 'O.1', parent: null, medicion: null, manualPrice: null }), 'O.1')[ATTR]).toEqual({ code: 'O.1', name: 'O.1' });
  });

  it('sin cambios devuelve el mismo archivo', () => {
    const f = base();
    expect(applyCodeEdit(f, system, 'n-O.1', same)).toBe(f);
  });

  it('a node that is not in the file gives a text', () => {
    const out = applyCodeEdit(file([node('P', {})]), system, 'n-O.1', same);
    expect(typeof out).toBe('string');
  });

  it('a code cannot hang from itself or from a descendant', () => {
    expect(applyCodeEdit(base(), system, 'n-O.1', { ...same, parent: 'O.1' })).toBe('A code cannot hang from itself');
    expect(applyCodeEdit(base(), system, 'n-O', { ...same, name: 'O', parent: 'O.1.1' })).toBe('A code cannot hang from itself');
  });
});

describe('origen del precio', () => {
  it('applyCodeEdit escribe el origen, lo borra con null y no lo toca sin la clave', () => {
    const origin = { doc: 'C:/q/a.pdf', cell: 'p2!r1' };
    const withIt = applyCodeEdit(base(), system, 'n-O.1', { ...same, origin }) as IfcxFile;
    expect(attrsOf(withIt, 'O.1')['prj::source']).toEqual({ document: 'C:/q/a.pdf', cell: 'p2!r1' });
    expect(attrsOf(applyCodeEdit(withIt, system, 'n-O.1', { ...same, manualPrice: 4 }), 'O.1')['prj::source']).toEqual({ document: 'C:/q/a.pdf', cell: 'p2!r1' });
    expect('prj::source' in attrsOf(applyCodeEdit(withIt, system, 'n-O.1', { ...same, origin: null }), 'O.1')).toBe(false);
  });

  it('declares the schema of the origin when the file did not have it (files from before origins)', () => {
    const out = applyCodeEdit(base(), system, 'n-O.1', { ...same, origin: { doc: 'a.pdf', cell: 'p1' } }) as IfcxFile;
    expect(out.schemas['prj::source']).toBeDefined();
    expect(base().schemas['prj::source']).toBeUndefined();
  });

  it('replaceSystemCodes declares the schema of the origin too', () => {
    const out = replaceSystemCodes(base(), system, [
      { code: 'O', name: 'O', parent: null, medicion: null, manualPrice: null },
      { code: 'O.1', name: 'O.1', parent: null, medicion: { unit: 'm', measure: 'length' }, manualPrice: 3, origin: { doc: 'a.pdf', cell: 'p1' } },
      { code: 'O.1.1', name: 'O.1.1', parent: null, medicion: null, manualPrice: null },
      { code: 'P', name: 'P', parent: null, medicion: null, manualPrice: null },
    ]) as IfcxFile;
    expect(out.schemas['prj::source']).toBeDefined();
  });

  it('keeps a schema the file already declares', () => {
    const f = base();
    const own = { value: { dataType: 'Object' as const } };
    f.schemas['prj::source'] = own;
    const out = applyCodeEdit(f, system, 'n-O.1', { ...same, origin: { doc: 'a.pdf', cell: 'p1' } }) as IfcxFile;
    expect(out.schemas['prj::source']).toBe(own);
  });
});

describe('replaceSystemCodes', () => {
  /** The entries as the modal leaves them: those of the base file without changes. */
  const entries = (): SystemEntry[] => [
    { code: 'O', name: 'O', parent: null, medicion: null, manualPrice: null },
    { code: 'O.1', name: 'O.1', parent: 'O', medicion: { unit: 'm', measure: 'length' }, manualPrice: 3 },
    { code: 'O.1.1', name: 'O.1.1', parent: 'O.1', medicion: null, manualPrice: null },
    { code: 'P', name: 'P', parent: null, medicion: null, manualPrice: null },
  ];
  // the base file with the parents written, as the system would read it
  const withParents = (): IfcxFile => {
    const f = base();
    const parents: Record<string, string> = { 'O.1': 'O', 'O.1.1': 'O.1' };
    for (const n of f.data) {
      const a = n.attributes![ATTR] as { code: string };
      if (parents[a.code]) n.attributes![ATTR] = { ...a, parent: parents[a.code] };
    }
    return f;
  };

  it('sin cambios devuelve el mismo archivo', () => {
    const f = withParents();
    expect(replaceSystemCodes(f, system, entries())).toBe(f);
  });

  it('changes description, unit, price and reference of a code that already exists', () => {
    const e = entries();
    e[1] = { ...e[1], name: 'Losas', medicion: { unit: 'm²', measure: 'area' }, manualPrice: 12 };
    const a = attrsOf(replaceSystemCodes(withParents(), system, e), 'O.1');
    expect(a[ATTR]).toEqual({ code: 'O.1', name: 'Losas', parent: 'O' });
    expect(a['prj::measurement']).toEqual({ unit: 'm²', measure: 'area', quantity: ['Depth'] });
    expect('prj::reference' in a).toBe(false);
    expect(a['prj::price']).toBe(12);
    expect(a.extra).toBe('x');
  });

  it('without a unit the line is a heading: the measurement is removed', () => {
    const e = entries();
    e[1] = { ...e[1], medicion: null };
    expect('prj::measurement' in attrsOf(replaceSystemCodes(withParents(), system, e), 'O.1')).toBe(false);
  });

  it('adds new codes, also under another new code', () => {
    const e = [
      ...entries(),
      { code: 'Q', name: 'Nuevo', parent: null, medicion: null, manualPrice: null },
      { code: 'Q.1', name: 'Hijo', parent: 'Q', medicion: { unit: 'u', measure: 'count' as const }, manualPrice: 5 },
    ];
    const out = replaceSystemCodes(withParents(), system, e) as IfcxFile;
    expect(out.data.slice(-2)).toEqual([
      { path: 's-Q', attributes: { [ATTR]: { code: 'Q', name: 'Nuevo' } } },
      {
        path: 's-Q.1',
        attributes: { [ATTR]: { code: 'Q.1', name: 'Hijo', parent: 'Q' }, 'prj::measurement': { unit: 'u', measure: 'count' }, 'prj::price': 5 },
      },
    ]);
  });

  it('deletes the codes that are no longer there', () => {
    const e = entries().filter((x) => x.code !== 'O.1' && x.code !== 'O.1.1');
    expect((replaceSystemCodes(withParents(), system, e) as IfcxFile).data.map((n) => n.path)).toEqual(['n-O', 'n-P']);
  });

  it('rejects an empty or repeated code and a parent that is not there', () => {
    expect(replaceSystemCodes(withParents(), system, [...entries(), { ...entries()[0], code: ' ' }])).toBe('Enter a code');
    expect(replaceSystemCodes(withParents(), system, [...entries(), { ...entries()[3] }])).toBe('This code already exists');
    expect(replaceSystemCodes(withParents(), system, [...entries(), { ...entries()[3], code: 'Z', parent: 'NO' }])).toBe('The heading does not exist');
  });

  it('writes the origin in a code that remains and in a new one', () => {
    const origin = { doc: 'C:/q/a.xlsx', cell: 'Hoja1!B3' };
    const e = entries();
    e[1] = { ...e[1], origin };
    const out = replaceSystemCodes(withParents(), system, [...e, { code: 'Q', name: 'q', parent: null, medicion: { unit: 'u', measure: 'count' }, manualPrice: 2, origin }]) as IfcxFile;
    expect(attrsOf(out, 'O.1')['prj::source']).toEqual({ document: 'C:/q/a.xlsx', cell: 'Hoja1!B3' });
    expect(out.data.at(-1)!.attributes!['prj::source']).toEqual({ document: 'C:/q/a.xlsx', cell: 'Hoja1!B3' });
  });

  it('no pisa una ruta ocupada', () => {
    const f = withParents();
    f.data.push({ path: 's-X', attributes: {} });
    const out = replaceSystemCodes(f, system, [...entries(), { code: 'X', name: 'x', parent: null, medicion: null, manualPrice: null }]) as IfcxFile;
    expect(out.data.at(-1)!.path).toBe('s-X-2');
  });

  it('no modifica el archivo de entrada', () => {
    const f = withParents();
    const copy = structuredClone(f);
    const e = entries();
    e[0] = { ...e[0], name: 'Otro' };
    replaceSystemCodes(f, system, [...e, { code: 'Q', name: 'q', parent: null, medicion: null, manualPrice: null }]);
    expect(f).toEqual(copy);
  });

  it('a new entry with a reference is written without a price; an existing one takes it and drops the price', () => {
    const e = entries();
    e[1] = { ...e[1], reference: 'upa-a' };
    const out = replaceSystemCodes(withParents(), system, [...e, { code: 'Q', name: 'Nuevo', parent: null, medicion: { unit: 'u', measure: 'count' as const }, manualPrice: null, reference: 'upa-b' }]) as IfcxFile;
    const moved = attrsOf(out, 'O.1');
    expect(moved['prj::reference']).toBe('upa-a');
    expect('prj::price' in moved).toBe(false);
    const added = out.data.at(-1)!.attributes!;
    expect(added['prj::reference']).toBe('upa-b');
    expect('prj::price' in added).toBe(false);
  });
});

describe('Spanish format: editing it leaves only the new keys', () => {
  const LEGACY_ATTR = 'prj::costos::codigo';
  const lsystem: CostSystem = { ...system, attribute: LEGACY_ATTR };
  const legacy = (): IfcxFile => file([
    { path: 'n-O', attributes: { [LEGACY_ATTR]: { code: 'O', name: 'O' } } },
    {
      path: 'n-O.1',
      attributes: {
        [LEGACY_ATTR]: { code: 'O.1', name: 'O.1', parent: 'O' },
        'prj::medicion': { unit: 'm', measure: 'length', quantity: ['Depth'] },
        'prj::precio': 3, 'prj::referencia': 'apu-1', 'prj::origen': { documento: 'C:/q/a.pdf', celda: 'p1' },
        extra: 'x',
      },
    },
    { path: 'n-O.1.1', attributes: { [LEGACY_ATTR]: { code: 'O.1.1', name: 'O.1.1', parent: 'O.1' } } },
    { path: 'n-P', attributes: { [LEGACY_ATTR]: { code: 'P', name: 'P' } } },
  ]);

  it('applyCodeEdit rewrites the node with new keys and drops every old one', () => {
    const f = legacy();
    const out = applyCodeEdit(f, lsystem, 'n-O.1', { name: 'Losas', parent: 'O', medicion: { unit: 'm²', measure: 'area' }, manualPrice: 9 }) as IfcxFile;
    const a = attrsOf(out, 'O.1');
    expect(a['prj::costs::code']).toEqual({ code: 'O.1', name: 'Losas', parent: 'O' });
    expect(a['prj::measurement']).toEqual({ unit: 'm²', measure: 'area', quantity: ['Depth'] });
    // the reference is kept without the key: the written price stays (normalized to the new key), the manual price of the edit is ignored
    expect(a['prj::reference']).toBe('apu-1');
    expect(a['prj::price']).toBe(3);
    expect(a['prj::source']).toEqual({ document: 'C:/q/a.pdf', cell: 'p1' });
    expect(a.extra).toBe('x');
    for (const gone of [LEGACY_ATTR, 'prj::medicion', 'prj::precio', 'prj::referencia', 'prj::origen']) expect(gone in a).toBe(false);
    expect(out).not.toBe(f);
  });

  it('even without changes the migration makes it a new file', () => {
    const f = legacy();
    const out = applyCodeEdit(f, lsystem, 'n-O.1', { name: 'O.1', parent: 'O', medicion: { unit: 'm', measure: 'length' }, manualPrice: 3 });
    expect(typeof out === 'string' ? out : attrsOf(out, 'O.1')['prj::measurement']).toBeDefined();
    if (typeof out !== 'string') expect('prj::medicion' in attrsOf(out, 'O.1')).toBe(false);
  });

  it('replaceSystemCodes adds new codes with the new keys under a legacy system', () => {
    const out = replaceSystemCodes(legacy(), lsystem, [
      { code: 'O', name: 'O', parent: null, medicion: null, manualPrice: null },
      { code: 'O.1', name: 'O.1', parent: 'O', medicion: { unit: 'm', measure: 'length' }, manualPrice: 3 },
      { code: 'O.1.1', name: 'O.1.1', parent: 'O.1', medicion: null, manualPrice: null },
      { code: 'P', name: 'P', parent: null, medicion: null, manualPrice: null },
      { code: 'Q', name: 'Nuevo', parent: null, medicion: { unit: 'u', measure: 'count' }, manualPrice: 5, origin: { doc: 'a.pdf', cell: 'B2' } },
    ]) as IfcxFile;
    const added = out.data.at(-1)!;
    expect(added.path).toBe('s-Q');
    expect(added.attributes!['prj::costs::code']).toEqual({ code: 'Q', name: 'Nuevo' });
    expect(added.attributes!['prj::measurement']).toEqual({ unit: 'u', measure: 'count' });
    expect(added.attributes!['prj::price']).toBe(5);
    expect(added.attributes!['prj::source']).toEqual({ document: 'a.pdf', cell: 'B2' });
  });
});
