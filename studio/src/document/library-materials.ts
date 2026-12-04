// The materials file of the library, read without the model importing it: its materials show up as pending
// and the first assignment of one of them imports the file into the model.
import type { ProvenanceSource } from '../ifcx/types';
import { linkUri } from '../composer/uri';
import { NOT_EDITABLE } from '../ribbon/filemenu';
import { ForeignSession } from '../modeling/foreign';
import { attrsToDef, K_CLASS, K_MATERIAL, type MaterialNode } from '../materials/nodes';
import type { DocumentContext } from './context';
import type { OverEdit } from './shared';

const sameFile = (a: string | undefined, b: string): boolean =>
  !!a && a.replace(/\\/g, '/').toLowerCase() === b.replace(/\\/g, '/').toLowerCase();
const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;

export class LibraryMaterials {
  constructor(private readonly ctx: DocumentContext) {}

  /** Where the library's materials file is (null if the host has none) and the materials it defines. */
  private location: string | null = null;
  private nodes_: (MaterialNode & { overridden: string[] })[] = [];
  private missing = false;
  /** Each load bumps it: a load that an earlier or later one overtook does not publish its result. */
  private ticket = 0;

  /** The materials of the file, as nodes the model may not compose yet. */
  get nodes(): readonly (MaterialNode & { overridden: string[] })[] {
    return this.nodes_;
  }

  /**
   * Reads the library's materials file (`ControllerDeps.materialsLibrary`) so that its materials can be assigned without
   * linking anything. A host without the dependency has no library file and reports nothing missing.
   */
  async load(): Promise<void> {
    const t = ++this.ticket;
    const location = this.ctx.d.materialsLibrary?.();
    this.location = null;
    this.nodes_ = [];
    this.missing = false;
    if (location === undefined) return;
    if (location === null) {
      this.missing = true;
      return;
    }
    this.location = location;
    try {
      if (this.ctx.d.exists && !(await this.ctx.d.exists(location))) {
        if (t === this.ticket) this.missing = true;
        return;
      }
      const lib = await this.ctx.libraryFiles.ensureLib(location);
      if (t !== this.ticket) return;
      const nodes: (MaterialNode & { overridden: string[] })[] = [];
      const source: ProvenanceSource = { role: 'import', name: baseName(location), uri: location, location };
      const seen = new Set<string>();
      for (const n of lib.data) {
        const attrs = n.attributes;
        if (!attrs || !(K_MATERIAL in attrs) || K_CLASS in attrs) continue;
        const def = attrsToDef(attrs);
        if (!def || seen.has(def.code)) continue;
        seen.add(def.code);
        nodes.push({ path: n.path, def, source, site: 'library', overridden: [] });
      }
      this.nodes_ = nodes;
    } catch {
      if (t !== this.ticket) return;
      this.missing = true;
      this.nodes_ = [];
    }
  }

  /** `composed`: the materials the model composes. Own = those that do not come from the library file. */
  status(composed: readonly MaterialNode[]): { ownMaterials: number; libraryMissing: boolean } {
    const loc = this.location;
    const own = loc ? composed.filter((n) => !sameFile(n.source.location, loc)).length : 0;
    return { ownMaterials: own, libraryMissing: this.missing };
  }

  /** The import (as a change of the document) that makes the model compose a library file; {} if it already does. */
  importFor(location: string): Omit<OverEdit, 'overs'> | string {
    const s = this.ctx.state.current;
    if (!s) return NOT_EDITABLE;
    const docPath = this.ctx.stack.docPath();
    if (!docPath) return 'Save the model before using library materials';
    const uri = linkUri(docPath, location);
    if (this.ctx.libraryFiles.importedUris().includes(uri)) return {};
    if (s instanceof ForeignSession) return { source: { ...s.source, imports: [...(s.source.imports ?? []), { uri }] } };
    return { docImports: [...s.doc.imports, uri] };
  }
}
