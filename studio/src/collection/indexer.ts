// Background indexer of the Collection: it analyzes the cards one by one (with the worker parser)
// and stores in the cache the data of each card. Those already in the cache with the same date are not read.
//
// So that opening the library is fast:
// - the cache is read all at once and every card already in it is delivered before reading any file;
// - `load` (thumbnails, big card) goes ahead of the background pass: the pass waits while a load is pending;
// - the files just parsed are kept for a moment, so the thumbnail of a card just indexed does not read
//   and parse its file again.
import type { IfcxFile } from '../ifcx/types';
import type { LibraryEntry } from '../library/librarypanel';
import { cardInfo } from './cardinfo';
import { cardKey, type CardRecord, type CardStore } from './store';

export interface Indexer {
  /** Indexa `files`, de una en una; cancela la pasada anterior. */
  run(files: LibraryEntry[], root: string): void;
  cancel(): void;
  /** Reads and analyzes a card (thumbnail or big card); it does not go through the cache of cards. */
  load(path: string): Promise<IfcxFile>;
}

export interface IndexerDeps {
  store: CardStore;
  readText(path: string): Promise<string>;
  parse(text: string): Promise<IfcxFile>;
  /** Ready card, from the cache or just computed. */
  onCard(path: string, rec: CardRecord): void;
  onProgress(done: number, total: number): void;
}

/** Parsed files kept for reuse: at most this many, and this many characters of source between all of them. */
export const RECENT_MAX = 64;
export const RECENT_MAX_CHARS = 24_000_000;
/** After the last load the pass waits this long before going on: the thumbnails come one after another. */
export const IDLE_GRACE_MS = 40;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function createIndexer(deps: IndexerDeps): Indexer {
  /** Each pass invalidates the previous ones. */
  let ticket = 0;

  // --- recently parsed files (LRU by insertion order of the Map) -------------------------------
  const recent = new Map<string, { file: IfcxFile; chars: number }>();
  let recentChars = 0;
  const remember = (path: string, file: IfcxFile, chars: number): void => {
    const old = recent.get(path);
    if (old) {
      recent.delete(path);
      recentChars -= old.chars;
    }
    if (chars > RECENT_MAX_CHARS) return;
    recent.set(path, { file, chars });
    recentChars += chars;
    for (const [k, v] of recent) {
      if (recent.size <= RECENT_MAX && recentChars <= RECENT_MAX_CHARS) break;
      recent.delete(k);
      recentChars -= v.chars;
    }
  };

  /** Parses a file and keeps it among the recent ones. */
  const parseFile = async (path: string): Promise<IfcxFile> => {
    const text = await deps.readText(path);
    const file = await deps.parse(text);
    remember(path, file, text.length);
    return file;
  };

  // --- loads go first: the pass waits while there is one pending -------------------------------
  let loading = 0;
  let idle: (() => void)[] = [];
  const waitIdle = (): Promise<void> => new Promise((r) => idle.push(r));

  const load = async (path: string): Promise<IfcxFile> => {
    const hit = recent.get(path);
    if (hit) {
      recent.delete(path); // most recent use at the end
      recent.set(path, hit);
      return hit.file;
    }
    loading++;
    try {
      return await parseFile(path);
    } finally {
      if (--loading === 0) {
        setTimeout(() => {
          if (loading) return; // another load came meanwhile: its end wakes the pass
          const wake = idle;
          idle = [];
          wake.forEach((f) => f());
        }, IDLE_GRACE_MS);
      }
    }
  };

  return {
    load,
    cancel() {
      ticket++;
    },
    run(files, root) {
      const t = ++ticket;
      void (async () => {
        const keys = files.map(cardKey);
        const cached = await deps.store.getMany(keys);
        if (t !== ticket) return;
        let done = 0;
        const missing: number[] = [];
        files.forEach((e, i) => {
          const rec = cached.get(keys[i]);
          if (rec?.info || rec?.error) {
            deps.onCard(e.path, rec);
            done++;
          } else missing.push(i);
        });
        deps.onProgress(done, files.length);
        for (const i of missing) {
          const e = files[i];
          while (loading) await waitIdle();
          if (t !== ticket) return;
          let rec = cached.get(keys[i]);
          try {
            rec = { ...rec, info: cardInfo(await parseFile(e.path), e.path, root) };
          } catch (err) {
            rec = { error: message(err) };
          }
          if (t !== ticket) return;
          await deps.store.put(keys[i], rec);
          if (t !== ticket) return;
          deps.onCard(e.path, rec);
          deps.onProgress(++done, files.length);
        }
      })();
    },
  };
}
