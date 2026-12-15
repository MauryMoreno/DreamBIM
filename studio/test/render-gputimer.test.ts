import { describe, expect, it } from 'vitest';
import { GpuTimer, type TimerGl } from '../src/render/viewer/gputimer';

const EXT = { TIME_ELAPSED_EXT: 0x88bf, GPU_DISJOINT_EXT: 0x8fbb };

/** A WebGL2 context with timer queries: `finish(ns)` completes the oldest query with that GPU time. */
function fakeGl(withExtension = true) {
  let id = 0;
  const results = new Map<number, number | null>(); // null: not available yet
  const gl = {
    QUERY_RESULT: 0x8866,
    QUERY_RESULT_AVAILABLE: 0x8867,
    disjoint: false,
    active: 0,
    getExtension: (name: string) => (withExtension && name === 'EXT_disjoint_timer_query_webgl2' ? EXT : null),
    createQuery: () => { const q = ++id; results.set(q, null); return q as unknown as WebGLQuery; },
    deleteQuery: (q: WebGLQuery) => { results.delete(q as unknown as number); },
    beginQuery: () => { gl.active++; },
    endQuery: () => { gl.active--; },
    getQueryParameter: (q: WebGLQuery, p: number) => {
      const r = results.get(q as unknown as number) ?? null;
      return p === gl.QUERY_RESULT_AVAILABLE ? r !== null : r;
    },
    getParameter: (p: number) => (p === EXT.GPU_DISJOINT_EXT ? gl.disjoint : null),
    finish(ns: number) {
      const q = [...results.entries()].find(([, r]) => r === null)?.[0];
      if (q !== undefined) results.set(q, ns);
    },
    pending: () => results.size,
  };
  return gl;
}

function frame(t: GpuTimer) {
  t.begin();
  t.end();
}

describe('GpuTimer', () => {
  it('meanMs is null without the extension', () => {
    const t = new GpuTimer(fakeGl(false) as unknown as TimerGl);
    frame(t);
    t.poll();
    expect(t.supported).toBe(false);
    expect(t.meanMs).toBeNull();
  });

  it('averages finished queries and drops disjoint ones', () => {
    const gl = fakeGl();
    const t = new GpuTimer(gl as unknown as TimerGl);
    frame(t);
    gl.finish(4e6);
    frame(t);
    gl.finish(6e6);
    t.poll();
    expect(t.meanMs).toBe(5);
    frame(t);
    gl.finish(100e6);
    gl.disjoint = true; // the GPU timing was interrupted: the result is meaningless
    t.poll();
    expect(t.meanMs).toBe(5);
    expect(gl.pending()).toBe(0);
  });

  it('poll leaves unfinished queries for later', () => {
    const gl = fakeGl();
    const t = new GpuTimer(gl as unknown as TimerGl);
    frame(t);
    t.poll();
    expect(t.meanMs).toBeNull();
    gl.finish(2e6);
    t.poll();
    expect(t.meanMs).toBe(2);
  });

  it('reset forgets the samples', () => {
    const gl = fakeGl();
    const t = new GpuTimer(gl as unknown as TimerGl);
    frame(t);
    gl.finish(3e6);
    t.poll();
    t.reset();
    expect(t.meanMs).toBeNull();
  });
});
