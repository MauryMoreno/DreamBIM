import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ViewerAo, type AoCore } from '../src/render/viewer/ao';
import type { AoPipeline } from '../src/render/viewer/ao-pipeline';
import type { VisualStyle } from '../src/render/styles';

function fakeRenderer() {
  return {
    calls: [] as string[],
    width: 400,
    height: 300,
    ratio: 1,
    render() { this.calls.push('render'); },
    getSize(v: THREE.Vector2) { return v.set(this.width, this.height); },
    getPixelRatio() { return this.ratio; },
    getDrawingBufferSize(v: THREE.Vector2) { return v.set(this.width * this.ratio, this.height * this.ratio); },
  };
}

function fakePipeline() {
  const calls: unknown[][] = [];
  const pipe: AoPipeline & { calls: unknown[][] } = {
    calls,
    render: (q) => { calls.push(['render', q]); },
    setSize: (w, h, r) => { calls.push(['setSize', w, h, r]); },
    dispose: () => { calls.push(['dispose']); },
  };
  return pipe;
}

const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(opts: { style?: VisualStyle; toggle?: boolean; view3d?: boolean; load?: () => Promise<any> } = {}) {
  const renderer = fakeRenderer();
  const scene = new THREE.Scene();
  const model = new THREE.Group();
  const modelMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  model.add(modelMesh);
  const overlay = new THREE.Group();
  const overlayMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  overlay.add(overlayMesh);
  scene.add(model, overlay, new THREE.AmbientLight());
  const pipe = fakePipeline();
  const core: AoCore & { renders: number } = {
    renderer: renderer as unknown as THREE.WebGLRenderer,
    scene,
    camera: new THREE.PerspectiveCamera(),
    renders: 0,
    requestRender() { this.renders++; },
  };
  const state = { style: opts.style ?? 'textures' as VisualStyle, moving: false };
  const load = vi.fn(opts.load ?? (async () => ({ createAoPipeline: () => pipe })));
  const ao = new ViewerAo(core, {
    style: () => state.style,
    moving: () => state.moving,
    modelRoots: () => [model],
  }, load, null);
  if (opts.view3d !== false) ao.setView3d(true); // the workspace says so for its 3D tabs
  if (opts.toggle === false) ao.setEnabled(false);
  core.renders = 0;
  return { ao, core, renderer, pipe, load, state, scene, modelMesh, overlayMesh };
}

afterEach(() => vi.restoreAllMocks());

