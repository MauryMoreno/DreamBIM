// Ambient occlusion of the 3D view: decides each frame whether AO is drawn (ao-policy.ts) and draws
// through the pipeline loaded on demand (ao-pipeline.ts), or plainly as before. Overlays (section box,
// grid, walk marker, previews, gizmos...) are marked so N8AO draws them on top without darkening them.
import * as THREE from 'three';
import type { VisualStyle } from '../styles';
import type { AoPipeline, createAoPipeline } from './ao-pipeline';
import { aoActive, aoApplies, aoQualityFor, loadAoPref, saveAoPref } from './ao-policy';

/** What AO uses of the viewer core (a subset of ViewerCore). */
export interface AoCore {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.Camera;
  requestRender(): void;
}

export interface AoPeers {
  style(): VisualStyle;
  /** The camera is moving (MotionQuality): the light AO is used. */
  moving(): boolean;
  /** Direct children of the scene that are the model: they receive AO; everything else is an overlay. */
  modelRoots(): THREE.Object3D[];
}

type Loader = () => Promise<{ createAoPipeline: typeof createAoPipeline }>;

const defaultLoader: Loader = () => import('./ao-pipeline');

export class ViewerAo {
  /** Lightens the moving frames if the performance target is missed (see ao-policy.ts). */
  escalation: 0 | 1 | 2 = 0;
  private toggle: boolean;
  /** Off until the workspace says the active tab is a 3D view: thumbnail and preview viewers never draw AO. */
  private view3d = false;
  private pipeline: AoPipeline | null = null;
  private loading = false;
  private failed = false;
  private size = new THREE.Vector2();
  private lastSize = new THREE.Vector2(-1, -1);
  private lastRatio = -1;

  constructor(
    private core: AoCore,
    private peers: AoPeers,
    private load: Loader = defaultLoader,
    private storage?: Storage | null,
  ) {
    this.toggle = storage === undefined ? loadAoPref() : loadAoPref(storage);
  }

  get enabled(): boolean { return this.toggle; }

  /** Turns AO on or off and remembers it. */
  setEnabled(on: boolean): void {
    this.toggle = on;
    if (this.storage === undefined) saveAoPref(on);
    else saveAoPref(on, this.storage);
    this.core.requestRender();
  }

  /** The active view tab is a 3D view (plans and elevations get no AO). */
  setView3d(on: boolean): void {
    this.view3d = on;
    this.core.requestRender();
  }

  /** Does AO apply to this view (style and tab), whatever the toggle? */
  get applies(): boolean {
    return aoApplies({ style: this.peers.style(), view3d: this.view3d });
  }

  /** Starts loading the AO code now (a model was opened), so the first captures already have it. */
  preload(): void {
    if (this.toggle && this.view3d && !this.failed) this.startLoad();
  }

  /** Draws the scene once, through AO when it is active. `capture`: a screenshot, at the best quality. */
  draw(frame?: 'capture'): void {
    const { renderer, scene, camera } = this.core;
    const style = this.peers.style();
    if (this.toggle && !this.failed && this.applies) this.startLoad();
    const active = aoActive({ toggle: this.toggle, style, view3d: this.view3d, loaded: !!this.pipeline, failed: this.failed });
    if (!active || !this.pipeline) {
      renderer.render(scene, camera);
      return;
    }
    try {
      this.markOverlays();
      this.syncSize(this.pipeline);
      const kind = frame ?? (this.peers.moving() ? 'moving' : 'still');
      this.pipeline.render(aoQualityFor(kind, this.escalation));
    } catch (e) {
      this.fail(e);
      renderer.render(scene, camera);
    }
  }

  dispose(): void {
    this.pipeline?.dispose();
    this.pipeline = null;
  }

  private startLoad(): void {
    if (this.loading || this.pipeline || this.failed) return;
    this.loading = true;
    this.load()
      .then((mod) => {
        this.pipeline = mod.createAoPipeline(this.core.renderer, this.core.scene, this.core.camera);
        this.core.requestRender();
      })
      .catch((e) => this.fail(e))
      .finally(() => { this.loading = false; });
  }

  private fail(e: unknown): void {
    this.failed = true;
    this.dispose();
    console.warn('ambient occlusion off:', e);
  }

  /** Overlays are drawn by N8AO after the AO, untouched; caught every frame, so new ones are too. */
  private markOverlays(): void {
    const model = new Set(this.peers.modelRoots());
    for (const child of this.core.scene.children) {
      if (model.has(child)) continue;
      child.traverse((o) => {
        if ((o as THREE.Mesh).material) o.userData.cannotReceiveAO = true;
      });
    }
  }

  /** Follows the canvas size and pixel ratio (MotionQuality lowers it while moving). */
  private syncSize(pipeline: AoPipeline): void {
    const r = this.core.renderer;
    r.getDrawingBufferSize(this.size);
    if (this.size.equals(this.lastSize) && r.getPixelRatio() === this.lastRatio) return;
    this.lastSize.copy(this.size);
    this.lastRatio = r.getPixelRatio();
    const css = r.getSize(new THREE.Vector2());
    pipeline.setSize(css.x, css.y, this.lastRatio);
  }
}
