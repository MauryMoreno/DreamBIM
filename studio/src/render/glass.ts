// Glass that reflects. A transparent three material multiplies its whole colour, reflections included,
// by its opacity: a 0.2-opaque pane showed a fifth of the sky it reflects, so glass facades looked dull.
// Here the colour is premultiplied in the shader instead: the diffuse part is scaled by the opacity, the
// reflection (which already carries three's Fresnel term) is added whole, and blending is ONE /
// ONE_MINUS_SRC_ALPHA. At grazing angles the pane also lets less of the background through, as real glass
// does. No transmission pass: it costs what any transparent material costs.
import * as THREE from 'three';

/** Glossy, non-metallic, see-through: a pane of glass (not a translucent space or an x-ray ghost). */
export function isGlassLike(p: { transparent: boolean; opacity: number; metalness: number; roughness: number }): boolean {
  return p.transparent && p.opacity < 1 && p.metalness <= 0.05 && p.roughness <= 0.2;
}

const LIGHT_SUM = 'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;';

/** Rewrites the standard fragment shader for premultiplied glass. Throws if three changed the line. */
export function patchGlassShader(fragmentShader: string): string {
  if (!fragmentShader.includes(LIGHT_SUM)) throw new Error('glass: three changed the lighting sum line');
  return fragmentShader.replace(LIGHT_SUM, `
    // Schlick factor of the view angle: 0 facing the pane, 1 at grazing
    float glassF = pow( 1.0 - saturate( dot( normal, geometryViewDir ) ), 5.0 );
    float glassAlpha = diffuseColor.a + ( 1.0 - diffuseColor.a ) * glassF * 0.9;
    vec3 outgoingLight = totalDiffuse * diffuseColor.a + totalSpecular + totalEmissiveRadiance;
    diffuseColor.a = glassAlpha;`);
}

/**
 * Turns a transparent standard material into reflecting glass. Keeps any shader patch it already has
 * (the anti-repetition of notile.ts) and runs after it.
 */
export function makeGlass(m: THREE.MeshStandardMaterial): void {
  const prev = m.onBeforeCompile;
  const prevKey = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    prev.call(m, shader, renderer);
    shader.fragmentShader = patchGlassShader(shader.fragmentShader);
  };
  m.customProgramCacheKey = () => `${prevKey}+ifcx-glass`;
  m.premultipliedAlpha = false; // the shader premultiplies itself, before tone mapping
  m.blending = THREE.CustomBlending;
  m.blendEquation = THREE.AddEquation;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.OneFactor;
  m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  m.userData.glass = true; // a clone (thumbnails) loses onBeforeCompile and has to call makeGlass again
}
