// Ambient occlusion drawing, loaded on demand (its own chunk): EffectComposer → N8AOPass, to the canvas.
// N8AOPass draws the scene into a multisampled beauty target (edges keep their anti-aliasing) and writes
// it darkened by AO straight to the canvas. The beauty target is flagged as a display target (three's
// isXRRenderTarget) with an sRGB texture, so every material applies its tone mapping and the sRGB
// transfer itself and blends exactly as when drawn to the canvas: glass, the see-through grid and the
// transparent background read the same with AO on or off, and Shaded (toneMapped: false) stays untouched.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { N8AOPass } from 'n8ao';
import { perfSpan } from '../perf';
import { AO_LOOK, type AoQuality } from './ao-policy';

export interface AoPipeline {
  /** Draws the scene with AO to the canvas. */
  render(q: AoQuality): void;
  /** CSS size and pixel ratio of the canvas. */
  setSize(width: number, height: number, pixelRatio: number): void;
  dispose(): void;
}

/** MSAA samples of the beauty target (the canvas itself uses antialias: true). */
const BEAUTY_SAMPLES = 4;

function beautyTarget(width: number, height: number): THREE.WebGLRenderTarget {
  const t = new THREE.WebGLRenderTarget(width, height, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.NearestFilter,
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    colorSpace: THREE.SRGBColorSpace,
    stencilBuffer: false,
    samples: BEAUTY_SAMPLES,
  });
  // drawn like the canvas: tone mapping and sRGB in each material, blending in display space
  (t as THREE.WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true;
  t.depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
  t.depthTexture.format = THREE.DepthFormat;
  return t;
}

export function createAoPipeline(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): AoPipeline {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType }));
  const ao = new N8AOPass(scene, camera, size.x, size.y);
  ao.beautyRenderTarget.dispose();
  ao.beautyRenderTarget = beautyTarget(size.x, size.y);
  const cfg = ao.configuration;
  cfg.gammaCorrection = false; // the beauty is already in display space
  // overlays (userData.cannotReceiveAO) are redrawn on top only in transparency mode: always on, so an
  // opaque overlay is never darkened, and without N8AO walking the whole scene each frame to detect it
  cfg.transparencyAware = true;
  ao.autoDetectTransparency = false;
  // its transparency passes draw the scene again with the opaque model hidden: each draw would redo the
  // shadow map from what is visible and leave it empty (MotionQuality then reuses it while moving)
  const renderTransparency = ao.renderTransparency.bind(ao);
  ao.renderTransparency = (r) => {
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    try {
      renderTransparency(r);
    } finally {
      r.shadowMap.autoUpdate = auto;
    }
  };
  cfg.aoRadius = AO_LOOK.aoRadius;
  cfg.distanceFalloff = AO_LOOK.distanceFalloff;
  cfg.intensity = AO_LOOK.intensity;
  composer.addPass(ao); // the last pass: it writes to the canvas

  let mode: AoQuality['mode'] | null = null;
  let presetSamples = 0;

  return {
    render(q) {
      // a preset recompiles the AO shaders: only when it changes (measured apart: viewer.ao.switch)
      const span = q.mode !== mode ? 'viewer.ao.switch' : 'viewer.ao';
      perfSpan(span, () => draw(q));
    },
    setSize(width, height, pixelRatio) {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
    },
    dispose() {
      ao.beautyRenderTarget.dispose();
      composer.dispose();
    },
  };

  function draw(q: AoQuality): void {
    if (q.mode !== mode) {
      ao.setQualityMode(q.mode);
      mode = q.mode;
      presetSamples = cfg.aoSamples;
    }
    const samples = q.aoSamples ?? presetSamples;
    if (cfg.aoSamples !== samples) cfg.aoSamples = samples;
    if (cfg.halfRes !== q.halfRes) cfg.halfRes = q.halfRes;
    composer.render();
  }
}
