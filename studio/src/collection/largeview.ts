// Big card overlay: the live viewer, the levels of detail, the sizes and Place/Open. It is mounted on
// its own host (document.body by default) and reused by the Collection and the Library panel, so there
// is one overlay and one WebGL viewer between the two.
import { compose } from '../ifcx/compose';
import { svgIcon } from '../shell/icons';
import { renderCard } from './card';
import type { LibraryCatalog } from './catalog';
import type { CardViewer } from './view/types';
import { el, message } from './view/helpers';

export interface LargeViewDeps {
  catalog: Pick<LibraryCatalog, 'record' | 'load' | 'peers' | 'statMax' | 'files'>;
  createViewer(host: HTMLElement): CardViewer;
  host?: HTMLElement;
}

export interface LargeOpenOptions {
  canPlace: boolean;
  onPlace(path: string): void;
  onOpen(path: string): void;
}

export interface LargeView {
  /** No-op if the record has no info. */
  open(path: string, o: LargeOpenOptions): void;
  close(): void;
  isOpen(): boolean;
  setCanPlace(on: boolean): void;
}

export function createLargeView(deps: LargeViewDeps): LargeView {
  const host = deps.host ?? document.body;

  let overlay: HTMLElement | null = null;
  let path: string | null = null;
  let opts: LargeOpenOptions | null = null;
  let canPlace = false;
  let syncPlace: (() => void) | null = null;

  /** Every open or close invalidates the pending reads. */
  let openTicket = 0;

  /** The viewer is created once and reused: each Viewer is a WebGL context and cannot be released. */
  let viewer: CardViewer | null = null;
  let viewerHost: HTMLElement | null = null;

  const close = (): void => {
    openTicket++;
    viewer?.disposeModel();
    viewerHost?.remove();
    overlay?.remove();
    overlay = null;
    path = null;
    opts = null;
    syncPlace = null;
  };

  const open = (at: string, o: LargeOpenOptions): void => {
    const info = deps.catalog.record(at)?.info;
    if (!info) return;
    if (overlay) close();
    const t = ++openTicket;
    path = at;
    opts = o;
    canPlace = o.canPlace;

    const box = el('div', 'col-overlay');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', info.name);
    const panel = el('div', 'col-panel');
    const peers = deps.catalog.peers(at);
    const all = deps.catalog.files();
    const atIndex = all.findIndex((f) => f.path === at);
    const card = renderCard(info, 'large', {
      lod: 0,
      sizes: { index: peers.findIndex((f) => f.path === at) + 1, total: peers.length },
      number: atIndex >= 0 ? atIndex + 1 : undefined,
      statMax: deps.catalog.statMax(),
      onLod(level) {
        viewer?.setLod({ enabled: true, force: level });
        card.querySelectorAll<HTMLButtonElement>('.card-lods button').forEach((b, i) => {
          b.setAttribute('aria-pressed', String(info.lods[i]?.level === level));
        });
      },
    });
    const closeButton = el('button', 'col-close');
    closeButton.append(svgIcon('close', 14));
    closeButton.title = 'Close (Esc)';
    closeButton.type = 'button';
    closeButton.setAttribute('aria-label', 'Close');
    const place = el('button', 'col-place', 'Place');
    place.type = 'button';
    const sync = (): void => {
      place.disabled = !canPlace;
      place.title = canPlace ? 'Link this file to the open model' : 'Open a model to place this';
    };
    sync();
    syncPlace = sync;
    place.addEventListener('click', () => {
      const at2 = at;
      const o2 = o;
      close();
      o2.onPlace(at2);
    });
    const openButton = el('button', 'col-open', 'Open');
    openButton.type = 'button';
    openButton.title = 'Open this file to edit it';
    openButton.addEventListener('click', () => {
      const at2 = at;
      const o2 = o;
      close();
      o2.onOpen(at2);
    });
    panel.append(card, el('div', 'col-actions'), closeButton);
    panel.querySelector('.col-actions')!.append(openButton, place);
    box.append(panel);
    host.append(box);
    overlay = box;

    box.addEventListener('click', (e) => {
      if (e.target === box) close();
    });
    closeButton.addEventListener('click', () => close());

    const art = card.querySelector<HTMLElement>('.card-art')!;
    viewerHost ??= el('div', 'col-viewer');
    art.append(viewerHost); // in the DOM before creating the viewer: it measures its container when built
    viewer ??= deps.createViewer(viewerHost);
    deps.catalog.load(at).then(
      (file) => {
        if (t !== openTicket || !viewer) return;
        viewer.setModel(compose([file]).root);
        viewer.setLod({ enabled: true, force: 0 });
        viewer.fit();
      },
      (e) => {
        if (t !== openTicket) return;
        art.append(el('div', 'col-viewer-error', message(e)));
      },
    );
  };

  // Capture phase: Esc with the overlay open only closes it; it does not reach the Collection's Esc.
  document.addEventListener(
    'keydown',
    (k) => {
      if (k.key !== 'Escape' || !overlay) return;
      close();
      k.stopImmediatePropagation();
    },
    true,
  );

  return {
    open,
    close,
    isOpen: () => overlay !== null,
    setCanPlace(on) {
      canPlace = on;
      if (path && opts) opts.canPlace = on;
      syncPlace?.();
    },
  };
}
