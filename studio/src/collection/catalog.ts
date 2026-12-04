// Shared catalog of the library: the list of .ifcx under the root, the card record of each one and a
// single background thumbnail queue. It touches neither the DOM nor the disk: it asks for the list, the
// indexer and the thumbnail renderer. Both the Collection screen and the Library panel use it, so a
// thumbnail or an indexed card is not computed twice.
import type { IfcxFile } from '../ifcx/types';
import type { LibraryEntry } from '../library/librarypanel';
import { cardKey, type CardRecord, type CardStore } from './store';
import type { Indexer, IndexerDeps } from './indexer';
import type { CardInfo } from './cardinfo';
import { scanLibrary, type ScanResult } from './scan';

export interface CatalogDeps {
  store: CardStore;
  createIndexer(handlers: Pick<IndexerDeps, 'onCard' | 'onProgress'>): Indexer;
  renderThumb(file: IfcxFile): string | null;
  list(dir: string): Promise<LibraryEntry[]>;
  scan?(dir: string): Promise<ScanResult>;
}

export interface CatalogEvents {
  onCard?(path: string, rec: CardRecord): void;
  onProgress?(done: number, total: number): void;
  /** The root changed or its scan finished. */
  onFiles?(): void;
}

export interface LibraryCatalog {
  readonly root: string | null;
  /** Scans and starts the background index; the same root again is a no-op unless `force`. Resolves after the scan. */
  setRoot(dir: string | null, force?: boolean): Promise<void>;
  files(): LibraryEntry[];
  scanError(): string | null;
  complete(): boolean;
  record(path: string): CardRecord | undefined;
  subscribe(ev: CatalogEvents): () => void;
  /** Cached thumb, else queued render (one at a time). Resolves null when no mesh, on error, on root change, or when `wanted()` turns false before its turn. */
  thumb(path: string, wanted?: () => boolean): Promise<string | null>;
  load(path: string): Promise<IfcxFile>;
  /** Files in the same folder as `path` (for "size i of n"). */
  peers(path: string): LibraryEntry[];
  /** Largest width/depth/height among indexed files with meshes. */
  statMax(): CardInfo['dims'];
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Folder that contains `path` (the path itself if it has no separator). */
const parentOf = (path: string): string => {
  const i = path.replace(/[\\/]+$/, '').lastIndexOf(path.includes('\\') ? '\\' : '/');
  return i > 0 ? path.slice(0, i) : path;
};

export function createCatalog(deps: CatalogDeps): LibraryCatalog {
  let rootDir: string | null = null;
  let files: LibraryEntry[] = [];
  let scanErr: string | null = null;
  let done = false;
  /** Each setRoot invalidates what the previous scan and pass were doing. */
  let ticket = 0;
  /** Pass whose cards are accepted; it lags the ticket while the new root is being scanned. */
  let pass = -1;

  const records = new Map<string, CardRecord>();
  const entries = new Map<string, LibraryEntry>();
  const subs = new Set<CatalogEvents>();

  const emit = <K extends keyof CatalogEvents>(name: K, ...args: Parameters<NonNullable<CatalogEvents[K]>>): void => {
    for (const s of subs) {
      const fn = s[name] as ((...a: Parameters<NonNullable<CatalogEvents[K]>>) => void) | undefined;
      fn?.(...args);
    }
  };

  const indexer: Indexer = deps.createIndexer({
    onCard(path, rec) {
      if (pass !== ticket) return;
      records.set(path, rec);
      emit('onCard', path, rec);
    },
    onProgress(d, total) {
      if (pass !== ticket) return;
      done = d >= total;
      emit('onProgress', d, total);
    },
  });

  let queue: Promise<void> = Promise.resolve();

  const catalog: LibraryCatalog = {
    get root() {
      return rootDir;
    },

    async setRoot(dir, force = false) {
      if (dir === rootDir && !force) return;
      const t = ++ticket;
      pass = -1;
      indexer.cancel();
      rootDir = dir;
      files = [];
      scanErr = null;
      done = false;
      records.clear();
      entries.clear();
      if (dir) {
        try {
          const r = await (deps.scan ? deps.scan(dir) : scanLibrary(dir, deps.list));
          if (t !== ticket) return;
          files = r.files;
        } catch (e) {
          if (t !== ticket) return;
          scanErr = message(e);
        }
      }
      if (t !== ticket) return;
      files.forEach((f) => entries.set(f.path, f));
      done = !dir || !files.length;
      pass = t;
      emit('onFiles');
      if (dir && files.length) indexer.run(files, dir);
    },

    files: () => files,
    scanError: () => scanErr,
    complete: () => done,
    record: (path) => records.get(path),

    subscribe(ev) {
      subs.add(ev);
      return () => subs.delete(ev);
    },

    async thumb(path, wanted) {
      const entry = entries.get(path);
      if (!entry) return null;
      const rec = records.get(path);
      if (rec?.thumb) return rec.thumb;
      if (rec?.info && rec.info.meshes === 0) return null;
      const t = ticket;
      let result: string | null = null;
      // .catch: one failed read must not leave the shared queue rejected for every later thumbnail
      queue = queue.then(async () => {
        if (t !== ticket) return;
        if (wanted && !wanted()) return;
        const cached = await deps.store.get(cardKey(entry)).catch(() => undefined);
        if (t !== ticket) return;
        if (cached?.thumb) {
          result = cached.thumb;
          records.set(path, { ...records.get(path), thumb: cached.thumb });
          return;
        }
        const current = records.get(path);
        if (current?.info && current.info.meshes === 0) return;
        try {
          const url = deps.renderThumb(await indexer.load(path));
          if (!url || t !== ticket) return;
          if (wanted && !wanted()) return;
          result = url;
          records.set(path, { ...records.get(path), thumb: url });
          await deps.store.put(cardKey(entry), { thumb: url });
        } catch {
          /* without a thumbnail: the tile keeps the cube */
        }
      }).catch(() => {});
      await queue;
      return result;
    },

    load: (path) => indexer.load(path),

    peers(path) {
      const dir = parentOf(path);
      return files.filter((f) => parentOf(f.path) === dir);
    },

    statMax() {
      const max: CardInfo['dims'] = {};
      for (const r of records.values()) {
        if (!r.info || r.info.meshes === 0) continue;
        for (const k of ['width', 'depth', 'height'] as const) {
          const v = r.info.dims[k];
          if (v !== undefined && v > (max[k] ?? 0)) max[k] = v;
        }
      }
      return max;
    },
  };

  return catalog;
}
