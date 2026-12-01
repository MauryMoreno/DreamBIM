// Canvas view of the file graph: paints the constellation, zoom/pan/drag, hover tooltip and
// branch highlight. One canvas (1000+ nodes), devicePixelRatio-aware, painted only while shown
// or while the layout settles.
import { onThemeChange } from '../shell/theme';
import type { FileGroup } from './filegraph-groups';
import type { FileGraph } from './filegraph';
import { createLayout, type GraphLayout, type LaidNode } from './filegraph-layout';
import { brought, hit, showLabel, zoomAt, type ViewXf } from './filegraph-geom';

export interface FileGraphView {
  readonly element: HTMLElement;
  /** null paints the empty state ("No document"). */
  setGraph(g: FileGraph | null): void;
  /** Progress text while the builder reads files; null hides it. */
  setBuilding(done: number | null): void;
  /** Start / stop the animation-frame loop. */
  shown(): void;
  hidden(): void;
  dispose(): void;
}

/** Node colors by group (numbers like the viewer's; the chrome uses theme tokens, these are data colors). */
const COLOR: Record<FileGroup, number> = {
  base: 0x3584e4, arch: 0xe66100, str: 0x26a269, mep: 0x9141ac, fed: 0xe5a50a,
  ref: 0x5e5c64, library: 0x9a9996, sidecar: 0xffffff, schemas: 0x77767b, other: 0xc0bfbc,
};
const MISSING = 0xe01b24;
const FADE = 0.15;
const CLICK_SLOP = 4; // px between down and up that still counts as a click

const cssColor = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text; // always text: names and paths come from files
  return e;
};

const dist = (n: LaidNode): number => Math.hypot(n.x, n.y) + n.r;

