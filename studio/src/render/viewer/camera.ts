import * as THREE from 'three';
import { animOffset, clipRange, orthoDistance, type CameraState } from '../levels';
import { WALK_EYE, WalkMode } from '../walk';
import { shownBox } from '../worldbox';
import type { ViewerCore } from './core';

export type ViewName = 'iso' | 'top' | 'front' | 'right';

const PERSPECTIVE_FOV = 45;
const ORTHO_FOV = 2; // pseudo-orthographic: a very narrow telephoto from far away

/** Rest of the viewer the camera needs to frame, walk and animate through. */
interface CameraPeers {
  readonly bbox: THREE.Box3;
  readonly objects: Map<string, THREE.Object3D>;
  /** Selected path, reframed on orient. */
  selected(): string | null;
  /** Every selected path (one element or a set): the orbit turns around their centre. */
  selectedPaths(): string[];
  /** Logical model tree, used to frame the whole model. */
  modelRoot(): THREE.Object3D;
  explodeAmount(): number;
  /** Undoes the explosion (walking over an exploded model makes no sense). */
  resetExplode(): void;
  /** Clears the hover highlight (and tells the host). */
  clearHover(): void;
  /** Meshes the walker collides with. */
  colliders(): THREE.Object3D[];
  requestRender(): void;
  onWalkChange(): void;
  onExplodeReset(): void;
}

/**
 * Orbit camera, framing, projection and first-person walk. The orthographic projection is really a
 * perspective camera with a 2 degree fov pulled back far enough that the framing does not change.
 */
export class ViewerCamera {
  private walk: WalkMode | null = null;
  private orbitState: { position: THREE.Vector3; target: THREE.Vector3; fov: number } | null = null;
  private proj: 'perspective' | 'orthographic' = 'perspective';
  private anim: { from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; start: number } | null = null;
  private raycaster = new THREE.Raycaster();
  /** Ring that previews the pegman drop point. */
  private marker: THREE.Group | null = null;
  /** Distance to the target at the last clip update, to skip recomputing it on every frame. */
  private clipDistance: number | null = null;

  /**
   * Point the orbit turns around while a gesture (or its damping) lasts: the centre of the selection,
   * taken when the gesture starts. null: OrbitControls turns around its target as usual.
   */
  private pivot: THREE.Vector3 | null = null;
  /** A mouse or touch gesture of OrbitControls is under way (between its 'start' and 'end'). */
  private gestureLive = false;

  constructor(private core: ViewerCore, private peers: CameraPeers) {
    core.controls.addEventListener('start', () => {
      this.gestureLive = true;
      this.pivot = this.selectionCenter();
    });
    core.controls.addEventListener('end', () => { this.gestureLive = false; });
  }

  /** Centre of the box of the selected elements, or null with nothing selected. */
  private selectionCenter(): THREE.Vector3 | null {
    const box = new THREE.Box3();
    for (const p of this.peers.selectedPaths()) {
      const o = this.peers.objects.get(p);
      if (o) box.expandByObject(o);
    }
    return box.isEmpty() ? null : box.getCenter(new THREE.Vector3());
  }

  /**
   * Runs OrbitControls and, if there is a pivot, moves camera and target together so the turn it just
   * applied happens around the pivot instead of the target, as in Revit: the view does not jump to
   * the selection, the selection stays put on screen while everything turns around it. Pan and zoom
   * do not turn the camera, so they are left as they are.
   */
  private updateControls(animated: boolean): boolean {
    const cam = this.core.camera;
    const before = cam.quaternion.clone();
    const moved = this.core.controls.update();
    // a framing animation turns the camera itself: that turn is not the orbit's
    if (this.pivot && !animated) {
      const turn = cam.quaternion.clone().multiply(before.invert());
      if (Math.abs(turn.w) < 1 - 1e-12) {
        const target = this.core.controls.target;
        const arm = target.clone().sub(this.pivot);
        const shift = arm.clone().applyQuaternion(turn).sub(arm);
        target.add(shift);
        cam.position.add(shift);
      }
    }
    // the pivot lasts until the damping of the released gesture dies out
    if (!moved && !this.gestureLive) this.pivot = null;
    return moved;
  }

