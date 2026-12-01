// "Price from…": a popover over the list of UPAs and inputs an imported prices file gives to the model. The filter
// matches code or description; a row chosen with Enter or a click answers its option, Escape or a click outside, null. UI.
import { quantity } from './format';
import type { PriceOption } from './reference';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const line = (o: PriceOption): string => `${o.code} · ${o.description} · ${o.unit} · ${quantity(o.price)}`;

/** Resolves the chosen option, or null if it was cancelled. Only one popover at a time. */
export function pickPrice(anchor: HTMLElement, options: PriceOption[], current: string | null): Promise<PriceOption | null> {
  document.querySelector('.price-picker')?.remove();
  return new Promise((resolve) => {
    const pop = el('div', 'price-picker');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Price from');
    const filter = el('input', 'price-picker-filter');
    filter.type = 'search';
    filter.placeholder = 'Filter by code or description';
    filter.setAttribute('aria-label', 'Filter prices');
    const list = el('div', 'price-picker-list');
    pop.append(filter, list);

    let settled = false;
    const finish = (o: PriceOption | null) => {
      if (settled) return;
      settled = true;
      pop.remove();
      document.removeEventListener('pointerdown', outside, true);
      resolve(o);
    };
    const visible = (): PriceOption[] => {
      const q = filter.value.trim().toLowerCase();
      return !q ? options : options.filter((o) => o.code.toLowerCase().includes(q) || o.description.toLowerCase().includes(q));
    };
    const render = (): void => {
      list.replaceChildren(...visible().map((o) => {
        const row = el('button', 'price-picker-row', line(o));
        row.type = 'button';
        row.title = o.path;
        if (o.path === current) row.setAttribute('aria-selected', 'true');
        row.addEventListener('click', () => finish(o));
        return row;
      }));
    };
    const first = (): void => {
      const o = visible()[0];
      if (o) finish(o);
    };
    const outside = (e: Event) => {
      if (!pop.contains(e.target as Node)) finish(null);
    };
    filter.addEventListener('input', render);
    filter.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        first();
      }
    });
    pop.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        finish(null);
      }
    });

    render();
    document.body.append(pop);
    // it opens under the button that called it, kept inside the window
    const at = anchor.getBoundingClientRect();
    pop.style.position = 'fixed';
    pop.style.left = `${Math.max(4, Math.min(at.left, window.innerWidth - 420))}px`;
    pop.style.top = `${at.bottom + 4}px`;
    document.addEventListener('pointerdown', outside, true);
    filter.focus();
  });
}
