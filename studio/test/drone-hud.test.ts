import { describe, expect, it, vi } from 'vitest';
import { formatSpeed, mountDroneHud } from '../src/workspace/drone-hud';

describe('drone HUD', () => {
  it('formats speeds with one decimal only below 10 m/s', () => {
    expect(formatSpeed(4.04)).toBe('4.0');
    expect(formatSpeed(12.6)).toBe('13');
  });

  it('shows the mark, the speed as a number and an x that lands; hides when landed', () => {
    const host = document.createElement('div');
    const viewer = { droning: true, droneSpeed: 14.2 };
    const land = vi.fn();
    const hud = mountDroneHud(host, viewer, land);
    hud.sync();
    const el = host.querySelector('.ws-drone-hud') as HTMLElement;
    expect(el.hidden).toBe(false);
    expect(el.querySelector('.ws-drone-mark svg')).not.toBeNull();
    expect(el.querySelector('.ws-drone-speed')!.textContent).toBe('14');
    const x = el.querySelector('.ws-drone-close') as HTMLButtonElement;
    const press = new MouseEvent('mousedown', { cancelable: true });
    x.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true); // the keyboard stays the drone's
    x.click();
    expect(land).toHaveBeenCalledOnce();
    viewer.droning = false;
    hud.sync();
    expect(el.hidden).toBe(true);
  });
});
