// Drone flight with Z up (IFC / USD): free flight through the model, no gravity and no collisions.
//
// WASD moves level (the drone keeps its height wherever the camera looks), E / Space climbs, Q / C
// descends. The mouse (with pointer lock) or the arrow keys turn the camera. The wheel or + / - change
// the cruise speed; Shift flies three times faster while held. The drone accelerates and brakes
// smoothly instead of starting and stopping dead.

import * as THREE from 'three';

const LOOK = 0.0022; // rad per mouse pixel
const TURN = 1.6; // rad/s with the arrow keys
const PITCH_MAX = 1.5; // rad, just short of looking straight up or down
const BOOST = 3; // Shift multiplier
const RESPONSE = 6; // 1/s: how fast the velocity reaches what the keys ask (higher = snappier)
const SPEED_STEP = 1.25; // speed factor per wheel notch or + / - press
export const DRONE_SPEED_MIN = 0.25; // m/s
export const DRONE_SPEED_MAX = 250; // m/s
const CLEARANCE = 0.2; // minimum height over the virtual ground (m)

/** Cruise speed for a model of diagonal `diag` metres: crosses it in about 15 s. */
export function droneSpeedFor(diag: number): number {
  return clampSpeed(diag / 15 || 5);
}

/** Speed after `notches` steps up (positive) or down (negative), kept within the limits. */
export function stepSpeed(speed: number, notches: number): number {
  return clampSpeed(speed * SPEED_STEP ** notches);
}

function clampSpeed(s: number): number {
  return THREE.MathUtils.clamp(s, DRONE_SPEED_MIN, DRONE_SPEED_MAX);
}

/**
 * Velocity the keys ask for, in world axes (m/s): forward / right are level (from the yaw only),
 * up / down is vertical; diagonals are not faster than straight lines.
 */
export function wishVelocity(yaw: number, fb: number, lr: number, ud: number, speed: number): THREE.Vector3 {
  const v = new THREE.Vector3(Math.cos(yaw) * fb + Math.sin(yaw) * lr, Math.sin(yaw) * fb - Math.cos(yaw) * lr, ud);
  return v.lengthSq() ? v.normalize().multiplyScalar(speed) : v;
}

/** Eases `vel` toward `wish` over dt seconds (frame-rate independent). */
export function easeVelocity(vel: THREE.Vector3, wish: THREE.Vector3, dt: number): THREE.Vector3 {
  return vel.lerp(wish, 1 - Math.exp(-RESPONSE * dt));
}

export interface DroneHost {
  camera: THREE.PerspectiveCamera;
  element: HTMLElement;
  /** Lowest height the drone may fly at (it does not dig under the model). */
  groundZ(): number;
  requestRender(): void;
  /** Pointer captured or released, speed changed. */
  onChange(): void;
}

export class DroneMode {
  private pos = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private yaw = 0;
  private pitch = 0;
  private keys = new Set<string>();
  /** Cruise speed (m/s), without the Shift boost. */
  speed = 5;

  constructor(private host: DroneHost) {}

  // --- life cycle -----------------------------------------------------------

  start(eye: THREE.Vector3, yaw: number, pitch: number, speed: number) {
    this.pos.copy(eye);
    this.yaw = yaw;
    this.pitch = THREE.MathUtils.clamp(pitch, -PITCH_MAX, PITCH_MAX);
    this.vel.set(0, 0, 0);
    this.speed = clampSpeed(speed);
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
    document.addEventListener('mousemove', this.onMouseMove);
    this.host.element.addEventListener('click', this.lock);
    this.host.element.addEventListener('wheel', this.onWheel, { passive: false });
    document.addEventListener('pointerlockchange', this.onLockChange);
    window.addEventListener('blur', this.clearKeys);
    this.applyCamera();
    this.lock();
  }

  stop() {
    document.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('keyup', this.onKeyUp);
    document.removeEventListener('mousemove', this.onMouseMove);
    this.host.element.removeEventListener('click', this.lock);
    this.host.element.removeEventListener('wheel', this.onWheel);
    document.removeEventListener('pointerlockchange', this.onLockChange);
    window.removeEventListener('blur', this.clearKeys);
    if (document.pointerLockElement === this.host.element) document.exitPointerLock();
    this.keys.clear();
  }

