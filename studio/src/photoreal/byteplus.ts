// Client of the BytePlus ModelArk image API (Seedream): the view capture plus a prompt becomes a render.
// The key is the user's own; where the request goes depends on the platform (see transport.ts).
import { DEFAULT_PRESET, presetById } from './presets';

export const BYTEPLUS_HOST = 'https://ark.ap-southeast.bytepluses.com';
/** Default Seedream model id (https://docs.byteplus.com/docs/ModelArk/image-generation-models); the user can change it. */
export const DEFAULT_MODEL = 'seedream-4-0-250828';
const PATH = '/api/v3/images/generations';
/** Prompt used when none is given: that of the default render type. */
export const DEFAULT_PROMPT = presetById(DEFAULT_PRESET).prompt;
/** Pixels of a render (about 2048 x 2048): within the range of Seedream 4.0 and 4.5. */
const RENDER_AREA = 2048 * 2048;

export interface RenderRequest {
  apiKey: string;
  model: string;
  prompt: string;
  /** The reference image (the view capture), as a data URL. */
  image: string;
  /** 'WxH' (see sizeFor) so the render has the shape of the view; '2K' when it is not given. */
  size?: string;
}

export interface Transport {
  /** '' = same origin (the web passthrough or the Vite proxy); otherwise the BytePlus host. */
  base: string;
  fetch: typeof fetch;
}

/** An error worth showing to the user as is. */
export class RenderError extends Error {}

/** The size to ask for so the render has the aspect of a view of `width` x `height` (clamped to 1:16 .. 16:1). */
export function sizeFor(width: number, height: number): string {
  const aspect = Math.min(16, Math.max(1 / 16, width / height));
  return `${Math.round(Math.sqrt(RENDER_AREA * aspect))}x${Math.round(Math.sqrt(RENDER_AREA / aspect))}`;
}

export function buildBody(r: RenderRequest): Record<string, unknown> {
  return {
    model: r.model,
    prompt: r.prompt.trim() || DEFAULT_PROMPT,
    image: r.image,
    size: r.size ?? '2K',
    response_format: 'b64_json',
    watermark: false,
  };
}

async function failure(res: Response): Promise<RenderError> {
  if (res.status === 401 || res.status === 403) return new RenderError('BytePlus rejected the API key');
  if (res.status === 429) return new RenderError('BytePlus quota or rate limit reached');
  try {
    const body = (await res.json()) as { error?: { message?: unknown } };
    if (typeof body.error?.message === 'string' && body.error.message) return new RenderError(body.error.message);
  } catch {
    // not JSON: the status is all there is
  }
  return new RenderError(`HTTP ${res.status}`);
}

/** Asks Seedream for a render and returns it as a data URL. */
export async function generateRender(r: RenderRequest, t: Transport, signal?: AbortSignal): Promise<string> {
  const key = r.apiKey.trim();
  if (!key) throw new RenderError('Enter your BytePlus API key');
  const res = await t.fetch(`${t.base}${PATH}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify(buildBody(r)),
    signal,
  });
  if (!res.ok) throw await failure(res);
  let b64: unknown;
  try {
    b64 = ((await res.json()) as { data?: { b64_json?: unknown }[] }).data?.[0]?.b64_json;
  } catch {
    b64 = null;
  }
  if (typeof b64 !== 'string' || !b64) throw new RenderError('BytePlus returned no image');
  return `data:${b64.startsWith('/9j/') ? 'image/jpeg' : 'image/png'};base64,${b64}`;
}
