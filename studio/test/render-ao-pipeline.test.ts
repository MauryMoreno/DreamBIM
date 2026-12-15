import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// N8AO and the composer need WebGL: fakes that record what the pipeline sets up
const made = vi.hoisted(() => ({ passes: [] as any[] }));
vi.mock('n8ao', () => ({
  N8AOPass: class {
    constructor() { made.passes.push(this); }
    configuration: Record<string, unknown> = { aoSamples: 16, halfRes: false };
    autoDetectTransparency = true;
    beautyRenderTarget = { dispose() {} };
    shadowDuringTransparency: boolean[] = [];
    renderer: { shadowMap: { autoUpdate: boolean } } | null = null;
    setQualityMode(mode: string) { this.configuration.aoSamples = mode === 'Performance' ? 8 : 64; }
    renderTransparency(renderer: { shadowMap: { autoUpdate: boolean } }) {
      this.shadowDuringTransparency.push(renderer.shadowMap.autoUpdate);
    }
  },
}));
vi.mock('three/addons/postprocessing/EffectComposer.js', () => ({
  EffectComposer: class {
    passes: any[] = [];
    constructor(private renderer: any) {}
    addPass(p: any) { this.passes.push(p); }
    render() { for (const p of this.passes) p.renderTransparency?.(this.renderer); }
    setPixelRatio() {}
    setSize() {}
    dispose() {}
  },
}));

const { createAoPipeline } = await import('../src/render/viewer/ao-pipeline');

function setup() {
  const renderer = {
    shadowMap: { autoUpdate: true },
    getDrawingBufferSize: (v: THREE.Vector2) => v.set(400, 300),
  } as unknown as THREE.WebGLRenderer;
  const pipe = createAoPipeline(renderer, new THREE.Scene(), new THREE.PerspectiveCamera());
  const pass = made.passes.at(-1);
  return { renderer, pipe, pass };
}

describe('createAoPipeline', () => {
  it('does not redraw the shadow map in N8AO transparency passes, and restores it', () => {
    const { renderer, pipe, pass } = setup();
    pipe.render({ mode: 'High', halfRes: false });
    expect(pass.shadowDuringTransparency).toEqual([false]);
    expect(renderer.shadowMap.autoUpdate).toBe(true);
  });

  it('keeps transparency mode on without walking the scene every frame to detect it', () => {
    const { pass } = setup();
    expect(pass.configuration.transparencyAware).toBe(true);
    expect(pass.autoDetectTransparency).toBe(false);
  });
});
