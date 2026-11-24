// Material Editor: header, preview (see previewbox.ts, which opens the modal) and the fields in collapsible
// sections (sections.ts). Each field is confirmed with `change` (or Enter).
import { webglAvailable, createMaterialPreview, type MaterialPreview, type PreviewMaterial } from '../render/materialpreview';
import type { CatalogEntry } from './catalog';
import { K_DENSITY, K_DESCRIPTION, K_DIFFUSE, K_GLTF, K_MATERIAL, K_NAME, K_OPACITY } from './nodes';
import { mountPreviewBox } from './previewbox';
import { openPreviewModal, type PreviewModalOptions } from './previewmodal';
import { section } from './sections';
import type { MaterialDef, MaterialTexture } from './state';
import { readTextureFile } from './textureimage';

export interface MaterialEditor {
  show(entry: CatalogEntry | null): void;
  setEditable(on: boolean): void;
}

export interface MaterialEditorCallbacks {
  onChange(code: string, def: MaterialDef): void;
  /** Carries the overrides of this model to the library of the material. */
  onPromote(code: string): void;
  /** Quita las sobrescrituras de este modelo. */
  onReset(code: string): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/**
 * The real preview; null if this environment has no WebGL. Only the modal's is `interactive`: in the panel a
 * click opens the modal, and a drag or the wheel there would turn it and keep the column from scrolling.
 */
const defaultPreview = (canvas: HTMLCanvasElement, size: number, interactive = false): MaterialPreview | null =>
  webglAvailable() ? createMaterialPreview(canvas, size, { interactive }) : null;

export function mountMaterialEditor(
  host: HTMLElement,
  cb: MaterialEditorCallbacks,
  makePreview: (canvas: HTMLCanvasElement, size: number, interactive?: boolean) => MaterialPreview | null = defaultPreview,
  readImage: (file: File) => Promise<string> = readTextureFile,
  openModal: (o: PreviewModalOptions) => { close(): void } = openPreviewModal,
): MaterialEditor {
  const root = el('section', 'ws-panel mat-editor');
  root.setAttribute('aria-label', 'Material');
  const body = el('div', 'ws-panel-body mat-body');
  const empty = el('p', 'mat-empty', 'Select a material to edit it.');

  // --- header: the color, the name and where the material comes from ---
  const head = el('div', 'mat-head');
  const swatch = el('span', 'mat-swatch');
  const title = el('h3', 'mat-title');
  const subtitle = el('p', 'mat-subtitle');
  head.append(swatch, title, subtitle);

  // --- the collapsible sections (their open state lives in this computer) ---
  const appearance = section('appearance', 'Appearance', true);
  const identity = section('identity', 'Identity', true);
  const physical = section('physical', 'Physical & classification', false);
  const descriptionSec = section('description', 'Description', false);

  const wraps = new Map<HTMLElement, HTMLElement>();
  const field = (parent: HTMLElement, label: string, type: string, attrs: Partial<HTMLInputElement> = {}) => {
    const wrap = el('label', 'mat-field');
    const input = el('input');
    input.type = type;
    Object.assign(input, attrs);
    wrap.append(el('span', 'mat-field-label', label), input);
    parent.append(wrap);
    wraps.set(input, wrap);
    return input;
  };
  const labeled = (parent: HTMLElement, label: string, ...children: HTMLElement[]) => {
    const wrap = el('label', 'mat-field');
    wrap.append(el('span', 'mat-field-label', label), ...children);
    parent.append(wrap);
    return wrap;
  };

  // Appearance: color (with its value written down), opacity (slider + number) and texture.
  const color = el('input');
  color.type = 'color';
  const hex = el('span', 'mat-hex');
  const colorWrap = labeled(appearance.body, 'Color', color, hex);
  wraps.set(color, colorWrap);
  const opacity = el('input', 'mat-opacity-range');
  opacity.type = 'range';
  opacity.min = '0';
  opacity.max = '100';
  opacity.step = '1';
  const opacityNumber = el('input', 'mat-opacity-number');
  opacityNumber.type = 'number';
  Object.assign(opacityNumber, { min: '0', max: '100', step: '1' });
  const opacityRow = el('div', 'mat-opacity-row');
  opacityRow.append(opacity, opacityNumber);
  const opacityWrap = labeled(appearance.body, 'Opacity', opacityRow);
  wraps.set(opacityNumber, opacityWrap);

  // --- Texture: color image of the material and the meters it covers ---
  const textureBox = el('div', 'mat-texture');
  const thumb = el('img', 'mat-texture-thumb');
  thumb.alt = 'Texture';
  const textureNote = el('p', 'mat-texture-note');
  const textureSizeText = el('p', 'mat-texture-size-text');
  const chooseBtn = el('button', 'mat-action mat-texture-choose', 'Choose image…');
  chooseBtn.type = 'button';
  const removeBtn = el('button', 'mat-action mat-texture-remove', 'Remove');
  removeBtn.type = 'button';
  const fileInput = el('input', 'mat-texture-file');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';
  fileInput.hidden = true;
  const textureBar = el('div', 'mat-actions');
  textureBar.append(chooseBtn, removeBtn, fileInput);
  const sizeRow = el('div', 'mat-texture-size');
  const texWidth = field(sizeRow, 'Width (m)', 'number', { min: '0', step: 'any' });
  const texHeight = field(sizeRow, 'Height (m)', 'number', { min: '0', step: 'any' });
  textureBox.append(el('span', 'mat-field-label', 'Texture'), thumb, textureNote, textureSizeText, textureBar, sizeRow);
  appearance.body.append(textureBox);

  // Identity and the rest.
  const name = field(identity.body, 'Name', 'text');
  const code = field(identity.body, 'Code', 'text');
  const uri = field(identity.body, 'URI', 'text');
  const density = field(physical.body, 'Density (kg/m³)', 'number', { min: '0', step: 'any' });
  const classification = el('p', 'mat-classification');
  const classWrap = el('div', 'mat-field');
  classWrap.append(el('span', 'mat-field-label', 'Classification'), classification);
  physical.body.append(classWrap);
  const description = el('textarea', 'mat-textarea');
  const descriptionWrap = el('label', 'mat-field');
  descriptionWrap.append(el('span', 'mat-field-label', 'Description'), description);
  descriptionSec.body.append(descriptionWrap);
  wraps.set(description, descriptionWrap);

  const actions = el('div', 'mat-actions');
  body.append(empty, head, appearance.root, identity.root, physical.root, descriptionSec.root, actions);
  root.append(el('header', 'ws-panel-title', 'Material'), body);

  // --- Preview: full width, ⤢ and the shape buttons (the box hides itself without WebGL) ---
  const preview = mountPreviewBox(makePreview, currentMaterial, () => name.value, openModal, () => current !== null);
  body.insertBefore(preview.root, appearance.root);
  host.replaceChildren(root);

  const controls: (HTMLInputElement | HTMLTextAreaElement)[] = [name, code, uri, color, opacity, opacityNumber, density, description];
  /** Which attribute of the node each field overrides. */
  const keyOf = new Map<HTMLElement, string>([
    [name, K_NAME], [code, K_MATERIAL], [uri, K_MATERIAL], [color, K_DIFFUSE], [opacityNumber, K_OPACITY], [density, K_DENSITY], [description, K_DESCRIPTION],
  ]);
  const actionBtn = (label: string, onClick: () => void) => {
    const b = el('button', 'mat-action', label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  };

  let current: CatalogEntry | null = null;
  let editable = true;
  /** Texture of the chosen material as confirmed. */
  let texture: MaterialTexture | undefined;
  /** Último error al leer una imagen; se borra al cambiar de material. */
  let textureError = '';
  /** Opacity as confirmed, per hundred: where a mistyped number goes back to. */
  let committedPct = 100;

  /** The material as the panel shows it now (what the preview and the modal receive). */
  function currentMaterial(): PreviewMaterial {
    return {
      color: color.value,
      opacity: (opacityPct(opacityNumber.value) ?? committedPct) / 100,
      ...(texture ? { texture } : {}),
    };
  }

  function sync(): void {
    const on = editable && current !== null;
    empty.hidden = current !== null;
    for (const s of [head, preview.root, appearance.root, identity.root, physical.root, descriptionSec.root, actions]) s.hidden = current === null;
    for (const i of controls) i.disabled = !on;
    chooseBtn.disabled = !on;
    fileInput.disabled = !on;
    removeBtn.disabled = !on || !texture;
    texWidth.disabled = texHeight.disabled = !on || !texture;
    for (const b of actions.querySelectorAll('button')) b.disabled = !editable;
  }

  /** Where the material comes from, what this model overrides and the actions that follow from there. */
  function describe(e: CatalogEntry): void {
    const origin = e.site === null ? 'no file' : e.site === 'document' ? 'this model' : e.sourceName ?? 'no file';
    subtitle.textContent = `${e.def.code} · ${origin}`;
    swatch.style.background = e.def.color;
    for (const [node, wrap] of wraps) wrap.classList.toggle('mat-field-overridden', e.overridden.includes(keyOf.get(node)!));
    textureBox.classList.toggle('mat-field-overridden', e.overridden.includes(K_GLTF));
    actions.replaceChildren();
    if (e.overridden.length === 0) return;
    if (e.site === 'library') actions.append(actionBtn('Change in library', () => cb.onPromote(e.def.code)));
    actions.append(actionBtn('Reset', () => cb.onReset(e.def.code)));
  }

  function renderTexture(): void {
    thumb.hidden = !texture;
    if (texture) thumb.setAttribute('src', texture.image);
    else thumb.removeAttribute('src');
    textureSizeText.hidden = !texture;
    if (texture) textureSizeText.textContent = `${texture.width} × ${texture.height} m per repeat`;
    sizeRow.hidden = !texture;
    texWidth.value = texture ? String(texture.width) : '';
    texHeight.value = texture ? String(texture.height) : '';
    const text = textureError || (texture ? '' : 'No texture');
    textureNote.textContent = text;
    textureNote.hidden = text === '';
  }

  function fill(e: CatalogEntry): void {
    const d = e.def;
    name.value = d.name;
    code.value = d.code;
    color.value = d.color;
    hex.textContent = d.color.toUpperCase();
    const pct = String(Math.round(d.opacity * 100));
    opacity.value = pct;
    opacityNumber.value = pct;
    committedPct = Number(pct);
    density.value = d.density === undefined ? '' : String(d.density);
    description.value = d.description ?? '';
    uri.value = d.uri ?? '';
    classification.textContent = d.classification ?? '—';
    title.textContent = d.name;
    texture = d.texture ? { ...d.texture } : undefined;
    textureError = '';
    renderTexture();
    preview.live(currentMaterial());
  }

  /** Percent 0–100 of a typed opacity; null if it is not one. */
  function opacityPct(v: string): number | null {
    const n = Number(v);
    return v !== '' && Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
  }

  const read = (): MaterialDef => ({
    name: name.value,
    code: code.value,
    color: color.value,
    opacity: (opacityPct(opacityNumber.value) ?? committedPct) / 100,
    ...(description.value ? { description: description.value } : {}),
    ...(uri.value ? { uri: uri.value } : {}),
    ...(density.value !== '' ? { density: Number(density.value) } : {}),
    ...(texture ? { texture } : {}),
  });

  const live = (): void => {
    if (current) preview.live(currentMaterial());
  };

  /** Commits and remembers the opacity the controls go back to. */
  const commit = () => {
    if (!current) return;
    const p = opacityPct(opacityNumber.value);
    if (p !== null) committedPct = p;
    cb.onChange(current.def.code, read());
  };
  for (const i of [name, code, uri, color, density, description]) i.addEventListener('change', () => current && commit());
  // color and opacity are seen as they move, before the change is confirmed
  color.addEventListener('input', () => {
    hex.textContent = color.value.toUpperCase();
    swatch.style.background = color.value;
    live();
  });
  opacity.addEventListener('input', () => {
    opacityNumber.value = opacity.value;
    live();
  });
  opacity.addEventListener('change', () => {
    opacityNumber.value = opacity.value;
    commit();
  });
  opacityNumber.addEventListener('input', () => {
    const p = opacityPct(opacityNumber.value);
    if (p !== null) opacity.value = String(p);
    live();
  });
  opacityNumber.addEventListener('change', () => {
    const p = opacityPct(opacityNumber.value);
    if (p === null) {
      // a value out of 0–100 is not confirmed: it goes back to the confirmed one
      opacity.value = opacityNumber.value = String(committedPct);
      live();
      return;
    }
    opacity.value = String(p);
    commit();
  });

  // --- Texture: choose, remove and adjust the size ---
  chooseBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    const shown = current;
    if (!file || !shown) return;
    try {
      fileInput.value = '';
    } catch {
      // the same file cannot be chosen again until the material changes: it does not matter
    }
    try {
      const image = await readImage(file);
      if (current !== shown) return; // while it was being read, another material was chosen
      // a new image arrives without relief: the old normal map must not stay on it
      texture = { image, width: texture?.width ?? 1, height: texture?.height ?? 1 };
      textureError = '';
      renderTexture();
      sync();
      live();
      commit();
    } catch (err) {
      if (current !== shown) return;
      textureError = err instanceof Error ? err.message : 'Could not read that image';
      renderTexture();
    }
  });
  removeBtn.addEventListener('click', () => {
    texture = undefined;
    textureError = '';
    renderTexture();
    sync();
    live();
    commit();
  });
  /** Typed size, or null if it is not a positive number. */
  const typedSize = (): { width: number; height: number } | null => {
    const w = Number(texWidth.value);
    const h = Number(texHeight.value);
    return texWidth.value !== '' && texHeight.value !== '' && w > 0 && h > 0 && Number.isFinite(w) && Number.isFinite(h) ? { width: w, height: h } : null;
  };
  for (const input of [texWidth, texHeight]) {
    input.addEventListener('input', () => {
      const size = typedSize();
      if (current && texture) preview.live({ ...currentMaterial(), texture: { ...texture, ...size } });
    });
    input.addEventListener('change', () => {
      const size = typedSize();
      if (size && texture) {
        texture = { ...texture, ...size };
        renderTexture();
        commit();
      } else renderTexture(); // an impossible size goes back to the confirmed one
    });
  }
  sync();

  return {
    show(e) {
      current = e;
      if (e) {
        fill(e);
        describe(e);
      }
      sync();
    },
    setEditable(on) {
      editable = on;
      sync();
    },
  };
}
