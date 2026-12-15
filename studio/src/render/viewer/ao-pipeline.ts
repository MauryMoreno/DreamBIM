// Ambient occlusion drawing, loaded on demand (its own chunk): EffectComposer → N8AOPass → OutputPass.
// N8AOPass draws the scene itself into a multisampled beauty target (so edges keep their anti-aliasing),
// darkens it with AO, and OutputPass applies tone mapping and the sRGB transfer the canvas expects.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { N8AOPass } from 'n8ao';
import { AO_LOOK, type AoQuality } from './ao-policy';

export interface AoPipeline {
  /** Draws the scene with AO to the canvas. `toneMapped` false for Shaded (calibrated without it). */
  render(q: AoQuality, toneMapped: boolean): void;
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
    stencilBuffer: false,
    samples: BEAUTY_SAMPLES,
  });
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
  cfg.gammaCorrection = false; // OutputPass does it, after tone mapping
  // overlays (userData.cannotReceiveAO) are redrawn on top only in transparency mode, which N8AO turns on
  // by itself only when it finds transparent materials: always on, so an opaque overlay is never darkened
  cfg.transparencyAware = true;
  cfg.aoRadius = AO_LOOK.aoRadius;
  cfg.distanceFalloff = AO_LOOK.distanceFalloff;
  cfg.intensity = AO_LOOK.intensity;
  composer.addPass(ao);
  composer.addPass(new OutputPass());

  let mode: AoQuality['mode'] | null = null;
  let presetSamples = 0;

  return {
    render(q, toneMapped) {
      // a preset recompiles the AO shaders: only when it changes
      if (q.mode !== mode) {
        ao.setQualityMode(q.mode);
        mode = q.mode;
        presetSamples = cfg.aoSamples;
      }
      const samples = q.aoSamples ?? presetSamples;
      if (cfg.aoSamples !== samples) cfg.aoSamples = samples;
      if (cfg.halfRes !== q.halfRes) cfg.halfRes = q.halfRes;
      const toneMapping = renderer.toneMapping;
      if (!toneMapped) renderer.toneMapping = THREE.NoToneMapping;
      try {
        composer.render();
      } finally {
        renderer.toneMapping = toneMapping;
      }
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
}
