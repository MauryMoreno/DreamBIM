import type { Viewer } from '../../render/viewer';
import type { LibraryEntry } from '../../library/librarypanel';
import type { LibraryCatalog } from '../catalog';
import type { LargeView } from '../largeview';

export interface CollectionCallbacks {
  list(dir: string): Promise<LibraryEntry[]>;
  /** Folder dialog; null if cancelled. */
  chooseFolder(): Promise<string | null>;
  onFolderChange(dir: string | null): void;
  onBack(): void;
  /** Place the card in the document (the Collection is no longer shown afterwards). */
  onPlace(path: string): void;
  /** Open the card as the document, to edit it (the Collection is no longer shown afterwards). */
  onOpen(path: string): void;
}

/** El visor vivo de la carta grande. */
export type CardViewer = Pick<Viewer, 'setModel' | 'setLod' | 'fit' | 'disposeModel'> & { dispose?(): void };

export interface CollectionDeps {
  /** Scan, records and thumbnails shared with the Library panel. */
  catalog: LibraryCatalog;
  /** The big card overlay shared with the Library panel. */
  largeView: LargeView;
  /** Cards per page (PAGE_SIZE by default): only those of the current page are in the DOM. */
  pageSize?: number;
}

export interface Collection {
  /** Recorre la carpeta y lanza el indexador. Resuelve cuando ya se ha recorrido. */
  setFolder(dir: string | null): Promise<void>;
  /** Sin documento abierto no se puede colocar. */
  setCanPlace(on: boolean): void;
  /** The screen is shown: it resumes the indexing if it was left half done. */
  onShow(): void;
  /** La pantalla se oculta: cierra la carta grande (el indexado sigue para el panel). */
  onHide(): void;
}
