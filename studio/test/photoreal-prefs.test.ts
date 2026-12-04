import { describe, expect, it } from 'vitest';
import { DEFAULT_MODEL } from '../src/photoreal/byteplus';
import { clearRenderKey, loadRenderPrefs, RENDER_PREFS_KEY, saveRenderPrefs } from '../src/photoreal/prefs';

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

const hostile = (): Storage =>
  ({
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  }) as unknown as Storage;

const DEFAULTS = { apiKey: '', model: DEFAULT_MODEL, prompt: '', preset: 'day' };

describe('render prefs', () => {
  it('without storage it gives the defaults', () => {
    expect(loadRenderPrefs(null)).toEqual(DEFAULTS);
  });

  it('what is saved is read back', () => {
    const s = memoryStorage();
    saveRenderPrefs({ apiKey: 'k', model: 'm', prompt: 'p', preset: 'night' }, s);
    expect(loadRenderPrefs(s)).toEqual({ apiKey: 'k', model: 'm', prompt: 'p', preset: 'night' });
  });

  it('corrupt JSON or a blocked storage gives the defaults, and saving does not throw', () => {
    const s = memoryStorage();
    s.setItem(RENDER_PREFS_KEY, '{nope');
    expect(loadRenderPrefs(s)).toEqual(DEFAULTS);
    expect(loadRenderPrefs(hostile())).toEqual(DEFAULTS);
    expect(() => saveRenderPrefs(DEFAULTS, hostile())).not.toThrow();
  });

  it('forgetting the key keeps model and prompt', () => {
    const s = memoryStorage();
    saveRenderPrefs({ apiKey: 'k', model: 'm', prompt: 'p', preset: 'dusk' }, s);
    clearRenderKey(s);
    expect(loadRenderPrefs(s)).toEqual({ apiKey: '', model: 'm', prompt: 'p', preset: 'dusk' });
  });

  it('an unknown or missing preset falls back to day (prefs saved before presets existed)', () => {
    const s = memoryStorage();
    s.setItem(RENDER_PREFS_KEY, JSON.stringify({ apiKey: 'k', model: 'm', prompt: '' }));
    expect(loadRenderPrefs(s).preset).toBe('day');
    s.setItem(RENDER_PREFS_KEY, JSON.stringify({ apiKey: 'k', model: 'm', prompt: '', preset: 'nope' }));
    expect(loadRenderPrefs(s).preset).toBe('day');
  });
});
