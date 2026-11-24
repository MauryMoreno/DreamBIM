// The preview modal: a big canvas that rotates, zooms and changes shape. The renderer is injected (no WebGL in tests).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openPreviewModal, type PreviewModalOptions } from '../src/materials/previewmodal';
import type { PreviewShape } from '../src/render/materialpreview';

const fake = () => {
  const p = { setShape: vi.fn(), setMaterial: vi.fn(), dispose: vi.fn(), resize: vi.fn(), rotateBy: vi.fn(), zoomBy: vi.fn(), resetView: vi.fn() };
  const make = vi.fn((canvas: HTMLCanvasElement, size: number) => p);
  return { p, make };
};

const MATERIAL = { color: '#ad8461', opacity: 1, texture: { image: 'data:c', width: 0.6, height: 1.2, normal: 'data:n' } };

const opts = (over: Partial<PreviewModalOptions> = {}): PreviewModalOptions => ({
  title: 'Madera de roble',
  material: MATERIAL,
  shape: 'cube',
  onShape: vi.fn(),
  make: fake().make,
  ...over,
});

const shapeBtn = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.mat-shape')].find((b) => b.textContent === label)!;
const pressed = () => [...document.querySelectorAll<HTMLButtonElement>('.mat-shape')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);
const esc = (target: EventTarget = window) => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', { value: 900, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 600, configurable: true });
});

afterEach(() => {
  document.body.replaceChildren();
});

describe('openPreviewModal', () => {
  it('opens a dialog with the material and shape requested', () => {
    const f = fake();
    openPreviewModal(opts({ make: f.make }));
    const [canvas, side] = f.make.mock.calls[0];
    expect((canvas as HTMLCanvasElement).tagName).toBe('CANVAS');
    expect(side).toBe(480); // min(720, 0.8 * 900, 0.8 * 600)
    expect(f.p.setShape).toHaveBeenLastCalledWith('cube');
    expect(f.p.setMaterial).toHaveBeenLastCalledWith(MATERIAL);
    expect(document.querySelector('[role=dialog]')!.getAttribute('aria-label')).toBe('Madera de roble');
    expect(document.querySelector('.mat-modal-hint')!.textContent).toBe('Drag to rotate · Scroll to zoom · Double-click to reset');
    expect(pressed()).toEqual(['Cube']);
  });

  it('cambiar la forma la aplica y avisa al panel', () => {
    const f = fake();
    const onShape = vi.fn();
    openPreviewModal(opts({ make: f.make, onShape }));
    shapeBtn('Plane').click();
    expect(f.p.setShape).toHaveBeenLastCalledWith('plane');
    expect(onShape).toHaveBeenCalledWith('plane');
    expect(pressed()).toEqual(['Plane']);
  });

  it('Esc, ✕ y el clic en el fondo cierran y liberan el contexto', () => {
    for (const closeWith of ['esc' as const, 'x' as const, 'scrim' as const]) {
      document.body.replaceChildren();
      const f = fake();
      openPreviewModal(opts({ make: f.make }));
      if (closeWith === 'esc') esc();
      else if (closeWith === 'x') document.querySelector<HTMLButtonElement>('.mat-modal-close')!.click();
      else document.querySelector('.modal-scrim')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(document.querySelector('.modal-scrim'), closeWith).toBeNull();
      expect(f.p.dispose, closeWith).toHaveBeenCalledTimes(1);
      esc(); // a second Esc must not release it again
      expect(f.p.dispose, closeWith).toHaveBeenCalledTimes(1);
    }
  });

  it('the returned object closes it too', () => {
    const f = fake();
    const h = openPreviewModal(opts({ make: f.make }));
    h.close();
    expect(document.querySelector('.modal-scrim')).toBeNull();
    expect(f.p.dispose).toHaveBeenCalledTimes(1);
  });

  it('Esc no llega a la app', () => {
    const appSpy = vi.fn();
    window.addEventListener('keydown', appSpy);
    openPreviewModal(opts());
    esc(document.body); // the app listens on window: capture + stopPropagation must shield it
    expect(appSpy).not.toHaveBeenCalled();
    expect(document.querySelector('.modal-scrim')).toBeNull();
    window.removeEventListener('keydown', appSpy);
  });

  it('sin WebGL (make devuelve null) no abre nada', () => {
    const h = openPreviewModal(opts({ make: () => null }));
    expect(document.querySelector('.modal-scrim')).toBeNull();
    h.close();
  });

  it('si crear el renderizador lanza, tampoco abre nada', () => {
    openPreviewModal(opts({ make: () => { throw new Error('no context'); } }));
    expect(document.querySelector('.modal-scrim')).toBeNull();
  });

  it('resizing the window resizes the canvas', () => {
    const f = fake();
    openPreviewModal(opts({ make: f.make }));
    Object.defineProperty(window, 'innerHeight', { value: 1000, configurable: true });
    window.dispatchEvent(new Event('resize'));
    expect(f.p.resize).toHaveBeenLastCalledWith(720); // min(720, 720, 800)
  });

  it('recuerda la forma marcada tras cada clic', () => {
    const seen: PreviewShape[] = [];
    openPreviewModal(opts({ onShape: (s) => seen.push(s) }));
    shapeBtn('Sphere').click();
    shapeBtn('Cube').click();
    expect(seen).toEqual(['sphere', 'cube']);
  });
});
