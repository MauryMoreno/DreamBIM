import type { FileEntry } from '../platform/files';
import type { RecentEntry } from './recents';
import { svgIcon, type StudioIcon } from '../shell/icons';

export interface HomeActions {
  onOpen(): void;
  onNew(): void;
  /** Import IFC… (web demo, with the conversion service); without this the button shows "Coming soon". */
  onImportIfc?(): void;
  onOpenRecent(e: RecentEntry): void;
  onRemoveRecent(path: string): void;
  /** An example model (web demo). */
  onOpenExample?(e: ExampleEntry): void;
  /** The library as cards; without this the button does not appear. */
  onCollection?(): void;
  /** The project CDE; without this the button does not appear. */
  onDocuments?(): void;
  /** The Revit add-in (web demo); without this the button does not appear. */
  onRevitAddin?(): void;
  /** The dev log page (web demo); without this the button does not appear. */
  onDevLog?(): void;
  /** The first-run tour on the example (web demo); without this the "Start here" block does not appear. */
  onStartTour?(): void;
  /** Opens the tour's example without the tour. */
  onOpenTourModel?(): void;
}

type RecentItem = RecentEntry & { missing: boolean };

/** Un modelo de ejemplo de Inicio. */
export interface ExampleEntry {
  path: string;
  /** Without the .ifcx extension. */
  name: string;
  /** Carpeta dentro del proyecto de ejemplo: "02_SHARED · ARCH". */
  folder: string;
  /** URL of its pre-rendered image (deploy/thumbs); without it the card shows the cube. */
  thumbnail?: string;
}

/** Carpeta y nombre legibles de un archivo del proyecto de ejemplo (/proyecto/<carpetas>/<nombre>.ifcx). */
export function exampleOf(f: FileEntry): ExampleEntry {
  const x: ExampleEntry = { path: f.path, name: f.name.replace(/\.ifcx$/i, ''), folder: f.path.split('/').slice(2, -1).join(' · ') };
  if (f.thumbnail) x.thumbnail = f.thumbnail;
  return x;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function sideButton(label: string, icon: StudioIcon, onClick?: () => void): HTMLButtonElement {
  const b = el('button', 'home-action');
  b.type = 'button';
  b.append(svgIcon(icon, 18), el('span', undefined, label));
  if (onClick) b.addEventListener('click', onClick);
  return b;
}

/** Shows the image in the frame, or the cube icon if there is none. */
function fillThumb(frame: HTMLElement, src: string | null | undefined): void {
  frame.textContent = '';
  if (src) {
    const img = el('img');
    img.src = src;
    img.alt = '';
    img.draggable = false;
    frame.appendChild(img);
  } else {
    const empty = el('div', 'thumb-empty');
    empty.appendChild(svgIcon('cube3d', 40));
    frame.appendChild(empty);
  }
}

function card(r: RecentItem, a: HomeActions): HTMLElement {
  const c = el('div', r.missing ? 'recent-card missing' : 'recent-card');
  c.title = r.path;

  const frame = el('div', 'thumb');
  fillThumb(frame, r.thumbnail);

  const name = el('div', 'recent-name', r.name);
  const meta = el('div', 'recent-date', new Date(r.openedAt).toLocaleDateString('en-US'));
  c.append(frame, name, meta);

  if (r.missing) {
    const warn = el('div', 'recent-missing', 'Not found');
    const remove = el('button', 'recent-remove', 'Remove');
    remove.type = 'button';
    remove.addEventListener('click', (ev) => {
      ev.stopPropagation();
      a.onRemoveRecent(r.path);
    });
    c.append(warn, remove);
    return c;
  }

  c.tabIndex = 0;
  c.setAttribute('role', 'button');
  const open = () => a.onOpenRecent({ path: r.path, name: r.name, openedAt: r.openedAt, thumbnail: r.thumbnail });
  c.addEventListener('click', open);
  c.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      open();
    }
  });
  return c;
}

