// The schedule as the open document: a foreign IFCx whose own file holds the IfcWorkSchedule root. Its edits
// are written into that file (Save writes it), never into the geometry or budget it imports.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const tauri = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: tauri.invoke }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn(), save: vi.fn() }));

import { DocumentController, type ControllerDeps, type DocWorkspace } from '../src/document/controller';
import type { LoadedModel } from '../src/model/load';
import { openPath } from '../src/model/open';
import { ForeignSession } from '../src/modeling/foreign';
import { sessionModel } from '../src/modeling/session';
import { scheduleDocFile } from '../src/schedule/newschedule';
import { scheduleFromFile, scheduleToFile } from '../src/schedule/nodes';
import { EMPTY_SCHEDULE, SCHEDULE_KIND, type ScheduleState, type Task } from '../src/schedule/state';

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
const WS = 'C:/p/S.work-schedule.ifcx';
const CRONO = 'C:/p/S.cronograma.ifcx';
const LEGACY = 'C:/p/S.schedule.ifcx';

const header = (id: string) => ({ id, ifcxVersion: 'ifcx_alpha', dataVersion: '1', author: 'x', timestamp: 't' });
const beam = { 'bsi::ifc::class': { code: 'IfcBeam' } };
const geometry = (imports: string[] = []): string => JSON.stringify({
  header: header('S.ifcx'),
  imports: imports.map((uri) => ({ uri })),
  schemas: {},
  data: [
    { path: 'P', children: { e1: 'E1', e2: 'E2' }, attributes: { 'bsi::ifc::class': { code: 'IfcProject' } } },
    { path: 'E1', attributes: beam },
    { path: 'E2', attributes: beam },
  ],
});

const TASK: Task = { id: 'tk-1', name: 'Walls', phase: 'Structure', start: '2026-11-05', duration: 5, deps: [], rule: null, elements: ['E1', 'E2'] };
const STATE: ScheduleState = { ...EMPTY_SCHEDULE, tasks: [TASK] };
const addTask = (s: ScheduleState): ScheduleState => ({ ...s, tasks: [...s.tasks, { ...TASK, id: 'tk-2', name: 'Roof' }] });
const readSchedule = (disk: Map<string, string>, path: string) => scheduleFromFile(JSON.parse(disk.get(path)!))!;

