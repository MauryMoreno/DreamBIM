// Cache of the cards: data of the file (CardInfo) and thumbnail, by path + modification date.
// In IndexedDB so it survives between sessions; without it (or if it fails) it stays in memory.
import type { LibraryEntry } from '../library/librarypanel';
import type { CardInfo } from './cardinfo';

export interface CardRecord {
  info?: CardInfo;
  /** Mensaje de un archivo que no se pudo leer o analizar. */
  error?: string;
  /** Miniatura como data URL. */
  thumb?: string;
}

export interface CardStore {
  get(key: string): Promise<CardRecord | undefined>;
  /** Several keys at once (one IndexedDB transaction): only those found are in the result. */
  getMany(keys: string[]): Promise<Map<string, CardRecord>>;
  /** Fusiona con lo que ya hubiera bajo la clave. */
  put(key: string, rec: CardRecord): Promise<void>;
}

/** Cambia si el archivo cambia en disco. */
export const cardKey = (e: LibraryEntry): string => `${e.path}|${e.mtime ?? 0}`;

export function memoryStore(): CardStore {
  const m = new Map<string, CardRecord>();
  return {
    async get(key) {
      return m.get(key);
    },
    async getMany(keys) {
      const out = new Map<string, CardRecord>();
      for (const k of keys) {
        const r = m.get(k);
        if (r) out.set(k, r);
      }
      return out;
    },
    async put(key, rec) {
      m.set(key, { ...m.get(key), ...rec });
    },
  };
}

/**
 * A store that, before its first read, is filled with `seed` (the cards computed at deploy time on the web). The seed
 * is requested only once and only when it is first needed; if it fails, the store simply starts empty.
 */
export function seededStore(base: CardStore, seed: () => Promise<Record<string, CardRecord>>): CardStore {
  let ready: Promise<void> | null = null;
  const fill = (): Promise<void> =>
    (ready ??= seed()
      .then(async (recs) => {
        for (const [k, r] of Object.entries(recs)) if (r && (r.info || r.error)) await base.put(k, r);
      })
      .catch(() => {}));
  return {
    async get(key) {
      await fill();
      return base.get(key);
    },
    async getMany(keys) {
      await fill();
      return base.getMany(keys);
    },
    async put(key, rec) {
      await fill();
      return base.put(key, rec);
    },
  };
}

const STORE = 'cards';

const wrap = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

export function indexedDbStore(dbName = 'ifcx-studio.collection.v2'): CardStore {
  const fallback = memoryStore();
  let db: Promise<IDBDatabase | null> | null = null;
  const open = (): Promise<IDBDatabase | null> =>
    (db ??= new Promise((resolve) => {
      try {
        const req = indexedDB.open(dbName, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null); // sin IndexedDB
      }
    }));
  return {
    async get(key) {
      const d = await open();
      if (!d) return fallback.get(key);
      try {
        return (await wrap(d.transaction(STORE).objectStore(STORE).get(key))) as CardRecord | undefined;
      } catch {
        return fallback.get(key);
      }
    },
    async getMany(keys) {
      const d = await open();
      if (!d) return fallback.getMany(keys);
      try {
        // all the requests in one read transaction: 1000+ separate transactions take seconds
        const os = d.transaction(STORE).objectStore(STORE);
        const found = await Promise.all(keys.map((k) => wrap(os.get(k)) as Promise<CardRecord | undefined>));
        const out = new Map<string, CardRecord>();
        found.forEach((r, i) => r && out.set(keys[i], r));
        return out;
      } catch {
        return fallback.getMany(keys);
      }
    },
    async put(key, rec) {
      const d = await open();
      if (!d) return fallback.put(key, rec);
      try {
        // read and merge in the same transaction, so two puts of the same key do not lose each other's fields
        const os = d.transaction(STORE, 'readwrite').objectStore(STORE);
        const prev = (await wrap(os.get(key))) as CardRecord | undefined;
        await wrap(os.put({ ...prev, ...rec }, key));
      } catch {
        await fallback.put(key, rec);
      }
    },
  };
}
