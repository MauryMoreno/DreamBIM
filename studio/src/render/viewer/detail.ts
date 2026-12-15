// Progressive load: the model is first drawn with flat stand-ins for its textured materials (no UVs,
// no images, no extra shaders) and at the original level of detail; this module then prepares, off
// the critical path and in short slices, what is missing: the real materials and their UV geometry,
// the images (decoded and uploaded to the GPU one by one), the shader programs (compiled without
// blocking when the driver allows it), and hands everything over in a single swap.
import * as THREE from 'three';
import type { ComposedNode } from '../../ifcx/types';
import { meshGeometryOf, surfaceMaterial } from '../geometry';
import { texturesLoaded, texturesOf } from '../textures';
import { perfMark, perfSpanAsync } from '../perf';

/** Real material and geometry of a mesh drawn with a stand-in. */
export interface DetailSwap {
  mesh: THREE.Mesh;
  material: THREE.Material;
  geometry: THREE.BufferGeometry;
}

export interface DetailHost {
  nodes: ReadonlyMap<string, ComposedNode>;
  /** Uploads one texture to the GPU now (renderer.initTexture), so no later frame stalls on it. */
  uploadTexture(t: THREE.Texture): void;
  /** Compiles the programs of these materials, without blocking where the driver allows it. */
  compile(materials: THREE.Material[]): Promise<void>;
  /** Puts the swaps in place and redraws once (also when there are none: the level of detail). */
  commit(swaps: DetailSwap[]): void;
  /** Gives the main thread back until the next frame (interaction and drawing go first). */
  nextFrame(): Promise<void>;
}

/** Main-thread time a slice may take before yielding, in ms. */
const SLICE_MS = 8;

/**
 * Loads the detail of `meshes` (those drawn with a stand-in) and commits it, unless `cancelled()`
 * turns true first (another model, the viewer disposed). Returns whether it committed.
 */
export function loadDetail(meshes: readonly THREE.Mesh[], host: DetailHost, cancelled: () => boolean): Promise<boolean> {
  return perfSpanAsync('viewer.detail', () => run(meshes, host, cancelled));
}

async function run(meshes: readonly THREE.Mesh[], host: DetailHost, cancelled: () => boolean): Promise<boolean> {
  await host.nextFrame(); // the first frame of the model is drawn before anything else
  if (cancelled()) return false;

  const swaps: DetailSwap[] = [];
  const materials = new Set<THREE.Material>();
  let t0 = performance.now();
  for (const mesh of meshes) {
    if (performance.now() - t0 > SLICE_MS) {
      await host.nextFrame();
      if (cancelled()) return false;
      t0 = performance.now();
    }
    const node = host.nodes.get(mesh.userData.path);
    if (!node) continue;
    try {
      const material = surfaceMaterial(node);
      swaps.push({ mesh, material, geometry: meshGeometryOf(node, material) });
      materials.add(material);
    } catch (e) {
      // it was drawn with the stand-in; it stays so
      console.warn('[ifcx] could not prepare the material of', node.path, e instanceof Error ? e.message : String(e));
    }
  }

  await Promise.all([...materials].map(texturesLoaded));
  if (cancelled()) return false;

  // one upload per slice at most: a large image with its mipmaps can take a whole frame
  const textures = new Set([...materials].flatMap(texturesOf));
  for (const t of textures) {
    t0 = performance.now();
    try {
      host.uploadTexture(t);
    } catch {
      // it is uploaded on the first frame that draws it, as before
    }
    if (performance.now() - t0 > SLICE_MS / 2) {
      await host.nextFrame();
      if (cancelled()) return false;
    }
  }

  try {
    await host.compile([...materials]);
  } catch {
    // compiled on the first frame that draws them, as before
  }
  if (cancelled()) return false;
  host.commit(swaps);
  perfMark('detail-done');
  return true;
}

/** What the viewer lends a progressive load: its renderer, camera and the scene with its lights. */
export interface DetailGpu {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.Camera;
  readonly scene: THREE.Scene;
}

/** loadDetail with the viewer's renderer; a failure is reported and leaves the stand-ins drawn. */
export function startDetail(meshes: readonly THREE.Mesh[], gpu: DetailGpu, nodes: ReadonlyMap<string, ComposedNode>,
  commit: (swaps: DetailSwap[]) => void, cancelled: () => boolean): Promise<boolean> {
  return loadDetail(meshes, {
    nodes,
    uploadTexture: (t) => gpu.renderer.initTexture(t),
    compile: (materials) => compileBatched(gpu, materials),
    commit,
    nextFrame,
  }, cancelled).catch((e) => {
    console.warn('[ifcx] the detail of the model could not be loaded', e);
    return false;
  });
}

/** Next animation frame (or a macrotask without one, in tests and hidden documents' workers). */
function nextFrame(): Promise<void> {
  return new Promise((r) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));
}

/**
 * Compiles the programs the batches will draw `materials` with: a tiny BatchedMesh per material (the
 * batched program differs from a plain mesh's), with the lights and environment of `scene`.
 */
async function compileBatched({ renderer, camera, scene }: DetailGpu, materials: THREE.Material[]) {
  if (!materials.length) return;
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  tri.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
  const holder = new THREE.Scene();
  const batches: THREE.BatchedMesh[] = [];
  for (const m of materials) {
    const b = new THREE.BatchedMesh(1, 3, 0, m);
    b.addInstance(b.addGeometry(tri));
    b.frustumCulled = false;
    batches.push(b);
    holder.add(b);
  }
  try {
    await renderer.compileAsync(holder, camera, scene);
  } finally {
    for (const b of batches) b.dispose();
    tri.dispose();
  }
}
