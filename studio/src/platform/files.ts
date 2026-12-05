// File access of the application behind an interchangeable interface: desktop (Tauri) or web
// (memory + network). The disk modules delegate here and keep their signatures.
import { desktopFiles } from './desktop-files';
import { isWeb } from './env';
import { webFiles } from './web-files';

export interface FileEntry {
  name: string;
  /** Ruta absoluta. */
  path: string;
  isDir: boolean;
  /** Last modification, ms since the Unix epoch (0 if unknown). */
  mtime?: number;
  /** Size in bytes (only `listAll` gives it). */
  size?: number;
  /** URL of a pre-rendered image (only `examples` gives it). */
  thumbnail?: string;
}

export interface PickFilter {
  name: string;
  extensions: string[];
}

export interface Files {
  readText(path: string): Promise<string>;
  readBinary(path: string): Promise<Uint8Array>;
  /** The raw bytes of an .ifcx (desktop: no JSON string over IPC). Optional: without it, readText. */
  readIfcxBytes?(path: string): Promise<Uint8Array>;
  writeText(path: string, text: string): Promise<void>;
  /** Copia un archivo a `dest`, que debe estar dentro de `root`, sin sobrescribir. */
  copyFile(src: string, dest: string, root: string): Promise<void>;
  /** Crea una carpeta nueva dentro de `root`. */
  makeDir(path: string, root: string): Promise<void>;
  /** Opens a file with the default application of the system (not programs or scripts). */
  openExternal(path: string): Promise<void>;
  /** Everything in a folder (subfolders and files of any type, no hidden ones). */
  listAll(dir: string): Promise<FileEntry[]>;
  exists(path: string): Promise<boolean>;
  mtime(path: string): Promise<number | null>;
  listDir(dir: string): Promise<FileEntry[]>;
  /**
   * The .ifcx of a whole library folder in one call, in the order of a depth walk with `listDir` (in each folder its
   * subfolders before its files). Optional: without it the walk is done with `listDir`, one call per folder.
   */
  scanLibrary?(dir: string): Promise<{ files: FileEntry[]; errors: string[] }>;
  search(dir: string, query: string, limit: number): Promise<FileEntry[]>;
  /** Chosen path, or null if cancelled. On the web, `multiple` also loads the other chosen files. */
  pickOpen(filters: PickFilter[], opts?: { multiple?: boolean }): Promise<string | null>;
  pickSave(suggested: string, filters: PickFilter[]): Promise<string | null>;
  pickFolder(): Promise<string | null>;
  /** Default library folder if the user chose none (desktop: null). */
  defaultLibraryFolder(): string | null;
  /** Default project folder for Documents if the user chose none (desktop: null). */
  defaultProjectFolder(): string | null;
  /** Web demo: keeps a file in the tab's memory without downloading it (an .ifcx converted from an .ifc). */
  keep?(path: string, text: string): Promise<void>;
  /** Example models that Home offers (only the web demo has them). */
  examples?(): Promise<FileEntry[]>;
  /** Web demo: the document the first-run tour opens, so that every mode has something to show; null without one. */
  tourModel?(): Promise<string | null>;
  /**
   * Web demo: the cards of the published library computed at deploy time, by the key of the Collection's cache
   * (records of src/collection/store.ts). {} if there are none.
   */
  libraryCards?(): Promise<Record<string, unknown>>;
}

let current: Files | null = null;

/** The file access of this build mode (created on first use). */
export function files(): Files {
  return (current ??= isWeb() ? webFiles() : desktopFiles());
}

/** For tests: replaces the file access; null goes back to the default one. */
export function setFiles(f: Files | null): void {
  current = f;
}
