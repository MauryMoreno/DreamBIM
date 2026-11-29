import type { ComposedNode } from '../ifcx/types';
import { EMPTY_TEMPORARY, hasTemporary, type TemporaryView } from '../render/visibility';
import { toggleRadioMenu } from '../shell/radiomenu';
import { svgIcon } from '../shell/icons';
import { toast } from '../shell/toast';
import type { WorkspaceContext } from './context';
import { el } from './layout';
import type { SelectionFrom } from './selection';
import type { WorkspaceViewer } from './types';
import type { ViewTabs } from './viewtabs';

/** Commands of Revit's Temporary Hide/Isolate (the sunglasses of the view control bar). */
export type TemporaryCommand = 'isolateElement' | 'hideElement' | 'isolateCategory' | 'hideCategory' | 'reset';

/** Two-key shortcuts, the same as Revit's. */
export const TEMPORARY_SHORTCUTS: Record<string, TemporaryCommand> = {
  hi: 'isolateElement',
  hh: 'hideElement',
  ic: 'isolateCategory',
  hc: 'hideCategory',
  hr: 'reset',
};

const MENU: { value: TemporaryCommand; label: string; hint: string }[] = [
  { value: 'isolateCategory', label: 'Isolate Category', hint: 'IC' },
  { value: 'hideCategory', label: 'Hide Category', hint: 'HC' },
  { value: 'isolateElement', label: 'Isolate Element', hint: 'HI' },
  { value: 'hideElement', label: 'Hide Element', hint: 'HH' },
  { value: 'reset', label: 'Reset Temporary Hide/Isolate', hint: 'HR' },
];

/** Spatial classes: they are containers, not a category of elements to isolate. */
const SPATIAL = new Set(['IfcProject', 'IfcSite', 'IfcBuilding', 'IfcBuildingStorey']);

export interface TemporaryDeps {
  tabs: ViewTabs;
  select(path: string | null, from?: SelectionFrom): void;
  /** Element (the first ancestor with a class) of a picked path. */
  elementPath(path: string): string;
  /** A drawing tool is active (wall or floor sketch): the right click is not ours. */
  drawing(): boolean;
  ifcClass(node: ComposedNode): unknown;
}

export interface TemporaryController {
  run(cmd: TemporaryCommand): void;
  /** The active view has something hidden or isolated temporarily. */
  active(): boolean;
  /** The active view changed: the viewer gets that view's temporary state. */
  viewChanged(): void;
  /** Opens the right-click menu at a point of the screen for the current selection (a mode panel row). */
  openMenu(at: { x: number; y: number }): void;
}

/**
 * Temporary Hide/Isolate, like in Revit: each view keeps its own, it does not touch the model nor the
 * Stage's eyes, and it is undone with Reset. While it is on, the view shows a frame with its name.
 */
