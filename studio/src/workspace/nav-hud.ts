// Navigation HUD: while walking or flying the drone, a small chip in the top left corner of the 3D view says
// which mode is on and gives the way out. Walk: the pegman mark, "Walk mode", On foot / Flying (V) and an x
// that leaves. Drone: the drone mark, "Drone mode", its cruise speed (the number alone, in m/s; the keyboard
// changes it) and an x that lands it.
import { svgIcon, type StudioIcon } from '../shell/icons';
import { el } from './layout';

export interface NavHudViewer {
  /** In first person: on foot or by drone. */
  readonly walking: boolean;
  readonly droning: boolean;
  readonly walkFlying: boolean;
  readonly droneSpeed: number;
}

export interface NavHudActions {
  /** Leaves the walk (P or Esc). */
  exitWalk(): void;
  /** Lands the drone (O or Esc). */
  land(): void;
}

export interface NavHud {
  /** Shows the chip of the current mode, or hides it (after entering, leaving or any change of state). */
  sync(): void;
}

/** Drone speed for the HUD and the status bar: one decimal below 10 m/s, whole above. */
export function formatSpeed(speed: number): string {
  return speed < 10 ? speed.toFixed(1) : Math.round(speed).toString();
}

type Mode = 'walk' | 'drone';

const MODES: Record<Mode, { icon: StudioIcon; label: string; close: string; closeTitle: string }> = {
  walk: { icon: 'pegman', label: 'Walk mode', close: 'Exit walk mode', closeTitle: 'Exit (P or Esc)' },
  drone: { icon: 'drone', label: 'Drone mode', close: 'Land the drone', closeTitle: 'Land (O or Esc)' },
};

export function mountNavHud(host: HTMLElement, viewer: NavHudViewer, actions: NavHudActions): NavHud {
  const hud = el('div', 'ws-nav-hud');
  hud.hidden = true;
  hud.setAttribute('role', 'status');

  const mark = el('span', 'ws-nav-mark');
  const label = el('span', 'ws-nav-label');
  const value = el('span', 'ws-nav-value');

  const close = el('button', 'ws-nav-close');
  close.type = 'button';
  close.append(svgIcon('close', 12));
  close.addEventListener('click', () => (viewer.droning ? actions.land() : actions.exitWalk()));
  close.addEventListener('mousedown', (e) => e.preventDefault()); // the keyboard stays the walker's / drone's

  hud.append(mark, label, el('span', 'ws-nav-divider'), value, close);
  host.append(hud);

  let shown: Mode | null = null;

  return {
    sync() {
      const mode: Mode | null = viewer.droning ? 'drone' : viewer.walking ? 'walk' : null;
      hud.hidden = !mode;
      if (!mode) {
        shown = null;
        return;
      }
      const m = MODES[mode];
      if (mode !== shown) {
        shown = mode;
        hud.dataset.mode = mode;
        mark.replaceChildren(svgIcon(m.icon, 16));
        label.textContent = m.label;
        close.title = m.closeTitle;
        close.setAttribute('aria-label', m.close);
      }
      if (mode === 'drone') {
        const s = formatSpeed(viewer.droneSpeed);
        value.textContent = s;
        value.title = 'Drone speed in m/s (+ / − or the wheel)';
        hud.setAttribute('aria-label', `Drone mode, ${s} metres per second`);
      } else {
        const state = viewer.walkFlying ? 'Flying' : 'On foot';
        value.textContent = state;
        value.title = 'V switches between walking and flying';
        hud.setAttribute('aria-label', `Walk mode, ${state.toLowerCase()}`);
      }
    },
  };
}