  /** Frames a node (or the whole model) with a short animation, from `from` if given (else from where it looks). */
  fit(path?: string | string[] | null, animate = true, from?: THREE.Vector3) {
    const box = new THREE.Box3();
    if (path) {
      for (const p of Array.isArray(path) ? path : [path]) {
        const o = this.peers.objects.get(p);
        if (o) box.expandByObject(o);
      }
    } else {
      box.copy(shownBox(this.peers.modelRoot()));
      if (box.isEmpty()) box.copy(this.peers.bbox);
    }
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 0.1);
    const dir = (from?.clone() ?? this.core.camera.position.clone().sub(this.core.controls.target)).normalize();
    if (dir.lengthSq() === 0) dir.set(1, -1, 0.8).normalize();
    const dist = radius / Math.sin(THREE.MathUtils.degToRad(this.core.camera.fov / 2)) * 1.05;
    this.moveCamera(center.clone().add(dir.multiplyScalar(dist)), center, animate);
  }

  view(name: ViewName) {
    const dirs: Record<ViewName, THREE.Vector3> = {
      iso: new THREE.Vector3(1, -1, 0.8),
      top: new THREE.Vector3(0, -0.0001, 1),
      front: new THREE.Vector3(0, -1, 0),
      right: new THREE.Vector3(1, 0, 0),
    };
    this.orient(dirs[name]);
  }

  /**
   * Turns the camera until it looks at the target from `dir` (world, Z up) and reframes. A purely
   * vertical direction gives OrbitControls no azimuth: it tilts a little towards the current azimuth
   * rounded to 90 degrees, so the plan keeps one side of the model at the bottom, as in Revit.
   */
  orient(dir: THREE.Vector3) {
    const d = dir.clone().normalize();
    if (Math.hypot(d.x, d.y) < 1e-6) {
      const off = this.core.camera.position.clone().sub(this.core.controls.target);
      const az = Math.round(Math.atan2(off.y, off.x) / (Math.PI / 2)) * (Math.PI / 2);
      d.set(Math.cos(az) * 1e-4, Math.sin(az) * 1e-4, Math.sign(d.z)).normalize();
    }
    this.fit(this.peers.selected(), true, d);
  }

  private moveCamera(pos: THREE.Vector3, target: THREE.Vector3, animate: boolean) {
    const r = pos.distanceTo(target);
    const { near, far } = clipRange(r, this.peers.bbox.getSize(new THREE.Vector3()).length());
    this.core.camera.near = near;
    this.core.camera.far = far;
    this.clipDistance = r;
    this.core.camera.updateProjectionMatrix();
    if (!animate) {
      this.core.camera.position.copy(pos);
      this.core.controls.target.copy(target);
      this.core.controls.update();
      return;
    }
    this.anim = { from: this.core.camera.position.clone(), to: pos, tFrom: this.core.controls.target.clone(), tTo: target, start: performance.now() };
    this.peers.requestRender();
  }

  get projection() { return this.proj; }

  /**
   * 'orthographic' is pseudo-orthographic: fov of 2 degrees and the camera pulled away from the target
   * just enough that the framing does not change. It is still a PerspectiveCamera, so fit, pick, orbit
   * and walk work the same. 'perspective' goes back to 45 degrees and the equivalent distance.
   */
  setProjection(mode: 'perspective' | 'orthographic') {
    if (mode === this.proj) return;
    if (this.walk) this.exitWalk(); // walking is always perspective
    this.finishAnim();
    const fov = mode === 'orthographic' ? ORTHO_FOV : PERSPECTIVE_FOV;
    const target = this.core.controls.target.clone();
    const offset = this.core.camera.position.clone().sub(target);
    const dist = offset.length() || 1;
    offset.multiplyScalar(orthoDistance(dist, this.core.camera.fov, fov) / dist);
    this.proj = mode;
    this.core.camera.fov = fov;
    this.moveCamera(target.clone().add(offset), target, false); // also adjusts near/far
    this.peers.requestRender();
  }

  /** Position, target, fov and projection of the orbit view (during the walk, those of the walker). */
  getCameraState(): CameraState {
    // while an animation runs, its destination counts
    const { position, target } = this.walk ? this.walk.view()
      : this.anim ? { position: this.anim.to, target: this.anim.tTo }
      : { position: this.core.camera.position, target: this.core.controls.target };
    return {
      position: [position.x, position.y, position.z],
      target: [target.x, target.y, target.z],
      fov: this.walk ? (this.orbitState?.fov ?? PERSPECTIVE_FOV) : this.core.camera.fov,
      projection: this.proj,
    };
  }

  /** Places the camera as it is, without animating. */
  setCameraState(s: CameraState) {
    if (this.walk) this.exitWalk();
    this.anim = null;
    this.proj = s.projection;
    this.core.camera.fov = s.fov > 0 && s.fov < 180 ? s.fov : (s.projection === 'orthographic' ? ORTHO_FOV : PERSPECTIVE_FOV);
    this.moveCamera(new THREE.Vector3(...s.position), new THREE.Vector3(...s.target), false);
    this.core.controls.update();
    this.peers.requestRender();
  }

  /** Turns mouse orbit on or off (while dragging a gizmo, for instance). No effect while walking. */
  setControlsEnabled(on: boolean) {
    if (!this.walk) this.core.controls.enabled = on;
  }

  /** Takes a running camera animation to its end (to measure distances on the destination). */
  private finishAnim() {
    if (!this.anim) return;
    this.core.camera.position.copy(this.anim.to);
    this.core.controls.target.copy(this.anim.tTo);
    this.anim = null;
  }

  get walking() { return this.walk !== null; }
  get walkLocked() { return this.walk?.locked ?? false; }
  get walkFlying() { return this.walk?.fly ?? false; }

  /**
   * Enters the walk on foot. With `at` (a floor point, from walkFloorAt) the walker stands there looking
   * the way the camera looks; without it, over the floor being looked at (or the lowest one under the centre).
   */
  enterWalk(at?: THREE.Vector3): boolean {
    if (this.walk || this.peers.bbox.isEmpty()) return false;
    if (this.proj === 'orthographic') this.setProjection('perspective'); // walking is always perspective
    if (this.peers.explodeAmount()) this.peers.resetExplode(); // walk over the assembled model
    this.peers.onExplodeReset();
    this.peers.clearHover();
    this.orbitState = { position: this.core.camera.position.clone(), target: this.core.controls.target.clone(), fov: this.core.camera.fov };
    this.core.controls.enabled = false;
    this.anim = null;

    const walk = new WalkMode({
      camera: this.core.camera,
      element: this.core.renderer.domElement,
      colliders: () => this.peers.colliders(),
      groundZ: () => this.peers.bbox.min.z,
      requestRender: () => this.peers.requestRender(),
      onChange: () => this.peers.onWalkChange(),
    });
    this.walk = walk;
    const colliders = this.peers.colliders();
    const floor = at?.clone() ?? this.floorUnderView(colliders) ?? this.lowestFloor(colliders, this.core.controls.target);
    this.setWalkMarker(null);
    const dir = this.core.controls.target.clone().sub(this.core.camera.position);
    this.core.camera.fov = 70;
    this.core.camera.near = 0.05;
    this.core.camera.updateProjectionMatrix();
    walk.start(new THREE.Vector3(floor.x, floor.y, floor.z + WALK_EYE), Math.atan2(dir.y, dir.x));
    this.peers.onWalkChange();
    return true;
  }

  exitWalk() {
    if (!this.walk) return;
    const view = this.walk.view();
    this.walk.stop();
    this.walk = null;
    this.core.controls.enabled = true;
    this.core.camera.fov = this.orbitState?.fov ?? PERSPECTIVE_FOV;
    this.core.camera.updateProjectionMatrix();
    // the orbit stays where the walker was, looking at the same thing
    this.core.camera.position.copy(view.position);
    this.core.controls.target.copy(view.target);
    this.core.camera.up.set(0, 0, 1);
    this.core.controls.update();
    this.peers.onWalkChange();
    this.peers.requestRender();
  }

  /**
   * Floor under a screen point: the first visible opaque surface there, only if it faces up (a slab, a
   * stair tread, the ground). Walls, ceilings seen from below and empty sky give null.
   */
  walkFloorAt(clientX: number, clientY: number): THREE.Vector3 | null {
    if (this.walk || this.peers.bbox.isEmpty()) return null;
    const r = this.core.renderer.domElement.getBoundingClientRect();
    if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return null;
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.core.camera);
    this.raycaster.far = Infinity;
    const hit = this.raycaster.intersectObjects(this.peers.colliders(), false)[0];
    return hit && upward(hit) > 0.7 ? hit.point.clone() : null;
  }

  /** Shows where the walker would stand (a ring on the floor) while dragging the pegman; null hides it. */
  setWalkMarker(at: THREE.Vector3 | null): void {
    if (!at) {
      if (this.marker) {
        this.marker.visible = false;
        this.peers.requestRender();
      }
      return;
    }
    if (!this.marker) this.marker = walkMarker();
    if (!this.marker.parent) this.core.scene.add(this.marker);
    // the ring keeps a readable size on screen from far away, but never smaller than a person
    const d = this.core.camera.position.distanceTo(at);
    this.marker.scale.setScalar(Math.max(1, d * 0.03));
    this.marker.position.set(at.x, at.y, at.z + 0.02);
    this.marker.visible = true;
    this.peers.requestRender();
  }

  /** Recomputes the walk colliders (after hiding elements, changing classes, etc.). */
  refreshWalk() {
    this.walk?.refresh();
  }

  /** Advances walking, camera animation and orbit damping; true when the view moved. */
  advance(dt: number): boolean {
    let moved = false;
    const animated = this.anim !== null;
    if (this.walk) {
      if (this.walk.update(dt)) moved = true;
    } else if (this.anim) {
      const t = Math.min((performance.now() - this.anim.start) / 450, 1);
      const k = 1 - Math.pow(1 - t, 3);
      this.core.controls.target.lerpVectors(this.anim.tFrom, this.anim.tTo, k);
      this.core.camera.position.copy(this.core.controls.target).add(animOffset(this.anim, k));
      if (t >= 1) this.anim = null;
      moved = true;
    }
    if (!this.walk && this.updateControls(animated)) moved = true;
    if (!this.walk) this.updateClip();
    return moved;
  }

  /** Follows the orbit distance: zooming in or out moves the near and far planes with it. */
  private updateClip(): void {
    const d = this.core.camera.position.distanceTo(this.core.controls.target);
    if (this.clipDistance !== null && Math.abs(d - this.clipDistance) <= this.clipDistance * 0.01) return;
    this.clipDistance = d;
    const { near, far } = clipRange(d, this.peers.bbox.getSize(new THREE.Vector3()).length());
    this.core.camera.near = near;
    this.core.camera.far = far;
    this.core.camera.updateProjectionMatrix();
  }

  /** Floor (almost horizontal face) at the centre of the screen, if one is being looked at. */
  private floorUnderView(colliders: THREE.Object3D[]): THREE.Vector3 | null {
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.core.camera);
    const hit = this.raycaster.intersectObjects(colliders, false)[0];
    return hit && Math.abs(upward(hit)) > 0.7 ? hit.point : null;
  }

  /** The lowest floor under a point (ground floor), or the model base if there is none. */
  private lowestFloor(colliders: THREE.Object3D[], at: THREE.Vector3): THREE.Vector3 {
    this.raycaster.set(new THREE.Vector3(at.x, at.y, this.peers.bbox.max.z + 1), new THREE.Vector3(0, 0, -1));
    const floors = this.raycaster.intersectObjects(colliders, false).filter(h => upward(h) > 0.7);
    const z = floors.length ? floors[floors.length - 1].point.z : this.peers.bbox.min.z;
    return new THREE.Vector3(at.x, at.y, z);
  }
}

/** Drop marker: a translucent disc with a ring, 0.4 m radius at scale 1, drawn over the floor. */
function walkMarker(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'walk-marker';
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(0.4, 40),
    new THREE.MeshBasicMaterial({ color: 0xf4b400, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.36, 0.42, 40),
    new THREE.MeshBasicMaterial({ color: 0xf4b400, transparent: true, opacity: 0.95, depthWrite: false }),
  );
  for (const m of [disc, ring]) {
    m.renderOrder = 10;
    m.raycast = () => {}; // never picked
    g.add(m);
  }
  return g;
}

/** Z component of the hit face normal, in world coordinates. */
function upward(hit: THREE.Intersection): number {
  if (!hit.face) return 0;
  return hit.face.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize().z;
}
