// n8ao ships JavaScript only: the part of its API the AO pipeline uses (render/viewer/ao-pipeline.ts).
declare module 'n8ao' {
  import type { Camera, Scene, WebGLRenderTarget } from 'three';
  import { Pass } from 'three/addons/postprocessing/Pass.js';

  export class N8AOPass extends Pass {
    constructor(scene: Scene, camera: Camera, width?: number, height?: number);
    configuration: {
      aoRadius: number;
      distanceFalloff: number;
      intensity: number;
      aoSamples: number;
      halfRes: boolean;
      gammaCorrection: boolean;
      transparencyAware: boolean;
      [key: string]: unknown;
    };
    beautyRenderTarget: WebGLRenderTarget;
    setQualityMode(mode: 'Performance' | 'Low' | 'Medium' | 'High' | 'Ultra'): void;
    setSize(width: number, height: number): void;
  }
}
