import { searchForWorkspaceRoot } from 'vite';
import { defineConfig, configDefaults } from 'vitest/config';

// These tests import the full Snowdon project in ../dreambim-sample/source, a private repo outside this one,
// so they are skipped in CI (where it does not exist). ifcx-compose.test.ts runs there: CI downloads the official IFC5 code
// it compares with and sets IFC5_DIR.
const NEEDS_LOCAL_FOLDERS = ['test/structure-unit-price.test.ts', 'test/filegraph-snowdon.test.ts', 'test/budget-snowdon.test.ts'];

export default defineConfig({
  resolve: { dedupe: ['three'] },
  // the official IFC5 code lives outside this repo (IFC5_DIR): Vite only loads it if it is allowed
  server: { fs: { allow: [searchForWorkspaceRoot(process.cwd()), ...(process.env.IFC5_DIR ? [process.env.IFC5_DIR] : [])] } },
  test: {
    environment: 'happy-dom',
    exclude: process.env.CI ? [...configDefaults.exclude, ...NEEDS_LOCAL_FOLDERS] : configDefaults.exclude,
  },
});