function controller(): DocumentController & { disk: Map<string, string>; ws: FakeWs; deps: ControllerDeps } {
  const disk = new Map<string, string>([
    [GEOM, geometry()],
    [WS, JSON.stringify(scheduleDocFile(GEOM, './S.ifcx', STATE))],
    [CRONO, JSON.stringify(scheduleToFile(STATE, { root: 'ws-crono', title: 'S' }))],
  ]);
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

beforeEach(() => {
  vi.clearAllMocks();
  tauri.invoke.mockResolvedValue(undefined);
});

describe('the open schedule document', () => {
  it('a foreign file with the schedule root is a schedule document', async () => {
    const ctrl = controller();
    await open(ctrl, WS);
    expect(ctrl.isScheduleDoc()).toBe(true);
    expect(ctrl.schedule).toEqual(STATE);
  });

  it('changing the schedule writes the document, not the geometry, and adds no import; undo restores it', async () => {
    const ctrl = controller();
    const s = await open(ctrl, WS);
    const geomText = ctrl.disk.get(GEOM)!;
    const imports = s.source.imports!.map((i) => i.uri);
    expect(await ctrl.changeSchedule('Change Task', (st) => ({ ...st, tasks: st.tasks.map((x) => ({ ...x, duration: 8 })) }))).toBe(true);
    expect(ctrl.history.undo).toBe('Change Task');
    expect(await ctrl.save()).toBe(true);
    expect(ctrl.disk.get(GEOM)).toBe(geomText);
    expect(readSchedule(ctrl.disk, WS).state.tasks[0].duration).toBe(8);
    expect(readSchedule(ctrl.disk, WS).state.tasks).toHaveLength(1);
    // the document still imports the geometry: no new import was added
    expect(JSON.parse(ctrl.disk.get(WS)!).imports.map((i: { uri: string }) => i.uri)).toEqual(imports);
    expect(await ctrl.undo()).toBe(true);
    expect(ctrl.schedule.tasks[0].duration).toBe(5);
  });

  it('a schedule document whose geometry is missing still edits its own file', async () => {
    const ctrl = controller();
    ctrl.disk.delete(GEOM);
    await open(ctrl, WS);
    expect(ctrl.isScheduleDoc()).toBe(true);
    expect(ctrl.schedule).toEqual(STATE);
    expect(await ctrl.changeSchedule('Change Task', (st) => ({ ...st, tasks: st.tasks.map((x) => ({ ...x, duration: 8 })) }))).toBe(true);
    expect(await ctrl.save()).toBe(true);
    expect(readSchedule(ctrl.disk, WS).state.tasks[0].duration).toBe(8);
  });

  it('a model importing a cronograma file keeps writing that file and adds no import', async () => {
    const ctrl = controller();
    ctrl.disk.set(GEOM, geometry(['./S.cronograma.ifcx']));
    const s = await open(ctrl, GEOM);
    expect(ctrl.isScheduleDoc()).toBe(false);
    expect(ctrl.schedule).toEqual(STATE);
    expect(await ctrl.changeSchedule('Change Task', (st) => ({ ...st, tasks: st.tasks.map((x) => ({ ...x, duration: 9 })) }))).toBe(true);
    expect(await ctrl.save()).toBe(true);
    expect(readSchedule(ctrl.disk, CRONO).state.tasks[0].duration).toBe(9);
    expect(s.source.imports!.map((i) => i.uri)).toEqual(['./S.cronograma.ifcx']);
  });

  it('a model with no schedule does not create one: it points to New Schedule', async () => {
    const ctrl = controller();
    await open(ctrl, GEOM);
    const before = new Map(ctrl.disk);
    expect(await ctrl.changeSchedule('New Task', addTask)).toBe(false);
    expect(ctrl.deps.toast).toHaveBeenCalledWith('Create the schedule with New Schedule', 'info');
    expect(ctrl.deps.writeText).not.toHaveBeenCalled();
    expect(new Map(ctrl.disk)).toEqual(before);
  });

  it('a legacy schedule sidecar moves to a new work-schedule document that imports the geometry', async () => {
    const ctrl = controller();
    ctrl.disk.delete(WS);
    ctrl.disk.set(LEGACY, JSON.stringify(SCHEDULE_KIND.toFile(STATE, 'S')));
    const geomText = ctrl.disk.get(GEOM)!;
    await open(ctrl, GEOM);
    expect(ctrl.deps.toast).toHaveBeenCalledWith('Moved the schedule from S.schedule.ifcx to S.work-schedule.ifcx', 'info');
    expect(ctrl.disk.has(WS)).toBe(true);
    const doc = readSchedule(ctrl.disk, WS);
    expect(doc.state.tasks).toEqual(STATE.tasks);
    expect(JSON.parse(ctrl.disk.get(WS)!).imports.map((i: { uri: string }) => i.uri)).toContain('./S.ifcx');
    expect(ctrl.disk.get(GEOM)).toBe(geomText);
    expect(await ctrl.save()).toBe(true);
    expect(SCHEDULE_KIND.fromFile(JSON.parse(ctrl.disk.get(LEGACY)!)).tasks).toEqual([]);
  });

  it('a legacy sidecar never overwrites an existing work-schedule document', async () => {
    const ctrl = controller();
    ctrl.disk.set(LEGACY, JSON.stringify(SCHEDULE_KIND.toFile(addTask(STATE), 'S')));
    const wsText = ctrl.disk.get(WS)!;
    await open(ctrl, GEOM);
    expect(ctrl.disk.get(WS)).toBe(wsText);
    expect(ctrl.deps.toast).not.toHaveBeenCalledWith(expect.stringContaining('Moved the schedule'), 'info');
  });

  it('editing the schedule document keeps the name of its model, not of the file', async () => {
    const ctrl = controller();
    await open(ctrl, WS);
    expect(await ctrl.changeSchedule('Change Task', (st) => ({ ...st, tasks: st.tasks.map((x) => ({ ...x, duration: 8 })) }))).toBe(true);
    expect(await ctrl.save()).toBe(true);
    const text = ctrl.disk.get(WS)!;
    expect(text).toContain('"S — Schedule"');
    expect(text).not.toContain('work-schedule — Schedule');
  });

  it('a work-schedule file next to the geometry is not treated as the legacy sidecar', async () => {
    const ctrl = controller();
    const wsText = ctrl.disk.get(WS)!;
    await open(ctrl, GEOM);
    expect(ctrl.deps.toast).not.toHaveBeenCalledWith(expect.stringContaining('Moved the schedule'), 'info');
    expect(ctrl.disk.get(WS)).toBe(wsText);
  });
});
