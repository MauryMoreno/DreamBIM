// When the render goes back to the 3D view: only a camera move the user can see counts. The orbit controls keep
// nudging the camera by microscopic amounts for many seconds after a drag (damping never reaches exactly zero), so
// comparing the numbers exactly would close the render the moment it starts.

export interface CameraLike {
  position: readonly [number, number, number];
  target: readonly [number, number, number];
  fov: number;
  projection: string;
}

/** Fraction of the camera-to-target distance that counts as a visible move (0.1 %). */
const TOLERANCE = 1e-3;

const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export function cameraMoved(from: CameraLike, to: CameraLike): boolean {
  if (from.projection !== to.projection || Math.abs(from.fov - to.fov) > 0.01) return true;
  const eps = Math.max(dist(from.position, from.target), 1e-6) * TOLERANCE;
  return dist(from.position, to.position) > eps || dist(from.target, to.target) > eps;
}