function exampleCard(x: ExampleEntry, a: HomeActions): HTMLElement {
  const c = el('div', 'recent-card');
  c.title = x.path;
  const frame = el('div', 'thumb');
  fillThumb(frame, x.thumbnail);
  c.append(frame, el('div', 'recent-name', x.name), el('div', 'recent-date', x.folder));
  c.tabIndex = 0;
  c.setAttribute('role', 'button');
  const open = () => a.onOpenExample?.(x);
  c.addEventListener('click', open);
  c.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      open();
    }
  });
  return c;
}

/** "Start here": the newcomer's way in, the four modes on the example building in two minutes (web demo). */
function startHere(onTour: () => void, onOpen?: () => void): HTMLElement {
  const s = el('section', 'home-start');
  s.setAttribute('aria-labelledby', 'home-start-title');
  s.appendChild(el('h2', 'home-heading', 'Start here'));
  const title = el('p', 'home-start-title', 'Snowdon Towers in 2 minutes');
  title.id = 'home-start-title';
  const text = el('p', 'home-start-text', 'One real building, four ways to look at it: what it is, what it is made of, what it costs and how it gets built. A guided tour over the real app.');
  const row = el('div', 'home-start-buttons');
  const tour = el('button', 'home-start-tour', 'Take the tour');
  tour.type = 'button';
  tour.addEventListener('click', () => onTour());
  row.appendChild(tour);
  if (onOpen) {
    const open = el('button', 'home-start-open', 'Just open it');
    open.type = 'button';
    open.addEventListener('click', () => onOpen());
    row.appendChild(open);
  }
  s.append(title, text, row);
  return s;
}

/**
 * Home screen: a dark column of actions, the recent models on top and, if there are any, the models of
 * example (web demo) in the lower half.
 */
export function renderHome(root: HTMLElement, recents: RecentItem[], a: HomeActions, examples: ExampleEntry[] = []): void {
  root.textContent = '';
  root.classList.add('home');

  const side = el('aside', 'home-side');
  const brand = el('h1', 'home-brand');
  const logo = el('img', 'home-logo');
  logo.src = `${import.meta.env.BASE_URL}logoHorizontal.svg`;
  logo.alt = 'Dream BIM';
  logo.draggable = false;
  brand.appendChild(logo);
  side.appendChild(brand);
  side.appendChild(el('h2', 'home-heading', 'Models'));
  const onImport = a.onImportIfc;
  const importIfc = sideButton('Import IFC…', 'file', onImport && (() => onImport()));
  if (!onImport) {
    importIfc.disabled = true;
    importIfc.title = 'Coming soon';
  } else importIfc.title = 'Converts an .ifc file to .ifcx and opens it';
  side.append(sideButton('Open…', 'open', () => a.onOpen()), sideButton('New…', 'cube3d', () => a.onNew()), importIfc);
  const addin = a.onRevitAddin;
  if (addin) side.append(sideButton('Revit add-in…', 'file', () => addin()));
  const open = a.onCollection;
  if (open) side.append(sideButton('Collection', 'folder', () => open()));
  const docs = a.onDocuments;
  if (docs) {
    side.appendChild(el('h2', 'home-heading', 'Project'));
    side.append(sideButton('Documents', 'file', () => docs()));
  }
  const devlog = a.onDevLog;
  if (devlog) side.append(sideButton('Dev log', 'file', () => devlog()));

  const main = el('section', 'home-main');
  const startTour = a.onStartTour;
  if (startTour) main.appendChild(startHere(startTour, a.onOpenTourModel));
  const recent = el('section', 'home-recents');
  recent.appendChild(el('h2', 'home-heading', 'Recent'));
  if (recents.length === 0) {
    recent.appendChild(el('p', 'home-empty', 'No recent models yet'));
  } else {
    const grid = el('div', 'recent-grid');
    for (const r of recents) grid.appendChild(card(r, a));
    recent.appendChild(grid);
  }
  main.appendChild(recent);
  if (examples.length > 0) {
    const sample = el('section', 'home-examples');
    sample.appendChild(el('h2', 'home-heading', 'Examples'));
    const grid = el('div', 'recent-grid');
    for (const x of examples) grid.appendChild(exampleCard(x, a));
    sample.appendChild(grid);
    main.appendChild(sample);
  }

  root.append(side, main);
}
