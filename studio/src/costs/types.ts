// What Costs mode asks of its host (the controller and the disk) and what the workspace can order. Pure types.
import type { ComposeResult } from '../ifcx/compose';
import type { IfcxFile } from '../ifcx/types';
import type { MaterialDef } from '../materials/state';
import type { QuoteSource } from './quoteparse';

export type ColorBy = 'off' | 'item' | 'cost';

/** What the mode asks of the controller (main.ts connects it to `doc.*`). */
export interface CostsActions {
  materials(): readonly MaterialDef[];
  /**
   * Changes the IFCx file that defines a code (`location`): a history step that recomposes the model and is
   * written on Save (`doc.changeImportedFile`). `change` returns the new file, or a text with the reason.
   */
  saveFile(location: string, label: string, change: (file: IfcxFile) => IfcxFile | string): Promise<boolean>;
  /**
   * Changes the assignment layer (`<model>.cost-assignment.ifcx`), which is created and imported the first time
   * (`doc.changeCostAssignment`).
   */
  assign(label: string, change: (file: IfcxFile, result: ComposeResult) => IfcxFile | string): Promise<boolean>;
  confirm(message: string, ok: string): Promise<boolean>;
  /** Opens a price document (Excel, Word, PDF, image, CSV, text); null if cancelled. */
  openQuote?(): Promise<QuoteSource | null>;
  /** Re-reads by its path the document a price came from. */
  readQuote?(path: string): Promise<QuoteSource>;
  /** true when the open document is itself the costs file: an opened `<model>.budget.ifcx`. */
  isBudget?(): boolean;
  /** Changes the open document itself (a history step Save writes) instead of a file it imports. */
  saveDocument?(label: string, change: (file: IfcxFile) => IfcxFile | string): Promise<boolean>;
  /** New Budget: prices file picker, disk and opening. */
  pickPrices?(): Promise<string | null>;
  existsFile?(p: string): Promise<boolean>;
  writeFile?(p: string, text: string): Promise<void>;
  openDocument?(p: string): Promise<void>;
}

export interface CostsMode {
  /** Content of each slot: 0 = the system tree (left), 1 = Cost (right), 2 = BOQ (bottom). */
  panel(slot: number): HTMLElement | null;
  enter(): void;
  leave(): void;
  /** Recomputes quantities, BOQ and colors (the model changed). */
  refresh(): void;
  selectionChanged(path: string | null): void;
  /** Opens the dialog of the item (or heading line) chosen in the BOQ. */
  editItem(): Promise<void>;
  /** Opens the whole system in the editor (create, change and delete codes) and writes it in a single step. */
  editSystem(): Promise<void>;
  /** Creates `<model>.budget.ifcx` next to the open geometry and opens it. */
  newBudget(): Promise<void>;
  /** Assigns the chosen item to the selected elements. */
  assignToSelection(): Promise<void>;
  /** Removes the code from the selected elements. */
  clearAssignment(): Promise<void>;
  /** A code dropped on an element of the viewer (null: on the empty space). */
  dropCode(code: string, elementPath: string | null): void;
  setColorBy(v: ColorBy): void;
  setEditable(on: boolean): void;
}
