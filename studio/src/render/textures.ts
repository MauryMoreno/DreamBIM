// Textures of the glTF materials: they arrive as a URL or data URI in gltf::material and load
// asynchronously; the viewer registers in onTextureLoad to redraw when they finish. A progressive
// load asks whether a material's images arrived (texturesSettled) or waits for them (texturesLoaded).
import * as THREE from 'three';

let onTextureLoad: () => void = () => {};
export function setTextureListener(fn: () => void) { onTextureLoad = fn; }

const textureCache = new Map<string, THREE.Texture>();
/** Settles when the image of each texture arrives (or fails): what a deferred load waits for. */
const textureLoads = new Map<string, Promise<void>>();
/** Textures whose image already arrived (or failed: nothing else is coming). */
const textureSettled = new Set<string>();
/** URIs of the textures of each textured material. */
const materialUris = new WeakMap<THREE.Material, string[]>();
const textureIds = new Map<string, number>();
export const textureId = (uri: string | undefined) => {
  if (!uri) return 0;
  let id = textureIds.get(uri);
  if (!id) textureIds.set(uri, id = textureIds.size + 1);
  return id;
};

export function loadTexture(uri: string, srgb: boolean, repeat: [number, number]): THREE.Texture {
  let base = textureCache.get(uri);
  if (!base) {
    let settle = () => {};
    textureLoads.set(uri, new Promise<void>((r) => { settle = r; }));
    const done = () => { textureSettled.add(uri); settle(); };
    base = new THREE.TextureLoader().load(uri, () => { done(); onTextureLoad(); }, undefined,
      () => { done(); console.warn('[ifcx] could not load texture', uri.slice(0, 80)); });
    textureCache.set(uri, base);
  }
  const t = base.clone(); // shares the image; each material can have its own scale
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.repeat.set(repeat[0], repeat[1]);
  return t;
}

export const texUri = (t: unknown): string | undefined =>
  typeof t === 'string' ? t : typeof (t as any)?.texture === 'string' ? (t as any).texture : undefined;

/** Records which textures `m` uses (its map and normal map URIs), for texturesSettled/texturesLoaded. */
export function registerTextures(m: THREE.Material, uris: (string | undefined)[]): void {
  materialUris.set(m, uris.filter((u): u is string => !!u));
}

/** Have the images of every texture of `m` arrived (or failed)? true for a material without textures. */
export function texturesSettled(m: THREE.Material): boolean {
  return (materialUris.get(m) ?? []).every((u) => textureSettled.has(u));
}

/** Settles when every texture image of `m` has arrived or failed (never rejects). */
export function texturesLoaded(m: THREE.Material): Promise<void> {
  return Promise.all((materialUris.get(m) ?? []).map((u) => textureLoads.get(u))).then(() => {});
}

/** Textures of a material (its map and normal map), to upload them to the GPU ahead of time. */
export function texturesOf(m: THREE.Material): THREE.Texture[] {
  const s = m as THREE.MeshStandardMaterial;
  return [s.map, s.normalMap].filter((t): t is THREE.Texture => !!t);
}
