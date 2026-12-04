import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { texturedGeometry } from '../src/render/geometry';

describe('texturedGeometry', () => {
  it('keeps the smooth normals of a curved mesh instead of faceting it', () => {
    const g = new THREE.SphereGeometry(1, 16, 8); // indexed, with smooth vertex normals
    const t = texturedGeometry(g);
    expect(t.getIndex()).toBeNull();
    expect(t.getAttribute('uv').count).toBe(t.getAttribute('position').count);
    // on a unit sphere the smooth normal of each vertex is its position
    const p = t.getAttribute('position');
    const n = t.getAttribute('normal');
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      a.fromBufferAttribute(p, i).normalize();
      b.fromBufferAttribute(n, i);
      expect(a.dot(b)).toBeGreaterThan(0.999);
    }
  });

  it('computes normals when the source has none', () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
    const t = texturedGeometry(g);
    expect(new THREE.Vector3().fromBufferAttribute(t.getAttribute('normal'), 0).toArray()).toEqual([0, 0, 1]);
  });
});
