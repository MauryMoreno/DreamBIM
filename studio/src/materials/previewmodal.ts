// The large material preview: a modal with its own interactive renderer, released when the modal closes.
// Everything WebGL-related arrives through `make`, so the modal can be tested without WebGL.
import { PREVIEW_SHAPES, type MaterialPreview, type PreviewMaterial, type PreviewShape } from '../render/materialpreview';
import { svgIcon } from '../shell/icons';

export interface PreviewModalOptions {
  /** Name of the material: it titles the dialog. */
  title: string;
  material: PreviewMaterial;
  shape: PreviewShape;
  /** The panel keeps the shape chosen here. */
  onShape(shape: PreviewShape): void;
  /** The preview on the modal's canvas (`interactive`); null or a throw means there is no WebGL. */
  make(canvas: HTMLCanvasElement, size: number): MaterialPreview | null;
}

const SHAPE_LABEL: Record<PreviewShape, string> = { sphere: 'Sphere', plane: 'Plane', cube: 'Cube' };

/** Side of the canvas: big, but never outside 80 % of the window. */
function side(): number {
  return Math.floor(Math.min(720, 0.8 * innerWidth, 0.8 * innerHeight));
}

/** Nothing is opened if `make` cannot create the preview; every path that closes releases the WebGL context. */
export function openPreviewModal(o: PreviewModalOptions): { close(): void } {
  const canvas = document.createElement('canvas');
  canvas.className = 'mat-modal-canvas';
  let preview: MaterialPreview | null = null;
  try {
    preview = o.make(canvas, side());
  } catch {
    preview = null;
  }
  if (!preview) return { close: () => undefined };

  const scrim = document.createElement('div');
  scrim.className = 'modal-scrim';
  const box = document.createElement('div');
  box.className = 'modal mat-modal';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', o.title);

  const title = document.createElement('div');
  title.className = 'modal-title';
  title.textContent = o.title;
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'mat-modal-close';
  closeBtn.title = 'Close (Esc)';
  closeBtn.setAttribute('aria-label', 'Close');
  closeBtn.append(svgIcon('close', 14));
  title.append(closeBtn);

  let shape = o.shape;
  const shapes = document.createElement('div');
  shapes.className = 'mat-shapes';
  shapes.setAttribute('role', 'group');
  shapes.setAttribute('aria-label', 'Preview shape');
  const shapeBtns = new Map<PreviewShape, HTMLButtonElement>();
  for (const sh of PREVIEW_SHAPES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mat-shape';
    b.textContent = SHAPE_LABEL[sh];
    b.addEventListener('click', () => {
      shape = sh;
      mark();
      preview?.setShape(sh);
      o.onShape(sh);
    });
    shapeBtns.set(sh, b);
    shapes.append(b);
  }
  const mark = (): void => {
    for (const [sh, b] of shapeBtns) b.setAttribute('aria-pressed', String(sh === shape));
  };

  const hint = document.createElement('p');
  hint.className = 'mat-modal-hint';
  hint.textContent = 'Drag to rotate · Scroll to zoom · Double-click to reset';

  box.append(title, canvas, shapes, hint);
  scrim.append(box);
  document.body.append(scrim);
  sizeCanvas();
  preview.setShape(o.shape);
  preview.setMaterial(o.material);
  mark();

  /** The renderer does not set the CSS size: the modal squares the canvas to the side it chose. */
  function sizeCanvas(): void {
    const px = `${side()}px`;
    canvas.style.width = px;
    canvas.style.height = px;
  }

  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', onResize);
    scrim.remove();
    preview?.dispose();
    preview = null;
  };
  // in the capture phase, so that Esc only closes the modal: the app's own handlers never see it
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    e.preventDefault();
    close();
  };
  const onResize = (): void => {
    preview?.resize(side());
    sizeCanvas();
  };
  closeBtn.addEventListener('click', close);
  scrim.addEventListener('click', (e) => {
    if (e.target === scrim) close();
  });
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', onResize);

  return { close };
}
