import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { surfaceMaterial } from '../src/render/geometry';
import { loadDetail, type DetailHost, type DetailSwap } from '../src/render/viewer/detail';
import type { ComposedNode } from '../src/ifcx/types';

const node = (path: string, attributes: Record<string, unknown>): ComposedNode =>
  ({ name: path, path, origin: 'o', attributes, children: [], parent: null }) as unknown as ComposedNode;
const textured = (uri: string, extra: Record<string, unknown> = {}) => ({
  'gltf::material': {
    pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.7, baseColorTexture: uri },
  },
  ...extra,
});
const mesh = { points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faceVertexIndices: [0, 1, 2] };

describe('surfaceMaterial with deferTextures', () => {
  it('a textured material whose image has not arrived is drawn with a flat stand-in in its IFC colour', () => {
    const n = node('/a', textured('data:image/png;base64,QQ==', { 'bsi::ifc::presentation::diffuseColor': [0.2, 0.4, 0.6] }));
    const m = surfaceMaterial(n, { deferTextures: true }) as THREE.MeshStandardMaterial;
    expect(m.userData.standIn).toBe(true);
    expect(m.map).toBeNull();
    expect(m.userData.needsUV).toBeFalsy(); // no UV variant: the indexed geometry as it comes
    expect(m.userData.shadeColor).toEqual([0.2, 0.4, 0.6]); // Shaded and Consistent Colors paint the same
    const srgb = m.color.clone().convertLinearToSRGB(); // the IFC colour is sRGB
    expect([srgb.r, srgb.g, srgb.b].map((v) => +v.toFixed(3))).toEqual([0.2, 0.4, 0.6]);
    expect(m.roughness).toBe(0.7);
    // the real one is a different material, with its texture and its UVs
    const real = surfaceMaterial(n) as THREE.MeshStandardMaterial;
    expect(real).not.toBe(m);
    expect(real.map).not.toBeNull();
    expect(real.userData.needsUV).toBe(true);
  });

  it('equal textured materials share one stand-in; a material without textures is never replaced', () => {
    const a = surfaceMaterial(node('/a', textured('data:image/png;base64,Qg==')), { deferTextures: true });
    const b = surfaceMaterial(node('/b', textured('data:image/png;base64,Qg==')), { deferTextures: true });
    expect(a).toBe(b);
    const plain = node('/c', { 'bsi::ifc::presentation::diffuseColor': [0.5, 0.5, 0.5] });
    expect(surfaceMaterial(plain, { deferTextures: true })).toBe(surfaceMaterial(plain));
  });

  it('a transparent textured material keeps its transparency in the stand-in', () => {
    const n = node('/g', {
      'gltf::material': { pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 0.4], baseColorTexture: 'data:image/png;base64,Qw==' } },
    });
    const m = surfaceMaterial(n, { deferTextures: true });
    expect(m.transparent).toBe(true);
    expect(m.depthWrite).toBe(false);
  });
});

function host(nodes: ComposedNode[], extra: Partial<DetailHost> = {}) {
  const commits: DetailSwap[][] = [];
  const h: DetailHost = {
    nodes: new Map(nodes.map((n) => [n.path, n])),
    uploadTexture: vi.fn(),
    compile: vi.fn(async () => {}),
    commit: (s) => commits.push(s),
    nextFrame: () => Promise.resolve(),
    ...extra,
  };
  return { h, commits };
}

const meshOf = (path: string) => {
  const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
  m.userData.path = path;
  return m;
};

describe('loadDetail', () => {
  it('prepares the real material and geometry of each mesh, compiles them and commits once', async () => {
    const n = node('/w', { 'usd::usdgeom::mesh': mesh, 'bsi::ifc::presentation::diffuseColor': [0.3, 0.3, 0.3] });
    const { h, commits } = host([n]);
    const m = meshOf('/w');
    expect(await loadDetail([m], h, () => false)).toBe(true);
    expect(commits).toHaveLength(1);
    expect(commits[0]).toHaveLength(1);
    expect(commits[0][0].mesh).toBe(m);
    expect(commits[0][0].material).toBe(surfaceMaterial(n));
    expect(commits[0][0].geometry.attributes.position.count).toBe(3);
    expect(h.compile).toHaveBeenCalledWith([surfaceMaterial(n)]);
  });

  it('with nothing to swap it still commits (the chosen level of detail arrives that way)', async () => {
    const { h, commits } = host([]);
    expect(await loadDetail([], h, () => false)).toBe(true);
    expect(commits).toEqual([[]]);
  });

  it('a model change before the end cancels it without committing', async () => {
    const n = node('/w', { 'usd::usdgeom::mesh': mesh });
    let cancelled = false;
    const { h, commits } = host([n], { compile: async () => { cancelled = true; } });
    expect(await loadDetail([meshOf('/w')], h, () => cancelled)).toBe(false);
    expect(commits).toHaveLength(0);
  });

  it('if compiling fails, it commits anyway (the programs are compiled on the first frame, as before)', async () => {
    const n = node('/w', { 'usd::usdgeom::mesh': mesh });
    const { h, commits } = host([n], { compile: async () => { throw new Error('no parallel compile'); } });
    expect(await loadDetail([meshOf('/w')], h, () => false)).toBe(true);
    expect(commits).toHaveLength(1);
  });

  it('a mesh whose geometry cannot be read keeps its stand-in; the rest are swapped', async () => {
    const bad = node('/bad', { 'usd::usdgeom::mesh': { points: [[0, 0, 0]], faceVertexIndices: [0, 1, 2] } });
    const ok = node('/ok', { 'usd::usdgeom::mesh': mesh });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { h, commits } = host([bad, ok]);
    await loadDetail([meshOf('/bad'), meshOf('/ok')], h, () => false);
    warn.mockRestore();
    expect(commits[0].map((s) => s.mesh.userData.path)).toEqual(['/ok']);
  });
});
