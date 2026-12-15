// GPU time of the frames drawn, with WebGL2 timer queries. The loop's avgFrameMs is the CPU time spent
// submitting a frame and does not see fill-rate work such as ambient occlusion; this does. Results
// arrive a few frames late, so `poll` collects the finished ones. Only used while measuring (perf).

/** What the timer uses of a WebGL2 context. */
export type TimerGl = Pick<WebGL2RenderingContext,
  'getExtension' | 'createQuery' | 'deleteQuery' | 'beginQuery' | 'endQuery' | 'getQueryParameter' | 'getParameter' |
  'QUERY_RESULT' | 'QUERY_RESULT_AVAILABLE'>;

interface TimerExt { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }

export class GpuTimer {
  private ext: TimerExt | null;
  private pending: WebGLQuery[] = [];
  private current: WebGLQuery | null = null;
  private samples: number[] = [];

  constructor(private gl: TimerGl) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null;
  }

  /** Does this GPU report timings? (without it meanMs stays null) */
  get supported(): boolean { return this.ext !== null; }

  begin(): void {
    if (!this.ext || this.current) return;
    const q = this.gl.createQuery();
    if (!q) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.current = q;
  }

  end(): void {
    if (!this.ext || !this.current) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.current);
    this.current = null;
  }

  /** Collects the finished queries in order; a disjoint GPU (timing interrupted) drops them all. */
  poll(): void {
    if (!this.ext) return;
    if (this.gl.getParameter(this.ext.GPU_DISJOINT_EXT)) {
      for (const q of this.pending) this.gl.deleteQuery(q);
      this.pending = [];
      return;
    }
    while (this.pending.length && this.gl.getQueryParameter(this.pending[0], this.gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.pending.shift()!;
      this.samples.push(Number(this.gl.getQueryParameter(q, this.gl.QUERY_RESULT)) / 1e6);
      this.gl.deleteQuery(q);
    }
  }

  /** Mean GPU time per frame (ms) of the collected samples; null with none or without support. */
  get meanMs(): number | null {
    if (!this.samples.length) return null;
    return this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
  }

  reset(): void {
    this.samples = [];
  }
}
