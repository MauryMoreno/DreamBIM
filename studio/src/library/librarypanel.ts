// Library panel (at the bottom, like the Omniverse Content): bar with navigation, path and search; tree
// of folders on the left, cards in the center (the subfolders and the .ifcx of the current folder,
// which are dragged to the Stage or to the view to link them) and details of the chosen card on the right.
// It only paints and notifies; reading the disk and linking are done by the commands it receives.
import { svgIcon } from '../shell/icons';
import { LibraryEntry, LibraryCallbacks, LibraryPanel } from './panel/types';
import { SEARCH_DEBOUNCE_MS, TILE_MIN, TILE_MAX, TILE_DEFAULT, el, button, stem, parts, sep } from './panel/helpers';
import { classLabel, classesOf, groupFolder, itemHasClass, itemName, type PanelItem } from './panel/grouping';
import { compose } from '../ifcx/compose';
import type { IfcxFile } from '../ifcx/types';
export type { LibraryEntry, LibraryCallbacks, LibraryPanel } from './panel/types';
export { stem, parts, sep } from './panel/helpers';

/** DataTransfer type when dragging a card (its value is the file path). */
export const LIBRARY_MIME = 'application/x-ifcx-library';

/**
 * Path of the file being dragged from the library, or null. WebView2 does not allow reading the
 * DataTransfer during dragover, so the targets query it here.
 */
let dragging: string | null = null;
export const draggedAsset = (): string | null => dragging;

