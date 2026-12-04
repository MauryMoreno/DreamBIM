// File and folder dialogs that warn with a toast if they cannot be opened.

import { pickFolder, pickLibraryFolder } from '../library/disk';
import { errorMessage, pickIfcPath, pickPath } from '../model/open';
import { toast } from '../shell/toast';

async function orWarn(pick: () => Promise<string | null>): Promise<string | null> {
  try {
    return await pick();
  } catch (e) {
    toast(`Could not open the dialog: ${errorMessage(e)}`, 'error');
    return null;
  }
}

/** Open dialog for .ifcx (and .ifc with `ifc`). null if cancelled or it fails (already reported). */
export const pickModelOrWarn = (opts: { ifc?: boolean } = {}): Promise<string | null> => orWarn(() => pickPath(opts));

/** Open dialog for one .ifc. null if cancelled or it fails (already reported). */
export const pickIfcOrWarn = (): Promise<string | null> => orWarn(pickIfcPath);

/** Folder dialog. null if cancelled or it fails (already reported). */
export const pickFolderOrWarn = (): Promise<string | null> => orWarn(pickFolder);

/** Library folder dialog (web: the example library). null if cancelled or it fails (already reported). */
export const pickLibraryFolderOrWarn = (): Promise<string | null> => orWarn(pickLibraryFolder);
