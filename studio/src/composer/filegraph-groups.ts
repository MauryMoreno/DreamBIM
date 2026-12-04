// Groups of the file graph: what kind of file an .ifcx is, decided by its name and folder.
// Pure string logic (no reading); the view colors and the layout sizes key off the group.

export type FileGroup = 'base' | 'arch' | 'str' | 'mep' | 'fed' | 'ref' | 'library' | 'sidecar' | 'schemas' | 'other';

/** The sidecars Studio finds by name next to a file (Task: the graph looks for these with `exists`). */
export const SIDECAR_SUFFIXES = ['.colors.ifcx', '.materials.ifcx', '.classification.ifcx', '.schedule.ifcx'];

/** Suffixes of every sibling file that holds Studio data, not only the ones it searches for. */
const SIDECAR_NAME = /\.(colors|materials|classification|work-schedule|schedule|cronograma|cost-system|cost-assignment|costs)\.ifcx$/i;

/** Discipline code of a project model near the end of its name: `-A-0001`, `-F-0001.test2`… */
const CODE = /-([AMSPEZF])-(\d{4})(?=[._-]|$)/i;

/** Library folders that are not families: shared references that hang off the project. */
const LIBRARY_REFS = /^(materials|textures)$/i;

const norm = (path: string) => path.replace(/\\/g, '/');

export function fileGroup(path: string): FileGroup {
  if (path === 'schemas') return 'schemas';
  const p = norm(path);
  if (SIDECAR_NAME.test(p)) return 'sidecar';
  const library = /(?:^|\/)(?:06_)?library\/([^/]+)/i.exec(p);
  if (library) return LIBRARY_REFS.test(library[1]) ? 'ref' : 'library';
  if (/(?:^|\/)05_references\//i.test(p) || /(?:^|\/)00_management\/prices\//i.test(p)) return 'ref';
  const code = CODE.exec(p.split('/').pop() ?? p);
  if (code) {
    const letter = code[1].toUpperCase();
    if (letter === 'Z') return code[2] === '0001' ? 'base' : 'fed';
    if (letter === 'F') return 'fed';
    if (letter === 'A') return 'arch';
    if (letter === 'S') return 'str';
    return 'mep'; // M, P, E
  }
  return 'other';
}
