import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openRenderPanel } from '../src/photoreal/panel';
import { loadRenderPrefs, saveRenderPrefs } from '../src/photoreal/prefs';
import { RENDER_PRESETS } from '../src/photoreal/presets';

const IMAGE = 'data:image/png;base64,CAPTURE';

function open() {
  const onRender = vi.fn();
  const root = openRenderPanel({ image: IMAGE, onRender });
  const q = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
  return { onRender, root, q };
}

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
});

describe('Render settings panel', () => {
  it('shows the capture and preloads the saved settings', () => {
    saveRenderPrefs({ apiKey: 'saved', model: 'm1', prompt: 'p1', preset: 'day' });
    const { q } = open();
    expect(q<HTMLImageElement>('.render-capture').src).toBe(IMAGE);
    expect(q<HTMLInputElement>('input[name="apiKey"]').value).toBe('saved');
    expect(q<HTMLInputElement>('input[name="apiKey"]').type).toBe('password');
    expect(q<HTMLInputElement>('input[name="model"]').value).toBe('m1');
    expect(q<HTMLTextAreaElement>('textarea[name="prompt"]').value).toBe('p1');
  });

  it('Render saves the settings, closes the panel and starts the render', () => {
    const { q, onRender } = open();
    q<HTMLInputElement>('input[name="apiKey"]').value = ' k ';
    q<HTMLTextAreaElement>('textarea[name="prompt"]').value = 'dusk';
    q<HTMLButtonElement>('.render-generate').click();
    expect(onRender).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.render-panel')).toBeNull();
    expect(loadRenderPrefs()).toMatchObject({ apiKey: 'k', prompt: 'dusk' });
  });

  it('without a key it asks for one and does not render', () => {
    const { q, onRender } = open();
    q<HTMLButtonElement>('.render-generate').click();
    expect(onRender).not.toHaveBeenCalled();
    expect(q('.render-status').textContent).toBe('Enter your BytePlus API key');
  });

  it('Forget key empties the field and the saved key', () => {
    saveRenderPrefs({ apiKey: 'saved', model: 'm1', prompt: '', preset: 'day' });
    const { q } = open();
    q<HTMLButtonElement>('.render-forget').click();
    expect(q<HTMLInputElement>('input[name="apiKey"]').value).toBe('');
    expect(loadRenderPrefs().apiKey).toBe('');
  });

  it('Esc closes it without rendering, and opening twice reuses the open one', () => {
    const { root, onRender } = open();
    expect(openRenderPanel({ image: IMAGE, onRender: vi.fn() })).toBe(root);
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.render-panel')).toBeNull();
    expect(onRender).not.toHaveBeenCalled();
  });

  it('tells the user where the key lives', () => {
    const { root } = open();
    expect(root.textContent).toContain('Your key is stored in this browser and used only for BytePlus requests.');
  });

  it('lists the five render types with their prompts, the default one checked', () => {
    saveRenderPrefs({ apiKey: 'k', model: 'm', prompt: '', preset: 'night' });
    const { root } = open();
    const radios = [...root.querySelectorAll<HTMLInputElement>('input[name="preset"]')];
    expect(radios.map((r) => r.value)).toEqual(RENDER_PRESETS.map((p) => p.id));
    expect(radios.find((r) => r.checked)?.value).toBe('night');
    for (const p of RENDER_PRESETS) {
      expect(root.textContent).toContain(p.name);
      expect(root.textContent).toContain(p.prompt);
    }
  });

  it('choosing another type and Render makes it the default', () => {
    const { root, q, onRender } = open();
    q<HTMLInputElement>('input[name="apiKey"]').value = 'k';
    const dusk = root.querySelector<HTMLInputElement>('input[name="preset"][value="dusk"]')!;
    dusk.click();
    q<HTMLButtonElement>('.render-generate').click();
    expect(onRender).toHaveBeenCalledTimes(1);
    expect(loadRenderPrefs().preset).toBe('dusk');
  });
});
