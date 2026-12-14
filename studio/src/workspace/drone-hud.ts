// Drone HUD: while the drone flies, a small chip in the top left corner of the 3D view with the drone mark,
// its cruise speed (the number alone, in m/s; the keyboard changes it) and an x that lands it.
import { svgIcon } from '../shell/icons';
import { el } from './layout';

export interface DroneHudViewer {
  readonly droning: boolean;
  readonly droneSpeed: number;
}

export interface DroneHud {
  /** Shows or hides the chip and refreshes the speed (after take-off, landing or a speed change). */
  sync(): void;
}

/** Drone speed for the HUD and the status bar: one decimal below 10 m/s, whole above. */
export function formatSpeed(speed: number): string {
  return speed < 10 ? speed.toFixed(1) : Math.round(speed).toString();
}

export function mountDroneHud(host: HTMLElement, viewer: DroneHudViewer, land: () => void): DroneHud {
  const hud = el('div', 'ws-drone-hud');
  hud.hidden = true;
  hud.setAttribute('role', 'status');

  const mark = el('span', 'ws-drone-mark');
  mark.append(svgIcon('drone', 16));
  const speed = el('span', 'ws-drone-speed');
  speed.title = 'Drone speed in m/s (+ / − or the wheel)';

  const close = el('button', 'ws-drone-close');
  close.type = 'button';
  close.title = 'Land (O or Esc)';
  close.setAttribute('aria-label', 'Land the drone');
  close.append(svgIcon('close', 12));
  close.addEventListener('click', land);
  close.addEventListener('mousedown', (e) => e.preventDefault()); // the keyboard stays the drone's

  hud.append(mark, speed, close);
  host.append(hud);

  return {
    sync() {
      hud.hidden = !viewer.droning;
      if (!viewer.droning) return;
      const s = formatSpeed(viewer.droneSpeed);
      speed.textContent = s;
      hud.setAttribute('aria-label', `Drone flying at ${s} metres per second`);
    },
  };
}
