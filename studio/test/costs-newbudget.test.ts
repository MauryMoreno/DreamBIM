// New Budget: <model>.budget.ifcx next to the geometry — a plain IFCx importing the bundled schemas, the
// geometry and a chosen prices file, whose only node is the cost system root. It never overwrites an existing budget.
import { describe, expect, it, vi } from 'vitest';
import { budgetFile, budgetPath, newBudget } from '../src/costs/newbudget';
import { K_DOC } from '../src/modeling/document';
import { K_COST_SYSTEM } from '../src/costs/system';
import { BUNDLED_SCHEMAS } from '../src/model/schemas';

describe('budgetPath', () => {
  it('puts the budget next to the geometry', () => {
    expect(budgetPath('C:/p/S-0001.ifcx')).toBe('C:/p/S-0001.budget.ifcx');
    expect(budgetPath('C:/p/02_SHARED/STR/S.ifcx')).toBe('C:/p/02_SHARED/STR/S.budget.ifcx');
  });
});

describe('budgetFile', () => {
  const f = budgetFile('C:/p/02_SHARED/STR/S.ifcx', 'C:/p/00_MANAGEMENT/prices/upa.ifcx');
  const uris = f.imports.map((i) => i.uri);

  it('imports the bundled schemas, the geometry and the prices file by relative path', () => {
    expect(uris).toContain('./S.ifcx');
    expect(uris).toContain('../../00_MANAGEMENT/prices/upa.ifcx');
    for (const schema of Object.keys(BUNDLED_SCHEMAS)) expect(uris).toContain(schema);
  });

  it('its data is the cost system root costs-S with the fixed shape', () => {
    expect(f.data).toHaveLength(1);
    expect(f.data[0].path).toBe('costs-S');
    expect(f.data[0].attributes![K_COST_SYSTEM]).toEqual({
      id: 'costs-S', name: 'S — Budget', attribute: 'prj::costs::code', currency: 'USD',
    });
  });

  it('is a plain IFCx: no Studio document marker', () => {
    expect(f.data.every((n) => !n.attributes || !(K_DOC in n.attributes))).toBe(true);
    expect(f.schemas[K_COST_SYSTEM]).toBeDefined();
    expect(f.schemas['prj::reference']).toBeDefined();
  });
});

describe('newBudget', () => {
  const io = (over: Partial<Parameters<typeof newBudget>[1]> = {}) => ({
    pickPrices: vi.fn(async () => 'C:/p/prices.ifcx'),
    exists: vi.fn(async () => false),
    write: vi.fn(async () => {}),
    open: vi.fn(async () => {}),
    confirm: vi.fn(async () => true),
    ...over,
  });
  const spy = (f: unknown) => f as ReturnType<typeof vi.fn>;

  it('writes the file with two-space indentation and opens it', async () => {
    const h = io();
    expect(await newBudget('C:/p/S.ifcx', h)).toBe('created');
    expect(spy(h.write)).toHaveBeenCalledTimes(1);
    const [path, text] = spy(h.write).mock.calls[0] as [string, string];
    expect(path).toBe('C:/p/S.budget.ifcx');
    expect(text).toContain('\n  "');
    expect(JSON.parse(text).data[0].path).toBe('costs-S');
    expect(spy(h.open)).toHaveBeenCalledWith('C:/p/S.budget.ifcx');
  });

  it('cancelling the price pick writes nothing', async () => {
    const h = io({ pickPrices: vi.fn(async () => null) });
    expect(await newBudget('C:/p/S.ifcx', h)).toBe('cancelled');
    expect(spy(h.write)).not.toHaveBeenCalled();
    expect(spy(h.open)).not.toHaveBeenCalled();
  });

  it('an existing budget is not overwritten: it asks, and opening answers opened', async () => {
    const h = io({ exists: vi.fn(async () => true) });
    expect(await newBudget('C:/p/S.ifcx', h)).toBe('opened');
    expect(spy(h.confirm)).toHaveBeenCalledWith('S.budget.ifcx already exists. Open it?', 'Open');
    expect(spy(h.write)).not.toHaveBeenCalled();
    expect(spy(h.open)).toHaveBeenCalledWith('C:/p/S.budget.ifcx');
  });

  it('refusing to open an existing budget cancels', async () => {
    const h = io({ exists: vi.fn(async () => true), confirm: vi.fn(async () => false) });
    expect(await newBudget('C:/p/S.ifcx', h)).toBe('cancelled');
    expect(spy(h.write)).not.toHaveBeenCalled();
    expect(spy(h.open)).not.toHaveBeenCalled();
  });
});
