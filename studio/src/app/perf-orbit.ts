// Scripted camera orbit for the browser profile (scripts/perf/browser-profile.ts): one full turn around
// the orbit target at constant speed, with ambient occlusion on or off, measuring the GPU time of each
// frame and the interval between frames. The camera and the AO toggle are put back afterwards.
import * as THREE from 'three';
import type { Viewer } from '../render/viewer';

export interface OrbitResult {
  /** Mean GPU time per frame (ms); null without GPU timer queries. */
  gpuMs: number | null;
  /** Mean interval between frames (ms); capped by the screen refresh (vsync). */
  rafMs: number;
  frames: number;
}

const nextFrame = () => new Promise<number>((r) => requestAnimationFrame(r));

async function waitFrames(n: number): Promise<void> {
  for (let i = 0; i < n; i++) await nextFrame();
}

export async function orbit(viewer: Viewer, seconds: number, ao: boolean): Promise<OrbitResult> {
  const prevAo = viewer.aoOn;
  const state = viewer.getCameraState();
  viewer.setAo(ao);
  await waitFrames(60); // the AO code loads on demand and compiles its shaders: not part of the measure

  const target = viewer.controls.target.clone();
  const offset = viewer.camera.position.clone().sub(target);
  const z = new THREE.Vector3(0, 0, 1);
  viewer.resetGpuFrameMs();
  const t0 = performance.now();
  let frames = 0;
  for (let t = t0; t - t0 < seconds * 1000; t = await nextFrame()) {
    const angle = (2 * Math.PI * (t - t0)) / (seconds * 1000);
    viewer.camera.position.copy(target).add(offset.clone().applyAxisAngle(z, angle));
    viewer.camera.lookAt(target);
    viewer.requestRender();
    frames++;
  }
  const rafMs = (performance.now() - t0) / Math.max(frames, 1);
  await waitFrames(10); // the last timer queries finish a few frames late
  const gpuMs = viewer.gpuFrameMs();

  viewer.setCameraState(state);
  viewer.setAo(prevAo);
  return { gpuMs, rafMs, frames };
}
