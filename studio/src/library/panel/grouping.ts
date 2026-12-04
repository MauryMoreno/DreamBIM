// Grouping of the Library panel: subfolders that hold a single .ifcx are shown as that file, folders
// keep their recursive count and first file, and the IFC classes present become filter chips. Pure: it
// touches neither the DOM nor the disk.
import type { LibraryEntry } from './types';
import { parts, sep, stem } from './helpers';

export type PanelItem =
  | { kind: 'file'; entry: LibraryEntry; path: string } // path = the .ifcx (for a collapsed folder, its only file)
  // count = .ifcx under it, recursive; first = first by name; files = their paths, so filtering does not rescan the catalog
  | { kind: 'folder'; entry: LibraryEntry; count: number; first: string | null; files: string[] };

/** Folder that contains `path`. */
export const parentOf = (path: string): string => {
  const s = sep(path);
  const i = path.replace(/[\\/]+$/, '').lastIndexOf(s);
  return i > 0 ? path.slice(0, i) : path;
};

/** The .ifcx files under `dir`, recursively. */
const under = (dir: string, all: LibraryEntry[]): LibraryEntry[] => {
  const s = sep(dir);
  const prefix = dir.endsWith(s) ? dir : dir + s;
  return all.filter((f) => !f.isDir && f.path.startsWith(prefix));
};

/** `entries` = list(cwd); `all` = catalog.files() (empty without catalog: folders stay plain, count 0). */
export function groupFolder(entries: LibraryEntry[], all: LibraryEntry[]): PanelItem[] {
  return entries.map((entry): PanelItem => {
    if (!entry.isDir) return { kind: 'file', entry, path: entry.path };
    const inside = under(entry.path, all);
    // exactly one .ifcx and it sits directly inside: the folder is shown as that file
    if (inside.length === 1 && parentOf(inside[0].path) === entry.path) {
      return { kind: 'file', entry, path: inside[0].path };
    }
    const first = [...inside].sort((a, b) => a.name.localeCompare(b.name))[0]?.path ?? null;
    return { kind: 'folder', entry, count: inside.length, first, files: inside.map((f) => f.path) };
  });
}

/**
 * Subtitle of a folder: "<n> sizes" when its files sit directly inside (sizes of one part), "<n> files" when they
 * sit in subfolders; null while it counts none (the scan is still running, or the folder is empty).
 */
export function countLabel(item: Extract<PanelItem, { kind: 'folder' }>): string | null {
  if (!item.count) return null;
  const nested = item.files.some((p) => parentOf(p) !== item.entry.path);
  return `${item.count} ${nested ? 'file' : 'size'}${item.count === 1 ? '' : 's'}`;
}

const CLASS_LABEL: Record<string, string> = {
  IfcPipeFitting: 'Pipe fittings',
  IfcPipeSegment: 'Pipes',
  IfcDuctFitting: 'Duct fittings',
  IfcDuctSegment: 'Ducts',
  IfcValve: 'Valves',
  IfcLightFixture: 'Lighting',
  IfcFurniture: 'Furniture',
  IfcFurnishingElement: 'Furnishings',
  IfcDoor: 'Doors',
  IfcWindow: 'Windows',
  IfcSanitaryTerminal: 'Sanitary',
  IfcElectricAppliance: 'Appliances',
  IfcAirTerminal: 'Air terminals',
  IfcOutlet: 'Outlets',
  IfcSwitchingDevice: 'Switches',
  IfcBeam: 'Beams',
  IfcColumn: 'Columns',
  IfcFooting: 'Footings',
  IfcPile: 'Piles',
  IfcBuildingElementProxy: 'Other',
  IfcGeographicElement: 'Planting',
};

/** Readable name of an IFC class ("IfcFlowTerminal" → "Flow Terminal"); mapped ones use the table. */
export function classLabel(ifcClass: string): string {
  const mapped = CLASS_LABEL[ifcClass];
  if (mapped) return mapped;
  return ifcClass
    .replace(/^Ifc/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
}

/** Classes of the files an item stands for (a folder contributes the classes of its files). */
const classesOfItem = (item: PanelItem, classOf: (path: string) => string | null): string[] => {
  const files = item.kind === 'file' ? [item.path] : item.files;
  return files.flatMap((p) => {
    const c = classOf(p);
    return c ? [c] : [];
  });
};

/** Distinct classes of the items, sorted by label. */
export function classesOf(items: PanelItem[], classOf: (path: string) => string | null): string[] {
  const classes = new Set<string>();
  for (const item of items) for (const c of classesOfItem(item, classOf)) classes.add(c);
  return [...classes].sort((a, b) => classLabel(a).localeCompare(classLabel(b)));
}

/** Does the item have a file of class `cls`? */
export function itemHasClass(item: PanelItem, classOf: (path: string) => string | null, cls: string): boolean {
  return classesOfItem(item, classOf).includes(cls);
}

/** Visible name of the item: the file stem for files (also collapsed folders), the folder name otherwise. */
export function itemName(item: PanelItem): string {
  return item.kind === 'file' ? stem(parts(item.path).at(-1) ?? item.path) : item.entry.name;
}

/** Path of the item in the tree/grid (the .ifcx for a file or a collapsed folder, the folder otherwise). */
export const itemPath = (item: PanelItem): string => (item.kind === 'file' ? item.path : item.entry.path);

/** File the item previews (the first file of a folder, null when it has none). */
export const itemFile = (item: PanelItem): string | null => (item.kind === 'file' ? item.path : item.first);