describe('ViewerAo', () => {
  it('renders plain when AO does not apply and through the pipeline when it does', async () => {
    const plain = setup({ style: 'consistent' });
    plain.ao.draw();
    await flush();
    plain.ao.draw();
    expect(plain.renderer.calls).toEqual(['render', 'render']);
    expect(plain.load).not.toHaveBeenCalled();

    const s = setup();
    s.ao.draw(); // starts the load, draws plain meanwhile
    expect(s.renderer.calls).toEqual(['render']);
    await flush();
    expect(s.core.renders).toBe(1); // the load asks for a frame
    s.ao.draw();
    expect(s.renderer.calls).toEqual(['render']);
    expect(s.pipe.calls.at(-1)).toEqual(['render', { mode: 'High', halfRes: false }]);
  });

  it('a viewer no 3D tab asked for (thumbnails, previews) draws plain and never loads AO', async () => {
    const s = setup({ view3d: false });
    s.ao.draw();
    s.ao.preload();
    await flush();
    s.ao.draw();
    expect(s.renderer.calls).toEqual(['render', 'render']);
    expect(s.load).not.toHaveBeenCalled();
  });

  it('uses the motion quality while moving and Ultra for a capture', async () => {
    const s = setup();
    s.ao.draw();
    await flush();
    s.state.moving = true;
    s.ao.draw();
    expect(s.pipe.calls.at(-1)).toEqual(['render', { mode: 'High', halfRes: false }]);
    s.ao.draw('capture');
    expect(s.pipe.calls.at(-1)).toEqual(['render', { mode: 'Ultra', halfRes: false }]);
    s.ao.escalation = 1;
    s.ao.draw();
    expect(s.pipe.calls.at(-1)).toEqual(['render', { mode: 'High', halfRes: true }]);
  });

  it('Shaded draws through the pipeline too', async () => {
    const s = setup({ style: 'shaded' });
    s.ao.draw();
    await flush();
    s.ao.draw();
    expect(s.pipe.calls.at(-1)).toEqual(['render', { mode: 'High', halfRes: false }]);
  });

  it('is off in plans and elevations and while the toggle is off', async () => {
    const s = setup();
    s.ao.draw();
    await flush();
    s.ao.setView3d(false);
    expect(s.ao.applies).toBe(false);
    s.ao.draw();
    expect(s.renderer.calls.at(-1)).toBe('render');
    s.ao.setView3d(true);
    s.ao.setEnabled(false);
    expect(s.ao.enabled).toBe(false);
    expect(s.ao.applies).toBe(true);
    const before = s.pipe.calls.length;
    s.ao.draw();
    expect(s.pipe.calls.length).toBe(before);
  });

  it('marks overlays but not the model roots', async () => {
    const s = setup();
    s.ao.draw();
    await flush();
    s.ao.draw();
    expect(s.overlayMesh.userData.cannotReceiveAO).toBe(true);
    expect(s.modelMesh.userData.cannotReceiveAO).toBeUndefined();
  });

  it('marks overlays added after the first AO frame', async () => {
    const s = setup();
    s.ao.draw();
    await flush();
    s.ao.draw();
    const late = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial());
    s.scene.add(late);
    s.ao.draw();
    expect(late.userData.cannotReceiveAO).toBe(true);
  });

  it('resizes the pipeline when the drawing buffer size changes', async () => {
    const s = setup();
    s.ao.draw();
    await flush();
    s.ao.draw();
    expect(s.pipe.calls).toContainEqual(['setSize', 400, 300, 1]);
    const n = s.pipe.calls.filter((c) => c[0] === 'setSize').length;
    s.ao.draw();
    expect(s.pipe.calls.filter((c) => c[0] === 'setSize').length).toBe(n); // same size: no resize
    s.renderer.ratio = 0.6; // MotionQuality lowered the resolution
    s.ao.draw();
    expect(s.pipe.calls).toContainEqual(['setSize', 400, 300, 0.6]);
  });

  it('renders plain when the view stopped applying before the load finished', async () => {
    const s = setup();
    s.ao.draw();
    s.state.style = 'consistent';
    await flush();
    s.ao.draw();
    expect(s.renderer.calls).toEqual(['render', 'render']);
    expect(s.pipe.calls.filter((c) => c[0] === 'render')).toEqual([]);
  });

  it('a failed load turns AO off for the session and keeps drawing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const s = setup({ load: async () => { throw new Error('no chunk'); } });
    s.ao.draw();
    await flush();
    s.ao.draw();
    s.ao.draw();
    expect(warn).toHaveBeenCalledOnce();
    expect(s.load).toHaveBeenCalledOnce();
    expect(s.renderer.calls).toEqual(['render', 'render', 'render']);
  });

  it('a pipeline that throws while drawing is disposed and the frame is drawn plain', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const s = setup();
    s.ao.draw();
    await flush();
    s.pipe.render = () => { throw new Error('context lost'); };
    s.ao.draw();
    expect(s.renderer.calls).toEqual(['render', 'render']);
    expect(s.pipe.calls.at(-1)).toEqual(['dispose']);
    expect(warn).toHaveBeenCalledOnce();
  });

  it('captures before the load go out without AO', () => {
    const s = setup();
    s.ao.draw('capture');
    expect(s.renderer.calls).toEqual(['render']);
  });

  it('preload starts the import only when the toggle is on', async () => {
    const off = setup({ toggle: false });
    off.ao.preload();
    expect(off.load).not.toHaveBeenCalled();
    const on = setup();
    on.ao.preload();
    on.ao.preload();
    expect(on.load).toHaveBeenCalledOnce();
  });
});

describe('countedDraw', () => {
  it('counts every pass of a frame, not only the last one', async () => {
    const { countedDraw } = await import('../src/render/viewer/loop');
    const info = { autoReset: true, render: { calls: 0, triangles: 0 }, reset() { this.render.calls = 0; this.render.triangles = 0; } };
    const pass = (calls: number) => { if (info.autoReset) info.reset(); info.render.calls += calls; };
    info.render.calls = 7; // the previous frame
    countedDraw(info, () => { pass(3000); pass(1); pass(1); });
    expect(info.render.calls).toBe(3002);
    expect(info.autoReset).toBe(true);
  });
});
