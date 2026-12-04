// The schedule as the open document: a foreign IFCx whose own file has an IfcWorkSchedule node is the schedule
// file. Its edits are a history step on that file (Save writes it), never on the geometry or budget it imports.
import type { ComposeResult } from '../ifcx/compose';
import type { IfcxFile } from '../ifcx/types';
import { NOT_EDITABLE } from '../ribbon/filemenu';
import { ForeignSession } from '../modeling/foreign';
import { scheduleRoot } from '../schedule/nodes';
import type { DocumentContext } from './context';

export class ScheduleDocService {
  constructor(private readonly ctx: DocumentContext) {}

  /** Is the open document a schedule: a foreign IFCx whose own data has a node with the IfcWorkSchedule root? */
  isScheduleDoc(): boolean {
    const s = this.ctx.state.current;
    return s instanceof ForeignSession && scheduleRoot(s.source) !== null;
  }

  /** A history step on the file of the open foreign IFCx; `change` returns it new, or a text with the reason. Save writes it. */
  changeDocumentFile(label: string, change: (file: IfcxFile) => IfcxFile | string): Promise<boolean> {
    return this.editSource(label, (file) => change(file));
  }

  private editSource(label: string, change: (file: IfcxFile, result: ComposeResult) => IfcxFile | string): Promise<boolean> {
    return this.ctx.materials.overChange(label, (overs, result) => {
      const s = this.ctx.state.current;
      if (!(s instanceof ForeignSession)) return NOT_EDITABLE;
      const next = change(s.source, result);
      if (typeof next === 'string') return next;
      if (next === s.source) return overs;
      return { overs, source: next };
    });
  }
}
