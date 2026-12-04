import { describe, expect, it } from 'vitest';
import { fileGroup, SIDECAR_SUFFIXES, type FileGroup } from '../src/composer/filegraph-groups';

const cases: [string, FileGroup][] = [
  ['C:/p/02_SHARED/FED/PRJ-MMA-ZZ-ZZ-M3-Z-0001.ifcx', 'base'],
  ['C:/p/02_SHARED/FED/PRJ-MMA-ZZ-ZZ-M3-Z-0002.ifcx', 'fed'],
  ['C:/p/01_WIP/FED/PRJ-MMA-ZZ-ZZ-M3-F-0001.test2.ifcx', 'fed'],
  ['C:/p/01_WIP/ARCH/PRJ-MMA-ZZ-ZZ-M3-A-0001.ifcx', 'arch'],
  ['C:/p/01_WIP/STR/PRJ-MMA-ZZ-ZZ-M3-S-0001.ifcx', 'str'],
  ['C:/p/01_WIP/MEP/PRJ-MMA-ZZ-ZZ-M3-M-0001.ifcx', 'mep'],
  ['C:/p/01_WIP/MEP/PRJ-MMA-ZZ-ZZ-M3-P-0001.ifcx', 'mep'],
  ['C:/p/01_WIP/MEP/PRJ-MMA-ZZ-ZZ-M3-E-0001.ifcx', 'mep'],
  ['C:/p/library/architecture/Bed/Bed.ifcx', 'library'],
  ['C:/p/library/materials/materiales.test1.ifcx', 'ref'],
  ['C:/p/05_REFERENCES/classification/omniclass-21-proyecto.test1.ifcx', 'ref'],
  ['C:/p/00_MANAGEMENT/prices/upa-structure.test1.ifcx', 'ref'],
  ['C:/p/x/X.colors.ifcx', 'sidecar'],
  ['C:/p/x/X.materials.ifcx', 'sidecar'],
  ['C:/p/x/X.classification.ifcx', 'sidecar'],
  ['C:/p/x/X.schedule.ifcx', 'sidecar'],
  ['C:/p/x/X.work-schedule.ifcx', 'sidecar'],
  ['C:/p/x/X.cronograma.ifcx', 'sidecar'],
  ['C:/p/x/X.cost-system.ifcx', 'sidecar'],
  ['C:/p/x/X.cost-assignment.ifcx', 'sidecar'],
  ['C:/p/x/X.costs.ifcx', 'sidecar'],
  // sidecar names are checked before the discipline codes
  ['C:/p/01_WIP/ARCH/PRJ-MMA-ZZ-ZZ-M3-A-0001.cronograma.ifcx', 'sidecar'],
  ['C:/p/01_WIP/ARCH/PRJ-MMA-ZZ-ZZ-M3-A-0001.work-schedule.ifcx', 'sidecar'],
  ['schemas', 'schemas'],
  ['C:/x/casa.ifcx', 'other'],
  // backslashes behave the same
  ['C:\\p\\02_SHARED\\FED\\PRJ-MMA-ZZ-ZZ-M3-Z-0001.ifcx', 'base'],
  ['C:\\p\\x\\X.colors.ifcx', 'sidecar'],
  ['C:\\p\\library\\architecture\\Bed\\Bed.ifcx', 'library'],
  ['C:\\p\\05_REFERENCES\\classification\\omniclass-21-proyecto.test1.ifcx', 'ref'],
];

describe('fileGroup', () => {
  it.each(cases)('%s', (path, group) => {
    expect(fileGroup(path)).toBe(group);
  });
});

describe('SIDECAR_SUFFIXES', () => {
  it('are the sidecars Studio finds by name next to a file', () => {
    expect(SIDECAR_SUFFIXES).toEqual(['.colors.ifcx', '.materials.ifcx', '.classification.ifcx', '.schedule.ifcx']);
  });
});
