import { modelColor } from '../materials/nodes';
import { assignTo, elementMaterial, newMaterialNode } from '../materials/overs';
import { ForeignSession } from '../modeling/foreign';
import type { EditSession } from '../modeling/session';
import type { DocumentContext } from './context';

/**
 * The assignments of the legacy `*.materials.ifcx` move to `inherits.material` in the over
 * layer of the document (their colors are discarded). A code without a node is created as a new material. It is not a
 * history step: it leaves the document with changes and warns.
 */
export async function migrateLegacyAssignments(ctx: DocumentContext, s: EditSession, assign: Record<string, string>, file: string): Promise<void> {
  const result = ctx.state.shown?.result;
  if (!result) return;
  const materials = ctx.materials;
  const nodes = materials.composedMaterialNodes;
  const elements = materials.elementsByEditPath(result);
  const made = new Map<string, string>();
  let overs = materials.docOvers();
  let converted = 0;
  for (const [ep, code] of Object.entries(assign)) {
    const el = elements.get(ep);
    if (!el) continue;
    let path = nodes.find((n) => n.def.code === code)?.path ?? made.get(code);
    let withNode = overs;
    if (!path) {
      const fresh = newMaterialNode({ name: code, code, color: modelColor(code), opacity: 1 });
      withNode = [...overs, fresh];
      path = fresh.path;
    }
    const next = assignTo(withNode, ep, { node: path, code }, elementMaterial(el, result));
    if (next === withNode) continue;
    made.set(code, path);
    overs = next;
    converted++;
  }
  if (!converted) return;
  materials.setDocOvers(overs);
  s.dirty = true;
  ctx.state.version = ctx.state.nextVersion++;
  if (s instanceof ForeignSession) {
    ctx.stack.writeMeta(s);
    await ctx.stack.recompose();
  } else await ctx.stack.refresh(s, true);
  ctx.d.toast(`Converted ${converted} material assignment${converted === 1 ? '' : 's'} from ${file}; its colors are no longer used`, 'info');
}
