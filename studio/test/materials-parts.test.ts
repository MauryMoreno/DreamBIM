import { describe, expect, it } from 'vitest';
import type { ComposedNode } from '../src/ifcx/types';
import type { LoadedModel } from '../src/model/load';
import type { QuantityRow } from '../src/render/viewer';
import { elementOfMesh, partsOf } from '../src/materials/parts';

const D = 'bsi::ifc::presentation::diffuseColor';
function tree(spec: Record<string, { parent?: string; name?: string; color?: number[] }>): LoadedModel {
  const byPath = new Map<string, ComposedNode>();
  for (const [path, s] of Object.entries(spec)) {
    byPath.set(path, { path, name: s.name ?? path, origin: path, attributes: s.color ? { [D]: s.color } : {}, children: [], parent: null } as unknown as ComposedNode);
  }
  for (const [path, s] of Object.entries(spec)) if (s.parent) byPath.get(path)!.parent = byPath.get(s.parent)!;
  return { result: { byPath } } as unknown as LoadedModel;
}
const row = (element: string, mesh: string, materialCode: string | null = null): QuantityRow => ({
  element, mesh, name: element, cls: 'IfcLightFixture', storey: 'L1', material: '', materialCode, box: [0, 0, 0, 1, 1, 1], volume: 1, area: 1,
});

describe('partsOf', () => {
  const model = tree({
    '/lamp': {},
    '/lamp/a': { parent: '/lamp', name: 'IfcSurfaceStyleRendering_1', color: [1, 0, 0] },
    '/lamp/b': { parent: '/lamp', name: 'IfcSurfaceStyleRendering_2', color: [0, 1, 0] },
    '/lamp/c': { parent: '/lamp', name: 'IfcSurfaceStyleRendering_3' },
    '/wall': {},
    '/wall/w': { parent: '/wall', name: 'wall mesh', color: [0, 0, 1] },
    '/wall/win': { parent: '/wall' },
    '/wall/win/g': { parent: '/wall/win', name: 'glass' },
  });

  it('three meshes of one element are Part 1..3 in row order', () => {
    const rows = [row('/lamp', '/lamp/a'), row('/lamp', '/lamp/b'), row('/lamp', '/lamp/c')];
    const parts = partsOf(rows, '/lamp', model);
    expect(parts.map((p) => [p.path, p.label, p.name, p.color])).toEqual([
      ['/lamp/a', 'Part 1', 'IfcSurfaceStyleRendering_1', '#ff0000'],
      ['/lamp/b', 'Part 2', 'IfcSurfaceStyleRendering_2', '#00ff00'],
      ['/lamp/c', 'Part 3', 'IfcSurfaceStyleRendering_3', '#b0b0b0'],
    ]);
  });

  it('an element whose mesh is its own node has one part with its own path', () => {
    const parts = partsOf([row('/lamp', '/lamp')], '/lamp', model);
    expect(parts).toHaveLength(1);
    expect(parts[0]).toMatchObject({ path: '/lamp', label: 'Part 1' });
  });

  it('meshes of another element (a window in a wall) are not parts of the wall', () => {
    const rows = [row('/wall', '/wall/w'), row('/wall/win', '/wall/win/g')];
    expect(partsOf(rows, '/wall', model).map((p) => p.path)).toEqual(['/wall/w']);
    expect(elementOfMesh(rows, '/wall/win/g')).toBe('/wall/win');
    expect(elementOfMesh(rows, '/nope')).toBeNull();
  });

  it('materialCode comes from the row and repeated meshes count once', () => {
    const rows = [row('/lamp', '/lamp/a', 'C30'), row('/lamp', '/lamp/a', 'C30'), row('/lamp', '/lamp/b')];
    const parts = partsOf(rows, '/lamp', model);
    expect(parts.map((p) => p.materialCode)).toEqual(['C30', null]);
  });

  it('colour of a part without its own comes from the nearest ancestor', () => {
    const m = tree({ '/e': { color: [0, 0, 1] }, '/e/x': { parent: '/e' } });
    expect(partsOf([row('/e', '/e/x')], '/e', m)[0].color).toBe('#0000ff');
  });

  it('without a model, the colour is neutral grey and the name is the last path segment', () => {
    const p = partsOf([row('/e', '/e/x')], '/e', null)[0];
    expect(p).toMatchObject({ color: '#b0b0b0', name: 'x' });
  });
});
