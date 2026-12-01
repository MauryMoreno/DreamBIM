// The budget as the open document: a foreign IFCx whose own file defines a cost system is the costs file.
// Its cost edits and its assignments are written into that file (one more history step that Save writes),
// never into the geometry it imports and never into a `<model>.cost-assignment.ifcx`.
import type { ComposeResult } from '../ifcx/compose';
import type { IfcxFile } from '../ifcx/types';
import { costSystemRoot } from '../costs/system';
import { NOT_EDITABLE } from '../ribbon/filemenu';
import { ForeignSession } from '../modeling/foreign';
import type { DocumentContext } from './context';

export class BudgetService {
  constructor(private readonly ctx: DocumentContext) {}

  /** Is the open document a budget: a foreign IFCx whose own data has a node with the cost-system root? */
  isBudget(): boolean {
    const s = this.ctx.state.current;
    if (!(s instanceof ForeignSession)) return false;
    return s.source.data.some((n) => {
      const v = costSystemRoot(n.attributes);
      return typeof v === 'object' && v !== null && !Array.isArray(v);
    });
  }

  /** A history step on the file of the open foreign IFCx; `change` returns it new, or a text with the reason. Save writes it. */
  changeDocumentFile(label: string, change: (file: IfcxFile) => IfcxFile | string): Promise<boolean> {
    return this.editSource(label, (file) => change(file));
  }

  /** Assignments kept in the budget itself: the same change the sidecar flow applies, on the document's own file. */
  changeCostAssignment(label: string, change: (file: IfcxFile, result: ComposeResult) => IfcxFile | string): Promise<boolean> {
    return this.editSource(label, change);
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
