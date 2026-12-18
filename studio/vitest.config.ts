import { defineConfig, configDefaults } from 'vitest/config';

// These tests import the full Snowdon project in ../dreambim-sample/source, a private repo outside this one,
// so they are skipped in CI (where it does not exist). ifcx-compose.test.ts runs there: the official IFC5 code it compares
// with is the References/IFC5-development submodule.
const NEEDS_LOCAL_FOLDERS = ['test/structure-unit-price.test.ts', 'test/filegraph-snowdon.test.ts', 'test/budget-snowdon.test.ts'];

export default defineConfig({
  resolve: { dedupe: ['three'] },
  test: {
    environment: 'happy-dom',
    exclude: process.env.CI ? [...configDefaults.exclude, ...NEEDS_LOCAL_FOLDERS] : configDefaults.exclude,
  },
});
