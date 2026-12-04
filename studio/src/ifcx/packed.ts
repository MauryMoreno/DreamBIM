// Packed meshes: points as a flat Float32Array (xyz) and indices/counts as a Uint32Array.
// This way they travel by transfer between threads and are built without copies or `.flat()`.
//
// Lossless packing (packMeshesLossless) is for files that may be saved again (an opened document, a
// library): points as Float64Array, and only arrays that pack without changing a single value. After
// the transfer, revivePacked gives each array a toJSON that writes it back in its original shape, so
// JSON.stringify (saving, JSON clones of edits) produces the same text as before packing.
import type { IfcxFile } from './types';

const MESH = 'usd::usdgeom::mesh';

/**
 * Sustituye, en cada malla USD con `points` en forma de array, points/faceVertexIndices/faceVertexCounts
 * by typed arrays. It returns their buffers (to transfer them). Idempotent: what is already packed is not touched.
 */
export function packMeshes(file: IfcxFile): ArrayBuffer[] {
  const buffers: ArrayBuffer[] = [];
  for (const node of file.data) {
    const m = node.attributes?.[MESH] as Record<string, any> | undefined;
    if (!m || !Array.isArray(m.points)) continue;
    const pts = m.points as number[][];
    // a ragged point cannot be packed: leave the mesh as it is and report it when drawn
    if (!pts.every((p) => Array.isArray(p) && p.length >= 3)) continue;
    const flat = new Float32Array(pts.length * 3);
    for (let i = 0, o = 0; i < pts.length; i++) {
      const p = pts[i];
      flat[o++] = p[0]; flat[o++] = p[1]; flat[o++] = p[2];
    }
    m.points = flat;
    buffers.push(flat.buffer as ArrayBuffer);
    for (const key of ['faceVertexIndices', 'faceVertexCounts']) {
      const v = m[key];
      if (Array.isArray(v)) {
        const t = Uint32Array.from(v);
        m[key] = t;
        buffers.push(t.buffer as ArrayBuffer);
      }
    }
  }
  return buffers;
}

/**
 * Like packMeshes, without losing anything: points as Float64Array only if every point is exactly three
 * finite numbers, and indices/counts as Uint32Array only if all are integers in its range.
 */
export function packMeshesLossless(file: IfcxFile): ArrayBuffer[] {
  const buffers: ArrayBuffer[] = [];
  for (const node of file.data) {
    const m = node.attributes?.[MESH] as Record<string, any> | undefined;
    if (!m || !Array.isArray(m.points)) continue;
    const pts = m.points as unknown[];
    const flat = new Float64Array(pts.length * 3);
    let ok = true;
    for (let i = 0, o = 0; i < pts.length; i++) {
      const p = pts[i];
      if (!Array.isArray(p) || p.length !== 3 || !isNum(p[0]) || !isNum(p[1]) || !isNum(p[2])) { ok = false; break; }
      flat[o++] = p[0]; flat[o++] = p[1]; flat[o++] = p[2];
    }
    if (!ok) continue; // left as it is: drawn (or reported) the way it was before
    m.points = flat;
    buffers.push(flat.buffer as ArrayBuffer);
    for (const key of ['faceVertexIndices', 'faceVertexCounts']) {
      const v = m[key];
      if (!Array.isArray(v) || !v.every((x) => Number.isInteger(x) && x >= 0 && x <= 0xffffffff)) continue;
      const t = Uint32Array.from(v);
      m[key] = t;
      buffers.push(t.buffer as ArrayBuffer);
    }
  }
  return buffers;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Points written back as [[x, y, z], …]; any other typed array as a plain array. */
function pointsJSON(this: Float64Array) {
  const out: number[][] = new Array(this.length / 3);
  for (let i = 0; i < out.length; i++) out[i] = [this[i * 3], this[i * 3 + 1], this[i * 3 + 2]];
  return out;
}
function arrayJSON(this: ArrayLike<number>) {
  return Array.from(this);
}

/**
 * After a losslessly packed file crosses threads: each packed array serializes again in its original
 * shape (a non-enumerable toJSON; structured cloning does not carry it, so it is set on arrival).
 */
export function revivePacked(file: IfcxFile): void {
  for (const node of file.data) {
    const m = node.attributes?.[MESH] as Record<string, unknown> | undefined;
    if (!m) continue;
    if (m.points instanceof Float64Array) Object.defineProperty(m.points, 'toJSON', { value: pointsJSON });
    for (const key of ['faceVertexIndices', 'faceVertexCounts']) {
      const v = m[key];
      if (v instanceof Uint32Array) Object.defineProperty(v, 'toJSON', { value: arrayJSON });
    }
  }
}

/** Plain arrays again (for what is deep-cloned without JSON, like a Studio document's history). */
export function unpackMeshes(file: IfcxFile): void {
  for (const node of file.data) {
    const m = node.attributes?.[MESH] as Record<string, unknown> | undefined;
    if (!m) continue;
    if (m.points instanceof Float64Array || m.points instanceof Float32Array) m.points = pointsJSON.call(m.points as Float64Array);
    for (const key of ['faceVertexIndices', 'faceVertexCounts']) {
      const v = m[key];
      if (v instanceof Uint32Array) m[key] = Array.from(v);
    }
  }
}

/** Number of vertices of a mesh, packed or not. */
export function meshVertexCount(m: unknown): number {
  const p = (m as { points?: ArrayLike<unknown> } | null | undefined)?.points;
  if (!p) return 0;
  return ArrayBuffer.isView(p) ? p.length / 3 : p.length;
}

/** Number of faces: the counts if they exist; otherwise, the indices divided by three. */
export function meshFaceCount(m: unknown): number {
  const o = m as { faceVertexCounts?: ArrayLike<unknown>; faceVertexIndices?: ArrayLike<unknown> } | null | undefined;
  if (o?.faceVertexCounts) return o.faceVertexCounts.length;
  return Math.floor((o?.faceVertexIndices?.length ?? 0) / 3);
}