export function mountLibraryPanel(host: HTMLElement, cb: LibraryCallbacks): LibraryPanel {
  host.replaceChildren();
  host.classList.add('lib-panel');
  const bar = el('div', 'lib-bar');
  const pick = button('lib-btn lib-pick', '+ Folder…', 'Choose the library folder', () => void choose());
  const back = button('lib-btn lib-back', '‹', 'Back', () => void step(-1));
  back.setAttribute('aria-label', 'Back');
  const forward = button('lib-btn lib-forward', '›', 'Forward', () => void step(1));
  forward.setAttribute('aria-label', 'Forward');
  const up = button('lib-btn lib-up', '↑', 'Up one folder', () => {
    if (cwd && root && cwd !== root) void go(parentOf(cwd));
  });
  up.setAttribute('aria-label', 'Up one folder');
  const crumbs = el('nav', 'lib-crumbs');
  crumbs.setAttribute('aria-label', 'Folder');
  const chips = el('div', 'lib-chips');
  chips.setAttribute('role', 'group');
  chips.setAttribute('aria-label', 'Type');
  chips.hidden = true;
  const searchBox = el('label', 'lib-searchbox');
  const search = el('input', 'pb-search lib-search');
  search.type = 'search';
  search.placeholder = 'Search';
  search.setAttribute('aria-label', 'Search the library');
  searchBox.append(svgIcon('search', 13), search);
  const reload = button('lib-btn', '⟳', 'Refresh', () => void load());
  reload.setAttribute('aria-label', 'Refresh');
  bar.append(pick, back, forward, up, crumbs, chips, searchBox, reload);
  if (cb.onOpenCollection) {
    const open = cb.onOpenCollection;
    bar.append(button('lib-btn lib-cards', 'Cards', 'Show the library as cards', () => open()));
  }

  const tree = el('div', 'lib-tree');
  tree.setAttribute('role', 'tree');
  tree.setAttribute('aria-label', 'Folders');
  const grid = el('ul', 'lib-grid');
  grid.setAttribute('aria-label', 'Library');
  const empty = el('div', 'pb-empty lib-empty');
  const main = el('div', 'lib-main');
  const zoom = el('input', 'lib-zoom');
  zoom.type = 'range';
  zoom.min = String(TILE_MIN);
  zoom.max = String(TILE_MAX);
  zoom.value = String(TILE_DEFAULT);
  zoom.title = 'Icon size';
  zoom.setAttribute('aria-label', 'Icon size');
  zoom.addEventListener('input', () => main.style.setProperty('--lib-tile', `${zoom.value}px`));
  const zoomBar = el('div', 'lib-zoombar');
  zoomBar.append(zoom);
  main.append(grid, empty, zoomBar);
  const details = el('aside', 'lib-details');
  details.setAttribute('aria-label', 'Details');
  const body = el('div', 'lib-body');
  body.append(tree, main, details);
  host.append(bar, body);

  let root: string | null = null;
  let cwd: string | null = null;
  let entries: LibraryEntry[] = [];
  let items: PanelItem[] = [];
  let error: string | null = null;
  let enabled = false;
  let query = '';
  /** Active type chip ('' = All). */
  let activeClass = '';
  /** Ficha elegida (ruta); sus datos salen en el panel de detalles. */
  let selected: string | null = null;
  /** Visited folders (the last one is the current) and position in them, for Back and Forward. */
  let trail: string[] = [];
  let at = -1;
  /** Subfolders already read of each folder, and open folders of the tree. */
  const subdirs = new Map<string, LibraryEntry[]>();
  const expanded = new Set<string>();
  /** Each read invalidates the previous ones (a slow folder does not override the next one). */
  let ticket = 0;

  /** File viewer of the details column (created on the first selection). */
  let previewViewer: ReturnType<NonNullable<LibraryCallbacks['preview']>['createViewer']> | null = null;
  let previewHost: HTMLElement | null = null;
  let previewTicket = 0;

  const catalogAll = (): LibraryEntry[] => cb.catalog?.files() ?? [];
  const classOf = (path: string): string | null => cb.catalog?.record(path)?.info?.ifcClass ?? null;

  const parentOf = (p: string): string => {
    const s = sep(p);
    const i = p.replace(/[\\/]+$/, '').lastIndexOf(s);
    return i > 0 ? p.slice(0, i) : p;
  };

  /** Folders from the root to the parent of `dir`. */
  const ancestors = (dir: string): string[] => {
    if (!root) return [];
    const s = sep(root);
    const rel = parts(dir).slice(parts(root).length);
    return [root, ...rel.slice(0, -1).map((_, i) => root + s + rel.slice(0, i + 1).join(s))];
  };

  const choose = async (): Promise<void> => {
    let dir: string | null;
    try {
      dir = await cb.chooseFolder();
    } catch {
      return; // the dialog already notifies on its own
    }
    if (!dir) return;
    await panel.setFolder(dir);
    cb.onFolderChange?.(dir);
  };

  const go = async (dir: string, record = true): Promise<void> => {
    cwd = dir;
    search.value = '';
    query = '';
    activeClass = '';
    selected = null;
    if (record) {
      trail = [...trail.slice(0, at + 1), dir];
      at = trail.length - 1;
    }
    // the tree shows the current folder: it opens the ones that contain it
    for (const a of ancestors(dir)) expanded.add(a);
    await load();
    await Promise.all([...expanded].map(loadSubdirs));
  };

  const step = async (by: number): Promise<void> => {
    const to = trail[at + by];
    if (to === undefined) return;
    at += by;
    await go(to, false);
  };

  const load = async (): Promise<void> => {
    const t = ++ticket;
    if (!cwd) {
      entries = [];
      error = null;
      return render();
    }
    try {
      const list = await cb.list(cwd);
      if (t !== ticket) return;
      entries = list;
      error = null;
      subdirs.set(cwd, list.filter((e) => e.isDir));
    } catch (e) {
      if (t !== ticket) return;
      entries = [];
      error = e instanceof Error ? e.message : String(e);
    }
    render();
  };

  /** Reads the subfolders of `dir` for the tree (if they are not already there) and repaints it. */
  const loadSubdirs = async (dir: string): Promise<void> => {
    if (subdirs.has(dir)) return;
    const from = root;
    let dirs: LibraryEntry[] = [];
    try {
      dirs = (await cb.list(dir)).filter((e) => e.isDir);
    } catch {
      /* ilegible: se queda sin hijos */
    }
    if (root !== from) return; // the library was changed while reading
    subdirs.set(dir, dirs);
    renderTree();
  };

  const renderCrumbs = (): void => {
    crumbs.replaceChildren();
    if (!root || !cwd) return;
    // the root with its name and, below it, each subfolder down to the current one
    const rel = parts(cwd).slice(parts(root).length);
    const s = sep(root);
    const trailOf = [{ label: parts(root).at(-1) ?? root, path: root }];
    rel.forEach((name, i) => trailOf.push({ label: name, path: root + s + rel.slice(0, i + 1).join(s) }));
    trailOf.forEach((c, i) => {
      if (i) crumbs.append(el('span', 'lib-crumb-sep', '›'));
      const last = i === trailOf.length - 1;
      const b = el('button', 'lib-crumb', c.label);
      b.type = 'button';
      b.title = c.path;
      b.disabled = last;
      if (last) b.setAttribute('aria-current', 'location');
      else b.addEventListener('click', () => void go(c.path));
      crumbs.append(b);
    });
  };

  const renderTree = (): void => {
    tree.replaceChildren();
    if (!root) return;
    const node = (path: string, label: string, depth: number): void => {
      const kids = subdirs.get(path);
      const open = expanded.has(path);
      const row = el('div', 'lib-node');
      row.setAttribute('role', 'treeitem');
      row.style.paddingLeft = `${4 + depth * 14}px`;
      row.classList.toggle('current', path === cwd);
      row.title = path;
      if (kids && !kids.length) row.append(el('span', 'lib-toggle lib-toggle-empty'));
      else {
        row.setAttribute('aria-expanded', String(open));
        const t = button('lib-toggle', open ? '−' : '+', open ? 'Collapse' : 'Expand', () => {
          if (open) expanded.delete(path);
          else {
            expanded.add(path);
            void loadSubdirs(path);
          }
          renderTree();
        });
        t.setAttribute('aria-label', open ? 'Collapse' : 'Expand');
        t.addEventListener('click', (c) => c.stopPropagation());
        row.append(t);
      }
      row.append(svgIcon('folder', 14), el('span', 'lib-node-name', label));
      row.addEventListener('click', () => void go(path));
      tree.append(row);
      if (open) for (const d of kids ?? []) node(d.path, d.name, depth + 1);
    };
    node(root, parts(root).at(-1) ?? root, 0);
  };

  const formatDate = (ms: number): string =>
    new Date(ms).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });

  const itemPath = (item: PanelItem): string => (item.kind === 'file' ? item.path : item.entry.path);

  const itemFor = (path: string): PanelItem | undefined => items.find((i) => itemPath(i) === path);

  const previewFile = (item: PanelItem | undefined): string | null => {
    if (!item) return null;
    return item.kind === 'file' ? item.path : item.first;
  };

  const renderDetails = (): void => {
    details.replaceChildren();
    const item = selected ? itemFor(selected) : undefined;
    if (!item) {
      details.append(el('div', 'lib-details-head', 'No files selected'));
      return;
    }
    const entry = item.entry;
    const head = item.kind === 'file' ? stem(parts(item.path).at(-1) ?? item.path) : entry.name;
    details.append(el('div', 'lib-details-head', head));

    const filePath = previewFile(item);
    const info = filePath ? cb.catalog?.record(filePath)?.info : undefined;
    const list = el('dl', 'lib-props');
    const row = (k: string, v: string) => list.append(el('dt', '', k), el('dd', '', v));
    row('Type', item.kind === 'folder' ? 'Folder' : 'IFCx file');
    if (item.kind === 'folder') row('Sizes', `${item.count} sizes`);
    if (info?.ifcClass) row('Class', classLabel(info.ifcClass));
    const dims = info ? (['width', 'depth', 'height'] as const).flatMap((k) => (info.dims[k] !== undefined ? [Math.round(info.dims[k]! * 1000)] : [])) : [];
    if (dims.length) row('Size', `${dims.join(' × ')} mm`);
    if (info?.description) row('Description', info.description);
    row('Date Modified', entry.mtime ? formatDate(entry.mtime) : '—');
    const location = item.kind === 'file' ? parentOf(item.path) : parentOf(entry.path);
    row('Location', location);
    details.append(list);

    const preview = cb.preview;
    const path = previewFile(item);
    if (preview && path) {
      previewHost ??= el('div', 'lib-preview');
      previewHost.querySelector('.lib-preview-msg')?.remove();
      details.append(previewHost);
      previewViewer ??= preview.createViewer(previewHost);
      const t = ++previewTicket;
      const rec = cb.catalog?.record(path);
      if (rec?.info && rec.info.meshes === 0) {
        previewHost.append(el('div', 'lib-preview-msg', 'Nothing to preview'));
      } else {
        void preview.load(path).then(
          (file: IfcxFile) => {
            if (t !== previewTicket || !previewViewer) return;
            previewViewer.disposeModel();
            previewViewer.setModel(compose([file]).root);
            previewViewer.fit();
          },
          (e: unknown) => {
            if (t !== previewTicket || !previewHost) return;
            previewHost.append(el('div', 'lib-preview-msg', e instanceof Error ? e.message : String(e)));
          },
        );
      }
    } else if (preview) {
      previewHost ??= el('div', 'lib-preview');
      details.append(previewHost);
    }

    const placeButton = el('button', 'lib-place', 'Place');
    placeButton.type = 'button';
    placeButton.disabled = !enabled;
    placeButton.title = enabled ? 'Link this file to the open model' : 'Open a model to place this';
    placeButton.addEventListener('click', () => {
      if (path) cb.onActivate(path);
    });
    details.append(placeButton);
  };

  const select = (path: string | null): void => {
    selected = path;
    for (const li of grid.children) li.classList.toggle('selected', (li as HTMLElement).dataset.path === path);
    renderDetails();
  };

  const paintThumb = (li: HTMLElement, url: string): void => {
    const icon = li.querySelector('.lib-icon');
    if (!icon || icon.querySelector('img')) return;
    icon.querySelector('svg')?.remove();
    const img = el('img', 'lib-thumb');
    img.src = url;
    img.alt = '';
    img.draggable = false;
    icon.prepend(img);
  };

  const requestThumb = (li: HTMLElement): void => {
    const path = li.dataset.thumbPath;
    const catalog = cb.catalog;
    if (!path || !catalog || li.querySelector('img')) return;
    const cached = catalog.record(path)?.thumb;
    if (cached) return paintThumb(li, cached);
    void catalog
      .thumb(path, () => li.isConnected)
      .then((url) => {
        if (url && li.isConnected) paintThumb(li, url);
      })
      .catch(() => {});
  };

  const observer =
    typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver((list) => {
          for (const o of list) {
            if (!o.isIntersecting) continue;
            observer?.unobserve(o.target);
            requestThumb(o.target as HTMLElement);
          }
        });

  const tile = (item: PanelItem): HTMLElement => {
    const isFolder = item.kind === 'folder';
    const path = itemPath(item);
    const li = el('li', `lib-tile ${isFolder ? 'lib-dir' : 'lib-file'}`);
    li.tabIndex = 0;
    li.title = path;
    li.dataset.path = path;
    li.classList.toggle('selected', path === selected);
    const thumbPath = item.kind === 'file' ? item.path : item.first;
    if (thumbPath) li.dataset.thumbPath = thumbPath;
    const icon = el('span', 'lib-icon');
    icon.append(svgIcon(isFolder ? 'folder' : 'cube3d', 28));
    li.append(icon, el('span', 'lib-name', itemName(item)));
    if (isFolder) {
      if (item.count >= 2) icon.append(el('span', 'lib-badge', String(item.count)));
      if (cb.catalog) li.append(el('span', 'lib-sub', `${item.count} sizes`));
    }
    const activate = () => {
      if (isFolder) return void go(item.entry.path);
      if (cb.openLarge) return cb.openLarge(item.path, enabled);
      if (enabled) cb.onActivate(item.path);
    };
    li.addEventListener('click', (c) => {
      c.stopPropagation();
      select(path);
    });
    li.addEventListener('dblclick', activate);
    li.addEventListener('keydown', (k) => {
      if (k.key !== 'Enter') return;
      k.preventDefault();
      activate();
    });
    li.draggable = !isFolder && enabled;
    if (!isFolder) {
      li.classList.toggle('disabled', !enabled);
      li.addEventListener('dragstart', (d) => {
        if (!enabled) return d.preventDefault();
        dragging = item.path;
        if (d.dataTransfer) {
          d.dataTransfer.setData(LIBRARY_MIME, item.path);
          d.dataTransfer.setData('text/plain', item.path);
          d.dataTransfer.effectAllowed = 'copy';
        }
        li.classList.add('dragging');
      });
      li.addEventListener('dragend', () => {
        dragging = null;
        li.classList.remove('dragging');
      });
    }
    return li;
  };

  const renderChips = (): void => {
    const all = catalogAll();
    const classes = classesOf(items, all, classOf);
    chips.replaceChildren();
    chips.hidden = !classes.length;
    if (!classes.length) return;
    const chip = (value: string, label: string): HTMLButtonElement => {
      const b = el('button', 'lib-chip', label);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(activeClass === value));
      b.addEventListener('click', () => {
        activeClass = value;
        render();
      });
      return b;
    };
    chips.append(chip('', 'All'), ...classes.map((c) => chip(c, classLabel(c))));
  };

  const render = (): void => {
    renderCrumbs();
    renderTree();
    items = groupFolder(entries, catalogAll());
    if (activeClass && !classesOf(items, catalogAll(), classOf).includes(activeClass)) activeClass = '';
    if (selected && !items.some((i) => itemPath(i) === selected)) selected = null;
    renderChips();
    renderDetails();
    up.disabled = !cwd || cwd === root;
    back.disabled = at <= 0;
    forward.disabled = at >= trail.length - 1;
    reload.disabled = !cwd;
    search.disabled = !cwd;
    const all = catalogAll();
    const shown = items.filter((item) => {
      if (activeClass && !itemHasClass(item, all, classOf, activeClass)) return false;
      return !query || itemName(item).toLowerCase().includes(query);
    });
    observer?.disconnect();
    grid.replaceChildren(...shown.map(tile));
    for (const li of grid.children) {
      const thumbPath = (li as HTMLElement).dataset.thumbPath;
      if (!thumbPath || !cb.catalog) continue;
      if (observer) observer.observe(li);
      else requestThumb(li as HTMLElement);
    }
    const msg =
      !root ? 'Choose a folder with .ifcx files to use as the library'
      : error ? error
      : !entries.length ? 'No .ifcx files in this folder'
      : !shown.length ? 'No results'
      : null;
    empty.textContent = msg ?? '';
    empty.hidden = msg === null;
    grid.hidden = msg !== null;
  };

  // clic en el hueco de la rejilla: sin ficha elegida
  main.addEventListener('click', () => select(null));

  let timer: ReturnType<typeof setTimeout> | undefined;
  search.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      query = search.value.trim().toLowerCase();
      render();
    }, SEARCH_DEBOUNCE_MS);
  });

  /** A record arrived: refresh the chips and the thumbnail of the affected tiles. */
  const onCard = (path: string): void => {
    renderChips();
    for (const li of grid.children) {
      const t = li as HTMLElement;
      if (t.dataset.thumbPath !== path) continue;
      const thumb = cb.catalog?.record(path)?.thumb;
      if (thumb) paintThumb(t, thumb);
    }
    if (selected) {
      const item = itemFor(selected);
      if (item && previewFile(item) === path) renderDetails();
    }
  };

  if (cb.catalog) {
    cb.catalog.subscribe({
      onCard,
      onFiles: () => render(),
    });
  }

  const panel: LibraryPanel = {
    async setFolder(dir) {
      root = dir;
      cwd = null;
      trail = [];
      at = -1;
      selected = null;
      activeClass = '';
      subdirs.clear();
      expanded.clear();
      if (dir) await go(dir);
      else await load();
    },
    setEnabled(on) {
      if (enabled === on) return;
      enabled = on;
      render();
    },
    refresh: load,
  };
  render();
  return panel;
}
