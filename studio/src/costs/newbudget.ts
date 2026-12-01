// New Budget: the file `<model>.budget.ifcx` next to the geometry — a plain IFCx (no Studio marker) that imports the
// bundled schemas, the geometry and a prices file, and defines the root of the model's cost system. Pure builder +
// one injected flow: the Costs mode supplies the pickers, the disk and the open call.
import { CODE_VALUE_SCHEMAS } from '../classification/system';
import { linkUri } from '../composer/uri';
import { fileName } from '../model/open';
import { BUNDLED_SCHEMAS } from '../model/schemas';
import type { IfcxFile } from '../ifcx/types';
import { COST_CODE_ATTRIBUTE, K_COST_SYSTEM } from './system';

/** `C:/p/S-0001.ifcx` → `C:/p/S-0001.budget.ifcx`. */
export function budgetPath(geometryPath: string): string {
  return `${geometryPath.replace(/\.ifcx$/i, '')}.budget.ifcx`;
}

/** The root's path and id: `costs-<model stem>`. */
const stemOf = (geometryPath: string): string => fileName(geometryPath).replace(/\.ifcx$/i, '');

/** A budget that imports the geometry and one prices file and holds the empty cost system of the model. */
export function budgetFile(geometryPath: string, pricePath: string): IfcxFile {
  const stem = stemOf(geometryPath);
  const root = { path: `costs-${stem}`, attributes: { [K_COST_SYSTEM]: { id: `costs-${stem}`, name: `${stem} — Budget`, attribute: COST_CODE_ATTRIBUTE, currency: 'USD' } } };
  return {
    header: { id: `${stem}.budget.ifcx`, ifcxVersion: 'ifcx_alpha', dataVersion: '1.0.0', author: 'Dream BIM', timestamp: new Date().toISOString() },
    imports: [...Object.keys(BUNDLED_SCHEMAS).map((uri) => ({ uri })), { uri: `./${fileName(geometryPath)}` }, { uri: linkUri(geometryPath, pricePath) }],
    schemas: {
      [K_COST_SYSTEM]: { value: { dataType: 'Object' } },
      [COST_CODE_ATTRIBUTE]: { value: { dataType: 'Object' } },
      ...CODE_VALUE_SCHEMAS,
    },
    data: [root],
  };
}

/** What the caller gives: price-file picker, disk and opening. */
export interface BudgetIo {
  pickPrices(): Promise<string | null>;
  exists(p: string): Promise<boolean>;
  write(p: string, text: string): Promise<void>;
  open(p: string): Promise<void>;
  confirm(msg: string, ok: string): Promise<boolean>;
}

/**
 * Creates the budget of `geometryPath` and opens it. An existing budget is never overwritten: it asks to open it
 * instead ('opened'), or 'cancelled' when refused or when the price file is not chosen.
 */
export async function newBudget(geometryPath: string, io: BudgetIo): Promise<'created' | 'opened' | 'cancelled'> {
  const at = budgetPath(geometryPath);
  if (await io.exists(at)) {
    if (!(await io.confirm(`${fileName(at)} already exists. Open it?`, 'Open'))) return 'cancelled';
    await io.open(at);
    return 'opened';
  }
  const prices = await io.pickPrices();
  if (prices === null) return 'cancelled';
  await io.write(at, JSON.stringify(budgetFile(geometryPath, prices), null, 2));
  await io.open(at);
  return 'created';
}
