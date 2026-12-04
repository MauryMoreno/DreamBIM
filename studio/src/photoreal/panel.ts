// Render settings: the user's BytePlus key, the model, the default render type (presets.ts, each with its prompt)
// and additional instructions. "Render" saves them, closes the panel and starts the render over the 3D view.
import './photoreal.css';
import { clearRenderKey, loadRenderPrefs, saveRenderPrefs } from './prefs';
import { RENDER_PRESETS } from './presets';

export interface RenderPanelDeps {
  /** The view capture (data URL), shown as a preview. */
  image: string;
  /** Called after the settings are saved, with a key present. */
  onRender: () => void;
}

let current: HTMLElement | null = null;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
}

function field(label: string, control: HTMLInputElement | HTMLTextAreaElement, extra?: HTMLElement): HTMLLabelElement {
  const l = el('label', 'render-field');
  const row = el('span', 'render-field-row');
  control.classList.add('modal-input');
  row.append(control);
  if (extra) row.append(extra);
  l.append(el('span', 'render-field-label', label), row);
  return l;
}

/** Opens the panel (or returns the one already open). Esc or Cancel closes it without rendering. */
export function openRenderPanel(deps: RenderPanelDeps): HTMLElement {
  if (current?.isConnected) return current;
  const prefs = loadRenderPrefs();
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const scrim = el('div', 'modal-scrim');
  const box = el('div', 'modal render-panel');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', 'Render Settings');

  const capture = el('img', 'render-capture');
  capture.alt = 'Current view';
  capture.src = deps.image;

  const key = el('input');
  key.type = 'password';
  key.name = 'apiKey';
  key.autocomplete = 'off';
  key.value = prefs.apiKey;
  const forget = el('button', 'modal-btn render-forget', 'Forget key');
  forget.type = 'button';

  const model = el('input');
  model.name = 'model';
  model.value = prefs.model;

  const prompt = el('textarea');
  prompt.name = 'prompt';
  prompt.rows = 3;
  prompt.placeholder = 'Optional, added to the render type. E.g. red brick facade, wet street';
  prompt.value = prefs.prompt;

  // the render types: one radio each (the checked one is the default) and its full prompt to read
  const presets = el('fieldset', 'render-presets');
  presets.append(el('legend', 'render-field-label', 'Default render type'));
  for (const p of RENDER_PRESETS) {
    const item = el('div', 'render-preset');
    const label = el('label', 'render-preset-head');
    const radio = el('input');
    radio.type = 'radio';
    radio.name = 'preset';
    radio.value = p.id;
    radio.checked = p.id === prefs.preset;
    const text = el('span', 'render-preset-text');
    text.append(el('span', 'render-preset-name', p.name), el('span', 'render-preset-desc', p.description));
    label.append(radio, text);
    const details = el('details', 'render-preset-prompt');
    details.append(el('summary', '', 'Prompt'), el('p', '', p.prompt));
    item.append(label, details);
    presets.append(item);
  }
  const chosenPreset = () => presets.querySelector<HTMLInputElement>('input[name="preset"]:checked')?.value ?? prefs.preset;

  const status = el('p', 'render-status');
  status.setAttribute('role', 'status');

  const go = el('button', 'modal-btn modal-btn-primary render-generate', 'Render');
  go.type = 'button';
  const cancel = el('button', 'modal-btn', 'Cancel');
  cancel.type = 'button';
  const buttons = el('div', 'modal-buttons');
  buttons.append(cancel, go);

  const body = el('div', 'render-body');
  const images = el('div', 'render-images');
  images.append(capture);
  body.append(
    images,
    field('API key', key, forget),
    field('Model', model),
    presets,
    field('Additional instructions', prompt),
    status,
    el('p', 'render-note', 'Your key is stored in this browser and used only for BytePlus requests.'),
  );
  box.append(el('div', 'modal-title', 'Render Settings'), body, buttons);
  scrim.append(box);

  const finish = () => {
    scrim.remove();
    current = null;
    if (previous?.isConnected) previous.focus();
  };

  forget.addEventListener('click', () => {
    key.value = '';
    clearRenderKey();
  });
  cancel.addEventListener('click', finish);
  go.addEventListener('click', () => {
    saveRenderPrefs({ apiKey: key.value.trim(), model: model.value.trim() || prefs.model, prompt: prompt.value, preset: chosenPreset() });
    if (!key.value.trim()) {
      status.textContent = 'Enter your BytePlus API key';
      status.classList.add('is-error');
      key.focus();
      return;
    }
    finish();
    deps.onRender();
  });
  // the keyboard stays in the panel: the workspace shortcuts do not see what is typed here
  box.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') finish();
  });

  document.body.append(scrim);
  (key.value ? prompt : key).focus();
  current = box;
  return box;
}
