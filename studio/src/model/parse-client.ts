// Cliente del worker de parseo (ver parse.worker.ts).
import { revivePacked } from '../ifcx/packed';
import type { IfcxFile } from '../ifcx/types';
import { handleParse, type ParseReply, type ParseRequest } from './parse.worker';

export type WorkerLike = {
  postMessage(m: unknown, transfer?: Transferable[]): void;
  addEventListener(t: 'message', f: (e: MessageEvent) => void): void;
};

/** A parsed file and the indentation of its text (to save it with the same one). */
export interface ParsedIfcx { file: IfcxFile; indent: number }

/** Sends one request to the parser; `bytes` are transferred (the caller no longer has them). */
export type ParserClient = (req: Omit<ParseRequest, 'id'>) => Promise<ParsedIfcx>;

// The `new Worker(new URL(...))` is literal so that Vite emits the worker chunk.
function defaultMake(): WorkerLike {
  return new Worker(new URL('./parse.worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike;
}

type Pending = { resolve(f: ParsedIfcx): void; reject(e: Error): void };

/**
 * Parser client. By default it creates the worker only once and matches the answers by `id`. Con
 * `make` null o sin `Worker` parsea en el hilo principal, con la misma forma de resultado (mallas
 * empaquetadas). Rechaza con `Error('Not a valid IFCX file: …')`.
 */
export function createParserClient(make: (() => WorkerLike) | null = defaultMake): ParserClient {
  if (!make || (make === defaultMake && typeof Worker === 'undefined')) {
    return (req) => settle(handleParse({ id: 0, ...req }).reply);
  }
  let worker: WorkerLike | null = null;
  let next = 1;
  const pending = new Map<number, Pending>();
  const failAll = (msg: string) => {
    for (const p of pending.values()) p.reject(new Error(msg));
    pending.clear();
  };
  const start = (): WorkerLike => {
    const w = make();
    w.addEventListener('message', (e) => {
      const reply = e.data as ParseReply;
      const p = pending.get(reply.id);
      if (!p) return;
      pending.delete(reply.id);
      if ('error' in reply) p.reject(new Error(reply.error));
      else p.resolve({ file: reply.file, indent: reply.indent });
    });
    // a worker that fails (does not load, uncaught exception) rejects what is pending and is recreated on the next one
    const onFail = (e: unknown) => {
      worker = null;
      failAll('Linked file parser failed: ' + ((e as { message?: string })?.message ?? 'unknown error'));
    };
    (w as unknown as EventTarget).addEventListener?.('error', onFail);
    (w as unknown as EventTarget).addEventListener?.('messageerror', onFail);
    return w;
  };
  return (req) =>
    new Promise<ParsedIfcx>((resolve, reject) => {
      const id = next++;
      pending.set(id, { resolve, reject });
      try {
        (worker ??= start()).postMessage({ id, ...req } satisfies ParseRequest, req.bytes ? [req.bytes] : []);
      } catch (e) {
        pending.delete(id);
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
}

/** Parser of linked layers (only drawn: Float32 meshes). */
export function createLinkedParser(make: (() => WorkerLike) | null = defaultMake): (text: string) => Promise<IfcxFile> {
  const client = createParserClient(make);
  return (text) => client({ text }).then((r) => r.file);
}

/**
 * Parser of files that may be saved again: lossless packing, and each packed array serializes back
 * in its original shape (revivePacked).
 */
export function documentParser(client: ParserClient): (src: string | ArrayBuffer) => Promise<ParsedIfcx> {
  return (src) =>
    client(typeof src === 'string' ? { text: src, lossless: true } : { bytes: src, lossless: true }).then((r) => {
      revivePacked(r.file);
      return r;
    });
}

const settle = (r: ParseReply): Promise<ParsedIfcx> =>
  'error' in r ? Promise.reject(new Error(r.error)) : Promise.resolve({ file: r.file, indent: r.indent });
