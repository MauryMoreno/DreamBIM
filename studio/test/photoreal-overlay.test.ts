import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Transport } from '../src/photoreal/byteplus';
import { startRenderOverlay } from '../src/photoreal/overlay';

let moved = false;
let host: HTMLElement;
const onError = vi.fn();

function start(fetchImpl: (...a: unknown[]) => Promise<Response>) {
  const f = vi.fn(fetchImpl);
  const transport = async (): Promise<Transport> => ({ base: '', fetch: f as unknown as typeof fetch });
  const o = startRenderOverlay({
    host,
    request: { apiKey: 'k', model: 'm', prompt: 'p', image: 'data:image/png;base64,CAP', size: '2048x2048' },
    transport,
    hasMoved: () => moved,
    docName: 'Doc',
    label: 'Night — Lights On',
    onError,
  });
  return { f, o };
}

const ok = (b64 = '/9j/4AAQ') => async () => new Response(JSON.stringify({ data: [{ b64_json: b64 }] }), { status: 200 });
const pending = () => new Promise<Response>(() => {});
const q = <T extends Element>(sel: string) => host.querySelector<T>(sel);

beforeEach(() => {
  moved = false;
  onError.mockReset();
  document.body.innerHTML = '<div class="ws-view"></div>';
  host = document.querySelector('.ws-view')!;
});

describe('render over the 3D view', () => {
  it('shows Rendering… at once and then the render in place, with its download', async () => {
    start(ok());
    expect(q('.render-badge')?.textContent).toBe('Rendering… Night — Lights On');
    await vi.waitFor(() => expect(q<HTMLImageElement>('.render-overlay-image')?.src).toBe('data:image/jpeg;base64,/9j/4AAQ'));
    expect(q('.render-badge')).toBeNull();
    expect(q<HTMLAnchorElement>('.render-download')!.download).toBe('Doc - render.jpg');
  });

  it('moving the camera after the render goes back to the 3D', async () => {
    start(ok());
    await vi.waitFor(() => expect(q('.render-overlay-image')).not.toBeNull());
    moved = true;
    await vi.waitFor(() => expect(q('.render-overlay')).toBeNull());
  });

  it('moving the camera while rendering cancels the request', async () => {
    const { f } = start(pending);
    await vi.waitFor(() => expect(f).toHaveBeenCalled());
    const signal = (f.mock.calls[0][1] as RequestInit).signal!;
    moved = true;
    await vi.waitFor(() => expect(q('.render-overlay')).toBeNull());
    expect(signal.aborted).toBe(true);
    expect(onError).not.toHaveBeenCalled();
  });

  it('Cancel and Close remove it', async () => {
    start(pending);
    q<HTMLButtonElement>('.render-cancel')!.click();
    expect(q('.render-overlay')).toBeNull();
    start(ok());
    await vi.waitFor(() => expect(q('.render-overlay-image')).not.toBeNull());
    q<HTMLButtonElement>('.render-close')!.click();
    expect(q('.render-overlay')).toBeNull();
  });

  it('an error removes it and is reported', async () => {
    start(async () => new Response('{}', { status: 401 }));
    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith('BytePlus rejected the API key'));
    expect(q('.render-overlay')).toBeNull();
  });

  it('a new render replaces the running one', async () => {
    const first = start(pending);
    await vi.waitFor(() => expect(first.f).toHaveBeenCalled());
    start(pending);
    expect(host.querySelectorAll('.render-overlay')).toHaveLength(1);
    expect((first.f.mock.calls[0][1] as RequestInit).signal!.aborted).toBe(true);
  });
});
