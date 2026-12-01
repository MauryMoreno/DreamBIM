// The budget as the open document: a foreign IFCx whose own file defines the cost system. Cost edits and
// assignments are written into that file (Save writes it), never into the geometry or a sidecar.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const tauri = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: tauri.invoke }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn(), save: vi.fn() }));

import { DocumentController, type ControllerDeps, type DocWorkspace } from '../src/document/controller';
import type { ComposeResult } from '../src/ifcx/compose';
import type { LoadedModel } from '../src/model/load';
import { openPath } from '../src/model/open';
import { sessionModel } from '../src/modeling/session';
import { ForeignSession } from '../src/modeling/foreign';
import { assignCost } from '../src/costs/assign';
import { editPath } from '../src/composer/edits';
import { K_COST_SYSTEM, elementCode, readCostSystem } from '../src/costs/system';
import type { IfcxFile } from '../src/ifcx/types';

class FakeWs implements DocWorkspace {
  models: LoadedModel[] = [];
  setModel(m: LoadedModel | null) { if (m) this.models.push(m); }
  updateModel(m: LoadedModel) { this.models.push(m); }
  setEditable() {}
  setDirty() {}
  showPlan() {}
  setComposer() {}
}

const GEOM = 'C:/p/S.ifcx';
const PRICES = 'C:/p/prices.ifcx';
const BUDGET = 'C:/p/S.budget.ifcx';
const SIDE = 'C:/p/S.cost-assignment.ifcx';

const header = (id: string) => ({ id, ifcxVersion: 'ifcx_alpha', dataVersion: '1', author: 'x', timestamp: 't' });

const geometry: IfcxFile = {
  header: header('S.ifcx'),
  imports: [],
  schemas: {},
  data: [
    { path: 'P', children: { e1: 'E1', e2: 'E2' }, attributes: { 'bsi::ifc::class': { code: 'IfcProject' } } },
    { path: 'E1', attributes: { 'bsi::ifc::class': { code: 'IfcBeam' } } },
    { path: 'E2', attributes: { 'bsi::ifc::class': { code: 'IfcBeam' }, 'prj::costs::code': { code: 'KEEP', name: 'Kept' } } },
  ],
};

const prices: IfcxFile = {
  header: header('prices.ifcx'),
  imports: [],
  schemas: {},
  data: [
    { path: 'ins-a', attributes: { 'prj::upa::input': { code: 'MAT-A', description: 'A', unit: 'm³', type: 'material', price: 50 } } },
    {
      path: 'upa-a',
      attributes: {
        'studio::cost::price': { code: 'APU-A', description: 'Slab', unit: 'm³', price: 5 },
        'prj::upa::analysis': { inputs: [{ ref: 'ins-a', quantity: 2 }] },
      },
    },
  ],
};

const budget: IfcxFile = {
  header: header('S.budget.ifcx'),
  imports: [{ uri: './S.ifcx' }, { uri: './prices.ifcx' }],
  schemas: {},
  data: [
    { path: 'costs-S', attributes: { [K_COST_SYSTEM]: { id: 'costs-S', name: 'S — Budget', attribute: 'prj::costs::code', currency: 'USD' } } },
    {
      path: 'costs-S-A',
      attributes: {
        'prj::costs::code': { code: 'A', name: 'Item A' },
        'prj::measurement': { unit: 'm³', measure: 'volume' },
        'prj::reference': 'upa-a',
      },
    },
  ],
};

const texts: Record<string, string> = {
  [GEOM]: JSON.stringify(geometry),
  [PRICES]: JSON.stringify(prices),
  [BUDGET]: JSON.stringify(budget),
};

function controller(): DocumentController & { disk: Map<string, string>; ws: FakeWs; deps: ControllerDeps } {
  const disk = new Map(Object.entries(texts));
  const ws = new FakeWs();
  tauri.invoke.mockImplementation(async (cmd: string, a: { path: string; contents: string }) => {
    if (cmd === 'read_text_file') {
      const t = disk.get(a.path);
      if (t === undefined) throw new Error(`not found: ${a.path}`);
      return t;
    }
    if (cmd === 'write_text_file') disk.set(a.path, a.contents);
  });
  const deps: ControllerDeps = {
    ws,
    pickSavePath: vi.fn(async () => null),
    askSaveChanges: vi.fn(async () => 'discard' as const),
    toast: vi.fn(),
    remember: vi.fn(async () => {}),
    buildModel: sessionModel,
    readText: vi.fn(async (p: string) => {
      const t = disk.get(p);
      if (t === undefined) throw new Error(`not found: ${p}`);
      return t;
    }),
    writeText: vi.fn(async (p: string, t: string) => void disk.set(p, t)),
    exists: vi.fn(async (p: string) => disk.has(p)),
    confirm: vi.fn(async () => true),
  };
  return Object.assign(new DocumentController(deps), { disk, ws, deps });
}

