// Folder tree and breadcrumb of the Library panel: the root, its subfolders and the folders the user
// has opened. It only paints and notifies; reading the subfolders is done by the `list` it receives.
import type { LibraryEntry } from './types';
import { button, el, parts, sep } from './helpers';
import { svgIcon } from '../../shell/icons';

export interface TreeDeps {
  tree: HTMLElement;
  crumbs: HTMLElement;
  root(): string | null;
  cwd(): string | null;
  /** Subfolders already read, by folder. */
  subdirs: Map<string, LibraryEntry[]>;
  /** Folders expanded in the tree. */
  expanded: Set<string>;
  list(dir: string): Promise<LibraryEntry[]>;
  go(path: string): void;
}

export interface TreeView {
  renderCrumbs(): void;
  renderTree(): void;
  loadSubdirs(dir: string): Promise<void>;
}

export function createTree(deps: TreeDeps): TreeView {
  const renderCrumbs = (): void => {
    const root = deps.root();
    const cwd = deps.cwd();
    deps.crumbs.replaceChildren();
    if (!root || !cwd) return;
    // the root with its name and, below it, each subfolder down to the current one
    const rel = parts(cwd).slice(parts(root).length);
    const s = sep(root);
    const trailOf = [{ label: parts(root).at(-1) ?? root, path: root }];
    rel.forEach((name, i) => trailOf.push({ label: name, path: root + s + rel.slice(0, i + 1).join(s) }));
    trailOf.forEach((c, i) => {
      if (i) deps.crumbs.append(el('span', 'lib-crumb-sep', '›'));
      const last = i === trailOf.length - 1;
      const b = el('button', 'lib-crumb', c.label);
      b.type = 'button';
      b.title = c.path;
      b.disabled = last;
      if (last) b.setAttribute('aria-current', 'location');
      else b.addEventListener('click', () => deps.go(c.path));
      deps.crumbs.append(b);
    });
  };

  const renderTree = (): void => {
    const root = deps.root();
    const cwd = deps.cwd();
    deps.tree.replaceChildren();
    if (!root) return;
    const node = (path: string, label: string, depth: number): void => {
      const kids = deps.subdirs.get(path);
      const open = deps.expanded.has(path);
      const row = el('div', 'lib-node');
      row.setAttribute('role', 'treeitem');
      row.style.paddingLeft = `${4 + depth * 14}px`;
      row.classList.toggle('current', path === cwd);
      row.title = path;
      if (kids && !kids.length) row.append(el('span', 'lib-toggle lib-toggle-empty'));
      else {
        row.setAttribute('aria-expanded', String(open));
        const t = button('lib-toggle', open ? '−' : '+', open ? 'Collapse' : 'Expand', () => {
          if (open) deps.expanded.delete(path);
          else {
            deps.expanded.add(path);
            void loadSubdirs(path);
          }
          renderTree();
        });
        t.setAttribute('aria-label', open ? 'Collapse' : 'Expand');
        t.addEventListener('click', (c) => c.stopPropagation());
        row.append(t);
      }
      row.append(svgIcon('folder', 14), el('span', 'lib-node-name', label));
      row.addEventListener('click', () => deps.go(path));
      deps.tree.append(row);
      if (open) for (const d of kids ?? []) node(d.path, d.name, depth + 1);
    };
    node(root, parts(root).at(-1) ?? root, 0);
  };

  /** Reads the subfolders of `dir` for the tree (if they are not already there) and repaints it. */
  const loadSubdirs = async (dir: string): Promise<void> => {
    if (deps.subdirs.has(dir)) return;
    const from = deps.root();
    let dirs: LibraryEntry[] = [];
    try {
      dirs = (await deps.list(dir)).filter((e) => e.isDir);
    } catch {
      /* unreadable: it stays without children */
    }
    if (deps.root() !== from) return; // the library was changed while reading
    deps.subdirs.set(dir, dirs);
    renderTree();
  };

  return { renderCrumbs, renderTree, loadSubdirs };
}
