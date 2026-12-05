import { describe, expect, it } from 'vitest';
import { categoryOf, countDiagnostics, diagnose, loadSummary, reportText } from '../src/model/diagnostics';
import { importWarning, notFoundWarning } from '../src/composer/stack';
import { schemaWarnings } from '../src/model/validate';
import type { IfcxFile } from '../src/ifcx/types';

const fileWith = (attributes: Record<string, unknown>): IfcxFile =>
  ({ header: { id: 'f', ifcxVersion: '', dataVersion: '', author: '', timestamp: '' }, imports: [], schemas: {}, data: [{ path: 'a', attributes }] }) as unknown as IfcxFile;

describe('categoryOf', () => {
  it('sorts each producer’s warnings into its group', () => {
    const [schema] = schemaWarnings([fileWith({ 'x::y': 1 })]);
    expect(categoryOf(schema)).toBe('schema');
    expect(categoryOf(importWarning('../../Z.ifcx', 'Missing Z.ifcx'))).toBe('imports');
    expect(categoryOf(notFoundWarning('./a.ifcx'))).toBe('links');
    expect(categoryOf('Unknown node "q"')).toBe('references');
    expect(categoryOf('Unknown variant "s: o" at "p"')).toBe('references');
    expect(categoryOf('Cycle detected at "h"')).toBe('references');
    expect(categoryOf('Ignored invalid reference "p" children.k')).toBe('references');
    expect(categoryOf('Ignored invalid "name" at "p"')).toBe('data');
    expect(categoryOf('Ignored 3 nodes without a valid path')).toBe('data');
    expect(categoryOf('something else')).toBe('other');
  });
});

describe('diagnose', () => {
  it('lists errors first, leaves out empty groups and says repeated lines once', () => {
    const groups = diagnose(['Unknown node "q"', importWarning('x.ifcx'), 'Unknown node "q"'], { geometry: ['2 elements could not be drawn'] });
    expect(groups.map((g) => [g.category, g.severity, g.items.length])).toEqual([
      ['imports', 'error', 1],
      ['references', 'warning', 1],
      ['geometry', 'warning', 1],
    ]);
  });

  it('a clean model has no groups', () => {
    expect(diagnose([])).toEqual([]);
    expect(loadSummary('m.ifcx', [])).toBeNull();
  });
});

describe('summary and report', () => {
  const groups = diagnose([importWarning('a.ifcx'), importWarning('b.ifcx'), 'Unknown node "q"']);

  it('counts errors and warnings and makes one notice', () => {
    expect(countDiagnostics(groups)).toEqual({ errors: 2, warnings: 1 });
    expect(loadSummary('m.ifcx', groups)).toEqual({ message: 'm.ifcx loaded with 2 errors, 1 warning', kind: 'error' });
    expect(loadSummary('m.ifcx', diagnose(['Unknown node "q"']))?.kind).toBe('info');
  });

  it('the report names every line under its group', () => {
    const text = reportText('m.ifcx', groups);
    expect(text.split('\n')[0]).toBe('m.ifcx: 2 errors, 1 warning');
    expect(text).toContain('[error] Imports (2)\n  - Import unavailable: a.ifcx\n  - Import unavailable: b.ifcx');
    expect(text).toContain('[warning] References (1)\n  - Unknown node "q"');
  });
});
