// Parts: the meshes of the selected element, each with a picker for its material (like the slots of Blender's
// Material Properties). "Whole element" assigns one material to every part.
import type { CatalogEntry } from './catalog';
import type { Part } from './parts';

export interface PartsPanelHandlers {
  /** `parts`: paths of the meshes; `code` null = remove the material. */
  onAssign(parts: string[], code: string | null): void;
  /** The mouse is over the row of a part (null = it left). */
  onHover(part: string | null): void;
  onChooseLibrary?(): void;
}

export interface PartsPanel {
  show(element: { name: string } | null, parts: Part[]): void;
  setActive(part: string | null): void;
  setMaterials(entries: CatalogEntry[]): void;
  setEditable(on: boolean): void;
  /** Footer: notice about the model's own materials (0 = hidden) and whether the library file is missing. */
  setNotice(n: { ownMaterials: number; libraryMissing: boolean }): void;
}

const WHOLE = '*';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function mountPartsPanel(host: HTMLElement, h: PartsPanelHandlers): PartsPanel {
  const root = el('section', 'ws-panel mat-parts');
  root.setAttribute('aria-label', 'Parts');
  const title = el('header', 'ws-panel-title', 'Parts');
  const body = el('div', 'ws-panel-body mat-body');
  const footer = el('div', 'mat-parts-notice');
  root.append(title, body, footer);
  host.replaceChildren(root);

  let element: { name: string } | null = null;
  let parts: Part[] = [];
  let entries: CatalogEntry[] = [];
  let active: string | null = null;
  let editable = true;
  let notice = { ownMaterials: 0, libraryMissing: false };
  /** Row whose picker is open (WHOLE or the path of a part). */
  let open: string | null = null;
  let query = '';
  /** The search box of the open picker, and whether it has to take the focus when it is drawn. */
  let searchBox: HTMLInputElement | null = null;
  let focusSearch = false;

  function close(): void {
    if (open === null) return;
    open = null;
    query = '';
    render();
  }
  // Escape and a click outside the picker close it
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open !== null) {
      e.stopPropagation();
      close();
    }
  });
  document.addEventListener('pointerdown', (e) => {
    if (open === null || !root.isConnected) return;
    const t = e.target instanceof Element ? e.target : null;
    if (!t?.closest('.mat-part-pop, .mat-part-pick')) close();
  });

  const nameOf = (code: string | null) => (code ? entries.find((e) => e.def.code === code)?.def.name ?? code : null);

  function assign(row: string, code: string | null): void {
    open = null;
    query = '';
    h.onAssign(row === WHOLE ? parts.map((p) => p.path) : [row], code);
    render();
  }

  function popover(row: string): HTMLElement {
    const pop = el('div', 'mat-part-pop');
    const search = el('input', 'mat-part-search');
    search.type = 'search';
    search.placeholder = 'Search materials';
    search.setAttribute('aria-label', 'Search materials');
    search.value = query;
    searchBox = search;
    const options = el('div', 'mat-part-options');
    function list(): void {
      const q = query.trim().toLowerCase();
      options.replaceChildren();
      const none = el('button', 'mat-part-opt', 'No material');
      none.type = 'button';
      none.addEventListener('click', () => assign(row, null));
      options.append(none);
      for (const e of entries) {
        if (q && !e.def.name.toLowerCase().includes(q) && !e.def.code.toLowerCase().includes(q)) continue;
        const b = el('button', 'mat-part-opt');
        b.type = 'button';
        const dot = el('span', 'mat-part-swatch');
        dot.style.background = e.def.color;
        b.append(dot, el('span', undefined, e.def.name));
        if (e.pending) b.append(el('span', 'mat-part-pending', 'not imported yet'));
        b.addEventListener('click', () => assign(row, e.def.code));
        options.append(b);
      }
    }
    search.addEventListener('input', () => {
      query = search.value;
      list(); // only the list is redrawn: the search box keeps focus
    });
    list();
    pop.append(search, options);
    return pop;
  }

  function line(rowId: string, label: string, color: string | null, code: string | null, tip?: string): HTMLElement {
    const row = el('div', 'mat-part-row');
    row.dataset.part = rowId;
    if (tip) row.title = tip;
    if (rowId === active) row.setAttribute('aria-current', 'true');
    const swatch = el('span', 'mat-part-swatch');
    if (color) swatch.style.background = color;
    const pickBtn = el('button', 'mat-part-pick', nameOf(code) ?? 'Choose…');
    pickBtn.type = 'button';
    pickBtn.disabled = !editable;
    pickBtn.addEventListener('click', () => {
      if (!editable) return;
      open = open === rowId ? null : rowId;
      query = '';
      focusSearch = open !== null;
      render();
    });
    row.append(swatch, el('span', 'mat-part-label', label), pickBtn);
    row.addEventListener('mouseenter', () => h.onHover(rowId === WHOLE ? null : rowId));
    row.addEventListener('mouseleave', () => h.onHover(null));
    const wrap = el('div', 'mat-part-line');
    wrap.append(row);
    if (open === rowId && editable) wrap.append(popover(rowId));
    return wrap;
  }

  function render(): void {
    // a redraw keeps the focus of the search box (typing must not be interrupted by a refresh)
    focusSearch ||= searchBox !== null && document.activeElement === searchBox;
    searchBox = null;
    title.textContent = element ? `Parts — ${element.name}` : 'Parts';
    body.replaceChildren();
    if (!element || !parts.length) {
      body.append(el('p', 'mat-empty', 'Click a part of an element to give it a material.'));
    } else {
      const shared = new Set(parts.map((p) => p.materialCode));
      body.append(line(WHOLE, 'Whole element', null, shared.size === 1 ? [...shared][0] : null));
      for (const p of parts) body.append(line(p.path, p.label, p.color, p.materialCode, p.name));
    }
    footer.replaceChildren();
    footer.hidden = !notice.ownMaterials && !notice.libraryMissing;
    if (notice.ownMaterials) footer.append(el('p', undefined, `This model defines its own materials (${notice.ownMaterials})`));
    if (notice.libraryMissing) {
      const b = el('button', 'mat-btn', 'Choose materials file…');
      b.type = 'button';
      b.addEventListener('click', () => h.onChooseLibrary?.());
      footer.append(b);
    }
    if (focusSearch && searchBox) {
      const box = searchBox as HTMLInputElement;
      box.focus();
      // the picker opens in the list, below its row: it is scrolled into view so it is not lost at the bottom
      box.closest('.mat-part-pop')?.scrollIntoView?.({ block: 'nearest' });
    }
    focusSearch = false;
  }
  render();

  return {
    show(next, list) {
      element = next;
      parts = list;
      if (active && !list.some((p) => p.path === active)) active = null;
      open = null;
      render();
    },
    setActive(part) {
      active = part;
      render();
    },
    setMaterials(next) {
      entries = next;
      render();
    },
    setEditable(on) {
      editable = on;
      if (!on) open = null;
      render();
    },
    setNotice(n) {
      notice = n;
      render();
    },
  };
}
