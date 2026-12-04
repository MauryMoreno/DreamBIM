import { beforeEach, describe, expect, it } from 'vitest';
import { materialsLibraryFile, saveLibraryFolder, saveMaterialsLibraryFile } from '../src/library/disk';

describe('materials file of the library', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('without a library folder and without a chosen file there is none', () => {
    expect(materialsLibraryFile()).toBeNull();
  });

  it('it is MATERIALS/material-catalog.ifcx inside a folder called library or 06_LIBRARY', () => {
    saveLibraryFolder('C:\\Proyectos\\Snowdon\\library');
    expect(materialsLibraryFile()).toBe('C:\\Proyectos\\Snowdon\\library/MATERIALS/material-catalog.ifcx');
  });

  it('inside another folder it looks in its 06_LIBRARY subfolder', () => {
    saveLibraryFolder('C:/Proyectos/Snowdon/');
    expect(materialsLibraryFile()).toBe('C:/Proyectos/Snowdon/06_LIBRARY/MATERIALS/material-catalog.ifcx');
  });

  it('the file the user chose wins over the folder, and null forgets it', () => {
    saveLibraryFolder('C:/Proyectos/Snowdon/06_LIBRARY');
    saveMaterialsLibraryFile('D:/otro/mis-materiales.ifcx');
    expect(materialsLibraryFile()).toBe('D:/otro/mis-materiales.ifcx');
    saveMaterialsLibraryFile(null);
    expect(materialsLibraryFile()).toBe('C:/Proyectos/Snowdon/06_LIBRARY/MATERIALS/material-catalog.ifcx');
  });
});
