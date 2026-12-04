// New Schedule: the file `<model>.work-schedule.ifcx` next to the geometry — a plain IFCx that imports the
// bundled schemas and the budget (or the geometry) and holds an IfcWorkSchedule root. Pure builder + one
// injected flow: the Schedule mode supplies the disk and the open call.
import { fileName } from '../model/open';
import { BUNDLED_SCHEMAS } from '../model/schemas';
import type { IfcxFile } from '../ifcx/types';
import { scheduleToFile } from './nodes';
import { EMPTY_SCHEDULE, type ScheduleState } from './state';

/** `C:/p/S-0001.ifcx` → `C:/p/S-0001.work-schedule.ifcx`. */
export function schedulePath(geometryPath: string): string {
  return `${geometryPath.replace(/\.ifcx$/i, '')}.work-schedule.ifcx`;
}

/** A schedule file next to the geometry: bundled schemas, then the file it imports, and the schedule in its own data. */
export function scheduleDocFile(geometryPath: string, importUri: string, state: ScheduleState): IfcxFile {
  const stem = fileName(geometryPath).replace(/\.ifcx$/i, '');
  const file = scheduleToFile(state, { root: `schedule-${stem}`, title: stem });
  return {
    ...file,
    imports: [...Object.keys(BUNDLED_SCHEMAS).map((uri) => ({ uri })), { uri: importUri }],
  };
}

/** What the caller gives: disk and opening. */
export interface ScheduleIo {
  exists(p: string): Promise<boolean>;
  write(p: string, text: string): Promise<void>;
  open(p: string): Promise<void>;
  confirm(msg: string, ok: string): Promise<boolean>;
}

/**
 * Creates the schedule of the geometry of `docPath` (itself, or the one of an open budget) and opens it. It imports `./<model>.budget.ifcx` when it exists, else
 * `./<model>.ifcx`. An existing schedule is never overwritten: it asks to open it instead ('opened'), or
 * 'cancelled' when refused.
 */
export async function newSchedule(docPath: string, io: ScheduleIo): Promise<'created' | 'opened' | 'cancelled'> {
  // from an open budget (`S.budget.ifcx`) the schedule still goes next to its geometry `S.ifcx`
  const geometryPath = docPath.replace(/\.budget\.ifcx$/i, '.ifcx');
  const at = schedulePath(geometryPath);
  if (await io.exists(at)) {
    if (!(await io.confirm(`${fileName(at)} already exists. Open it?`, 'Open'))) return 'cancelled';
    await io.open(at);
    return 'opened';
  }
  const budget = `${geometryPath.replace(/\.ifcx$/i, '')}.budget.ifcx`;
  const importUri = `./${fileName((await io.exists(budget)) ? budget : geometryPath)}`;
  await io.write(at, JSON.stringify(scheduleDocFile(geometryPath, importUri, EMPTY_SCHEDULE), null, 2));
  await io.open(at);
  return 'created';
}
