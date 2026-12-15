// The open of a model as the app does it, in Node: loadModel of the file with its imports resolved (the whole
// federation, its library and materials), then the scene build, bounds and batches of Viewer.setModel, without
// GPU. Used by `npm run bench -- --open` and by the performance budget.
//
// The heap figures need `node --expose-gc` (without it they include garbage and are only indicative).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import type { ComposedNode } from '../../src/ifcx/types';
import { parseIfcx, type Fetcher } from '../../src/ifcx/layers';
import { loadModel } from '../../src/model/load';
import { offlineFetcher } from '../../src/model/schemas';
import { SceneBatches } from '../../src/render/batches';
import { buildObject, geometryKind, isInvisible, transformOf } from '../../src/render/geometry';

// material textures ask the DOM for images; the open does not need them decoded in Node
const g = globalThis as { document?: unknown };
g.document ??= { createElementNS: () => ({ style: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {} }) };

/** Reads the files from disk (the standard schemas from the bundled copies); counts what it read and times it. */
export function nodeFetcher(acc: { files: number; bytes: number; readMs: number; parseMs: number } = { files: 0, bytes: 0, readMs: 0, parseMs: 0 }): Fetcher {
  return async (uri) => {
    if (/^https?:/.test(uri)) return offlineFetcher(uri);
    let t0 = performance.now();
    const text = readFileSync(uri, 'utf8');
    acc.readMs += performance.now() - t0;
    acc.files++;
    acc.bytes += text.length;
    t0 = performance.now();
    try {
      return parseIfcx(text);
    } finally {
      acc.parseMs += performance.now() - t0;
    }
  };
}

export interface OpenProfile {
  /** ms per stage: read and parse of every file, compose (the rest of loadModel), build, bounds, batches. */
  ms: Record<'read' | 'parse' | 'compose' | 'build' | 'bounds' | 'batches' | 'total', number>;
  /**
   * MB of heap the open retains, over the heap before it (so the runner's own modules do not count): the
   * composed model, and the composed model plus the built scene.
   */
  heapMB: { composed: number; built: number };
  counts: { files: number; nodes: number; meshes: number; geometries: number; materials: number; drawCalls: number; warnings: number };
  /** MB of .ifcx text read. */
  inputMB: number;
}

const round1 = (v: number) => Math.round(v * 10) / 10;
const heapMB = () => {
  globalThis.gc?.();
  return process.memoryUsage().heapUsed / 2 ** 20;
};

export async function profileOpen(file: string): Promise<OpenProfile> {
  // relative imports resolve against the entry's folder: a relative entry would resolve none
  const entry = resolve(file);
  const before = heapMB();
  const acc = { files: 0, bytes: 0, readMs: 0, parseMs: 0 };
  const fetcher = nodeFetcher(acc);
  const t0 = performance.now();
  // the entry is read and parsed like any import, so its time lands in read/parse too
  const t1 = performance.now();
  const text = readFileSync(entry, 'utf8');
  acc.readMs += performance.now() - t1;
  acc.files++;
  acc.bytes += text.length;
  const model = await loadModel('federated', entry, text, fetcher);
  const loadMs = performance.now() - t0;
  const afterCompose = heapMB();

  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const meshes: THREE.Mesh[] = [];
  const root = new THREE.Group();
  const build = (node: ComposedNode, parent: THREE.Object3D) => {
    const a = node.attributes;
    if (isInvisible(a)) return;
    const kind = geometryKind(a);
    const obj = (kind && buildObject(node, kind)) || new THREE.Group();
    if (kind === 'mesh') {
      const m = obj as THREE.Mesh;
      meshes.push(m);
      geometries.add(m.geometry);
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) materials.add(mat);
    }
    const t = transformOf(a);
    if (t) {
      obj.matrixAutoUpdate = false;
      obj.matrix.copy(t);
    }
    parent.add(obj);
    for (const c of node.children) build(c, obj);
  };
  let t = performance.now();
  for (const c of model.result.root.children) build(c, root);
  const buildMs = performance.now() - t;

  t = performance.now();
  root.updateMatrixWorld(true);
  new THREE.Box3().setFromObject(root);
  const boundsMs = performance.now() - t;

  // the viewer's isShown: layer 0 active and every ancestor visible
  const isShown = (o: THREE.Object3D) => {
    if (!o.layers.isEnabled(0)) return false;
    for (let c: THREE.Object3D | null = o; c; c = c.parent) if (!c.visible) return false;
    return true;
  };
  const batches = new SceneBatches();
  t = performance.now();
  batches.rebuild(meshes, isShown);
  const batchesMs = performance.now() - t;
  const afterBuild = heapMB();

  const composeMs = Math.max(0, loadMs - acc.readMs - acc.parseMs);
  const ms = { read: acc.readMs, parse: acc.parseMs, compose: composeMs, build: buildMs, bounds: boundsMs, batches: batchesMs, total: 0 };
  ms.total = ms.read + ms.parse + ms.compose + ms.build + ms.bounds + ms.batches;
  return {
    ms,
    heapMB: { composed: round1(afterCompose - before), built: round1(afterBuild - before) },
    counts: {
      files: acc.files,
      nodes: model.result.byPath.size,
      meshes: meshes.length,
      geometries: geometries.size,
      materials: materials.size,
      drawCalls: batches.drawCalls,
      warnings: model.result.warnings.length,
    },
    inputMB: Math.round((acc.bytes / 2 ** 20) * 10) / 10,
  };
}
