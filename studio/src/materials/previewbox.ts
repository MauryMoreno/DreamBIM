// The preview part of the Material panel: the canvas, the ⤢ button (which opens the modal) and the shape buttons.
// The renderer and the modal arrive injected, so this box can be tested without WebGL.
import { PREVIEW_SHAPES, type MaterialPreview, type PreviewMaterial, type PreviewShape } from '../render/materialpreview';
import { svgIcon } from '../shell/icons';
import { openPreviewModal, type PreviewModalOptions } from './previewmodal';

/** Side of the preview canvas while the column cannot be measured yet (e.g. in tests). */
const PREVIEW_SIZE = 176;
const SHAPE_KEY = 'ifcx-studio.materialPreviewShape';
const SHAPE_LABEL: Record<PreviewShape, string> = { sphere: 'Sphere', plane: 'Plane', cube: 'Cube' };

export interface PreviewBox {
  root: HTMLElement;
  /** Paints the material; creates the preview the first time there is something to show. */
  live(m: PreviewMaterial): void;
  /** The modal chose another shape: remember and show it here too. */
  mark(shape: PreviewShape): void;
}

export function mountPreviewBox(
  /** `interactive` is true only for the modal's canvas. */
  makePreview: (canvas: HTMLCanvasElement, size: number, interactive?: boolean) => MaterialPreview | null,
  material: () => PreviewMaterial,
  name: () => string,
  openModal: (o: PreviewModalOptions) => { close(): void } = openPreviewModal,
  hasMaterial: () => boolean = () => true,
): PreviewBox {
  let shape: PreviewShape = (() => {
    try {
      return PREVIEW_SHAPES.find((x) => x === localStorage.getItem(SHAPE_KEY)) ?? 'sphere';
    } catch {
      return 'sphere';
    }
  })();

  const root = document.createElement('div');
  root.className = 'mat-preview';
  const canvas = document.createElement('canvas');
  canvas.className = 'mat-preview-canvas';
  canvas.setAttribute('aria-label', 'Material preview');
  const expand = document.createElement('button');
  expand.type = 'button';
  expand.className = 'mat-expand';
  expand.title = 'Open large preview';
  expand.setAttribute('aria-label', 'Open large preview');
  expand.append(svgIcon('maximize', 14));
  const shapes = document.createElement('div');
  shapes.className = 'mat-shapes';
  shapes.setAttribute('role', 'group');
  shapes.setAttribute('aria-label', 'Preview shape');
  const note = document.createElement('p');
  note.className = 'mat-preview-note';
  note.textContent = 'Preview not available';
  note.hidden = true;
  root.append(canvas, shapes, note);

  const shapeBtns = new Map<PreviewShape, HTMLButtonElement>();
  for (const sh of PREVIEW_SHAPES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mat-shape';
    b.textContent = SHAPE_LABEL[sh];
    b.addEventListener('click', () => mark(sh));
    shapeBtns.set(sh, b);
    shapes.append(b);
  }
  const markShape = (): void => {
    for (const [sh, b] of shapeBtns) b.setAttribute('aria-pressed', String(sh === shape));
  };
  markShape();

  let preview: MaterialPreview | null = null;
  let tried = false;
  const measure = () => Math.floor(root.clientWidth) || PREVIEW_SIZE;

  function ensure(): void {
    if (tried) return;
    tried = true;
    try {
      preview = makePreview(canvas, measure(), false);
    } catch {
      preview = null;
    }
    note.hidden = preview !== null;
    canvas.hidden = preview === null;
    shapes.hidden = preview === null;
    if (preview) root.insertBefore(expand, shapes);
    preview?.setShape(shape);
  }

  function openLarge(): void {
    ensure();
    if (!preview || !hasMaterial()) return;
    openModal({ title: name(), material: material(), shape, onShape: mark, make: (c, s) => makePreview(c, s, true) });
  }
  expand.addEventListener('click', openLarge);
  canvas.addEventListener('click', openLarge);
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver((entries) => {
      const w = Math.floor(entries[0].contentRect.width);
      if (preview && w > 0) preview.resize(w);
    }).observe(root);
  }

  function mark(sh: PreviewShape): void {
    shape = sh;
    try {
      localStorage.setItem(SHAPE_KEY, sh);
    } catch {
      // no storage: the shape is only valid for this session
    }
    markShape();
    preview?.setShape(sh);
  }

  return { root, live, mark };

  function live(m: PreviewMaterial): void {
    ensure();
    preview?.setMaterial(m);
  }
}
