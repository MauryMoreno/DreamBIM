// @vitest-environment node
// The file graph of the real Snowdon Towers project: counts that only a run over the disk can show.
// Needs the unversioned local folder, so vitest.config.ts skips it in CI.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseIfcx } from '../src/ifcx/layers';
import { locateImport } from '../src/model/schemas';
import { buildFileGraph, type GraphReader } from '../src/composer/filegraph';

const PROJECT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../dreambim-sample/source');

const reader: GraphReader = {
  read: async (location) => parseIfcx(readFileSync(location, 'utf8')), // Node accepts '/' separators on Windows
  exists: async (location) => existsSync(location),
  locate: locateImport,
};

const graphOf = async (rel: string) => {
  const path = join(PROJECT, ...rel.split('/'));
  return buildFileGraph({ file: parseIfcx(readFileSync(path, 'utf8')), path, name: path.split(/[\\/]/).pop()! }, reader);
};

describe('file graph of Snowdon Towers', () => {
  it('the federated model brings the whole project once', { timeout: 300_000 }, async () => {
    const g = await graphOf('02_SHARED/FED/PRJ-MMA-ZZ-ZZ-M3-Z-0002.ifcx');
    const base = g.nodes.filter((n) => n.name === 'PRJ-MMA-ZZ-ZZ-M3-Z-0001.ifcx');
    expect(base).toHaveLength(1); // Z-0001 is one node whatever files import it
    const incoming = g.edges.filter((e) => e.to === base[0].key && e.kind === 'import');
    expect(incoming).toHaveLength(6); // Z-0002 and the five disciplines
    expect(g.nodes.length).toBeGreaterThan(700);
    expect(g.nodes.filter((n) => n.missing !== undefined)).toEqual([]);
  });

  it('an MEP model hangs from the base with its own 120 families', { timeout: 300_000 }, async () => {
    const g = await graphOf('01_WIP/MEP/PRJ-MMA-ZZ-ZZ-M3-E-0001.ifcx');
    expect(g.nodes.filter((n) => n.group === 'library')).toHaveLength(120);
    expect(g.nodes.some((n) => n.name === 'PRJ-MMA-ZZ-ZZ-M3-Z-0001.ifcx')).toBe(true);
    expect(g.nodes.filter((n) => n.missing !== undefined)).toEqual([]);
  });
});
