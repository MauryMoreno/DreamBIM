import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MotionQuality, motionPixelRatio } from '../src/render/viewer/motion';

function fakeRenderer(ratio: number) {
  return {
    ratio,
    shadowMap: { autoUpdate: true },
    getPixelRatio() { return this.ratio; },
    setPixelRatio(r: number) { this.ratio = r; },
  };
}

function setup(ratio = 2) {
  const camera = new THREE.PerspectiveCamera();
  const renderer = fakeRenderer(ratio);
  const q = new MotionQuality(renderer, camera, () => ratio, 150);
  q.tick(0); // first frame: the camera is where it is, nothing moved
  return { camera, renderer, q };
}

describe('motionPixelRatio', () => {
  it('halves the resolution, but never below 0.6', () => {
    expect(motionPixelRatio(2)).toBe(1);
    expect(motionPixelRatio(1.5)).toBe(0.75);
    expect(motionPixelRatio(1)).toBe(0.6);
  });
});

describe('MotionQuality', () => {
  it('a still camera keeps full quality', () => {
    const { renderer, q } = setup();
    expect(q.tick(16)).toBe(false);
    expect(q.moving).toBe(false);
    expect(renderer.ratio).toBe(2);
    expect(renderer.shadowMap.autoUpdate).toBe(true);
  });

  it('when the camera moves: lower resolution and the shadow map is reused (the sun does not move)', () => {
    const { camera, renderer, q } = setup();
    camera.position.x = 1;
    q.tick(16);
    expect(q.moving).toBe(true);
    expect(renderer.ratio).toBe(1);
    expect(renderer.shadowMap.autoUpdate).toBe(false);
  });

  it('a zoom that only changes the projection also counts as motion', () => {
    const { camera, q } = setup();
    camera.fov = 30;
    camera.updateProjectionMatrix();
    q.tick(16);
    expect(q.moving).toBe(true);
  });

  it('stays light while it keeps moving and goes back to full quality once it settles, asking for one more frame', () => {
    const { camera, renderer, q } = setup();
    camera.position.x = 1;
    q.tick(16);
    camera.position.x = 2;
    expect(q.tick(100)).toBe(false);
    expect(q.tick(200)).toBe(false); // 100 ms still: not yet
    expect(q.moving).toBe(true);
    expect(q.tick(300)).toBe(true); // 200 ms still: full resolution, draw again
    expect(q.moving).toBe(false);
    expect(renderer.ratio).toBe(2);
    // the settling frame reuses the shadow map (the camera does not move shadows); updates resume after it
    expect(renderer.shadowMap.autoUpdate).toBe(false);
    q.afterRender();
    expect(renderer.shadowMap.autoUpdate).toBe(true);
  });

  it('the tail of the orbit damping (steps under half a pixel) counts as still', () => {
    const { camera, q } = setup();
    // 1000 px tall view, 50° fov, looking at something 10 m away: a pixel is about 9 mm there
    const view = { heightPx: 1000, focusDistance: 10 };
    let x = 0;
    let step = 0.2; // a fast drag: 20 px a frame, then released; damping takes 30 % off each frame
    let settledAt = -1;
    for (let t = 16; t <= 2000; t += 16) {
      x += step;
      step *= 0.7;
      camera.position.x = x;
      if (q.tick(t, view) && settledAt < 0) settledAt = t;
    }
    expect(q.moving).toBe(false);
    // the step drops under half a pixel after ~11 frames (~180 ms); plus the 150 ms margin
    expect(settledAt).toBeGreaterThan(0);
    expect(settledAt).toBeLessThan(400);
  });

  it('a move slower than half a pixel a frame is drawn at full quality', () => {
    const { camera, q } = setup();
    const view = { heightPx: 1000, focusDistance: 10 };
    for (let i = 1; i <= 30; i++) {
      camera.position.x = i * 0.002; // 2 mm a frame: a fifth of a pixel
      q.tick(i * 16, view);
    }
    expect(q.moving).toBe(false);
  });

  it('turning by less than half a pixel is still; turning more is a move', () => {
    const { camera, q } = setup();
    const view = { heightPx: 1000, focusDistance: 10 };
    const pxAngle = THREE.MathUtils.degToRad(camera.fov) / 1000;
    camera.rotation.y = pxAngle * 0.3;
    q.tick(16, view);
    expect(q.moving).toBe(false);
    camera.rotation.y = pxAngle * 3;
    q.tick(32, view);
    expect(q.moving).toBe(true);
  });

  it('restores the current full ratio (the window may have changed screens meanwhile)', () => {
    const camera = new THREE.PerspectiveCamera();
    const renderer = fakeRenderer(2);
    let full = 2;
    const q = new MotionQuality(renderer, camera, () => full, 150);
    q.tick(0);
    camera.position.x = 1;
    q.tick(16);
    full = 1.25;
    q.tick(500);
    expect(renderer.ratio).toBe(1.25);
  });

  it('can be turned off: it goes back to full quality and stops reacting', () => {
    const { camera, renderer, q } = setup();
    camera.position.x = 1;
    q.tick(16);
    q.enabled = false;
    expect(renderer.ratio).toBe(2);
    expect(renderer.shadowMap.autoUpdate).toBe(true);
    camera.position.x = 5;
    q.tick(32);
    expect(q.moving).toBe(false);
  });
});
