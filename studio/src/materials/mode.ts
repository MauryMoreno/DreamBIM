// Modo Materials: une el Browser, el Editor y Usage con el visor y el controlador.
// Receives everything injected (no DOM of the workspace) so it can be tested.
import type { Viewer } from '../render/viewer';
import type { QuantityRow } from '../render/viewer';
import type { ColorFn } from '../render/coloroverride';
import { editPath } from '../composer/edits';
import type { LoadedModel } from '../model/load';
import { mountMaterialBrowser } from './browserpanel';
import { catalog, matchRule, modelColor, NO_MATERIAL, usage, type CatalogEntry, type CatalogNode } from './catalog';
import { K_MATERIAL } from './nodes';
import { mountMaterialEditor } from './editorpanel';
import { mountPartsPanel } from './partspanel';
import { elementOfMesh, partsOf } from './parts';
import { askRule } from './ruledialog';
import { mountSplitter, setPaneSize } from '../workspace/splitter';

/** Height of the Parts panel above Material, remembered on this machine. */
const PARTS_HEIGHT = 'studio.materials.partsHeight';
const PARTS_MIN = 80;
import type { MaterialDef } from './state';
import { mountUsagePanel } from './usagepanel';

/** Lo que el modo pide al controlador (main.ts lo conecta a `doc.*`). */
export interface MaterialsActions {
  /** The material nodes of the model, with what the document overrides of each one. */
  nodes(): readonly CatalogNode[];
  setMaterial(code: string | null, def: MaterialDef): Promise<boolean>;
  promoteMaterial(code: string): Promise<boolean>;
  resetMaterial(code: string): Promise<boolean>;
  duplicateMaterial(code: string): Promise<string | null>;
  deleteMaterial(code: string): Promise<boolean>;
  /** `paths`: edit paths (editPath) of the elements. */
  assignMaterial(paths: string[], code: string | null, label?: 'Assign Material' | 'Assign by Rule'): Promise<boolean>;
  confirm(message: string, ok: string): Promise<boolean>;
  /** Reads the materials file of the library, so that its materials can be assigned before the model imports it. */
  loadLibrary?(): Promise<void>;
  /** The user picks the materials file; resolves when it has been loaded. */
  chooseLibrary?(): Promise<void>;
  /** Materials the model defines itself (not from the library file) and whether the library file is missing. */
  libraryStatus?(): { ownMaterials: number; libraryMissing: boolean };
}

export interface MaterialsModeDeps {
  actions: MaterialsActions;
  viewer: Pick<Viewer, 'quantities' | 'setColorOverride' | 'selectMany' | 'select'>;
  /** Selects the elements in the workspace (Properties, Stage, Hide/Isolate); without it only the viewer highlights them. */
  selectElements?(paths: string[]): void;
  /** Opens the Temporary Hide/Isolate menu at a point for the current selection. */
  elementMenu?(at: { x: number; y: number }): void;
  model(): LoadedModel | null;
  /** Ruta compuesta del elemento seleccionado. */
  selected(): string | null;
  toast(message: string, kind?: 'info' | 'error'): void;
  editable: boolean;
}

export interface MaterialsMode {
  /** Contenido de cada hueco: 0 = Browser (izquierda), 1 = Editor (derecha), 2 = Usage (abajo). */
  panel(slot: number): HTMLElement | null;
  enter(): void;
  leave(): void;
  /** Recomputes catalog, use and colors (the model or the materials changed). */
  refresh(): void;
  selectionChanged(path: string | null): void;
  newMaterial(): void;
  assignToSelection(): void;
  assignByRule(): Promise<void>;
  setColors(on: boolean): void;
  /** The mesh clicked in the viewer (null = none): it becomes the active part when it belongs to the selected element. */
  partPicked(mesh: string | null): void;
  /** A material dragged from the Browser and dropped on a part (the mesh under the cursor) of the viewer. */
  dropMaterial(code: string, meshPath: string | null): void;
  setEditable(on: boolean): void;
}

