import { describe, expect, it } from 'vitest';
import { cameraMoved, type CameraLike } from '../src/photoreal/camera';

const cam = (over: Partial<CameraLike> = {}): CameraLike => ({
  position: [20, -20, 15],
  target: [0, 0, 0],
  fov: 45,
  projection: 'perspective',
  ...over,
});

describe('cameraMoved', () => {
  it('the leftover damping drift of the orbit controls (invisible) does not count', () => {
    expect(cameraMoved(cam(), cam({ position: [20 + 1e-9, -20, 15 - 1e-7], target: [1e-8, 0, 0] }))).toBe(false);
  });

  it('a visible orbit, pan or zoom counts', () => {
    expect(cameraMoved(cam(), cam({ position: [20.5, -20, 15] }))).toBe(true);
    expect(cameraMoved(cam(), cam({ target: [0.4, 0, 0] }))).toBe(true);
    expect(cameraMoved(cam(), cam({ position: [18, -18, 13.5] }))).toBe(true);
  });

  it('changing the field of view or the projection counts', () => {
    expect(cameraMoved(cam(), cam({ fov: 50 }))).toBe(true);
    expect(cameraMoved(cam(), cam({ projection: 'orthographic' }))).toBe(true);
  });
});
