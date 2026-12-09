import * as THREE from 'three';

/** What MotionQuality touches of the renderer (a subset of THREE.WebGLRenderer). */
interface QualityRenderer {
  shadowMap: { autoUpdate: boolean };
  getPixelRatio(): number;
  setPixelRatio(ratio: number): void;
}

/** How the view is seen this frame, to tell a visible move from the tail of the orbit damping. */
export interface ViewScale {
  /** Height of the view in CSS pixels. */
  heightPx: number;
  /** Distance from the camera to what it looks at (the orbit target). */
  focusDistance: number;
}

/** Resolution while the camera moves: half, but never below 0.6 (a 1x screen would turn to mush). */
export function motionPixelRatio(full: number): number {
  return Math.max(0.6, full * 0.5);
}

/** A frame-to-frame change below this many pixels on screen is not a move (damping tail). */
const STILL_PX = 0.5;

/**
 * Lighter drawing while the camera moves. Orbiting, panning, zooming, walking or a framing animation
 * all show up as a change of the camera, so any of them switches it on:
 * - the canvas drops to motionPixelRatio (fill rate is most of the cost on large models);
 * - the shadow map is not redrawn: the sun is fixed to the model, so moving the camera does not move
 *   the shadows, and the last one is still right.
 * Once the camera has been still for `settleMs`, full resolution comes back and tick asks for one
 * frame. That frame still reuses the shadow map (it did not change); afterRender turns updates back on.
 * Orbit damping keeps nudging the camera for a while after the mouse is released: steps under half a
 * pixel count as still, so sharpness comes back as soon as the view looks stopped.
 */
export class MotionQuality {
  moving = false;
  private on = true;
  private lastPos = new THREE.Vector3();
  private lastQuat = new THREE.Quaternion();
  private lastProj = new THREE.Matrix4();
  private lastMoveAt = 0;
  private primed = false;
  private restoreShadows = false;
  private pos = new THREE.Vector3();
  private quat = new THREE.Quaternion();
  private scale = new THREE.Vector3();

  constructor(
    private renderer: QualityRenderer,
    private camera: THREE.PerspectiveCamera,
    /** Full-quality pixel ratio now (it follows the screen the window is on). */
    private fullRatio: () => number,
    private settleMs = 100,
  ) {}

  get enabled(): boolean { return this.on; }
  set enabled(on: boolean) {
    this.on = on;
    if (!on && this.moving) this.leave();
    if (!on) this.afterRender();
  }

  /** Once per animation frame, after the camera advanced. True when a frame must be drawn to settle. */
  tick(now: number, view: ViewScale = { heightPx: 1000, focusDistance: 10 }): boolean {
    const changed = this.visibleChange(view);
    if (!this.primed) { // the first frame only records where the camera is
      this.primed = true;
      return false;
    }
    if (!this.on) return false;
    if (changed) {
      this.lastMoveAt = now;
      if (!this.moving) this.enter();
      return false;
    }
    if (this.moving && now - this.lastMoveAt >= this.settleMs) {
      this.leave();
      return true;
    }
    return false;
  }

  /** Right after a frame is drawn: the settling frame has reused the shadow map, now it may update again. */
  afterRender(): void {
    if (!this.restoreShadows) return;
    this.restoreShadows = false;
    this.renderer.shadowMap.autoUpdate = true;
  }

  /** Did the camera move by at least STILL_PX on screen since the last frame? */
  private visibleChange(view: ViewScale): boolean {
    const cam = this.camera;
    cam.updateMatrixWorld();
    cam.matrixWorld.decompose(this.pos, this.quat, this.scale);
    // angle one pixel subtends; a move of that angle, or of that much at the focus distance, is one pixel
    const pxAngle = THREE.MathUtils.degToRad(cam.fov / Math.max(cam.zoom, 1e-6)) / Math.max(view.heightPx, 1);
    const still = STILL_PX * pxAngle;
    const turned = this.quat.angleTo(this.lastQuat) > still;
    const shifted = this.pos.distanceTo(this.lastPos) > still * Math.max(view.focusDistance, 1e-6);
    const reprojected = !nearlyEqual(this.lastProj, cam.projectionMatrix);
    // frame to frame: a move slower than half a pixel a frame is drawn at full quality (it is cheap
    // to keep up with), and the damping tail, which only gets slower, never wakes it up again
    this.lastPos.copy(this.pos);
    this.lastQuat.copy(this.quat);
    this.lastProj.copy(cam.projectionMatrix);
    return turned || shifted || reprojected;
  }

  private enter(): void {
    this.moving = true;
    this.restoreShadows = false;
    this.renderer.shadowMap.autoUpdate = false;
    const r = motionPixelRatio(this.fullRatio());
    if (this.renderer.getPixelRatio() !== r) this.renderer.setPixelRatio(r);
  }

  private leave(): void {
    this.moving = false;
    this.restoreShadows = true; // after the settling frame (see afterRender)
    const r = this.fullRatio();
    if (this.renderer.getPixelRatio() !== r) this.renderer.setPixelRatio(r);
  }
}

/** Projection matrices equal within 0.1 % (near/far follow the zoom in small steps). */
function nearlyEqual(a: THREE.Matrix4, b: THREE.Matrix4): boolean {
  for (let i = 0; i < 16; i++) {
    const x = a.elements[i], y = b.elements[i];
    if (Math.abs(x - y) > 1e-3 * Math.max(Math.abs(x), Math.abs(y), 1e-6)) return false;
  }
  return true;
}
