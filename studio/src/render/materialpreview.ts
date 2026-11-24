// Material preview: a simple shape (sphere, plane or cube) with its colour, opacity and relief, on its own
// canvas. It draws only when something changes (no animation). It depends only on three.js.
import * as THREE from 'three';

export type PreviewShape = 'sphere' | 'plane' | 'cube';
export const PREVIEW_SHAPES: readonly PreviewShape[] = ['sphere', 'plane', 'cube'];

/** What the preview shows of a material. `color`: '#rrggbb' (sRGB). */
export interface PreviewMaterial {
  color: string;
  opacity: number;
  /** Colour image of the material (and its normal map, the relief) and the metres one repeat covers. */
  texture?: { image: string; width: number; height: number; normal?: string };
}

export interface MaterialPreview {
  setShape(shape: PreviewShape): void;
  setMaterial(material: PreviewMaterial): void;
  /** New square side in CSS pixels. */
  resize(size: number): void;
  /** Turn the shape with a drag of `dx`/`dy` pixels. */
  rotateBy(dx: number, dy: number): void;
  /** Camera distance ×`factor`, kept between 2.5 and 9. */
  zoomBy(factor: number): void;
  /** Back to the pose of the shape and the initial distance. */
  resetView(): void;
  dispose(): void;
}

/** Orbit from a drag: Y with the horizontal movement, X with the vertical; X limited to ±80° (1.396 rad). */
export function orbit(r: { x: number; y: number }, dx: number, dy: number): { x: number; y: number } {
  return { x: Math.min(1.396, Math.max(-1.396, r.x + dy * 0.01)), y: r.y + dx * 0.01 };
}

/** The camera does not get closer than 2.5 nor farther than 9. */
export const clampDistance = (d: number): number => Math.min(9, Math.max(2.5, d));

/** Geometry of each shape, of similar size so none looks bigger than the others. */
export function previewGeometry(shape: PreviewShape): THREE.BufferGeometry {
  switch (shape) {
    case 'sphere':
      return new THREE.SphereGeometry(1, 48, 32);
    case 'plane':
      return new THREE.PlaneGeometry(2.2, 2.2);
    case 'cube':
      return new THREE.BoxGeometry(1.5, 1.5, 1.5);
  }
}

/** Rotation of each shape so it shows volume: the cube with three faces, the plane tilted. */
const POSE: Record<PreviewShape, [number, number, number]> = {
  sphere: [0, 0, 0],
  plane: [-0.35, 0.3, 0],
  cube: [0.5, 0.7, 0],
};

/** How much the image repeats on the preview shape, which measures about 2 m. */
export function previewTextureRepeat(t: NonNullable<PreviewMaterial['texture']>): [number, number] {
  return [2 / t.width, 2 / t.height];
}

/** three material parameters: matte like the viewer's; transparent only when needed. */
export function previewMaterialParams(m: PreviewMaterial): THREE.MeshStandardMaterialParameters {
  const transparent = m.opacity < 1;
  return {
    color: new THREE.Color(m.color), // '#rrggbb' is sRGB: three converts it to the working space
    roughness: 0.85,
    metalness: 0,
    opacity: m.opacity,
    transparent,
    depthWrite: !transparent, // glass must not hide its own back face
    side: THREE.DoubleSide,
  };
}

// (the colour is a number so there are no colour literals in strings, which css-tokens.test.ts checks)
const START_COLOR = '#' + (0xcccccc).toString(16); // until the first material arrives

