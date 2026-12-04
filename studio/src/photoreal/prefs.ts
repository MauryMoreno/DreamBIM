// The Render panel's key and settings. They live in this browser (localStorage); if the storage is not
// available (private window, blocked data), everything works during the session and nothing is saved.
import { DEFAULT_MODEL } from './byteplus';
import { DEFAULT_PRESET, presetById } from './presets';

export interface RenderPrefs {
  apiKey: string;
  model: string;
  /** The user's additional instructions, added after the preset's prompt. */
  prompt: string;
  /** Id of the default render type (presets.ts). */
  preset: string;
}

export const RENDER_PREFS_KEY = 'ifcx.render.byteplus.v1';

function ambientStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const text = (v: unknown, fallback: string): string => (typeof v === 'string' ? v : fallback);

export function loadRenderPrefs(storage: Storage | null = ambientStorage()): RenderPrefs {
  const out: RenderPrefs = { apiKey: '', model: DEFAULT_MODEL, prompt: '', preset: DEFAULT_PRESET };
  try {
    const raw = storage?.getItem(RENDER_PREFS_KEY);
    const p = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    if (!p || typeof p !== 'object') return out;
    return {
      apiKey: text(p.apiKey, ''),
      model: text(p.model, DEFAULT_MODEL) || DEFAULT_MODEL,
      prompt: text(p.prompt, ''),
      preset: presetById(text(p.preset, DEFAULT_PRESET)).id,
    };
  } catch {
    return out;
  }
}

export function saveRenderPrefs(p: RenderPrefs, storage: Storage | null = ambientStorage()): void {
  try {
    storage?.setItem(RENDER_PREFS_KEY, JSON.stringify(p));
  } catch {
    // no storage: the values last for the session
  }
}

export function clearRenderKey(storage: Storage | null = ambientStorage()): void {
  saveRenderPrefs({ ...loadRenderPrefs(storage), apiKey: '' }, storage);
}
