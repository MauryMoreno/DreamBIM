import * as THREE from 'three';
import { perfAdd, perfEnabled, perfMark } from '../perf';
import { GpuTimer, type TimerGl } from './gputimer';
import { fullPixelRatio, type ViewerCore } from './core';
import { MotionQuality } from './motion';

/**
 * Per-frame work that still lives in the viewer facade while the camera and walk subsystems are
 * being extracted.
 */
export interface ViewerLoopHost {
  /** Advances walking, camera animation and orbit damping; true when the view moved. */
  advance(dt: number): boolean;
  /** Runs just before drawing: edge rebuild, shaded sun and section box scale. */
  prepareRender(): void;
  /** Draws the scene (through ambient occlusion when it applies). `capture`: a screenshot frame. */
  draw(frame?: 'capture'): void;
}

/** What countedDraw uses of renderer.info. */
interface FrameInfo { autoReset: boolean; reset(): void }

/**
 * Runs one frame's drawing with renderer.info counting all its passes: three resets the counters on each
 * render() call, so with ambient occlusion (several passes) only the last full-screen pass was left.
 */
export function countedDraw(info: FrameInfo, draw: () => void): void {
  const auto = info.autoReset;
  info.reset();
  info.autoReset = false;
  try {
    draw();
  } finally {
    info.autoReset = auto;
  }
}

/** Render loop, frame timing, resize observer and first-frame metric. */
export class ViewerLoop {
  private clock = new THREE.Clock();
  /** Durations of the last 60 frames. */
  private frameMs: number[] = [];
  /** The first render after setModel is recorded as viewer.firstFrame. */
  private pendingFirstFrame = false;
  /** Lighter drawing while the camera moves (see motion.ts). */
  readonly motion: MotionQuality;
  /** GPU time of each frame, only while measuring (perfEnabled); undefined until the first frame. */
  private gpu: GpuTimer | null | undefined;

  constructor(private core: ViewerCore, private host: ViewerLoopHost) {
    this.motion = new MotionQuality(core.renderer, core.camera, fullPixelRatio);
    new ResizeObserver(() => this.resize()).observe(core.host);
    this.resize();
    this.loop();
  }

  /** Arms the first-frame metric for the next frame that is drawn. */
  armFirstFrame(): void {
    this.pendingFirstFrame = perfEnabled();
  }

  /** Draw calls and triangles of the last frame plus the mean render time of the last 60 frames. */
  frameStats(): { drawCalls: number; triangles: number; avgFrameMs: number } {
    const info = this.core.renderer.info.render;
    const n = this.frameMs.length;
    const avgFrameMs = n ? this.frameMs.reduce((a, b) => a + b, 0) / n : 0;
    return { drawCalls: info.calls, triangles: info.triangles, avgFrameMs };
  }

  /** Mean GPU time per frame (ms) since the last reset; null when not measuring or not supported. */
  gpuFrameMs(): number | null {
    this.gpu?.poll();
    return this.gpu?.meanMs ?? null;
  }

  resetGpuFrameMs(): void {
    this.gpu?.poll();
    this.gpu?.reset();
  }

  /** Draws the scene once, with the same work and timing as a loop frame. `capture`: a screenshot. */
  renderNow(frame?: 'capture'): void {
    const t0 = performance.now();
    this.host.prepareRender();
    if (this.gpu === undefined) this.gpu = perfEnabled() ? new GpuTimer(this.core.renderer.getContext() as TimerGl) : null;
    this.gpu?.begin();
    countedDraw(this.core.renderer.info, () => this.host.draw(frame));
    this.gpu?.end();
    this.motion.afterRender();
    const dt = performance.now() - t0;
    this.frameMs.push(dt);
    if (this.frameMs.length > 60) this.frameMs.shift();
    if (this.pendingFirstFrame) {
      this.pendingFirstFrame = false;
      perfAdd('viewer.firstFrame', dt);
      perfMark('first-frame');
    }
  }

  private resize(): void {
    const w = this.core.host.clientWidth;
    const h = this.core.host.clientHeight;
    if (!w || !h) return;
    this.core.renderer.setSize(w, h, false);
    this.core.camera.aspect = w / h;
    this.core.camera.updateProjectionMatrix();
    this.core.requestRender();
  }

  private loop = () => {
    requestAnimationFrame(this.loop);
    const dt = this.clock.getDelta();
    if (this.host.advance(dt)) this.core.needsRender = true;
    // after advance, so this frame already draws light; settling asks for one full-quality frame
    const { camera, controls, host } = this.core;
    const view = { heightPx: host.clientHeight, focusDistance: camera.position.distanceTo(controls.target) };
    if (this.motion.tick(performance.now(), view)) this.core.needsRender = true;
    if (!this.core.needsRender) return;
    this.core.needsRender = false;
    this.renderNow();
  };
}