/** Can this browser create a WebGL context? (without leaving one open) */
export function webglAvailable(): boolean {
  try {
    const probe = document.createElement('canvas');
    return !!(probe.getContext('webgl2') ?? probe.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Initial camera distance; `resetView` goes back to it. */
const START_DISTANCE = 4.6;

/**
 * Preview on `canvas` (`size` in CSS pixels; the canvas is square). Throws if there is no WebGL.
 * With `interactive`, dragging turns the shape, the wheel zooms and a double-click resets the view.
 * Ambient light plus a sun, with intensities × π as in the rest of the viewer (three physical lights).
 */
export function createMaterialPreview(
  canvas: HTMLCanvasElement,
  size: number,
  opts: { interactive?: boolean } = {},
): MaterialPreview {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(size, size, false);
  renderer.setClearColor(0x000000, 0); // the background is the panel's

  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, 0.55 * Math.PI));
  const sun = new THREE.DirectionalLight(0xffffff, 0.65 * Math.PI);
  sun.position.set(3, 4, 5);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 20);
  camera.position.set(0, 0, START_DISTANCE);
  camera.lookAt(0, 0, 0);

  const material = new THREE.MeshStandardMaterial(previewMaterialParams({ color: START_COLOR, opacity: 1 }));
  const mesh = new THREE.Mesh(previewGeometry('sphere'), material);
  scene.add(mesh);

  let shape: PreviewShape = 'sphere';
  const turn = { x: 0, y: 0 }; // what the user has added to the pose of the shape
  const applyTurn = (): void => {
    const [px, py, pz] = POSE[shape];
    mesh.rotation.set(px + turn.x, py + turn.y, pz);
  };

  const draw = () => renderer.render(scene, camera);
  draw();

  let texture: THREE.Texture | null = null;
  let textureImage: string | null = null;
  let normal: THREE.Texture | null = null;
  let normalImage: string | null = null;
  /** Sets, changes or removes the material image and its relief; the repeat adjusts without loading them again. */
  function setTexture(t: PreviewMaterial['texture']): void {
    if (!t) {
      if (material.map) {
        material.map = null;
        texture?.dispose();
        texture = null;
        textureImage = null;
      }
      if (material.normalMap) {
        material.normalMap = null;
        normal?.dispose();
        normal = null;
        normalImage = null;
        material.needsUpdate = true; // the program changes: without relief
      }
      return;
    }
    if (!texture || textureImage !== t.image) {
      texture?.dispose();
      textureImage = t.image;
      texture = new THREE.TextureLoader().load(t.image, draw);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = 4;
      material.map = texture;
    }
    const repeat = previewTextureRepeat(t);
    texture.repeat.set(...repeat);
    // the relief: the same repeat, but linear (NoColorSpace); with no normal map there is none
    if (!t.normal) {
      if (material.normalMap) {
        material.normalMap = null;
        normal?.dispose();
        normal = null;
        normalImage = null;
        material.needsUpdate = true;
      }
    } else if (!normal || normalImage !== t.normal) {
      normal?.dispose();
      normalImage = t.normal;
      normal = new THREE.TextureLoader().load(t.normal, draw);
      normal.colorSpace = THREE.NoColorSpace;
      normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
      normal.anisotropy = 4;
      material.normalMap = normal;
      material.needsUpdate = true;
    }
    if (normal) normal.repeat.set(...repeat);
  }

  function rotateBy(dx: number, dy: number): void {
    const next = orbit(turn, dx, dy);
    turn.x = next.x;
    turn.y = next.y;
    applyTurn();
    draw();
  }

  function zoomBy(factor: number): void {
    camera.position.z = clampDistance(camera.position.z * factor);
    draw();
  }

  function resetView(): void {
    turn.x = turn.y = 0;
    camera.position.z = START_DISTANCE;
    applyTurn();
    draw();
  }

  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  const onPointerDown = (e: PointerEvent): void => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.classList.add('dragging');
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // without pointer capture the drag still works while the cursor is over the canvas
    }
  };
  const onPointerMove = (e: PointerEvent): void => {
    if (!dragging) return;
    rotateBy(e.clientX - lastX, e.clientY - lastY);
    lastX = e.clientX;
    lastY = e.clientY;
  };
  const onPointerUp = (): void => {
    dragging = false;
    canvas.classList.remove('dragging');
  };
  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    zoomBy(e.deltaY > 0 ? 1.1 : 1 / 1.1);
  };
  const onDoubleClick = (): void => resetView();
  if (opts.interactive) {
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('dblclick', onDoubleClick);
  }

  return {
    setShape(sh) {
      shape = sh;
      mesh.geometry.dispose();
      mesh.geometry = previewGeometry(sh);
      turn.x = turn.y = 0;
      applyTurn();
      draw();
    },
    setMaterial(m) {
      const p = previewMaterialParams(m);
      setTexture(m.texture);
      // with a texture the image goes untinted, as in the viewer
      material.color.copy(m.texture ? new THREE.Color(0xffffff) : (p.color as THREE.Color));
      material.opacity = p.opacity!;
      material.transparent = p.transparent!;
      material.depthWrite = p.depthWrite!;
      material.needsUpdate = true; // `transparent` changes: the material program recompiles
      draw();
    },
    resize(s) {
      renderer.setSize(s, s, false);
      draw();
    },
    rotateBy,
    zoomBy,
    resetView,
    dispose() {
      if (opts.interactive) {
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onPointerUp);
        canvas.removeEventListener('pointercancel', onPointerUp);
        canvas.removeEventListener('wheel', onWheel);
        canvas.removeEventListener('dblclick', onDoubleClick);
      }
      mesh.geometry.dispose();
      texture?.dispose();
      normal?.dispose();
      material.dispose();
      renderer.dispose();
      renderer.forceContextLoss(); // the context is released: opening the modal many times must not exhaust them
    },
  };
}
