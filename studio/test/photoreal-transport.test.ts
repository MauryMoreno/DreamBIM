import { afterEach, describe, expect, it, vi } from 'vitest';

const fake = vi.fn();
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: fake }));

import { BYTEPLUS_HOST } from '../src/photoreal/byteplus';
import { renderTransport } from '../src/photoreal/transport';

afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
});

describe('render transport', () => {
  it('outside Tauri it calls the same origin (CloudFront passthrough or the Vite proxy)', async () => {
    const t = await renderTransport();
    expect(t.base).toBe('');
    expect(t.fetch).not.toBe(fake);
  });

  it('in Tauri it calls BytePlus with the plugin fetch, which is not subject to CORS', async () => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    const t = await renderTransport();
    expect(t).toEqual({ base: BYTEPLUS_HOST, fetch: fake });
  });
});
