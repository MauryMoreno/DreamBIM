
import type { IfcxFile } from '../../ifcx/types';
import type { LibraryCatalog } from '../../collection/catalog';
import type { CardViewer } from '../../collection/view/types';

export interface LibraryEntry {
  name: string;
  /** Ruta absoluta. */
  path: string;
  isDir: boolean;
  /** Last modification, ms since the Unix epoch (0 if unknown). */
  mtime?: number;
}

/** What the panel needs from the shared catalog (without it the panel works as before). */
export type PanelCatalog = Pick<LibraryCatalog, 'files' | 'record' | 'subscribe' | 'thumb'>;

export interface LibraryCallbacks {
  /** Folder dialog; null if cancelled. */
  chooseFolder(): Promise<string | null>;
  /** Contenido de una carpeta (lanza si no se puede leer). */
  list(dir: string): Promise<LibraryEntry[]>;
  /** The root folder changed (to remember it between sessions). */
  onFolderChange?(dir: string | null): void;
  /** Doble clic o Enter sobre un archivo: enlazarlo. */
  onActivate(path: string): void;
  /** Opens the Collection screen (the cards as trading cards); without this the button does not appear. */
  onOpenCollection?(): void;
  /** Index and thumbnail cache shared with the Collection: thumbnails, folder counts and type chips. */
  catalog?: PanelCatalog;
  /** Live preview in the details column (one viewer, created on first selection). */
  preview?: { createViewer(host: HTMLElement): CardViewer; load(path: string): Promise<IfcxFile> };
  /** Full view; when present, double click / Enter on a file opens it instead of onActivate. `canPlace` is the panel's enabled state. */
  openLarge?(path: string, canPlace: boolean): void;
}

export interface LibraryPanel {
  /** Root folder of the library (null: none). Resolves once it has been listed. */
  setFolder(dir: string | null): Promise<void>;
  /** Sin documento abierto las fichas no se arrastran ni se activan. */
  setEnabled(on: boolean): void;
  /** Vuelve a leer la carpeta en curso. */
  refresh(): Promise<void>;
}
