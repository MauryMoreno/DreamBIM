// When ambient occlusion is drawn and at which quality, plus the remembered toggle. No WebGL, so it can be
// tested in node; ao.ts applies it and ao-pipeline.ts (loaded on demand) draws it.
import type { VisualStyle } from '../styles';

/** N8AO quality presets this view uses. */
export type AoQualityName = 'Performance' | 'High' | 'Ultra';
/** What the frame is: the camera moving, the camera still, or a screenshot. */
export type AoFrame = 'moving' | 'still' | 'capture';

export interface AoQuality {
  mode: AoQualityName;
  /** N8AO's own half-resolution AO (on top of the canvas resolution). */
  halfRes: boolean;
  /** Overrides the preset's AO samples (only the last escalation step). */
  aoSamples?: number;
}

export interface AoConditions {
  toggle: boolean;
  style: VisualStyle;
  /** The active view tab is a 3D view (not a plan or an elevation). */
  view3d: boolean;
  /** The N8AO chunk has loaded and the pipeline exists. */
  loaded: boolean;
  /** Loading or drawing failed: AO is off for the session. */
  failed: boolean;
}

/** Does AO make sense in this view at all (the toggle aside)? Only Textures and Shaded, only in 3D. */
export function aoApplies(c: Pick<AoConditions, 'style' | 'view3d'> & { toggle?: boolean }): boolean {
  return c.view3d && (c.style === 'textures' || c.style === 'shaded');
}

/** Is AO drawn this frame? */
export function aoActive(c: AoConditions): boolean {
  return c.toggle && c.loaded && !c.failed && aoApplies(c);
}

/**
 * Quality of a frame. Moving and still share the High preset: a preset change recompiles N8AO's shaders,
 * a hitch each time the camera starts or stops; while moving the canvas is already at motionPixelRatio,
 * which makes the AO about four times cheaper by itself. `escalation` (1, then 2) lightens only the
 * moving frames if the performance target is missed.
 */
export function aoQualityFor(frame: AoFrame, escalation: 0 | 1 | 2): AoQuality {
  if (frame === 'capture') return { mode: 'Ultra', halfRes: false };
  if (frame === 'still' || escalation === 0) return { mode: 'High', halfRes: false };
  if (escalation === 1) return { mode: 'High', halfRes: true };
  return { mode: 'High', halfRes: true, aoSamples: 8 };
}

/** Look of the AO at building scale, in metres. */
export const AO_LOOK = { aoRadius: 1.0, distanceFalloff: 1.0, intensity: 3 } as const;

export const AO_PREF_KEY = 'ifcx.view.ao.v1';

function ambientStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The remembered toggle: on unless it was turned off (and on when there is no storage). */
export function loadAoPref(storage: Storage | null = ambientStorage()): boolean {
  try {
    return storage?.getItem(AO_PREF_KEY) !== '0';
  } catch {
    return true;
  }
}

/** Remembers the toggle; without storage it only lasts the session. */
export function saveAoPref(on: boolean, storage: Storage | null = ambientStorage()): void {
  try {
    storage?.setItem(AO_PREF_KEY, on ? '1' : '0');
  } catch {
    // storage full or blocked: the toggle still works for this session
  }
}
