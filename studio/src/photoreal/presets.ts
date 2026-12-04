// The render types the user picks from (Render Settings). Each one is a full Seedream prompt that only colors and
// lights the captured view: the same opening that locks the camera and forbids adding anything, then the light and
// sky of that type. The prompts are in English because Seedream follows English prompts most reliably.

export interface RenderPreset {
  id: string;
  name: string;
  /** One line for the settings list. */
  description: string;
  prompt: string;
}

/**
 * Shared opening: the capture is a 3D model screenshot that must become a photo without changing what it shows, so
 * the render can be laid over the 3D view. The same-camera rule comes first and is repeated at the end (CAMERA_LOCK_END);
 * the list of things not to add keeps Seedream from inventing scenery, people or fixtures.
 */
const KEEP_VIEW =
  'IMAGE EDIT, EXACTLY THE SAME CAMERA AS THE INPUT IMAGE, ONLY COLOR AND LIGHT. Recolor and relight the input image, ' +
  'do not create a new picture: the output must be pixel-aligned with the input so it can be laid exactly on top of it. ' +
  'The camera is exactly the camera of the input image. ' +
  'Do NOT move, rotate, tilt, pan or zoom the camera; keep the exact same camera position, viewing angle, focal length, ' +
  'field of view, horizon line, vanishing points and framing as the input image; do not crop, extend, reframe or ' +
  'change the aspect ratio. Every edge, corner, wall, roof line and opening stays at the same position in the image. ' +
  'Keep the building geometry, proportions, number of floors, wall and roof shapes, openings, doors and windows exactly ' +
  'as they are. ' +
  'Do not add anything that is not in the input image: no people, no cars, no trees, no plants, no lawn, no shrubs, ' +
  'no landscaping, no furniture, no lamps or light fixtures, no bollards, no spotlights, no signs, no clouds, no stars, ' +
  'no rain, no damp surfaces, no extra buildings, no new windows, no new details or decorations. ' +
  'Every object, surface and empty area of the input stays as it is, only more realistic. ' +
  'Materials: keep the colors of the input for every surface (the same hue on the same element), and only make each ' +
  'surface look like a real material of that color, with subtle realistic texture, correct glossiness and reflections. ' +
  'Glass stays glass with realistic reflections. The ground and the background keep the same layout as the input. ';

const PHOTO_FINISH =
  ' Photorealistic, sharp focus, natural color grading, high dynamic range, no text, no watermark, no lens distortion, ' +
  'no cartoon or CGI look.';

/** Closing reminder: models weigh the end of a prompt too. */
const CAMERA_LOCK_END =
  ' Final check: same viewpoint, same framing, same composition and the same elements as the input image, nothing ' +
  'added, nothing removed, nothing shifted, nothing cropped, nothing zoomed. The camera is exactly the same as in the input image.';

const preset = (id: string, name: string, description: string, light: string): RenderPreset => ({
  id,
  name,
  description,
  prompt: KEEP_VIEW + light + PHOTO_FINISH + CAMERA_LOCK_END,
});

export const RENDER_PRESETS: readonly RenderPreset[] = [
  preset(
    'day',
    'Day — Clear Sky',
    'Bright sun, blue sky, crisp shadows.',
    'Lighting: clear sunny day, late morning. Strong direct sunlight from one side casts crisp, well-defined shadows ' +
      'that follow the existing geometry and reveal the depth of the facade; soft bounce light fills the shaded sides; ' +
      'gentle ambient occlusion where surfaces meet. The background behind the building becomes a clean, cloudless ' +
      'blue sky, darker at the top and lighter near the horizon. Glass reflects the blue sky.',
  ),
  preset(
    'golden',
    'Golden Hour — Sunset',
    'Low warm sun, long shadows, orange sky.',
    'Lighting: golden hour just before sunset. The sun is low on the horizon and bathes the facades that face it in ' +
      'warm amber and orange light, with long soft shadows cast by the existing geometry and a warm rim light on edges ' +
      'and corners; the sides away from the sun are in cool, soft shade. The background behind the building becomes a ' +
      'smooth sunset sky, warm orange near the horizon fading to soft pink and pale blue above. Glass reflects the warm sky.',
  ),
  preset(
    'dusk',
    'Blue Hour — Lights On',
    'Twilight blue sky, warm light from the windows.',
    'Lighting: blue hour shortly after sunset, the interior lights are on. The background behind the building becomes a ' +
      'smooth deep cobalt-blue twilight sky with a faint warm glow at the horizon. The existing windows and glazed ' +
      'openings glow from inside with warm white light (about 3000 K), as if every room were lit, without showing any ' +
      'new objects inside. That warm light spills softly onto the window frames, sills and the nearby facade and ground. ' +
      'The rest of the building is in soft, cool twilight light. Strong, balanced contrast between the cool sky and the ' +
      'warm windows.',
  ),
  preset(
    'night',
    'Night — Lights On',
    'Dark night sky, warm light from the windows.',
    'Lighting: night, the interior lights are on. The background behind the building becomes a smooth dark navy sky. ' +
      'The existing windows and glazed openings glow from inside with warm white light (about 2700 to 3000 K), bright ' +
      'and even, without showing any new objects inside. The light from the windows spills onto the frames, the facade ' +
      'around them and the ground in front, with realistic falloff; the walls are lit only by that spill and a faint ' +
      'cool ambient night light, so the building reads clearly against the dark sky. No light sources other than the ' +
      'glowing windows.',
  ),
  preset(
    'overcast',
    'Overcast — Soft Light',
    'Even, diffuse light, no hard shadows.',
    'Lighting: overcast day. Even, diffuse light from a uniform bright sky, very soft shadows or none, gentle ambient ' +
      'occlusion in corners and under overhangs, so every color and material reads clearly and true. The background ' +
      'behind the building becomes a smooth, uniform light grey sky. Glass reflects the soft grey sky with low contrast.',
  ),
];

export const DEFAULT_PRESET = 'day';

export function presetById(id: string): RenderPreset {
  return RENDER_PRESETS.find((p) => p.id === id) ?? RENDER_PRESETS[0];
}

/** The prompt sent to Seedream: the preset's, plus the user's additional instructions if there are any. */
export function promptFor(presetId: string, extra: string): string {
  const base = presetById(presetId).prompt;
  const more = extra.trim();
  return more ? `${base}\n\nAdditional instructions: ${more}` : base;
}
