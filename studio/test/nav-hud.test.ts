import { describe, expect, it, vi } from 'vitest';
import { formatSpeed, mountNavHud } from '../src/workspace/nav-hud';

function mount() {
  const host = document.createElement('div');
  const viewer = { walking: false, droning: false, walkFlying: false, droneSpeed: 0 };
  const actions = { exitWalk: vi.fn(), land: vi.fn() };
  const hud = mountNavHud(host, viewer, actions);
  const el = host.querySelector('.ws-nav-hud') as HTMLElement;
  const text = (sel: string) => el.querySelector(sel)!.textContent;
  return { viewer, actions, hud, el, text, close: el.querySelector('.ws-nav-close') as HTMLButtonElement };
}

describe('navigation HUD', () => {
  it('formats speeds with one decimal only below 10 m/s', () => {
    expect(formatSpeed(4.04)).toBe('4.0');
    expect(formatSpeed(12.6)).toBe('13');
  });

  it('hidden in the orbit', () => {
    const { hud, el } = mount();
    hud.sync();
    expect(el.hidden).toBe(true);
  });

  it('drone: the mark, Drone mode, the speed as a number and an x that lands', () => {
    const { viewer, actions, hud, el, text, close } = mount();
    Object.assign(viewer, { walking: true, droning: true, droneSpeed: 14.2 });
    hud.sync();
    expect(el.hidden).toBe(false);
    expect(el.dataset.mode).toBe('drone');
    expect(el.querySelector('.ws-nav-mark svg')).not.toBeNull();
    expect(text('.ws-nav-label')).toBe('Drone mode');
    expect(text('.ws-nav-value')).toBe('14');
    close.click();
    expect(actions.land).toHaveBeenCalledOnce();
    expect(actions.exitWalk).not.toHaveBeenCalled();
  });

  it('walk: Walk mode, On foot or Flying (V), and an x that leaves', () => {
    const { viewer, actions, hud, el, text, close } = mount();
    viewer.walking = true;
    hud.sync();
    expect(el.dataset.mode).toBe('walk');
    expect(text('.ws-nav-label')).toBe('Walk mode');
    expect(text('.ws-nav-value')).toBe('On foot');
    expect(close.getAttribute('aria-label')).toBe('Exit walk mode');
    viewer.walkFlying = true;
    hud.sync();
    expect(text('.ws-nav-value')).toBe('Flying');
    close.click();
    expect(actions.exitWalk).toHaveBeenCalledOnce();
    viewer.walking = false;
    hud.sync();
    expect(el.hidden).toBe(true);
  });

  it('the x never takes the keyboard from the walker or the drone', () => {
    const { close } = mount();
    const press = new MouseEvent('mousedown', { cancelable: true });
    close.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
  });
});
