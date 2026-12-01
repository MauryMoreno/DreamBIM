// Force layout (constellation) for the file graph: d3-force stepped manually, a few ticks per
// animation frame, so a big graph never blocks the UI. Root pinned at the origin.
import { forceCollide, forceLink, forceManyBody, forceSimulation, type Simulation } from 'd3-force';
import type { FileGraph, GraphEdge, GraphNode } from './filegraph';
import type { FileGroup } from './filegraph-groups';

export interface LaidNode extends GraphNode {
  x: number;
  y: number;
  r: number;
  fx?: number | null;
  fy?: number | null;
}

export interface GraphLayout {
  nodes: LaidNode[];
  byKey: Map<string, LaidNode>;
  /** Advances `ticks` iterations; false once the simulation has settled. */
  step(ticks?: number): boolean;
  drag(key: string, x: number, y: number): void;
  release(key: string): void;
  stop(): void;
}

/** Node radius by group; the root is drawn bigger whatever its group (applied in createLayout). */
export const NODE_RADIUS: Record<FileGroup, number> = {
  base: 9, arch: 9, str: 9, mep: 9, fed: 9, ref: 6, sidecar: 4, schemas: 6, library: 2.5, other: 6,
};

const ROOT_RADIUS = 14;

interface LayoutLink {
  source: string | LaidNode;
  target: string | LaidNode;
  kind: GraphEdge['kind'];
}

export function createLayout(g: FileGraph): GraphLayout {
  const nodes: LaidNode[] = g.nodes.map((n) => ({
    ...n,
    x: NaN,
    y: NaN,
    r: n.key === g.root ? ROOT_RADIUS : NODE_RADIUS[n.group],
  }));
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const root = byKey.get(g.root);
  if (root) root.fx = root.fy = 0;
  const links: LayoutLink[] = g.edges
    .filter((e) => byKey.has(e.from) && byKey.has(e.to))
    .map((e) => ({ source: e.from, target: e.to, kind: e.kind }));
  const groupOf = (v: string | LaidNode): FileGroup | undefined => (typeof v === 'string' ? byKey.get(v)?.group : v.group);

  const sim: Simulation<LaidNode, LayoutLink> = forceSimulation<LaidNode>(nodes)
    .force(
      'link',
      forceLink<LaidNode, LayoutLink>(links)
        .id((d) => d.key)
        .distance((l) => (groupOf(l.target) === 'library' ? 18 : 60)),
    )
    .force('charge', forceManyBody<LaidNode>().strength((d) => (d.group === 'library' ? -6 : -120)))
    .force('collide', forceCollide<LaidNode>((d) => d.r + 1))
    .stop(); // the view drives the ticks; no internal timer ever runs

  const warm = () => sim.alpha(Math.max(sim.alpha(), 0.3));
  return {
    nodes,
    byKey,
    step: (ticks = 1) => {
      sim.tick(ticks);
      return sim.alpha() >= sim.alphaMin();
    },
    drag: (key, x, y) => {
      const n = byKey.get(key);
      if (!n || n === root) return; // the root stays at the center
      n.fx = x;
      n.fy = y;
      warm();
    },
    release: (key) => {
      const n = byKey.get(key);
      if (!n || n === root) return;
      n.fx = n.fy = null;
      warm();
    },
    stop: () => sim.stop(),
  };
}
