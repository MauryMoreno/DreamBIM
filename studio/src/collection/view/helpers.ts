

export const SEARCH_DEBOUNCE_MS = 150;

/** Cards per page: with thousands of cards, the DOM and the thumbnails are limited to what is seen. */
export const PAGE_SIZE = 60;

/** At most one repaint of the grid every so often, even if cards keep arriving. */
export const RENDER_INTERVAL_MS = 100;

export const ALL = '';

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text; // always text: the names come from the disk
  return e;
}

export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Leaves exactly `nodes`, in that order, as the children of `parent`, touching only what changes: a card that stays
 * in its place is not taken out of the DOM. While the cards are arriving the grid is repainted often, and taking a
 * card out between the press and the release of the mouse cancels the click.
 */
export function syncChildren(parent: Element, nodes: Element[]): void {
  for (let i = 0; i < nodes.length; i++) {
    const at = parent.children[i];
    if (at !== nodes[i]) parent.insertBefore(nodes[i], at ?? null);
  }
  while (parent.children.length > nodes.length) parent.lastElementChild!.remove();
}

/** Fills a <select> with "All" and `values`, keeping the choice if it still exists. */
export function fillSelect(sel: HTMLSelectElement, label: string, values: string[], text: (v: string) => string = (v) => v): void {
  const key = values.join('\n');
  if (sel.dataset.options === key) return;
  // the user is choosing in it: filling it now would close it; it is filled when it loses the focus
  if (document.activeElement === sel) return;
  const prev = sel.value;
  sel.dataset.options = key;
  const option = (value: string, text: string) => {
    const o = document.createElement('option');
    o.value = value;
    o.textContent = text;
    return o;
  };
  sel.replaceChildren(option(ALL, label), ...values.map((v) => option(v, text(v))));
  sel.value = values.includes(prev) ? prev : ALL;
}
