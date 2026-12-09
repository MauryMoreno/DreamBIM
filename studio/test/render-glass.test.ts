import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { isGlassLike, makeGlass, patchGlassShader } from '../src/render/glass';
import { surfaceMaterial } from '../src/render/geometry';
import { thumbMaterial } from '../src/render/viewer/thumbnails';
import type { ComposedNode } from '../src/ifcx/types';

const node = (attributes: Record<string, unknown>): ComposedNode =>
  ({ name: 'n', path: 'p', origin: 'o', attributes, children: [], parent: null }) as unknown as ComposedNode;
const pane = (extra: Record<string, unknown> = {}, opacity = 0.2, roughness = 0.05) => node({
  'gltf::material': {
    pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, opacity], metallicFactor: 0, roughnessFactor: roughness },
    alphaMode: 'BLEND',
    doubleSided: true,
    ...extra,
  },
});

/** Runs a material's onBeforeCompile on three's real standard fragment shader. */
function compiled(m: THREE.Material): string {
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  m.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader.fragmentShader;
}

describe('isGlassLike', () => {
  it('glossy, see-through and not metal is glass; a translucent space, a metal or a matte film is not', () => {
    expect(isGlassLike({ transparent: true, opacity: 0.25, metalness: 0, roughness: 0.05 })).toBe(true);
    expect(isGlassLike({ transparent: true, opacity: 0.3, metalness: 0, roughness: 0.85 })).toBe(false);
    expect(isGlassLike({ transparent: true, opacity: 0.5, metalness: 1, roughness: 0.05 })).toBe(false);
    expect(isGlassLike({ transparent: false, opacity: 1, metalness: 0, roughness: 0.05 })).toBe(false);
  });
});

describe('patchGlassShader', () => {
  it('scales only the diffuse part by the opacity and adds the reflection whole', () => {
    const out = patchGlassShader(THREE.ShaderLib.physical.fragmentShader);
    expect(out).toContain('totalDiffuse * diffuseColor.a + totalSpecular');
    expect(out).toContain('diffuseColor.a = glassAlpha');
    expect(out).not.toContain('vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;');
  });

  it('fails loudly if three no longer has the line it rewrites', () => {
    expect(() => patchGlassShader('void main() {}')).toThrow(/glass/);
  });
});

describe('makeGlass', () => {
  it('premultiplied blending: ONE for the source, ONE_MINUS_SRC_ALPHA for what is behind', () => {
    const m = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.2 });
    makeGlass(m);
    expect(m.blending).toBe(THREE.CustomBlending);
    expect(m.blendSrc).toBe(THREE.OneFactor);
    expect(m.blendDst).toBe(THREE.OneMinusSrcAlphaFactor);
    expect(m.premultipliedAlpha).toBe(false);
    expect(compiled(m)).toContain('glassAlpha');
  });

  it('keeps the anti-repetition patch of a textured pane and runs after it', () => {
    const m = surfaceMaterial(pane({
      pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 0.2], metallicFactor: 0, roughnessFactor: 0.05, baseColorTexture: 'data:image/png;base64,R0==' },
      extras: { ifcxNoTile: { step: [0.25, 0.25] } },
    })) as THREE.MeshStandardMaterial;
    expect(m.customProgramCacheKey()).toBe('ifcx-notile+ifcx-glass');
    expect(compiled(m)).toContain('glassAlpha');
  });
});

describe('surfaceMaterial', () => {
  it('a glossy transparent glTF material becomes reflecting glass', () => {
    const m = surfaceMaterial(pane()) as THREE.MeshStandardMaterial;
    expect(m.userData.glass).toBe(true);
    expect(m.blending).toBe(THREE.CustomBlending);
  });

  it('a matte translucent material stays an ordinary transparent one', () => {
    const m = surfaceMaterial(pane({}, 0.3, 0.85)) as THREE.MeshStandardMaterial;
    expect(m.userData.glass).toBeFalsy();
    expect(m.blending).toBe(THREE.NormalBlending);
  });

  it('the flat stand-in of a pane whose texture has not arrived is glass too', () => {
    const m = surfaceMaterial(pane({
      pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 0.2], metallicFactor: 0, roughnessFactor: 0.05, baseColorTexture: 'data:image/png;base64,R1==' },
    }), { deferTextures: true }) as THREE.MeshStandardMaterial;
    expect(m.userData.standIn).toBe(true);
    expect(m.userData.glass).toBe(true);
  });
});

describe('thumbMaterial', () => {
  it('the stand-in clone of a glass pane is glass again (a clone loses the shader patch)', () => {
    const base = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.2, map: new THREE.Texture() });
    makeGlass(base);
    const m = thumbMaterial(base) as THREE.MeshStandardMaterial;
    expect(m).not.toBe(base);
    expect(compiled(m)).toContain('glassAlpha');
  });
});