export function mountFileGraphView(cb: { open(path: string): void }): FileGraphView {
  const element = el('div', 'fg-host');
  const canvas = el('canvas', 'fg-canvas');
  const status = el('div', 'fg-status');
  const tip = el('div', 'fg-tip');
  element.append(canvas, status, tip);

  let graph: FileGraph | null = null;
  let layout: GraphLayout | null = null;
  let xf: ViewXf = { x: 0, y: 0, k: 1 };
  let building: number | null = null;
  let highlight: Set<string> | null = null;
  let settled = true;
  let dirty = true;
  let visible = false;
  let raf = 0;
  let drag: { key: string | null; lastX: number; lastY: number; moved: boolean } | null = null;

  const paintStatus = () => {
    if (!graph) status.textContent = 'No document';
    else if (building !== null) status.textContent = `Building the graph · ${building} files read`;
    else {
      const missing = graph.nodes.filter((n) => n.missing !== undefined).length;
      status.textContent = `${graph.nodes.length} files · ${missing} missing`;
    }
  };

  /** Zoom and center so the cloud of the graph fits the host. */
  const fit = () => {
    const w = element.clientWidth;
    const h = element.clientHeight;
    if (!layout || !w || !h) return;
    const radius = Math.max(1, ...layout.nodes.map(dist));
    const k = Math.min(8, Math.max(0.05, (Math.min(w, h) / 2 / radius) * 0.9));
    xf = { x: w / 2, y: h / 2, k };
  };

  const setGraph = (g: FileGraph | null) => {
    graph = g;
    building = null; // the finished graph replaces any progress text
    highlight = null;
    layout?.stop();
    layout = g ? createLayout(g) : null;
    settled = true;
    if (layout) {
      settled = layout.step(60); // a head start so the first paint already shows a spread cloud
      fit();
    }
    paintStatus();
    dirty = true;
  };

  const draw = () => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return; // a canvas that cannot paint (test environments)
    const dpr = window.devicePixelRatio || 1;
    const w = element.clientWidth;
    const h = element.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!graph || !layout) return;
    const css = getComputedStyle(document.documentElement);
    const border = css.getPropertyValue('--border').trim() || cssColor(0x888888);
    const accent = css.getPropertyValue('--accent').trim() || cssColor(0x3584e4);
    const textColor = css.getPropertyValue('--text').trim() || cssColor(0x000000);
    const sx = (n: LaidNode) => n.x * xf.k + xf.x;
    const sy = (n: LaidNode) => n.y * xf.k + xf.y;
    const onEdge = (a: LaidNode, b: LaidNode) => !!highlight && highlight.has(a.key) && highlight.has(b.key);

    ctx.lineWidth = 1;
    for (const e of graph.edges) {
      const a = layout.byKey.get(e.from);
      const b = layout.byKey.get(e.to);
      if (!a || !b) continue;
      ctx.globalAlpha = highlight && !onEdge(a, b) ? FADE : 1;
      ctx.strokeStyle = highlight && onEdge(a, b) ? accent : border;
      ctx.beginPath();
      ctx.moveTo(sx(a), sy(a));
      ctx.lineTo(sx(b), sy(b));
      ctx.stroke();
    }
    ctx.font = `${Math.round(11 * Math.min(Math.max(xf.k, 0.7), 1.3))}px system-ui, sans-serif`;
    for (const n of layout.nodes) {
      const r = n.r * xf.k;
      ctx.globalAlpha = highlight && !highlight.has(n.key) ? FADE : 1;
      ctx.beginPath();
      ctx.arc(sx(n), sy(n), Math.max(r, 1.5), 0, Math.PI * 2);
      ctx.fillStyle = cssColor(COLOR[n.group]);
      ctx.fill();
      if (n.group === 'sidecar' || n.group === 'library') {
        ctx.strokeStyle = border;
        ctx.stroke();
      }
      if (n.missing !== undefined) {
        ctx.strokeStyle = cssColor(MISSING);
        ctx.stroke();
      }
      if (showLabel(n, graph.root, xf.k)) {
        ctx.fillStyle = textColor;
        ctx.fillText(n.name, sx(n) + r + 4, sy(n) + 3);
      }
    }
    ctx.globalAlpha = 1;
  };

  const loop = () => {
    if (!visible) return;
    if (layout && !settled) {
      settled = layout.step(3);
      dirty = true;
    }
    if (dirty) {
      dirty = false;
      draw();
    }
    raf = requestAnimationFrame(loop);
  };

  /** Pointer position in canvas coordinates. */
  const at = (e: MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    return { sx: e.clientX - r.left, sy: e.clientY - r.top };
  };
  const toWorld = (sx: number, sy: number) => ({ x: (sx - xf.x) / xf.k, y: (sy - xf.y) / xf.k });
  const nodeAt = (sx: number, sy: number) => (layout ? hit(layout.nodes, xf, sx, sy) : null);

  const showTip = (n: LaidNode | null, sx: number, sy: number) => {
    if (!n) {
      tip.style.display = 'none';
      return;
    }
    tip.textContent = n.missing !== undefined ? `${n.name}\n${n.label}\nmissing: ${n.missing}` : `${n.name}\n${n.label}`;
    tip.style.display = 'block';
    tip.style.left = `${sx + 12}px`;
    tip.style.top = `${sy + 12}px`;
  };

  canvas.addEventListener('pointerdown', (e) => {
    const { sx, sy } = at(e);
    const n = nodeAt(sx, sy);
    drag = { key: n?.key ?? null, lastX: sx, lastY: sy, moved: false };
    canvas.setPointerCapture?.(e.pointerId);
    showTip(null, 0, 0);
  });

  canvas.addEventListener('pointermove', (e) => {
    const { sx, sy } = at(e);
    if (!drag) {
      showTip(nodeAt(sx, sy), sx, sy);
      return;
    }
    if (Math.abs(sx - drag.lastX) > CLICK_SLOP || Math.abs(sy - drag.lastY) > CLICK_SLOP) drag.moved = true;
    if (drag.key) {
      const p = toWorld(sx, sy);
      layout?.drag(drag.key, p.x, p.y);
      settled = false;
    } else {
      xf = { ...xf, x: xf.x + (sx - drag.lastX), y: xf.y + (sy - drag.lastY) };
    }
    drag.lastX = sx;
    drag.lastY = sy;
    dirty = true;
  });

  const endDrag = (e: PointerEvent) => {
    canvas.releasePointerCapture?.(e.pointerId);
    const d = drag;
    drag = null;
    if (!d || !graph) return;
    if (d.key) {
      layout?.release(d.key);
      if (!d.moved) highlight = brought(graph, d.key);
    } else if (!d.moved) highlight = null;
    settled = false; // let the released node find its place
    dirty = true;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const { sx, sy } = at(e);
    xf = zoomAt(xf, sx, sy, Math.exp(-e.deltaY * 0.0016));
    dirty = true;
  }, { passive: false });

  canvas.addEventListener('dblclick', (e) => {
    const { sx, sy } = at(e);
    const n = nodeAt(sx, sy);
    if (!n || n.group === 'schemas' || n.missing !== undefined) return;
    cb.open(n.key);
  });

  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
    dirty = true;
  });
  observer?.observe(element);
  const offTheme = onThemeChange(() => {
    dirty = true;
  });

  paintStatus();
  return {
    element,
    setGraph,
    setBuilding: (done) => {
      building = done;
      paintStatus();
    },
    shown: () => {
      if (visible) return;
      visible = true;
      raf = requestAnimationFrame(loop);
    },
    hidden: () => {
      visible = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    },
    dispose: () => {
      visible = false;
      if (raf) cancelAnimationFrame(raf);
      observer?.disconnect();
      offTheme();
      layout?.stop();
      layout = null;
    },
  };
}
