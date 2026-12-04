// Library disk access: list a folder, choose it and remember it.
import { isWeb } from '../platform/env';
import { files } from '../platform/files';
import { errorMessage } from '../model/open';
import { scanLibrary, type ScanResult } from '../collection/scan';
import type { LibraryEntry } from './librarypanel';

const KEY = 'ifcx-studio.library';

/** Subcarpetas y .ifcx de `dir`. Lanza Error con el mensaje del sistema si falla. */
export async function listLibrary(dir: string): Promise<LibraryEntry[]> {
  try {
    return await files().listDir(dir);
  } catch (e) {
    throw new Error(errorMessage(e));
  }
}

/** All the .ifcx under `dir` (see scanLibrary): in one call when the platform can, if not folder by folder. */
export async function scanLibraryFolder(dir: string): Promise<ScanResult> {
  const f = files();
  if (!f.scanLibrary) return scanLibrary(dir, listLibrary);
  try {
    return await f.scanLibrary(dir);
  } catch (e) {
    throw new Error(errorMessage(e));
  }
}

/** Busca .ifcx por nombre bajo `dir`, hasta `limit` resultados. */
export function searchLibrary(dir: string, query: string, limit: number): Promise<LibraryEntry[]> {
  return files().search(dir, query, limit);
}

/** Folder dialog. Returns the path, or null if cancelled. */
export async function pickFolder(): Promise<string | null> {
  return files().pickFolder();
}

/** Library folder dialog. Web: there is nothing to choose, it is always the example project's library. */
export async function pickLibraryFolder(): Promise<string | null> {
  return isWeb() ? files().defaultLibraryFolder() : files().pickFolder();
}

/** Folder chosen in this tab (web: nothing persists); undefined if none was chosen. */
let tabFolder: string | null | undefined;

/** Remembered library folder (a preference of the machine: if it fails, there is none). */
export function savedLibraryFolder(): string | null {
  if (isWeb()) return tabFolder === undefined ? files().defaultLibraryFolder() : tabFolder;
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function saveLibraryFolder(dir: string | null): void {
  if (isWeb()) {
    tabFolder = dir;
    return;
  }
  try {
    if (dir) localStorage.setItem(KEY, dir);
    else localStorage.removeItem(KEY);
  } catch {
    /* no storage: the folder will be asked for again */
  }
}

const MATERIALS_KEY = 'studio.materialsFile';

/** Web: the file chosen in this tab (its contents do not survive a reload, so neither does the choice). */
let tabMaterialsFile: string | null = null;

/** File the user chose as the materials file of the library (this machine); null if none. */
function chosenMaterialsFile(): string | null {
  if (isWeb()) return tabMaterialsFile;
  try {
    return localStorage.getItem(MATERIALS_KEY);
  } catch {
    return null;
  }
}

/** Remembers the materials file chosen by the user (null forgets it and goes back to the library folder). */
export function saveMaterialsLibraryFile(path: string | null): void {
  if (isWeb()) {
    tabMaterialsFile = path;
    return;
  }
  try {
    if (path) localStorage.setItem(MATERIALS_KEY, path);
    else localStorage.removeItem(MATERIALS_KEY);
  } catch {
    /* no storage: it will be asked for again */
  }
}

/**
 * The materials file of the library: the one the user chose or, if none, MATERIALS/material-catalog.ifcx of the
 * library folder (inside a folder called 06_LIBRARY or library, or in its library subfolder). null without a folder.
 */
export function materialsLibraryFile(): string | null {
  const chosen = chosenMaterialsFile();
  if (chosen) return chosen;
  const dir = savedLibraryFolder()?.replace(/[\\/]+$/, '');
  if (!dir) return null;
  const inLibrary = /(^|[\\/])(06_)?library$/i.test(dir);
  return `${dir}${inLibrary ? '' : '/06_LIBRARY'}/MATERIALS/material-catalog.ifcx`;
}
