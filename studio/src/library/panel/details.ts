// Details column of the Library panel: name, IFC class, size, description and Place, with the live
// preview in one viewer reused across selections.
import { compose } from '../../ifcx/compose';
import type { IfcxFile } from '../../ifcx/types';
import { classLabel, countLabel, itemFile, type PanelItem } from './grouping';
import { el, parts, stem } from './helpers';
import type { LibraryCallbacks, PanelCatalog } from './types';

export interface DetailsDeps {
  details: HTMLElement;
  catalog?: PanelCatalog;
  preview?: LibraryCallbacks['preview'];
  enabled(): boolean;
  formatDate(ms: number): string;
  parentOf(path: string): string;
  place(path: string): void;
}

export interface DetailsView {
  render(item: PanelItem | undefined): void;
}

const isError = (e: unknown): e is Error => e instanceof Error;

export function createDetails(deps: DetailsDeps): DetailsView {
  const { details } = deps;
  let previewViewer: ReturnType<NonNullable<LibraryCallbacks['preview']>['createViewer']> | null = null;
  let previewHost: HTMLElement | null = null;
  let previewTicket = 0;
  /** The file the preview shows (or is loading): renders for the same file keep the model and the camera. */
  let shown: string | null | undefined;

  const preview = (filePath: string | null): void => {
    const opt = deps.preview;
    if (!opt) return;
    previewHost ??= el('div', 'lib-preview');
    details.append(previewHost);
    if (filePath === shown) return;
    shown = filePath;
    // every change of selection invalidates the pending load and clears what the previous one drew
    const t = ++previewTicket;
    previewHost.querySelector('.lib-preview-msg')?.remove();
    previewViewer?.disposeModel();
    if (!filePath) return;
    previewViewer ??= opt.createViewer(previewHost);
    const rec = deps.catalog?.record(filePath);
    if (rec?.info && rec.info.meshes === 0) {
      previewHost.append(el('div', 'lib-preview-msg', 'Nothing to preview'));
      return;
    }
    void opt.load(filePath).then(
      (file: IfcxFile) => {
        if (t !== previewTicket || !previewViewer) return;
        previewViewer.disposeModel();
        previewViewer.setModel(compose([file]).root);
        previewViewer.fit();
      },
      (e: unknown) => {
        if (t !== previewTicket || !previewHost) return;
        previewHost.append(el('div', 'lib-preview-msg', isError(e) ? e.message : String(e)));
      },
    );
  };

  const render = (item: PanelItem | undefined): void => {
    details.replaceChildren();
    if (!item) {
      details.append(el('div', 'lib-details-head', 'No files selected'));
      return;
    }
    const entry = item.entry;
    const head = item.kind === 'file' ? stem(parts(item.path).at(-1) ?? item.path) : entry.name;
    details.append(el('div', 'lib-details-head', head));

    const filePath = itemFile(item);
    const info = filePath ? deps.catalog?.record(filePath)?.info : undefined;
    const list = el('dl', 'lib-props');
    const row = (k: string, v: string) => list.append(el('dt', '', k), el('dd', '', v));
    row('Type', item.kind === 'folder' ? 'Folder' : 'IFCx file');
    const count = item.kind === 'folder' ? countLabel(item) : null;
    if (count) row('Contents', count);
    if (info?.ifcClass) row('Class', classLabel(info.ifcClass));
    const dims = info
      ? (['width', 'depth', 'height'] as const).flatMap((k) => (info.dims[k] !== undefined ? [Math.round(info.dims[k]! * 1000)] : []))
      : [];
    if (dims.length) row('Size', `${dims.join(' × ')} mm`);
    if (info?.description) row('Description', info.description);
    row('Date Modified', entry.mtime ? deps.formatDate(entry.mtime) : '—');
    row('Location', item.kind === 'file' ? deps.parentOf(item.path) : deps.parentOf(entry.path));
    details.append(list);

    preview(filePath);

    // only a file is placed: a folder stands for several parts, and which one to link is not ours to guess
    if (item.kind !== 'file') return;
    const placeButton = el('button', 'lib-place', 'Place');
    placeButton.type = 'button';
    placeButton.disabled = !deps.enabled();
    placeButton.title = deps.enabled() ? 'Link this file to the open model' : 'Open a model to place this';
    placeButton.addEventListener('click', () => deps.place(item.path));
    details.append(placeButton);
  };

  return { render };
}