  /** The drone collides with nothing: nothing to recompute (same interface as the walk). */
  refresh() {}

  get locked() { return document.pointerLockElement === this.host.element; }

  /** Changes the cruise speed by `notches` steps (positive faster). */
  changeSpeed(notches: number) {
    const s = stepSpeed(this.speed, notches);
    if (s === this.speed) return;
    this.speed = s;
    this.host.onChange();
  }

  // --- input ---------------------------------------------------------------

  private lock = () => {
    if (!this.locked) this.host.element.requestPointerLock?.();
  };

  private onLockChange = () => this.host.onChange();

  private clearKeys = () => this.keys.clear();

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.code;
    if (k === 'Equal' || k === 'NumpadAdd') {
      this.changeSpeed(1);
      e.preventDefault();
      return;
    }
    if (k === 'Minus' || k === 'NumpadSubtract') {
      this.changeSpeed(-1);
      e.preventDefault();
      return;
    }
    if (/^(Key[WASDQEC]|Arrow(Up|Down|Left|Right)|Shift(Left|Right)|Space)$/.test(k)) {
      this.keys.add(k);
      e.preventDefault();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); };

  private onMouseMove = (e: MouseEvent) => {
    if (!this.locked) return;
    this.turn(-e.movementX * LOOK, -e.movementY * LOOK);
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (e.deltaY) this.changeSpeed(e.deltaY < 0 ? 1 : -1);
  };

  private turn(dYaw: number, dPitch: number) {
    this.yaw += dYaw;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dPitch, -PITCH_MAX, PITCH_MAX);
    this.applyCamera();
  }

  // --- simulation ----------------------------------------------------------

  /** Advances dt seconds. Returns true while the drone moves or a key is held. */
  update(dt: number): boolean {
    dt = Math.min(dt, 0.05); // avoids jumps after a pause
    const k = this.keys;
    const on = (...codes: string[]) => (codes.some((c) => k.has(c)) ? 1 : 0);

    const yawKeys = on('ArrowLeft') - on('ArrowRight');
    const pitchKeys = on('ArrowUp') - on('ArrowDown');
    if (yawKeys || pitchKeys) this.turn(yawKeys * TURN * dt, pitchKeys * TURN * dt);

    const fb = on('KeyW') - on('KeyS');
    const lr = on('KeyD') - on('KeyA');
    const ud = on('KeyE', 'Space') - on('KeyQ', 'KeyC');
    const speed = this.speed * (on('ShiftLeft', 'ShiftRight') ? BOOST : 1);
    easeVelocity(this.vel, wishVelocity(this.yaw, fb, lr, ud, speed), dt);
    if (this.vel.lengthSq() < 1e-6 && !fb && !lr && !ud) this.vel.set(0, 0, 0);

    const moving = this.vel.lengthSq() > 0;
    if (moving) {
      this.pos.addScaledVector(this.vel, dt);
      const floor = this.host.groundZ() + CLEARANCE;
      if (this.pos.z < floor) {
        this.pos.z = floor;
        this.vel.z = Math.max(0, this.vel.z);
      }
      this.applyCamera();
    }
    return moving || k.size > 0;
  }

  private applyCamera() {
    const cam = this.host.camera;
    cam.position.copy(this.pos);
    cam.up.set(0, 0, 1);
    cam.lookAt(this.pos.clone().add(this.direction()));
    this.host.requestRender();
  }

  private direction() {
    return new THREE.Vector3(
      Math.cos(this.pitch) * Math.cos(this.yaw),
      Math.cos(this.pitch) * Math.sin(this.yaw),
      Math.sin(this.pitch),
    );
  }

  /** Current point and orientation, to return to the orbit looking at the same thing. */
  view() {
    return { position: this.pos.clone(), target: this.pos.clone().addScaledVector(this.direction(), 5) };
  }
}