export function mountTemporary<V extends WorkspaceViewer>(ctx: WorkspaceContext<V>, deps: TemporaryDeps): TemporaryController {
  const { layout, state, viewer } = ctx;
  const byView = new Map<string, TemporaryView>();
  const viewKey = (): string | null => deps.tabs.active?.id ?? null;
  const current = (): TemporaryView => {
    const k = viewKey();
    return (k && byView.get(k)) || EMPTY_TEMPORARY;
  };

  // Frame of the view (Revit draws it cyan with the name in the corner)
  const frame = el('div', 'ws-temp-frame');
  frame.hidden = true;
  const label = el('div', 'ws-temp-label');
  const resetBtn = el('button', 'ws-temp-reset', 'Reset');
  resetBtn.type = 'button';
  resetBtn.title = 'Reset Temporary Hide/Isolate (HR)';
  resetBtn.addEventListener('click', () => run('reset'));
  label.append(el('span', undefined, 'Temporary Hide/Isolate'), resetBtn);
  frame.append(label);
  layout.view.append(frame);

  // Sunglasses of the view control bar
  const btn = el('button', 'ws-vb-btn');
  btn.type = 'button';
  btn.title = 'Temporary Hide/Isolate';
  btn.setAttribute('aria-label', 'Temporary Hide/Isolate');
  btn.setAttribute('aria-haspopup', 'menu');
  btn.setAttribute('aria-pressed', 'false');
  btn.appendChild(svgIcon('glasses', 16));
  btn.addEventListener('click', () => {
    toggleRadioMenu(btn, MENU, null, (v) => run(v as TemporaryCommand), { above: true, commands: true });
  });
  layout.viewbar.append(btn);

  // Right click on the view (Revit's Hide in View / Isolate): only a quick click, never a right-button
  // pan. The travel is tracked during the hold (a pan that returns to its start is still a pan) and a
  // long hold counts as a pan too. Capture phase: OrbitControls captures the pointer on the canvas.
  const CLICK_SLOP_PX = 4;
  const CLICK_MAX_MS = 400;
  let rightDown: { x: number; y: number; t: number; dragged: boolean } | null = null;
  layout.canvasHost.addEventListener('pointerdown', (e) => {
    rightDown = e.button === 2 ? { x: e.clientX, y: e.clientY, t: performance.now(), dragged: false } : null;
  }, true);
  layout.canvasHost.addEventListener('pointermove', (e) => {
    if (!rightDown || rightDown.dragged || !(e.buttons & 2)) return;
    if (Math.hypot(e.clientX - rightDown.x, e.clientY - rightDown.y) > CLICK_SLOP_PX) rightDown.dragged = true;
  }, true);
  layout.canvasHost.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const down = rightDown;
    rightDown = null;
    // no press recorded: the menu key / Shift+F10, which opens it like a click
    if (down && (down.dragged || performance.now() - down.t > CLICK_MAX_MS
      || Math.hypot(e.clientX - down.x, e.clientY - down.y) > CLICK_SLOP_PX)) return;
    if (!viewKey() || viewer.walking || deps.drawing()) return;
    openContextMenu(e);
  });

  function openContextMenu(e: MouseEvent): void {
    const hit = viewer.pick(e);
    const path = hit ? deps.elementPath(hit) : null;
    // the element under the cursor joins the selection's place, like in Revit
    if (path && !state.selection.includes(path)) deps.select(path, 'viewer');
    openMenu({ x: e.clientX, y: e.clientY });
  }

  function openMenu(at: { x: number; y: number }): void {
    if (!viewKey()) return;
    const items = state.selection.length ? MENU.filter((m) => m.value !== 'reset') : [];
    if (hasTemporary(current())) items.push(MENU.find((m) => m.value === 'reset')!);
    if (!items.length) return;
    toggleRadioMenu(layout.canvasHost, items, null, (v) => run(v as TemporaryCommand), { commands: true, at });
  }

  function show(): void {
    const t = current();
    const on = hasTemporary(t);
    viewer.setTemporary(on ? t : null);
    frame.hidden = !on;
    btn.classList.toggle('pressed', on);
    btn.setAttribute('aria-pressed', String(on));
  }

  function set(t: TemporaryView): void {
    const k = viewKey();
    if (!k) return;
    if (hasTemporary(t)) byView.set(k, t);
    else byView.delete(k);
    show();
  }

  /** Classes of the selected elements (the containers do not count). */
  function selectedClasses(): Set<string> {
    const out = new Set<string>();
    for (const p of state.selection) {
      const n = state.model?.result.byPath.get(p);
      const c = n ? deps.ifcClass(n) : undefined;
      if (typeof c === 'string' && !SPATIAL.has(c)) out.add(c);
    }
    return out;
  }

  function run(cmd: TemporaryCommand): void {
    if (!viewKey()) return;
    const t = current();
    if (cmd === 'reset') {
      set(EMPTY_TEMPORARY);
      return;
    }
    const paths = state.selection.filter((p) => state.model?.result.byPath.has(p));
    if (!paths.length) {
      toast('Select one or more elements first', 'info');
      return;
    }
    if (cmd === 'isolateElement') {
      // a new isolation replaces the previous one; what was hidden stays hidden, except what is isolated now
      const hide = new Set(t.hide);
      for (const p of paths) hide.delete(p);
      set({ ...t, isolate: new Set(paths), isolateClasses: null, hide });
    } else if (cmd === 'hideElement') {
      set({ ...t, hide: new Set([...t.hide, ...paths]) });
      deps.select(null, 'keyboard'); // what is hidden does not stay selected
    } else {
      const classes = selectedClasses();
      if (!classes.size) {
        toast('The selection has no category to isolate or hide', 'info');
        return;
      }
      if (cmd === 'isolateCategory') {
        const hideClasses = new Set([...t.hideClasses].filter((c) => !classes.has(c)));
        set({ ...t, isolate: null, isolateClasses: classes, hideClasses });
      } else {
        set({ ...t, hideClasses: new Set([...t.hideClasses, ...classes]) });
        deps.select(null, 'keyboard');
      }
    }
  }

  // A new or recomposed model: the elements that no longer exist leave the temporary state
  ctx.dispose.add(
    state.on('model', () => {
      const byPath = state.model?.result.byPath;
      if (!byPath) byView.clear();
      for (const [k, t] of byView) {
        const keep = (s: ReadonlySet<string>) => new Set([...s].filter((p) => byPath!.has(p)));
        const isolate = t.isolate ? keep(t.isolate) : null;
        const next = { ...t, isolate: isolate?.size ? isolate : null, hide: keep(t.hide) };
        if (hasTemporary(next)) byView.set(k, next);
        else byView.delete(k);
      }
      show();
    }),
  );

  return { run, active: () => hasTemporary(current()), viewChanged: show, openMenu };
}