export function createMaterialsMode(d: MaterialsModeDeps): MaterialsMode {
  const hosts = [0, 1, 2].map(() => {
    const h = document.createElement('div');
    h.className = 'mat-host';
    return h;
  });

  let rows: QuantityRow[] = [];
  let entries: CatalogEntry[] = [];
  const byCode = new Map<string, MaterialDef>();
  /** Effective material per element (it already includes what was assigned: it comes from the composed model). */
  let effective = new Map<string, string | null>();
  /** Effective material per mesh (a part): the mesh's own and, if it has none, its element's. */
  let effectiveMesh = new Map<string, string | null>();
  /** The part (mesh) clicked in the viewer, while it belongs to the selected element. */
  let activePart: string | null = null;
  /** Element the Parts panel was last shown for: the same selection re-applied after a recompose keeps the active part. */
  let shownFor: string | null = null;
  let selectedCode: string | null = null;
  let colorsOn = false; // the view looks as in Model; the ribbon's Material Colors turns it on
  let active = false;
  let editable = d.editable;

  const colorFn: ColorFn = (path, mesh) => {
    const code = mesh !== undefined && effectiveMesh.has(mesh) ? effectiveMesh.get(mesh) : effective.get(path);
    const def = code ? byCode.get(code) : undefined;
    return def ? { color: def.color, opacity: def.opacity } : NO_MATERIAL;
  };

  const apply = (): void => d.viewer.setColorOverride(active && colorsOn ? colorFn : null);

  function pick(code: string | null): void {
    selectedCode = code;
    browser.setSelected(code);
    editor.show(entries.find((e) => e.def.code === code) ?? null);
  }

  const browser = mountMaterialBrowser(hosts[0], {
    onSelect: pick,
    onNew: () => newMaterial(),
    onDuplicate: (code) => void d.actions.duplicateMaterial(code).then((c) => c && pick(c)),
    onDelete: (code) => void remove(code),
  });
  const partsHost = document.createElement('div');
  partsHost.className = 'mat-parts-host';
  const editorHost = document.createElement('div');
  editorHost.className = 'mat-host';
  // Parts on top and Material below, with a splitter to share the height of the column
  const split = document.createElement('div');
  hosts[1].append(partsHost, split, editorHost);
  mountSplitter(split, {
    axis: 'y',
    target: partsHost,
    min: PARTS_MIN,
    max: () => Math.max(PARTS_MIN, hosts[1].clientHeight - 160),
    onResize: (px) => {
      try {
        localStorage.setItem(PARTS_HEIGHT, String(Math.round(px)));
      } catch {
        /* no storage: the default height is used next time */
      }
    },
  });
  try {
    const saved = Number(localStorage.getItem(PARTS_HEIGHT));
    if (saved >= PARTS_MIN) setPaneSize(partsHost, saved);
  } catch {
    /* no storage: the default height */
  }
  const partsPanel = mountPartsPanel(partsHost, {
    onAssign: (paths, code) => assignParts(paths, code),
    onHover: (part) => d.viewer.select(part ?? activePart ?? d.selected()),
    onChooseLibrary: () => void d.actions.chooseLibrary?.().then(() => mode.refresh()),
  });
  const editor = mountMaterialEditor(editorHost, {
    onPromote: (code) => void d.actions.promoteMaterial(code),
    onReset: (code) => void d.actions.resetMaterial(code),
    onChange: (old, def) =>
      void d.actions.setMaterial(old, def).then((ok) => {
        if (ok && selectedCode === old) pick(def.code.trim());
      }),
  });
  const usagePanel = mountUsagePanel(hosts[2], {
    onRow: (paths) => (d.selectElements ? d.selectElements(paths) : d.viewer.selectMany(paths)),
    onRowMenu: d.elementMenu ? (_paths, at) => d.elementMenu!(at) : undefined,
  });
  browser.setEditable(editable);
  editor.setEditable(editable);
  partsPanel.setEditable(editable);

  /** Shows the parts of the selected element (and keeps the active one while it still exists). */
  function showParts(): void {
    const sel = d.selected();
    const node = sel ? d.model()?.result.byPath.get(sel) : undefined;
    const parts = sel && node ? partsOf(rows, sel, d.model()) : [];
    if (activePart && !parts.some((p) => p.path === activePart)) activePart = null;
    partsPanel.show(node ? { name: node.name } : null, parts);
    partsPanel.setActive(activePart);
  }

  /** From the Parts panel: assigns to parts; "No material" on the whole element also clears the element's own material. */
  function assignParts(paths: string[], code: string | null): void {
    const sel = d.selected();
    if (code !== null || !sel) return assignKeys(paths, code);
    const all = partsOf(rows, sel, d.model()).map((p) => p.path);
    if (all.length && all.length === paths.length && all.every((p) => paths.includes(p))) return assignKeys([...paths, sel], null);
    // a part with no material of its own shows its element's: that one cannot be removed from a single part
    const inherited = paths.filter((p) => effectiveMesh.get(p) && !d.model()?.result.byPath.get(p)?.attributes[K_MATERIAL]);
    if (inherited.length) d.toast("This part uses the material of its element. Use Whole element > No material to remove it.", 'info');
    assignKeys(paths.filter((p) => !inherited.includes(p)), null);
  }

  /** Assigns (or removes, with null) a material to meshes or elements, given by their composed paths. */
  function assignKeys(paths: string[], code: string | null): void {
    const keys = [...new Set(paths.flatMap((p) => editKey(p) ?? []))];
    if (keys.length) void d.actions.assignMaterial(keys, code);
  }

  async function remove(code: string): Promise<void> {
    const e = entries.find((x) => x.def.code === code);
    if (!e) return;
    if (e.site === 'library') {
      const ok = await d.actions.confirm(`Delete ${e.def.name} from ${e.sourceName}? Other models that use this library will lose it.`, 'Delete');
      if (!ok) return;
    } else if (e.elements > 0) {
      const ok = await d.actions.confirm(`Delete ${e.def.name}? It is assigned to ${e.elements} elements.`, 'Delete');
      if (!ok) return;
    }
    if (await d.actions.deleteMaterial(code)) pick(null);
  }

  function newMaterial(): void {
    if (!editable) return;
    const taken = new Set(entries.map((e) => e.def.code));
    let n = entries.length + 1;
    while (taken.has(`MAT-${n}`)) n++;
    const code = `MAT-${n}`;
    void d.actions.setMaterial(null, { name: 'New Material', code, color: modelColor(code), opacity: 1 }).then((ok) => ok && pick(code));
  }

  /** Edit path of an element (the key of the assignments). */
  function editKey(elementPath: string): string | null {
    const m = d.model();
    const node = m?.result.byPath.get(elementPath);
    return m && node ? editPath(node, m.result) : null;
  }

  function assignTo(code: string, path: string): void {
    assignKeys([path], code);
  }

  const mode: MaterialsMode = {
    panel: (slot) => hosts[slot] ?? null,
    enter() {
      active = true;
      mode.refresh();
      // the library file's materials can be assigned before the model imports it
      void d.actions.loadLibrary?.().then(() => active && mode.refresh());
    },
    leave() {
      active = false;
      apply();
    },
    refresh() {
      const m = d.model();
      rows = m ? d.viewer.quantities(false) : [];
      entries = catalog(m ? d.actions.nodes() : [], rows);
      byCode.clear();
      for (const e of entries) byCode.set(e.def.code, e.def);
      effective = new Map();
      effectiveMesh = new Map();
      for (const r of rows) {
        if (r.materialCode || !effective.has(r.element)) effective.set(r.element, r.materialCode);
        effectiveMesh.set(r.mesh, r.materialCode);
      }
      browser.setEntries(entries);
      partsPanel.setMaterials(entries);
      partsPanel.setNotice(d.actions.libraryStatus?.() ?? { ownMaterials: 0, libraryMissing: false });
      showParts();
      usagePanel.setRows(usage(entries, rows));
      if (selectedCode && !byCode.has(selectedCode)) selectedCode = null;
      pick(selectedCode);
      apply();
    },
    selectionChanged(path) {
      if (path !== shownFor) activePart = null;
      shownFor = path;
      showParts();
      const code = path ? (activePart ? effectiveMesh.get(activePart) : effective.get(path)) : null;
      if (active && code) pick(code); // without a material, the Browser one stays so that it can be assigned
    },
    newMaterial,
    assignToSelection() {
      const sel = d.selected();
      if (!editable) return;
      if (!selectedCode || !sel) return d.toast('Select a material and an element first', 'info');
      // the active part, or every part of the element (an element without parts: itself)
      const parts = partsOf(rows, sel, d.model()).map((p) => p.path);
      assignKeys(activePart ? [activePart] : parts.length ? parts : [sel], selectedCode);
    },
    async assignByRule() {
      if (!editable) return;
      const answer = await askRule({
        classes: [...new Set(rows.map((r) => r.cls))].sort(),
        storeys: [...new Set(rows.map((r) => r.storey))].sort(),
        materials: entries.map((e) => ({ code: e.def.code, name: e.def.name })),
        target: selectedCode,
      });
      if (!answer) return;
      // each matching element is assigned through its parts (an element without parts: itself)
      const matched = matchRule(rows, answer.rule);
      const only = answer.rule.material; // with a current material in the rule, only the parts that have it
      const keys = [...new Set(matched.flatMap((el) => {
        const parts = partsOf(rows, el, d.model()).filter((p) => only === undefined || (p.materialCode ?? '') === only).map((p) => p.path);
        return (parts.length ? parts : [el]).flatMap((p) => editKey(p) ?? []);
      }))];
      if (!keys.length) return d.toast('No elements match that rule', 'info');
      if (await d.actions.assignMaterial(keys, answer.target, 'Assign by Rule')) {
        d.toast(`Assigned ${byCode.get(answer.target)?.name ?? answer.target} to ${matched.length} elements`, 'info');
      }
    },
    setColors(on) {
      colorsOn = on;
      apply();
    },
    partPicked(mesh) {
      if (!active) return;
      const sel = d.selected();
      if (!mesh || !sel || elementOfMesh(rows, mesh) !== sel) {
        activePart = null;
        partsPanel.setActive(null);
        return;
      }
      activePart = mesh;
      partsPanel.setActive(mesh);
      d.viewer.select(mesh);
      const code = effectiveMesh.get(mesh);
      if (code) pick(code); // the Browser follows the part's material
    },
    dropMaterial(code, meshPath) {
      if (editable && meshPath) assignTo(code, meshPath);
    },
    setEditable(on) {
      editable = on;
      browser.setEditable(on);
      editor.setEditable(on);
      partsPanel.setEditable(on);
    },
  };
  return mode;
}
