import { describe, expect, it } from 'vitest';
import { createLayout, NODE_RADIUS } from '../src/composer/filegraph-layout';
import type { FileGraph, GraphEdge, GraphNode } from '../src/composer/filegraph';
import type { FileGroup } from '../src/composer/filegraph-groups';

const node = (key: string, group: FileGroup = 'other', depth = 1): GraphNode => ({
  key,
  name: key.split('/').pop()!,
  label: key,
  group,
  depth,
});

const star = (n: number): FileGraph => {
  const root = node('R.ifcx', 'fed', 0);
  const nodes = [root];
  const edges: GraphEdge[] = [];
  for (let i = 0; i < n; i++) {
    nodes.push(node(`lib/f${i}.ifcx`, 'library', 1));
    edges.push({ from: 'R.ifcx', to: `lib/f${i}.ifcx`, kind: 'payload' });
  }
  return { root: 'R.ifcx', nodes, edges };
};

describe('createLayout', () => {
  it('root is pinned at the origin', () => {
    const g = star(6);
    g.nodes.push(node('A.ifcx', 'arch'));
    g.edges.push({ from: 'A.ifcx', to: 'lib/f0.ifcx', kind: 'import' });
    const l = createLayout(g);
    l.step(50);
    const r = l.byKey.get('R.ifcx')!;
    expect(r.x).toBe(0);
    expect(r.y).toBe(0);
    expect(r.r).toBe(14); // the root is big whatever its group
    expect(l.byKey.get('lib/f0.ifcx')!.r).toBe(NODE_RADIUS.library);
  });

  it('all positions are finite after settling', () => {
    const g = star(150);
    let prev = 'R.ifcx';
    for (let i = 0; i < 149; i++) {
      g.nodes.push(node(`chain/c${i}.ifcx`, 'arch', i + 1));
      g.edges.push({ from: prev, to: `chain/c${i}.ifcx`, kind: 'import' });
      prev = `chain/c${i}.ifcx`;
    }
    expect(g.nodes).toHaveLength(300);
    const l = createLayout(g);
    let ticks = 0;
    while (l.step(30)) {
      ticks += 30;
      if (ticks > 2000) break;
    }
    expect(ticks).toBeLessThan(2000);
    for (const n of l.nodes) {
      expect(Number.isFinite(n.x)).toBe(true);
      expect(Number.isFinite(n.y)).toBe(true);
    }
  });

  it('drag pins and release frees', () => {
    const l = createLayout(star(4));
    l.drag('lib/f0.ifcx', 100, 50);
    expect(l.byKey.get('lib/f0.ifcx')).toMatchObject({ fx: 100, fy: 50 });
    expect(l.step()).toBe(true); // the simulation is warm again after a drag
    l.release('lib/f0.ifcx');
    expect(l.byKey.get('lib/f0.ifcx')!.fx).toBeNull();
    l.drag('R.ifcx', 9, 9);
    l.release('R.ifcx');
    expect(l.byKey.get('R.ifcx')).toMatchObject({ fx: 0, fy: 0 }); // the root never comes loose
    l.stop();
  });
});
