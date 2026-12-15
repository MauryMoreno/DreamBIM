import { describe, expect, it } from 'vitest';
import { AO_PREF_KEY, aoActive, aoApplies, aoQualityFor, loadAoPref, saveAoPref } from '../src/render/viewer/ao-policy';

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => { m.delete(k); },
    setItem: (k, v) => { m.set(k, String(v)); },
  };
}

describe('aoActive', () => {
  const base = { toggle: true, style: 'textures', view3d: true, loaded: true, failed: false } as const;

  it('is on in Textures and Shaded 3D views', () => {
    expect(aoActive(base)).toBe(true);
    expect(aoActive({ ...base, style: 'shaded' })).toBe(true);
  });

  it('is off in the other styles, in plans and elevations, before load and after a failure', () => {
    for (const style of ['wireframe', 'hidden', 'consistent'] as const) expect(aoActive({ ...base, style })).toBe(false);
    expect(aoActive({ ...base, view3d: false })).toBe(false);
    expect(aoActive({ ...base, loaded: false })).toBe(false);
    expect(aoActive({ ...base, failed: true })).toBe(false);
    expect(aoActive({ ...base, toggle: false })).toBe(false);
  });
});

describe('aoApplies', () => {
  it('depends on the style and the view, not on the toggle', () => {
    expect(aoApplies({ toggle: false, style: 'shaded', view3d: true })).toBe(true);
    expect(aoApplies({ toggle: true, style: 'consistent', view3d: true })).toBe(false);
    expect(aoApplies({ toggle: true, style: 'textures', view3d: false })).toBe(false);
  });
});

describe('aoQualityFor', () => {
  it('High at the motion canvas while moving (no shader recompile when the camera starts or stops), Ultra for captures', () => {
    expect(aoQualityFor('moving', 0)).toEqual({ mode: 'High', halfRes: false });
    expect(aoQualityFor('still', 0)).toEqual({ mode: 'High', halfRes: false });
    expect(aoQualityFor('capture', 0)).toEqual({ mode: 'Ultra', halfRes: false });
  });

  it('escalation only lightens the moving frames', () => {
    expect(aoQualityFor('moving', 1)).toEqual({ mode: 'High', halfRes: true });
    expect(aoQualityFor('moving', 2)).toEqual({ mode: 'High', halfRes: true, aoSamples: 8 });
    expect(aoQualityFor('still', 2)).toEqual({ mode: 'High', halfRes: false });
    expect(aoQualityFor('capture', 2)).toEqual({ mode: 'Ultra', halfRes: false });
  });
});

describe('AO preference', () => {
  it('is on by default and when storage is missing', () => {
    expect(loadAoPref(null)).toBe(true);
    expect(loadAoPref(memoryStorage())).toBe(true);
  });

  it('remembers off and on', () => {
    const s = memoryStorage();
    saveAoPref(false, s);
    expect(s.getItem(AO_PREF_KEY)).toBe('0');
    expect(AO_PREF_KEY).toBe('ifcx.view.ao.v1');
    expect(loadAoPref(s)).toBe(false);
    saveAoPref(true, s);
    expect(loadAoPref(s)).toBe(true);
  });

  it('saving without storage does not throw', () => {
    expect(() => saveAoPref(false, null)).not.toThrow();
  });
});
