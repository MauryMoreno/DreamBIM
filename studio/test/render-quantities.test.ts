import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { measureGeometry, texturedGeometry } from '../src/render/geometry';
import { ViewerQuantities } from '../src/render/viewer/quantities';
import type { ComposedNode } from '../src/ifcx/types';

describe('measureGeometry', () => {
  it('2 x 3 x 4 box: 24 m³ and 52 m², wherever it is', () => {
    for (const offset of [[0, 0, 0], [100, -50, 7]]) {
      const g = new THREE.BoxGeometry(2, 3, 4).translate(offset[0], offset[1], offset[2]);
      const m = measureGeometry(g);
      expect(m.volume).toBeCloseTo(24, 6);
      expect(m.area).toBeCloseTo(52, 6);
    }
  });

  it('it gives the same with the UV variant (without indices)', () => {
    const g = new THREE.BoxGeometry(2, 3, 4);
    const m = measureGeometry(texturedGeometry(g));
    expect(m.volume).toBeCloseTo(24, 6);
    expect(m.area).toBeCloseTo(52, 6);
  });

  it('cilindro: se acerca a π r² h al refinar', () => {
    const m = measureGeometry(new THREE.CylinderGeometry(1, 1, 2, 256));
    expect(m.volume).toBeCloseTo(Math.PI * 2, 2);
  });
});

describe('ViewerQuantities: parts', () => {
  const M = 'bsi::ifc::material';
  function setup(elementMat: string | null, meshMat: string | null) {
    const el = new THREE.Group();
    el.userData = { path: '/el', ownClass: 'IfcWall' };
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    mesh.userData = { path: '/el/m1' };
    el.add(mesh);
    el.updateMatrixWorld(true);
    const nodes = new Map<string, ComposedNode>([
      ['/el', { path: '/el', name: 'Wall', attributes: elementMat ? { [M]: { code: elementMat } } : {}, parent: null } as unknown as ComposedNode],
      ['/el/m1', { path: '/el/m1', name: 'M1', attributes: meshMat ? { [M]: { code: meshMat } } : {}, parent: null } as unknown as ComposedNode],
    ]);
    const core = { pickables: [mesh], nodes, objects: new Map() } as never;
    return new ViewerQuantities(core).quantities(false);
  }

  it('each row carries the path of its mesh', () => {
    const [row] = setup(null, null);
    expect(row.mesh).toBe('/el/m1');
    expect(row.element).toBe('/el');
  });

  it('the mesh material wins over the element one in the row', () => {
    const [row] = setup('A', 'B');
    expect(row.materialCode).toBe('B');
    expect(row.material).toBe('B');
  });
});
