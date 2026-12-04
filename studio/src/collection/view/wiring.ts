import type { CollectionContext } from './context';

export function installWiring(ctx: CollectionContext): void {
  // Esc: clears the search if it has text and, if not, goes back. The big card closes itself in capture phase.
  document.addEventListener('keydown', (k) => {
    if (k.key !== 'Escape' || !ctx.active) return;
    if (k.target === ctx.search && ctx.search.value) {
      ctx.search.value = '';
      ctx.query = '';
      ctx.firstPage();
    } else ctx.cb.onBack();
  });

  const chooseFolder = async (): Promise<void> => {
    let dir: string | null;
    try {
      dir = await ctx.cb.chooseFolder();
    } catch {
      return; // the dialog already notifies on its own
    }
    if (!dir) return;
    await ctx.col.setFolder(dir);
    ctx.cb.onFolderChange(dir);
  };

  ctx.pick.addEventListener('click', () => void chooseFolder());

  ctx.choose.addEventListener('click', () => void chooseFolder());

  ctx.render();
}
