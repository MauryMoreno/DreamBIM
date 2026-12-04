// The cost assignment layer (`<model>.cost-assignment.ifcx`): one node per element that inherits the node of its
// code (`inherits.costs`). This way the model stays geometry only and the code of each element lives in its layer,
// like the materials. Assigning also removes the Spanish `inherits.costos` a file may still carry.
// Pure: it receives and returns files without mutating them (the same file = nothing to change).
import type { IfcxFile, IfcxNode } from '../ifcx/types';

/** Key of `inherits` with which an element references its cost code. */
export const INHERIT_COSTS = 'costs';
/** Key of the Spanish format: only read; assigning on a node that has it removes it. */
export const INHERIT_COSTS_LEGACY = 'costos';

/**
 * The uri of the assignment layer of the model `docName` (`casa.ifcx`), next to it. What the model imports decides; if
 * it imports neither name, a file that `exists` decides (the English name first); with nothing, the English name.
 */
export async function assignmentUri(docName: string, imported: readonly string[], exists: (uri: string) => Promise<boolean>): Promise<string> {
  const stem = docName.replace(/\.ifcx$/i, '');
  const current = `${stem}.cost-assignment.ifcx`;
  const legacy = `${stem}.costos-asignacion.ifcx`;
  if (imported.includes(current)) return current;
  if (imported.includes(legacy)) return legacy;
  if (await exists(current)) return current;
  return (await exists(legacy)) ? legacy : current;
}

/** An empty assignment file. */
export function emptyAssignment(id: string): IfcxFile {
  return {
    header: { id, ifcxVersion: 'ifcx_alpha', dataVersion: '1.0.0', author: 'Dream BIM', timestamp: new Date().toISOString() },
    imports: [],
    schemas: {},
    data: [],
  };
}

/** Gives those elements (edit paths) the inheritance of the node `codePath`, or with null removes it. */
export function assignCost(file: IfcxFile, editPaths: string[], codePath: string | null): IfcxFile {
  const data = [...file.data];
  let changed = false;
  for (const path of new Set(editPaths)) {
    const at = data.findIndex((n) => n.path === path);
    const prev: IfcxNode | undefined = at >= 0 ? data[at] : undefined;
    if ((prev?.inherits?.[INHERIT_COSTS] ?? null) === codePath && !(INHERIT_COSTS_LEGACY in (prev?.inherits ?? {}))) continue;
    changed = true;
    const inherits: Record<string, string | null> = { ...prev?.inherits };
    delete inherits[INHERIT_COSTS_LEGACY];
    if (codePath === null) delete inherits[INHERIT_COSTS];
    else inherits[INHERIT_COSTS] = codePath;
    const { inherits: _old, ...rest } = prev ?? { path };
    const next: IfcxNode = { ...rest, ...(Object.keys(inherits).length ? { inherits } : {}) };
    // un nodo que se queda sin nada que decir sobra
    const empty = Object.keys(next).length === 1;
    if (at >= 0) {
      if (empty) data.splice(at, 1);
      else data[at] = next;
    } else if (!empty) data.push(next);
  }
  return changed ? { ...file, data } : file;
}
