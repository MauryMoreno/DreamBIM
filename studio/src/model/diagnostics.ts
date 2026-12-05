// Model diagnostics: the load warnings sorted into groups (what failed, how serious, what to do),
// for the Diagnostics panel and a single summary on opening instead of one notice per kind.
import { isImportWarning, isNotFoundWarning } from '../composer/stack';
import { isSchemaWarning } from './validate';

export type Severity = 'error' | 'warning';

export type DiagnosticCategory = 'schema' | 'imports' | 'links' | 'references' | 'data' | 'geometry' | 'conversion' | 'other';

export interface DiagnosticGroup {
  category: DiagnosticCategory;
  severity: Severity;
  title: string;
  /** What it means and what to do about it. */
  hint: string;
  items: string[];
}

interface CategoryInfo {
  severity: Severity;
  title: string;
  hint: string;
}

/** In the order the panel lists them (errors first). */
const CATEGORIES: Record<DiagnosticCategory, CategoryInfo> = {
  schema: {
    severity: 'error',
    title: 'Schema',
    hint: 'Attributes without a schema or with values that break it. The buildingSMART viewer would reject the file.',
  },
  imports: {
    severity: 'error',
    title: 'Imports',
    hint: 'Imported files that could not be read: the model may look incomplete. Keep them next to the model.',
  },
  links: {
    severity: 'warning',
    title: 'Linked layers',
    hint: 'Linked files that were not found. Their edits are kept; relink them from the Layers panel.',
  },
  references: {
    severity: 'warning',
    title: 'References',
    hint: 'Children, inherits or variants that point to nodes that do not exist, or that form a cycle.',
  },
  data: {
    severity: 'warning',
    title: 'Ignored data',
    hint: 'Nodes or attributes that are not valid IFCX and were left out of the model.',
  },
  geometry: {
    severity: 'warning',
    title: 'Geometry',
    hint: 'Elements that could not be drawn. They are still in the model and its schedules.',
  },
  conversion: {
    severity: 'warning',
    title: 'IFC conversion',
    hint: 'Notes from the IFC to IFCX conversion of this file.',
  },
  other: { severity: 'warning', title: 'Other', hint: 'Other load warnings.' },
};

const ORDER = Object.keys(CATEGORIES) as DiagnosticCategory[];

/** Category of a load warning (LoadedModel.warnings), by the text its producer gives it. */
export function categoryOf(w: string): DiagnosticCategory {
  if (isSchemaWarning(w)) return 'schema';
  if (isImportWarning(w)) return 'imports';
  if (isNotFoundWarning(w)) return 'links';
  if (/^(Unknown node|Unknown variant|Cycle detected|Ignored invalid reference)/.test(w)) return 'references';
  if (w.startsWith('Ignored ')) return 'data';
  return 'other';
}

/** Warnings that do not come from the model text (geometry not drawn, IFC conversion). */
export type ExtraDiagnostics = Partial<Record<DiagnosticCategory, readonly string[]>>;

/** Groups of the warnings, errors first; empty groups are left out and repeated lines are said once. */
export function diagnose(warnings: readonly string[], extra: ExtraDiagnostics = {}): DiagnosticGroup[] {
  const items = new Map<DiagnosticCategory, Set<string>>();
  const add = (c: DiagnosticCategory, w: string) => {
    let set = items.get(c);
    if (!set) items.set(c, (set = new Set()));
    set.add(w);
  };
  for (const w of warnings) add(categoryOf(w), w);
  for (const c of ORDER) for (const w of extra[c] ?? []) add(c, w);
  return ORDER.filter((c) => items.has(c)).map((c) => ({ category: c, ...CATEGORIES[c], items: [...items.get(c)!] }));
}

export interface DiagnosticCounts {
  errors: number;
  warnings: number;
}

export function countDiagnostics(groups: readonly DiagnosticGroup[]): DiagnosticCounts {
  let errors = 0;
  let warnings = 0;
  for (const g of groups) {
    if (g.severity === 'error') errors += g.items.length;
    else warnings += g.items.length;
  }
  return { errors, warnings };
}

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : one + 's'}`;

/** "2 errors, 5 warnings"; empty if there is nothing. */
export function countText({ errors, warnings }: DiagnosticCounts): string {
  return [errors ? plural(errors, 'error') : '', warnings ? plural(warnings, 'warning') : ''].filter(Boolean).join(', ');
}

/** The one notice on opening: null when the model loaded clean. */
export function loadSummary(name: string, groups: readonly DiagnosticGroup[]): { message: string; kind: 'error' | 'info' } | null {
  const counts = countDiagnostics(groups);
  const text = countText(counts);
  if (!text) return null;
  return { message: `${name} loaded with ${text}`, kind: counts.errors ? 'error' : 'info' };
}

/** Plain-text report of every group, to copy into an issue or a message. */
export function reportText(name: string, groups: readonly DiagnosticGroup[]): string {
  const head = `${name}: ${countText(countDiagnostics(groups)) || 'no issues'}`;
  const body = groups.map((g) => [`\n[${g.severity}] ${g.title} (${g.items.length})`, ...g.items.map((w) => `  - ${w}`)].join('\n'));
  return [head, ...body].join('\n');
}
