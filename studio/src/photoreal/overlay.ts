// The render shown in place of the 3D view: "Rendering…" while BytePlus works, then the image over the canvas with
// the same framing. Moving the camera goes back to the 3D (and cancels a render that is still running: it would no
// longer match the view). The image lets the mouse through, so the first drag already moves the camera.
import './photoreal.css';
import { generateRender, RenderError, type RenderRequest, type Transport } from './byteplus';

export interface RenderOverlayDeps {
  /** The view element (position: relative) the overlay covers. */
  host: HTMLElement;
  request: RenderRequest;
  transport: () => Promise<Transport>;
  /** True once the user has moved the camera visibly since the render started (see camera.ts). */
  hasMoved: () => boolean;
  docName: string;
  /** Name of the render type, shown while it renders. */
  label?: string;
  onError: (message: string) => void;
}

export interface RenderOverlay {
  readonly element: HTMLElement;
  cancel(): void;
}

let current: RenderOverlay | null = null;

function button(className: string, text: string, label = text): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `render-overlay-btn ${className}`;
  b.textContent = text;
  b.setAttribute('aria-label', label);
  return b;
}

export function startRenderOverlay(d: RenderOverlayDeps): RenderOverlay {
  current?.cancel();
  const ctrl = new AbortController();
  let frame = 0;
  let done = false;

  const root = document.createElement('div');
  root.className = 'render-overlay';
  const bar = document.createElement('div');
  bar.className = 'render-overlay-bar';
  const badge = document.createElement('span');
  badge.className = 'render-badge';
  badge.setAttribute('role', 'status');
  badge.textContent = d.label ? `Rendering… ${d.label}` : 'Rendering…';
  const cancelBtn = button('render-cancel', 'Cancel');
  bar.append(badge, cancelBtn);
  root.append(bar);
  d.host.append(root);

  const overlay: RenderOverlay = { element: root, cancel: close };
  current = overlay;

  function close(): void {
    if (done) return;
    done = true;
    ctrl.abort();
    cancelAnimationFrame(frame);
    root.remove();
    if (current === overlay) current = null;
  }

  // the camera is watched every frame: orbit, zoom, the view cube or a shortcut all count as moving it
  const watch = () => {
    if (done) return;
    if (d.hasMoved()) return close();
    frame = requestAnimationFrame(watch);
  };
  frame = requestAnimationFrame(watch);
  cancelBtn.addEventListener('click', close);

  void (async () => {
    try {
      const url = await generateRender(d.request, await d.transport(), ctrl.signal);
      if (done) return;
      const ext = url.startsWith('data:image/jpeg') ? 'jpg' : 'png';
      const img = document.createElement('img');
      img.className = 'render-overlay-image';
      img.alt = 'Render of the current view';
      img.src = url;
      const download = document.createElement('a');
      download.className = 'render-overlay-btn render-download';
      download.href = url;
      download.download = `${d.docName} - render.${ext}`;
      download.textContent = 'Download';
      const closeBtn = button('render-close', '×', 'Back to 3D');
      closeBtn.addEventListener('click', close);
      bar.replaceChildren(download, closeBtn);
      root.prepend(img);
    } catch (e) {
      if (done) return;
      close();
      d.onError(e instanceof RenderError ? e.message : `Render failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  })();

  return overlay;
}
