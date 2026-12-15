import type * as THREE from 'three';
import type { ViewRef } from '../browser/views';
import { RENDER_PRESETS } from '../photoreal/presets';
import { loadRenderPrefs } from '../photoreal/prefs';
import type { VisualStyle } from '../render/styles';
import { SOON } from '../ribbon/definition';
import { toggleRadioMenu } from '../shell/radiomenu';
import { VISUAL_STYLES, type Toggle } from './constants';
import type { WorkspaceContext } from './context';
import { el } from './layout';
import { svgIcon, type StudioIcon } from '../shell/icons';
import type { ViewTabs } from './viewtabs';
import { mountNavHud } from './nav-hud';
import { mountPegman } from './pegman';
import type { ViewAction } from '../ribbon/definition';

/** Detail ▾: detail levels of the meshes that carry `studio::lod`. */
const LOD_LEVELS = [
  { value: '-1', label: 'Refined' },
  { value: '0', label: 'Original' },
  { value: '1', label: 'LOD 1' },
  { value: '2', label: 'LOD 2' },
];
/** Last entry of Render ▾: opens the settings instead of rendering. */
const RENDER_SETTINGS = '__settings';

export interface ViewbarDeps {
  tabs: ViewTabs;
  planCut(v: ViewRef): number;
  /** Runs a view action (the ones the ribbon also runs): lod, render, renderSettings. */
  action(a: ViewAction, value?: string): void;
  /** Walk from the centre of the view (pegman click). */
  toggleWalk(): void;
  /** Walk standing on a floor point (pegman drop). */
  walkAt(at: THREE.Vector3): void;
  /** Takes off with the drone, or lands it (the button next to the pegman, the Land of its HUD). */
  toggleDrone(): void;
}

export interface ViewbarController {
  setToggle(t: Toggle, on: boolean): void;
  /** The Visual Style button carries the icon of the active view's style (like Revit). */
  showStyleIcon(style: VisualStyle): void;
  /** Hides the pegman while walking on foot; presses the drone button and shows its HUD while flying. */
  syncWalk(): void;
}

export function mountViewbar(ctx: WorkspaceContext, deps: ViewbarDeps): ViewbarController {
  const { layout, state, viewer, ribbon } = ctx;
  const { tabs } = deps;

  const scale = el('span', 'ws-scale', '1 : 100');
  scale.title = 'View scale';
  const vbButton = (icon: StudioIcon, title: string, onClick?: () => void) => {
    const b = el('button', 'ws-vb-btn');
    b.type = 'button';
    b.title = onClick ? title : `${title} — ${SOON}`;
    b.setAttribute('aria-label', title);
    b.appendChild(svgIcon(icon, 16));
    if (onClick) b.addEventListener('click', onClick);
    else b.disabled = true;
    return b;
  };
  const shadowsBtn = vbButton('sun', 'Shadows', () => setToggle('shadows', !state.toggles.shadows));
  const aoBtn = vbButton('ao', 'Ambient Occlusion', () => setToggle('ao', !state.toggles.ao));
  /** Pressed with the toggle; dimmed, with a note, where AO is not drawn (other styles, plans, elevations). */
  const syncAo = (): void => {
    const off = !viewer.aoApplies;
    aoBtn.setAttribute('aria-pressed', String(state.toggles.ao));
    aoBtn.classList.toggle('pressed', state.toggles.ao);
    aoBtn.classList.toggle('not-applicable', off);
    aoBtn.title = off ? 'Ambient Occlusion — not in this view' : 'Ambient Occlusion';
  };
  // Visual Style: each view remembers its own (ViewTabs); the menu opens upwards, over the bar
  const styleBtn = vbButton('cube3d', 'Visual Style', () => {
    const a = tabs.active;
    if (!a) return;
    toggleRadioMenu(styleBtn, VISUAL_STYLES, a.style, (v) => {
      tabs.setStyle(a.id, v as VisualStyle);
      viewer.setVisualStyle(v as VisualStyle);
      showStyleIcon(v as VisualStyle);
    }, { above: true });
  });
  const showStyleIcon = (style: VisualStyle): void => {
    syncAo(); // the style decides whether AO applies
    if (styleBtn.dataset.style === style) return;
    styleBtn.dataset.style = style;
    styleBtn.replaceChildren(svgIcon(VISUAL_STYLES.find((s) => s.value === style)!.icon, 16));
  };
  styleBtn.setAttribute('aria-haspopup', 'menu');
  shadowsBtn.setAttribute('aria-pressed', 'false');

  // Detail ▾: the level of detail is the same for every view
  let lod = '0';
  const detailBtn = vbButton('detail', 'Detail Level', () => {
    toggleRadioMenu(detailBtn, LOD_LEVELS, lod, (v) => {
      lod = v;
      deps.action('lod', v);
    }, { above: true });
  });
  detailBtn.setAttribute('aria-haspopup', 'menu');

  // Render ▾: choosing a type renders the view with it (and it becomes the default); the last entry opens the settings
  const renderBtn = vbButton('image', 'Render', () => {
    const options = [
      ...RENDER_PRESETS.map((p) => ({ value: p.id, label: p.name })),
      { value: RENDER_SETTINGS, label: 'Render Settings…' },
    ];
    toggleRadioMenu(renderBtn, options, loadRenderPrefs().preset, (v) => {
      if (v === RENDER_SETTINGS) deps.action('renderSettings');
      else deps.action('render', v);
    }, { above: true });
  });
  renderBtn.setAttribute('aria-haspopup', 'menu');

  layout.viewbar.append(
    scale,
    el('span', 'ws-vb-sep'),
    styleBtn,
    shadowsBtn,
    aoBtn,
    detailBtn,
    el('span', 'ws-vb-sep'),
    renderBtn,
  );
  // pegman: drag it onto a floor of the view to walk there
  const pegman = mountPegman(layout.viewbar, viewer, { toggleWalk: () => deps.toggleWalk(), walkAt: (at) => deps.walkAt(at) });
  // the drone, next to the pegman; while it flies, its HUD in the top left corner of the view says so
  const droneBtn = vbButton('drone', 'Drone (O)', () => deps.toggleDrone());
  droneBtn.classList.add('drone');
  droneBtn.setAttribute('aria-pressed', 'false');
  layout.viewbar.append(droneBtn, el('span', 'ws-vb-sep'));
  const hud = mountNavHud(layout.view, viewer, { exitWalk: () => deps.toggleWalk(), land: () => deps.toggleDrone() });

  const syncWalk = (): void => {
    pegman.sync();
    const on = viewer.droning;
    droneBtn.setAttribute('aria-pressed', String(on));
    droneBtn.classList.toggle('pressed', on);
    hud.sync();
  };

  function setToggle(t: Toggle, on: boolean): void {
    state.toggles[t] = on;
    ribbon.setPressed(t, on);
    if (t === 'xray') viewer.setXray(on);
    else if (t === 'shadows') {
      viewer.setShadows(on);
      shadowsBtn.setAttribute('aria-pressed', String(on));
      shadowsBtn.classList.toggle('pressed', on);
    } else if (t === 'ao') {
      viewer.setAo(on);
      syncAo();
    } else if (t === 'grid') viewer.setGrid(on);
    else {
      const v = tabs.active?.view;
      if (v?.kind === 'plan') viewer.setSectionAt(on, deps.planCut(v));
      else viewer.setSectionBox(on);
    }
  }

  return { setToggle, showStyleIcon, syncWalk };
}

