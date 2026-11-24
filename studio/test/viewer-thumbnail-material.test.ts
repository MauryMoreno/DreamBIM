import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { thumbMaterial } from '../src/render/viewer/thumbnails';

const textured = (loaded: boolean) => {
  const map = new THREE.Texture(loaded ? ({ width: 4, height: 4 } as unknown as HTMLImageElement) : undefined);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, map, normalMap: new THREE.Texture() });
  m.userData.shadeColor = [0.62, 0.16, 0.05];
  return m;
};

describe('thumbMaterial', () => {
  it('a texture still loading is drawn with its IFC color, not black', () => {
    const base = textured(false);
    const m = thumbMaterial(base) as THREE.MeshStandardMaterial;
    expect(m).not.toBe(base);
    expect(m.map).toBeNull();
    expect(m.normalMap).toBeNull();
    expect(m.color.getHex()).toBe(new THREE.Color(0.62, 0.16, 0.05).convertSRGBToLinear().getHex());
    expect(thumbMaterial(base)).toBe(m); // one stand-in per material
  });

  it('a loaded texture and a material without texture are used as they are', () => {
    const loaded = textured(true);
    expect(thumbMaterial(loaded)).toBe(loaded);
    const plain = new THREE.MeshStandardMaterial({ color: 0xff0000 });
    expect(thumbMaterial(plain)).toBe(plain);
  });
});
