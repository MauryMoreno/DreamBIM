// Reading and parsing of an .ifcx that may be saved again (the opened document, its imports). With a
// parser installed (the app installs the worker one at start), the file is read as bytes where the
// platform allows it and decoded, parsed and packed off the main thread; without one (tests, scripts)
// it is read as text and parsed here, as always.
import { parseIfcx } from '../ifcx/layers';
import { files } from '../platform/files';
import type { ParsedIfcx } from './parse-client';
import { indentOf } from './parse.worker';

export class InvalidModelError extends Error {}

type DocumentParser = (src: string | ArrayBuffer) => Promise<ParsedIfcx>;
let offThread: DocumentParser | null = null;

/** Installs (or removes, with null) the parser that works off the main thread. */
export function setDocumentParser(p: DocumentParser | null): void {
  offThread = p;
}

const INVALID = 'Not a valid IFCX file: ';

/** Reads and parses `path`. Rejects with InvalidModelError if it is not IFCX, with the read error otherwise. */
export async function readIfcx(path: string): Promise<ParsedIfcx> {
  const parser = offThread;
  if (!parser) {
    const text = await files().readText(path);
    try {
      return { file: parseIfcx(text), indent: indentOf(text) };
    } catch (e) {
      throw new InvalidModelError(INVALID + (e instanceof Error ? e.message : String(e)));
    }
  }
  const src = (await readBytes(path)) ?? (await files().readText(path));
  return parser(src).catch((e: unknown) => {
    const msg = e instanceof Error ? e.message : String(e);
    throw msg.startsWith(INVALID) ? new InvalidModelError(msg) : e;
  });
}

/** The bytes of the file as a buffer of its own (it is transferred), or null if the platform cannot. */
async function readBytes(path: string): Promise<ArrayBuffer | null> {
  const read = files().readIfcxBytes;
  if (!read) return null;
  try {
    const b = await read(path);
    return b.byteOffset === 0 && b.byteLength === b.buffer.byteLength ? (b.buffer as ArrayBuffer) : (b.slice().buffer as ArrayBuffer);
  } catch {
    return null; // an older desktop build without the command: the text, as before
  }
}
