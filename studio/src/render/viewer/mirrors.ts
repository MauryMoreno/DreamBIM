import * as THREE from 'three';

/**
 * Drawn copies of curves and points (and of a mesh that does not fit in a batch), with their world matrix.
 * The logical tree stays out of the scene: these copies, under `root`, are what draws those objects.
 */
export class ModelMirrors {
  private mirrors = new Map<THREE.Object3D, THREE.Object3D>();

  constructor(
    readonly root: THREE.Group,
    /** Is the object drawn (shown and not replaced by a highlight copy)? */
    private isDrawn: (o: THREE.Object3D) => boolean,
  ) {}

  /** Makes the copies of `objects` that `skip` does not take; `drawn` gives a mesh's geometry in its place. */
  build(objects: Iterable<THREE.Object3D>, skip: (o: THREE.Object3D) => boolean, drawn: (m: THREE.Mesh) => THREE.BufferGeometry) {
    this.clear();
    for (const o of objects) {
      if (skip(o)) continue;
      const m = mirrorOf(o, o instanceof THREE.Mesh ? drawn(o) : undefined);
      if (!m) continue;
      m.matrixAutoUpdate = false;
      m.raycast = () => {};
      this.mirrors.set(o, m);
      this.root.add(m);
    }
    this.sync();
  }

  clear() {
    this.root.clear();
    this.mirrors.clear();
  }

  /** Copies material, shadow, visibility and world matrix to the copies (only those in `only`, when given). */
  sync(only?: readonly THREE.Object3D[]) {
    if (!this.mirrors.size) return;
    for (const o of only ?? this.mirrors.keys()) {
      const m = this.mirrors.get(o) as THREE.Mesh | undefined;
      if (!m) continue;
      m.material = (o as THREE.Mesh).material;
      m.castShadow = o.castShadow;
      m.receiveShadow = o.receiveShadow;
      m.visible = this.isDrawn(o);
      m.matrix.copy(o.matrixWorld);
    }
  }
}

/** Drawable copy (same material; same geometry or, for a mesh, the one drawn in its place) of a curve, point cloud or mesh. */
function mirrorOf(o: THREE.Object3D, drawn?: THREE.BufferGeometry): THREE.Object3D | null {
  const g = drawn ?? (o as THREE.Mesh).geometry;
  const m = (o as THREE.Mesh).material;
  if (o instanceof THREE.LineSegments) return new THREE.LineSegments(g, m);
  if (o instanceof THREE.LineLoop) return new THREE.LineLoop(g, m);
  if (o instanceof THREE.Line) return new THREE.Line(g, m);
  if (o instanceof THREE.Points) return new THREE.Points(g, m);
  if (o instanceof THREE.Mesh) return new THREE.Mesh(g, m);
  return null;
}