async function open(ctrl: ReturnType<typeof controller>, path: string) {
  const { model, session } = await openPath(path);
  await ctrl.opened(model, session);
  if (!(session instanceof ForeignSession)) throw new Error('not a foreign session');
  return session;
}

const assignTo = (element: string) => (file: IfcxFile, result: ComposeResult): IfcxFile => {
  const node = result.byOrigin.get(element)![0];
  return assignCost(file, [editPath(node, result)], 'costs-S-A');
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('the open budget document', () => {
  it('a foreign file with a cost root is a budget; the geometry is not', async () => {
    const ctrl = controller();
    await open(ctrl, BUDGET);
    expect(ctrl.isBudget()).toBe(true);
    const other = controller();
    await open(other, GEOM);
    expect(other.isBudget()).toBe(false);
  });

  it('changeDocumentFile edits the budget, marks it dirty and undo restores it', async () => {
    const ctrl = controller();
    const s = await open(ctrl, BUDGET);
    const heading = { path: 'costs-S-H', attributes: { 'prj::costs::code': { code: 'H', name: 'Heading' } } };
    const had = s.source.data.length;
    expect(await ctrl.changeDocumentFile('Edit Cost System', (f) => ({ ...f, data: [...f.data, heading] }))).toBe(true);
    expect(s.source.data).toHaveLength(had + 1);
    expect(s.dirty).toBe(true);
    expect(await ctrl.undo()).toBe(true);
    expect(s.source.data).toHaveLength(had);
    expect(ctrl.history.undo).toBeNull();
  });

  it('assigning in a budget writes into the budget and adds no import', async () => {
    const ctrl = controller();
    const s = await open(ctrl, BUDGET);
    expect(await ctrl.changeCostAssignment('Assign Cost Item', assignTo('E1'))).toBe(true);
    const src = s.source;
    expect(src.data).toContainEqual({ path: 'E1', inherits: { costs: 'costs-S-A' } });
    expect(src.imports.map((i) => i.uri)).toEqual(['./S.ifcx', './prices.ifcx']);
    expect(ctrl.deps.writeText).not.toHaveBeenCalled();
    expect(ctrl.disk.has('C:/p/S.budget.cost-assignment.ifcx')).toBe(false);
    const shown = ctrl.ws.models.at(-1)!.result;
    const sys = readCostSystem(shown)!;
    expect(sys.id).toBe('costs-S');
    expect(sys.byCode.get('A')!.unitPrice).toBe(100);
    expect(elementCode(shown.byOrigin.get('E1')![0], sys)).toBe('A');
  });

  it('Save writes the budget file only', async () => {
    const ctrl = controller();
    const s = await open(ctrl, BUDGET);
    const geomText = ctrl.disk.get(GEOM)!;
    const pricesText = ctrl.disk.get(PRICES)!;
    await ctrl.changeCostAssignment('Assign Cost Item', assignTo('E1') as never);
    expect(await ctrl.save()).toBe(true);
    const written = tauri.invoke.mock.calls.filter(([cmd]) => cmd === 'write_text_file').map(([, a]) => (a as { path: string }).path);
    expect(written).toEqual([BUDGET]);
    const saved = JSON.parse(ctrl.disk.get(BUDGET)!) as IfcxFile;
    expect(saved.data).toContainEqual({ path: 'E1', inherits: { costs: 'costs-S-A' } });
    expect(ctrl.disk.get(GEOM)).toBe(geomText);
    expect(ctrl.disk.get(PRICES)).toBe(pricesText);
    expect(s.dirty).toBe(false);
  });

  it('an element whose code comes from another layer keeps it', async () => {
    const ctrl = controller();
    const s = await open(ctrl, BUDGET);
    expect(await ctrl.changeCostAssignment('Assign Cost Item', assignTo('E2') as never)).toBe(true);
    // the write went to the budget, but the attribute the geometry writes on the element wins over the inheritance
    expect(s.source.data).toContainEqual({ path: 'E2', inherits: { costs: 'costs-S-A' } });
    const shown = ctrl.ws.models.at(-1)!.result;
    expect(elementCode(shown.byOrigin.get('E2')![0], readCostSystem(shown)!)).toBe('KEEP');
  });
});

describe('the old layout is untouched', () => {
  it('the old layout still writes the cost-assignment sidecar', async () => {
    const ctrl = controller();
    const s = await open(ctrl, GEOM);
    expect(ctrl.isBudget()).toBe(false);
    expect(await ctrl.changeCostAssignment('Assign Cost Item', (file) => assignCost(file, ['E1'], 'costs-S-A'))).toBe(true);
    const src = s.source;
    expect(src.data.some((n) => n.path === 'E1' && n.inherits?.costs)).toBe(false);
    expect(src.imports.map((i) => i.uri)).toContain('S.cost-assignment.ifcx');
    expect(await ctrl.save()).toBe(true);
    expect(ctrl.deps.writeText).toHaveBeenCalledWith(SIDE, expect.stringContaining('"costs-S-A"'));
  });
});
