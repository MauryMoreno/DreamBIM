// Level list below the ViewCube: one row per level, top to bottom, with its name aligned to the right (the exact
// elevation shows on the row under the pointer), all rows the same height so names never collide. On the right a
// dimensioned rail keeps the true scale: meter ticks with round labels, a dot at each level's exact elevation and
// a curve from the dot to its row.
// A click, Enter or Space selects a level.
import type { LevelInfo } from '../render/levels';

/** Height of a row (px). */
export const ROW_H = 16;
/** Width of the rail (links, axis and labels), right of the rows (px). */
const RAIL_W = 48;
/** x of the axis inside the rail (px): the links come from the rows on its left, the meter labels go on its right. */
const AXIS_X = 22;
/** Margin of the axis ends from the top and bottom of the table (px). */
const RAIL_PAD = 5;
/** The rail is never shorter than this, even with one or two levels, so its labels have room (px). */
const MIN_RAIL_H = 3 * ROW_H;
/** Minimum gap between labeled ticks and between unlabeled ones (px). */
const LABEL_GAP = 13;
const TICK_GAP = 4;
/** "Round" steps of the rail, in meters. */
const STEPS = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];

export interface TableLayout {
  /** Height of the table (px): its rows, or the rail's minimum with few levels. */
  height: number;
  /** Rows from top to bottom: `y` is the centre of the row, `markY` the level's place on the rail at scale. */
  rows: { level: LevelInfo; y: number; markY: number }[];
  /** Meter ticks of the rail from top to bottom; `label` is null on the minor ones. */
  ticks: { meters: number; y: number; label: string | null }[];
}

const stepFor = (pxPerM: number, minPx: number) => STEPS.find((s) => s * pxPerM >= minPx) ?? STEPS[STEPS.length - 1];
const isMultiple = (m: number, step: number) => Math.abs(m / step - Math.round(m / step)) < 1e-6;

/** `levels` arrives sorted bottom to top. */
export function layoutTable(levels: LevelInfo[]): TableLayout {
  const top = [...levels].reverse();
  if (!top.length) return { height: 0, rows: [], ticks: [] };
  const height = Math.max(top.length * ROW_H, MIN_RAIL_H);
  const span = Math.max(1, height - 2 * RAIL_PAD);
  // the axis runs from the highest level to the lowest (a single one gets a meter each side)
  const zMax = top[0].minZ;
  const zMin = top[top.length - 1].minZ;
  const hi = zMax > zMin ? zMax : zMax + 1;
  const lo = zMax > zMin ? zMin : zMin - 1;
  const pxPerM = span / (hi - lo);
  const y = (z: number) => RAIL_PAD + (hi - z) * pxPerM;
  const step = stepFor(pxPerM, LABEL_GAP);
  const minor = stepFor(pxPerM, TICK_GAP);
  const ticks: TableLayout['ticks'] = [];
  for (let i = Math.floor(hi / minor + 1e-9); i >= Math.ceil(lo / minor - 1e-9); i--) {
    const m = i * minor;
    ticks.push({ meters: m, y: y(m), label: isMultiple(m, step) ? String(+m.toFixed(1)) : null });
  }
  return { height, rows: top.map((level, i) => ({ level, y: i * ROW_H + ROW_H / 2, markY: y(level.minZ) })), ticks };
}

/** The exact elevation, shown on the row under the pointer: millimetres, no "-0.000". */
export const fmtElevation = (z: number) => `${(Math.abs(z) < 0.0005 ? 0 : z).toFixed(3)} m`;

export interface LevelList {
  /** `levels` arrives sorted bottom to top; `highlighted` are the paths to highlight. */
  update(levels: LevelInfo[], highlighted: string[]): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

function span(cls: string, text: string): HTMLElement {
  const e = document.createElement('span');
  e.className = cls;
  e.textContent = text;
  return e;
}

/** A scroll arrow at one end of the rail: a small triangle on the line. */
function arrow(dir: 'up' | 'down'): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `level-scroll ${dir}`;
  b.tabIndex = -1; // the rows take the focus; the keyboard scrolls with them
  b.setAttribute('aria-label', dir === 'up' ? 'Higher levels' : 'Lower levels');
  const icon = svg('svg', { width: 10, height: 6, viewBox: '0 0 10 6', 'aria-hidden': 'true' });
  icon.append(svg('path', { d: dir === 'up' ? 'M0 6 L5 0 L10 6 Z' : 'M0 0 L5 6 L10 0 Z' }));
  b.append(icon);
  return b;
}

