// Worker that parses IFCX files: JSON.parse of a file of tens or hundreds of MB no longer blocks the
// main thread. The meshes travel packed (typed arrays) and their buffers are TRANSFERRED, so
// returning the tree costs a fraction of structured cloning (or of parsing it there).
// Linked layers are packed as Float32 (they are only drawn); `lossless` packs without changing a
// value (Float64), for files that may be saved again: the opened document and its imports.
import { parseIfcx } from '../ifcx/layers';
import { packMeshes, packMeshesLossless } from '../ifcx/packed';
import type { IfcxFile } from '../ifcx/types';

/** The text, or its UTF-8 bytes (transferred: decoding them is also off the main thread). */
export interface ParseRequest { id: number; text?: string; bytes?: ArrayBuffer; lossless?: boolean }
export type ParseReply = { id: number; file: IfcxFile; indent: number } | { id: number; error: string };

/** Indentation of the first key of the text (0 if compact): saving keeps the file's own. */
export function indentOf(text: string): number {
  return /^\s*\{\r?\n([ \t]+)"/.exec(text.slice(0, 256))?.[1].length ?? 0;
}

/** Manejador puro: el mismo texto de error que `parseLayer` ('Not a valid IFCX file: …'). */
export function handleParse(msg: ParseRequest): { reply: ParseReply; transfer: ArrayBuffer[] } {
  try {
    const text = msg.text ?? new TextDecoder().decode(msg.bytes);
    const file = parseIfcx(text);
    const transfer = msg.lossless ? packMeshesLossless(file) : packMeshes(file);
    return { reply: { id: msg.id, file, indent: indentOf(text) }, transfer };
  } catch (e) {
    return { reply: { id: msg.id, error: 'Not a valid IFCX file: ' + (e instanceof Error ? e.message : String(e)) }, transfer: [] };
  }
}

// Only inside a worker: on the main thread (and in the tests) importing this module registers nothing.
declare const WorkerGlobalScope: unknown;
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof (WorkerGlobalScope as typeof Object)) {
  const scope = self as unknown as {
    onmessage: ((e: MessageEvent<ParseRequest>) => void) | null;
    postMessage(m: unknown, transfer: Transferable[]): void;
  };
  scope.onmessage = (e) => {
    const { reply, transfer } = handleParse(e.data);
    scope.postMessage(reply, transfer);
  };
}
