import { describe, expect, it } from 'vitest';
import { brought, hit, showLabel, zoomAt, type ViewXf } from '../src/composer/filegraph-geom';
import type { FileGraph, GraphNode } from '../src/composer/filegraph';
import type { LaidNode } from '../src/composer/filegraph-layout';

const node = (key: string, group: GraphNode['group'] = 'other'): GraphNode => ({
  key, name: key, label: key, group, depth: 1,
});

// the Task 2 diamond: root -> a, root -> base, a -> base
const diamond: FileGraph = {
  root: 'root',
  nodes: [node('root', 'fed'), node('a', 'arch'), node('base', 'base')],
  edges: [
    { from: 'root', to: 'a', kind: 'import' },
    { from: 'root', to: 'base', kind: 'import' },
    { from: 'a', to: 'base', kind: 'import' },
  ],
};

const laid = (key: string, x: number, y: number, r = 9): LaidNode => ({ ...node(key), x, y, r });

describe('brought', () => {
  it('is the node and everything it reaches', () => {
    expect(brought(diamond, 'a')).toEqual(new Set(['a', 'base']));
    expect(brought(diamond, 'base')).toEqual(new Set(['base']));
    expect(brought(diamond, 'root')).toEqual(new Set(['root', 'a', 'base']));
  });
});

describe('hit', () => {
  const xf: ViewXf = { x: 100, y: 50, k: 2 };
  // screens: big (100, 50) r 18 + 4 slack; small (160, 50) r 8 + 4 slack
  const nodes = [laid('big', 0, 0, 9), laid('small', 30, 0, 4)];

  it('finds a node at its screen center and nothing 20px away', () => {
    expect(hit(nodes, xf, 100, 50)!.key).toBe('big');
    expect(hit(nodes, xf, 129, 50)).toBeNull(); // 20 px past the radius: out for both
    expect(hit(nodes, xf, 160, 50)!.key).toBe('small');
  });

  it('the 4px slack lets a near miss hit', () => {
    expect(hit(nodes, xf, 120, 50)!.key).toBe('big'); // 2 px past the drawn radius
  });

  it('topmost wins where nodes overlap', () => {
    const overlapped = [laid('big', 0, 0, 9), laid('small', 8, 0, 4)]; // screen 116: inside big
    expect(hit(overlapped, xf, 116, 50)!.key).toBe('small');
  });
});

describe('zoomAt', () => {
  it('keeps the world point under the cursor fixed and clamps k', () => {
    const xf: ViewXf = { x: 0, y: 0, k: 1 };
    const z = zoomAt(xf, 200, 100, 2);
    expect(z).toEqual({ x: -200, y: -100, k: 2 }); // world (200,100) stays at screen (200,100)
    expect(hit([laid('n', 200, 100)], z, 200, 100)).not.toBeNull();
    expect(zoomAt({ x: 0, y: 0, k: 0.1 }, 0, 0, 0.01).k).toBe(0.05);
    expect(zoomAt({ x: 0, y: 0, k: 5 }, 0, 0, 5).k).toBe(8);
  });
});

describe('showLabel', () => {
  const arch: LaidNode = { ...node('a.ifcx', 'arch'), x: 0, y: 0, r: 9 };
  const lib: LaidNode = { ...node('lib.ifcx', 'library'), x: 0, y: 0, r: 2.5 };
  it('always for the root and project models, and for the rest when zoomed in', () => {
    expect(showLabel(arch, 'x', 0.3)).toBe(true);
    expect(showLabel({ ...arch, key: 'root', group: 'base' }, 'root', 0.1)).toBe(true);
    expect(showLabel(lib, 'root', 1)).toBe(false);
    expect(showLabel(lib, 'root', 2)).toBe(true);
    expect(showLabel({ ...lib, key: 'root' }, 'root', 0.1)).toBe(true); // the root always
  });
});