export function mountLevelList(host: HTMLElement, onSelect?: (path: string) => void): LevelList {
  const panel = document.createElement('div');
  panel.className = 'level-list';
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Levels');
  panel.hidden = true;
  const body = document.createElement('div');
  body.className = 'level-body';
  const rail = svg('svg', { class: 'level-rail', width: RAIL_W, 'aria-hidden': 'true' });
  const list = document.createElement('ul');
  list.className = 'level-rows';
  body.append(rail, list);
  // no scrollbar: when the levels do not fit, an arrow at each end of the rail moves them
  const up = arrow('up');
  const down = arrow('down');
  panel.append(up, body, down);
  host.append(panel);

  const syncArrows = () => {
    const overflow = body.scrollHeight - body.clientHeight > 1;
    panel.classList.toggle('scrolls', overflow);
    up.disabled = !overflow || body.scrollTop <= 0;
    down.disabled = !overflow || body.scrollTop >= body.scrollHeight - body.clientHeight - 1;
  };
  const page = (dir: 1 | -1) => {
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    body.scrollBy({ top: dir * Math.max(ROW_H, body.clientHeight - 2 * ROW_H), behavior: reduce ? 'auto' : 'smooth' });
  };
  up.addEventListener('click', () => page(-1));
  down.addEventListener('click', () => page(1));
  body.addEventListener('scroll', syncArrows, { passive: true });
  if (typeof ResizeObserver === 'function') new ResizeObserver(syncArrows).observe(body);

  panel.addEventListener('pointerdown', (e) => e.stopPropagation()); // does not start the orbit
  panel.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true }); // scrolls the table, not the zoom
  const rowAt = (t: EventTarget | null) => (t as Element | null)?.closest<HTMLElement>('.level-item') ?? undefined;
  list.addEventListener('click', (e) => {
    const path = rowAt(e.target)?.dataset.path;
    if (path) onSelect?.(path);
  });
  list.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const path = rowAt(e.target)?.dataset.path;
    if (!path) return;
    e.preventDefault();
    onSelect?.(path);
  });

  // the row under the pointer or with the focus lights up its link and dot on the rail
  const marks: SVGGElement[] = [];
  let lastActive: string | undefined;
  const hot = (row: HTMLElement | undefined, on: boolean) => {
    if (row) marks[Number(row.dataset.index)]?.classList.toggle('hot', on);
  };
  list.addEventListener('pointerover', (e) => hot(rowAt(e.target), true));
  list.addEventListener('pointerout', (e) => hot(rowAt(e.target), false));
  list.addEventListener('focusin', (e) => hot(rowAt(e.target), true));
  list.addEventListener('focusout', (e) => hot(rowAt(e.target), false));

  return {
    update(levels, highlighted) {
      const on = new Set(highlighted);
      const layout = layoutTable(levels);
      marks.length = 0;
      rail.setAttribute('height', String(layout.height));
      list.style.minHeight = `${layout.height}px`;
      const ends = { y1: RAIL_PAD, y2: Math.max(RAIL_PAD, layout.height - RAIL_PAD) };
      rail.replaceChildren(svg('line', { class: 'level-rail-line', x1: AXIS_X, x2: AXIS_X, ...ends }));
      for (const t of layout.ticks) {
        const len = t.label === null ? 2.5 : 5;
        rail.append(svg('line', { class: 'level-rail-tick', x1: AXIS_X, x2: AXIS_X + len, y1: t.y, y2: t.y }));
        if (t.label !== null) {
          const text = svg('text', { class: 'level-rail-label', x: AXIS_X + 7, y: t.y });
          text.textContent = t.label;
          rail.append(text);
        }
      }
      const rows = layout.rows.map(({ level, y, markY }, i) => {
        const active = on.has(level.path);
        const mark = svg('g', { class: active ? 'level-mark active' : 'level-mark' });
        const mid = AXIS_X / 2;
        mark.append(
          svg('path', { d: `M${AXIS_X} ${markY} C ${mid} ${markY}, ${mid} ${y}, 0 ${y}` }),
          svg('circle', { cx: AXIS_X, cy: markY, r: active ? 3 : 2 }),
        );
        marks.push(mark);

        const li = document.createElement('li');
        li.className = active ? 'level-item active' : 'level-item';
        li.dataset.path = level.path;
        li.dataset.index = String(i);
        li.tabIndex = 0;
        li.setAttribute('role', 'button');
        li.setAttribute('aria-label', `${level.name}: ${fmtElevation(level.minZ)}`);
        li.title = level.name; // the full name when the row cuts it
        li.append(span('level-item-name', level.name), span('level-item-z', fmtElevation(level.minZ)));
        return li;
      });
      // the active links go last, so they are drawn over the others
      rail.append(...marks.filter((m) => !m.classList.contains('active')), ...marks.filter((m) => m.classList.contains('active')));
      list.replaceChildren(...rows);
      panel.hidden = levels.length === 0;
      // a level selected elsewhere (the model, the browser) is brought into view
      const shown = rows.find((r) => r.classList.contains('active'));
      if (shown && shown.dataset.path !== lastActive) {
        const top = shown.offsetTop;
        if (top < body.scrollTop || top + ROW_H > body.scrollTop + body.clientHeight) body.scrollTop = top - ROW_H;
      }
      lastActive = shown?.dataset.path;
      syncArrows();
    },
  };
}
