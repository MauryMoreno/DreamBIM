// Pure geometry of the graph view: transform, hit-testing, zoom anchoring and the reach set.
// No DOM, so the interaction math is testable without a canvas.
import type { FileGraph } from './filegraph';
import type { LaidNode } from './filegraph-layout';

/** screen = world * k + (x, y). */
export interface ViewXf {
  x: number;
  y: number;
  k: number;
}

const K_MIN = 0.05;
const K_MAX = 8;

/** Groups whose file name matters at any zoom: the federated models of the project. */
const PROJECT_GROUPS = new Set(['base', 'arch', 'str', 'mep', 'fed']);
const LABEL_ZOOM = 1.5;
const HIT_SLACK = 4; // px

/** The node itself and everything it brings (walks the graph forward). */
export function brought(g: FileGraph, key: string): Set<string> {
  const out = new Set<string>([key]);
  const stack = [key];
  while (stack.length) {
    const at = stack.pop()!;
    for (const e of g.edges) if (e.from === at && !out.has(e.to)) (out.add(e.to), stack.push(e.to));
  }
  return out;
}

/** The topmost node whose radius (+4px slack) covers the screen point. */
export function hit(nodes: LaidNode[], xf: ViewXf, sx: number, sy: number): LaidNode | null {
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i];
    const dx = n.x * xf.k + xf.x - sx;
    const dy = n.y * xf.k + xf.y - sy;
    if (dx * dx + dy * dy <= (n.r * xf.k + HIT_SLACK) ** 2) return n;
  }
  return null;
}

/** Zoom keeping the world point under the cursor fixed; k clamped to [0.05, 8]. */
export function zoomAt(xf: ViewXf, sx: number, sy: number, factor: number): ViewXf {
  const k = Math.min(K_MAX, Math.max(K_MIN, xf.k * factor));
  return { k, x: sx - ((sx - xf.x) / xf.k) * k, y: sy - ((sy - xf.y) / xf.k) * k };
}

/** Labels: the root and the project models always; the rest when the view is zoomed in. */
export function showLabel(n: LaidNode, root: string, k: number): boolean {
  if (n.key === root || PROJECT_GROUPS.has(n.group)) return true;
  return k >= LABEL_ZOOM;
}
