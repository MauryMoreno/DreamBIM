import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/platform/env', () => ({ isWeb: () => true }));
vi.mock('../src/platform/files', () => ({ files: () => ({ defaultLibraryFolder: () => '/Snowdon/library' }) }));

import { materialsLibraryFile, saveMaterialsLibraryFile } from '../src/library/disk';

describe('materials file of the library on the web', () => {
  beforeEach(() => {
    localStorage.clear();
    saveMaterialsLibraryFile(null);
  });

  it('the published library file is the default', () => {
    expect(materialsLibraryFile()).toBe('/Snowdon/library/MATERIALS/material-catalog.ifcx');
  });

  it('a file chosen in this tab is used but never remembered: its contents do not survive a reload', () => {
    saveMaterialsLibraryFile('/local/x.ifcx');
    expect(materialsLibraryFile()).toBe('/local/x.ifcx');
    expect(localStorage.getItem('studio.materialsFile')).toBeNull();
  });
});
