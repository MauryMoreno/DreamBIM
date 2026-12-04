import { describe, expect, it, vi } from 'vitest';
import { buildBody, generateRender, RenderError, type RenderRequest } from '../src/photoreal/byteplus';

const req = (over: Partial<RenderRequest> = {}): RenderRequest => ({
  apiKey: ' k ',
  model: 'seedream-4-0-250828',
  prompt: 'sunset',
  image: 'data:image/png;base64,AAAA',
  ...over,
});

const reply = (status: number, body: unknown) =>
  vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));

describe('BytePlus Seedream client', () => {
  it('builds the body with b64_json, 2K and no watermark', () => {
    const r = req();
    expect(buildBody(r)).toEqual({
      model: r.model,
      prompt: r.prompt,
      image: r.image,
      size: '2K',
      response_format: 'b64_json',
      watermark: false,
    });
  });

  it('posts to the endpoint with the trimmed key and returns a PNG data URL', async () => {
    const f = reply(200, { data: [{ b64_json: 'iVBORw0' }] });
    const out = await generateRender(req(), { base: '/x', fetch: f as unknown as typeof fetch });
    expect(out).toBe('data:image/png;base64,iVBORw0');
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/x/api/v3/images/generations');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer k');
  });

  it('a JPEG answer is labeled as JPEG', async () => {
    const f = reply(200, { data: [{ b64_json: '/9j/4AAQ' }] });
    expect(await generateRender(req(), { base: '', fetch: f as unknown as typeof fetch })).toBe('data:image/jpeg;base64,/9j/4AAQ');
  });

  it('an empty key never calls the API', async () => {
    const f = reply(200, {});
    await expect(generateRender(req({ apiKey: '  ' }), { base: '', fetch: f as unknown as typeof fetch })).rejects.toThrow(
      new RenderError('Enter your BytePlus API key'),
    );
    expect(f).not.toHaveBeenCalled();
  });

  it.each([
    [401, {}, 'BytePlus rejected the API key'],
    [403, {}, 'BytePlus rejected the API key'],
    [429, {}, 'BytePlus quota or rate limit reached'],
    [500, { error: { message: 'boom' } }, 'boom'],
    [502, '<html>bad gateway</html>', 'HTTP 502'],
    [200, { data: [] }, 'BytePlus returned no image'],
  ])('status %i is reported as a readable error', async (status, body, message) => {
    const f = reply(status, body);
    const p = generateRender(req(), { base: '', fetch: f as unknown as typeof fetch });
    await expect(p).rejects.toBeInstanceOf(RenderError);
    await expect(p).rejects.toThrow(message);
  });
});

describe('render size', () => {
  it('keeps the view aspect at about 2048 x 2048 pixels', async () => {
    const { sizeFor } = await import('../src/photoreal/byteplus');
    expect(sizeFor(1600, 900)).toBe('2731x1536');
    expect(sizeFor(1000, 1000)).toBe('2048x2048');
    expect(sizeFor(100, 10000)).toBe(sizeFor(1, 16)); // clamped to 1:16
  });

  it('the body carries the requested size, and an empty prompt gets the default one', async () => {
    const { DEFAULT_PROMPT } = await import('../src/photoreal/byteplus');
    expect(buildBody(req({ size: '2731x1536' })).size).toBe('2731x1536');
    expect(buildBody(req({ prompt: '  ' })).prompt).toBe(DEFAULT_PROMPT);
  });
});
