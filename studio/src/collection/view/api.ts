import { Collection } from './types';
import type { CollectionContext } from './context';

export function installApi(ctx: CollectionContext): void {
  ctx.canPlace = false;
  ctx.openLarge = (path) =>
    ctx.largeView.open(path, { canPlace: ctx.canPlace, onPlace: ctx.cb.onPlace, onOpen: ctx.cb.onOpen });

  const col: Collection = {
    async setFolder(dir) {
      ctx.active = true;
      ctx.root = dir;
      ctx.files = [];
      ctx.error = null;
      ctx.complete = false;
      ctx.page = 0;
      ctx.records.clear();
      ctx.entries.clear();
      ctx.numbers.clear();
      ctx.cards.clear();
      ctx.wanted.clear();
      ctx.progress.hidden = true;
      await ctx.catalog.setRoot(dir);
      ctx.files = ctx.catalog.files();
      ctx.error = ctx.catalog.scanError();
      ctx.complete = ctx.catalog.complete();
      ctx.files.forEach((f, i) => {
        ctx.entries.set(f.path, f);
        ctx.numbers.set(f.path, i + 1);
        const rec = ctx.catalog.record(f.path);
        if (rec) ctx.records.set(f.path, rec);
      });
      ctx.render();
    },
    setCanPlace(on) {
      ctx.canPlace = on;
      ctx.largeView.setCanPlace(on);
    },
    onShow() {
      ctx.active = true;
      // the thumbnails that were discarded when the screen was hidden are requested again
      for (const [path, c] of ctx.cards) {
        if (!ctx.records.get(path)?.info || ctx.records.get(path)?.thumb || c.querySelector('img') || ctx.wanted.has(path)) continue;
        if (ctx.observer) ctx.observer.observe(c);
        else ctx.requestThumb(path);
      }
      // the index is shared with the Library panel: it is not cancelled or restarted here
    },
    onHide() {
      ctx.active = false;
      ctx.largeView.close();
    },
  };
  ctx.col = col;
}
