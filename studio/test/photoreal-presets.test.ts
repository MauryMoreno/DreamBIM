import { describe, expect, it } from 'vitest';
import { DEFAULT_PRESET, presetById, promptFor, RENDER_PRESETS } from '../src/photoreal/presets';

describe('render presets', () => {
  it('there are five, with unique ids, a name, a description and a detailed prompt', () => {
    expect(RENDER_PRESETS.map((p) => p.id)).toEqual(['day', 'golden', 'dusk', 'night', 'overcast']);
    for (const p of RENDER_PRESETS) {
      expect(p.name).not.toBe('');
      expect(p.description).not.toBe('');
      expect(p.prompt.length).toBeGreaterThan(400);
      // every prompt keeps the view: same camera and geometry
      expect(p.prompt).toContain('exact same camera');
    }
  });

  it('every prompt asks for exactly the same camera as the input, at the start and again at the end', () => {
    for (const p of RENDER_PRESETS) {
      expect(p.prompt.startsWith('IMAGE EDIT, EXACTLY THE SAME CAMERA AS THE INPUT IMAGE')).toBe(true);
      expect(p.prompt.toLowerCase()).not.toContain('fixed camera');
      for (const rule of ['Do NOT move, rotate, tilt, pan or zoom the camera', 'do not crop', 'pixel-aligned']) expect(p.prompt).toContain(rule);
      expect(p.prompt.trimEnd().endsWith('The camera is exactly the same as in the input image.')).toBe(true);
    }
  });

  it('the prompts only color and light the image: nothing new is asked for, and adding things is forbidden', () => {
    for (const p of RENDER_PRESETS) {
      expect(p.prompt).toContain('ONLY COLOR AND LIGHT');
      expect(p.prompt).toContain('Do not add anything that is not in the input image');
      expect(p.prompt).toContain('keep the colors of the input');
      for (const invented of ['lawn', 'shrub', 'bollard', 'spotlight', 'furniture', 'damp', 'rain', 'clouds', 'stars', 'landscaping'])
        expect(p.prompt.toLowerCase().replace(/do not add[^.]*\./gi, '')).not.toContain(invented);
    }
  });

  it('the night and dusk presets turn the lights on', () => {
    expect(presetById('night').prompt).toMatch(/lights? (are )?(on|switched on)/i);
    expect(presetById('dusk').prompt).toMatch(/lights? (are )?(on|switched on)/i);
  });

  it('an unknown id falls back to the default (day)', () => {
    expect(DEFAULT_PRESET).toBe('day');
    expect(presetById('nope').id).toBe('day');
  });

  it('the additional instructions go after the preset prompt', () => {
    expect(promptFor('night', '')).toBe(presetById('night').prompt);
    expect(promptFor('night', '  brick facade ')).toBe(`${presetById('night').prompt}\n\nAdditional instructions: brick facade`);
  });
});
