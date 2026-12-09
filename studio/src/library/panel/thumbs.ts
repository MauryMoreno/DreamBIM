// Thumbnails of the Library panel cards: each card asks for its own when it scrolls into view (or at once
// where there is no IntersectionObserver), from the catalog cache or rendered on demand.
import { el } from './helpers';
import type { PanelCatalog } from './types';

export interface ThumbLoader {
  /** Starts watching the cards of `cards` that carry a thumbnail path (forgetting the previous ones). */
  watch(cards: Iterable<Element>): void;
  /** Paints the cached thumbnail of `path` on its card in `cards`, once the catalog has it. */
  refresh(cards: Iterable<Element>, path: string): void;
}

export function createThumbs(catalog: () => PanelCatalog | undefined): ThumbLoader {
  const paint = (li: HTMLElement, url: string): void => {
    const icon = li.querySelector('.lib-icon');
    if (!icon || icon.querySelector('img')) return;
    icon.querySelector('svg')?.remove();
    const img = el('img', 'lib-thumb');
    img.src = url;
    img.alt = '';
    img.draggable = false;
    icon.prepend(img);
  };

  const request = (li: HTMLElement): void => {
    const path = li.dataset.thumbPath;
    const cat = catalog();
    if (!path || !cat || li.querySelector('img')) return;
    const cached = cat.record(path)?.thumb;
    if (cached) return paint(li, cached);
    void cat
      .thumb(path, () => li.isConnected)
      .then((url) => {
        if (url && li.isConnected) paint(li, url);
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
            request(o.target as HTMLElement);
          }
        });

  return {
    watch(cards) {
      observer?.disconnect();
      if (!catalog()) return;
      for (const li of cards) {
        if (!(li as HTMLElement).dataset.thumbPath) continue;
        if (observer) observer.observe(li);
        else request(li as HTMLElement);
      }
    },
    refresh(cards, path) {
      const thumb = catalog()?.record(path)?.thumb;
      if (!thumb) return;
      for (const li of cards) {
        if ((li as HTMLElement).dataset.thumbPath === path) paint(li as HTMLElement, thumb);
      }
    },
  };
}
