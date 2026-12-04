import { el } from './helpers';
import { renderCard, renderErrorCard } from '../card';
import type { CollectionContext } from './context';

export function installThumbs(ctx: CollectionContext): void {
  // --- thumbnails: they are requested when the card enters the screen and the catalog draws them one by one ----
  const wanted = new Set<string>();
  ctx.wanted = wanted;

  /** Visible: oculta, no se dibujan miniaturas ni responde a Esc. Se activa con setFolder u onShow. */
  ctx.active = false;

  const setThumb = (path: string, url: string): void => {
    const art = ctx.cards.get(path)?.querySelector('.card-art');
    if (!art || art.querySelector('img')) return;
    const img = el('img', 'card-thumb');
    img.src = url;
    img.alt = '';
    img.draggable = false;
    art.append(img);
  };
  ctx.setThumb = setThumb;

  const requestThumb = (path: string): void => {
    if (wanted.has(path) || ctx.records.get(path)?.thumb) return;
    wanted.add(path);
    void ctx.catalog
      .thumb(path, () => ctx.active && !!ctx.cards.get(path)?.isConnected)
      .then((url) => {
        wanted.delete(path);
        if (!url) return;
        ctx.records.set(path, { ...ctx.records.get(path), thumb: url });
        setThumb(path, url);
      })
      .catch(() => wanted.delete(path));
  };
  ctx.requestThumb = requestThumb;

  const observer =
    typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver((list) => {
          for (const o of list) {
            if (!o.isIntersecting) continue;
            observer?.unobserve(o.target);
            const path = (o.target as HTMLElement).dataset.path;
            if (path) requestThumb(path);
          }
        });
  ctx.observer = observer;

  const cardFor = (path: string): HTMLElement | null => {
    const rec = ctx.records.get(path);
    const entry = ctx.entries.get(path);
    if (!rec || !entry) return null;
    let c = ctx.cards.get(path);
    if (!c) {
      c = rec.info ? renderCard(rec.info, 'small', { thumb: rec.thumb, number: ctx.numbers.get(path) }) : renderErrorCard(entry.name, rec.error ?? '');
      c.dataset.path = path;
      c.tabIndex = 0;
      c.setAttribute('role', 'button');
      ctx.cards.set(path, c);
      if (rec.info) {
        c.addEventListener('click', () => ctx.openLarge(path));
        c.addEventListener('keydown', (k) => {
          if (k.key !== 'Enter') return;
          k.preventDefault();
          ctx.openLarge(path);
        });
        if (observer) observer.observe(c);
        else requestThumb(path);
      }
    }
    return c;
  };
  ctx.cardFor = cardFor;
}
