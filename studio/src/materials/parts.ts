// Parts of an element (the meshes it is drawn with), for assigning a material to each one. Pure: no DOM or viewer.
import type { ComposedNode } from '../ifcx/types';
import type { LoadedModel } from '../model/load';
import type { QuantityRow } from '../render/viewer';
import { NO_MATERIAL } from './catalog';
import { K_DIFFUSE, rgbToHex } from './nodes';

/** Colour of a part that has no colour of its own (the grey of "no material"). */
const NEUTRAL = NO_MATERIAL.color;

export interface Part {
  /** Composed path of the mesh. */
  path: string;
  /** "Part N", in row order. */
  label: string;
  /** Name of the mesh node (the tooltip). */
  name: string;
  /** Colour it is drawn with: the nearest diffuse colour of the mesh or its ancestors. */
  color: string;
  materialCode: string | null;
}

/** Colour of the nearest node (the mesh or an ancestor) that has a diffuse colour, as the renderer looks it up. */
function colorOf(node: ComposedNode | undefined): string {
  for (let n = node ?? null; n; n = n.parent) {
    const c = n.attributes[K_DIFFUSE];
    if (Array.isArray(c) && c.length >= 3) return rgbToHex(c as number[]);
  }
  return NEUTRAL;
}

/** The parts of an element, in the order of the rows; [] if it has none. */
export function partsOf(rows: readonly QuantityRow[], element: string, model: LoadedModel | null): Part[] {
  const seen = new Set<string>();
  const out: Part[] = [];
  for (const r of rows) {
    if (r.element !== element || seen.has(r.mesh)) continue;
    seen.add(r.mesh);
    const node = model?.result.byPath.get(r.mesh);
    out.push({
      path: r.mesh,
      label: `Part ${out.length + 1}`,
      name: node?.name || r.mesh.split('/').filter(Boolean).at(-1) || r.mesh,
      color: colorOf(node),
      materialCode: r.materialCode,
    });
  }
  return out;
}

/** The element a mesh belongs to according to the rows (null if it is none's). */
export function elementOfMesh(rows: readonly QuantityRow[], mesh: string): string | null {
  return rows.find((r) => r.mesh === mesh)?.element ?? null;
}
