import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

/**
 * Outdoor daylight shared by the view and the thumbnails: one sun, one sky, one tone mapping, so a
 * material reads the same everywhere. Z up, Y north.
 */
export const DAYLIGHT = {
  /** A high sun from the south-east, about 50 degrees above the horizon. */
  sunDir: new THREE.Vector3(0.55, -0.6, 0.95).normalize(),
  /** Slightly warm, like direct sunlight; the sky (environment) brings the cool fill. */
  sunColor: 0xfff4e6,
  sunIntensity: 2.6,
  /** Sky fill from above and bounce from the ground; low, the environment does most of it. */
  hemiSky: 0xdde8f4,
  hemiGround: 0x7a705f,
  hemiIntensity: 0.35,
  environmentIntensity: 0.9,
  /** Khronos PBR Neutral: keeps the hue and saturation of base colours (ACES shifts and bleaches them). */
  toneMapping: THREE.NeutralToneMapping,
  exposure: 1,
} as const;

/**
 * Prefiltered environment of a clear sky over a neutral ground, with the sun where DAYLIGHT puts it:
 * glass and metal reflect a sky and a horizon instead of a grey studio. Generated once (no images).
 */
export function daylightEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const sky = new Sky();
  sky.scale.setScalar(100);
  const u = sky.material.uniforms;
  u.turbidity.value = 4;
  u.rayleigh.value = 1.2;
  u.mieCoefficient.value = 0.004;
  u.mieDirectionalG.value = 0.75;
  u.up.value.set(0, 0, 1);
  u.sunPosition.value.copy(DAYLIGHT.sunDir);
  scene.add(sky);
  // ground below the horizon: a mid grey-brown, like paving and soil seen from afar
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(60, 48),
    new THREE.MeshBasicMaterial({ color: 0x5a554c }),
  );
  ground.position.z = -1;
  scene.add(ground);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(scene, 0.02).texture;
  pmrem.dispose();
  sky.geometry.dispose();
  sky.material.dispose();
  ground.geometry.dispose();
  (ground.material as THREE.Material).dispose();
  return texture;
}
