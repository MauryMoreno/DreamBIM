// New Schedule: <model>.work-schedule.ifcx next to the geometry — a plain IFCx importing the bundled schemas
// and the budget (or the geometry), whose own data is an IfcWorkSchedule. It never overwrites an existing one.
import { describe, expect, it, vi } from 'vitest';
import { newSchedule, scheduleDocFile, schedulePath } from '../src/schedule/newschedule';
import { scheduleFromFile } from '../src/schedule/nodes';
import { EMPTY_SCHEDULE, fs, type ScheduleState, type Task } from '../src/schedule/state';
import { BUNDLED_SCHEMAS } from '../src/model/schemas';

const T = (id: string, over: Partial<Task> = {}): Task => ({
  id, name: id, phase: '', start: '2026-11-02', duration: 5, deps: [], rule: null, elements: [], ...over,
});
const STATE: ScheduleState = {
  calendar: { workdays: [1, 2, 3, 4, 5], holidays: [] },
  tasks: [T('tk-1', { name: 'Foundations', phase: 'Structure' }), T('tk-2', { duration: 3, deps: [fs('tk-1')] })],
};

describe('schedulePath', () => {
  it('puts the work-schedule next to the geometry', () => {
    expect(schedulePath('C:/p/S-0001.ifcx')).toBe('C:/p/S-0001.work-schedule.ifcx');
    expect(schedulePath('C:/p/02_SHARED/STR/S.ifcx')).toBe('C:/p/02_SHARED/STR/S.work-schedule.ifcx');
  });
});

describe('scheduleDocFile', () => {
  const f = scheduleDocFile('C:/p/S-0001.ifcx', './S-0001.ifcx', STATE);
  const uris = f.imports.map((i) => i.uri);

  it('imports the bundled schemas and then the file it hangs off', () => {
    expect(uris.slice(0, Object.keys(BUNDLED_SCHEMAS).length)).toEqual(Object.keys(BUNDLED_SCHEMAS));
    expect(uris.at(-1)).toBe('./S-0001.ifcx');
  });

  it('holds a valid schedule in its own data', () => {
    expect(scheduleFromFile(f)).toEqual({ state: STATE, root: 'schedule-S-0001' });
    expect(f.header.id).toBe('S-0001.work-schedule');
  });
});

describe('newSchedule', () => {
  const io = (over: Partial<Parameters<typeof newSchedule>[1]> = {}) => ({
    exists: vi.fn(async () => false),
    write: vi.fn(async () => {}),
    open: vi.fn(async () => {}),
    confirm: vi.fn(async () => true),
    ...over,
  });
  const spy = (f: unknown) => f as ReturnType<typeof vi.fn>;

  it('imports ./S.budget.ifcx when it exists and opens the new file', async () => {
    const h = io({ exists: vi.fn(async (p: string) => p === 'C:/p/S.budget.ifcx') });
    expect(await newSchedule('C:/p/S.ifcx', h)).toBe('created');
    const [path, text] = spy(h.write).mock.calls[0] as [string, string];
    expect(path).toBe('C:/p/S.work-schedule.ifcx');
    expect(text).toContain('\n  "');
    const file = JSON.parse(text);
    expect(file.imports.at(-1).uri).toBe('./S.budget.ifcx');
    expect(scheduleFromFile(file)!.state).toEqual(EMPTY_SCHEDULE);
    expect(spy(h.open)).toHaveBeenCalledWith('C:/p/S.work-schedule.ifcx');
  });

  it('imports ./S.ifcx when there is no budget', async () => {
    const h = io();
    expect(await newSchedule('C:/p/S.ifcx', h)).toBe('created');
    const file = JSON.parse((spy(h.write).mock.calls[0] as [string, string])[1]);
    expect(file.imports.at(-1).uri).toBe('./S.ifcx');
  });

  it('from an open budget it goes next to the geometry and imports that budget', async () => {
    const h = io({ exists: vi.fn(async (p: string) => p === 'C:/p/S.budget.ifcx') });
    expect(await newSchedule('C:/p/S.budget.ifcx', h)).toBe('created');
    const [path, text] = spy(h.write).mock.calls[0] as [string, string];
    expect(path).toBe('C:/p/S.work-schedule.ifcx');
    expect(JSON.parse(text).imports.at(-1).uri).toBe('./S.budget.ifcx');
  });

  it('an existing schedule is not overwritten: it asks and opens it', async () => {
    const h = io({ exists: vi.fn(async () => true) });
    expect(await newSchedule('C:/p/S.ifcx', h)).toBe('opened');
    expect(spy(h.confirm)).toHaveBeenCalledWith('S.work-schedule.ifcx already exists. Open it?', 'Open');
    expect(spy(h.write)).not.toHaveBeenCalled();
    expect(spy(h.open)).toHaveBeenCalledWith('C:/p/S.work-schedule.ifcx');
  });

  it('refusing to open an existing schedule cancels', async () => {
    const h = io({ exists: vi.fn(async () => true), confirm: vi.fn(async () => false) });
    expect(await newSchedule('C:/p/S.ifcx', h)).toBe('cancelled');
    expect(spy(h.write)).not.toHaveBeenCalled();
    expect(spy(h.open)).not.toHaveBeenCalled();
  });
});
