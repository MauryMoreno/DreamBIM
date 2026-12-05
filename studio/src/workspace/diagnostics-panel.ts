// Diagnostics panel: the load warnings of the open model, grouped, behind a counter in the status bar.
// It replaces the loose notices on opening: one summary toast points here.
import {
  countDiagnostics,
  countText,
  diagnose,
  reportText,
  type DiagnosticCategory,
  type DiagnosticGroup,
} from '../model/diagnostics';
import { svgIcon } from '../shell/icons';
import { el } from './layout';

/** Lines shown per group; the rest are in the copied report. */
const MAX_ITEMS = 200;

export interface DiagnosticsPanel {
  /** A new model: its warnings, and those added from outside are forgotten. null = no document. */
  setModel(name: string | null, warnings: readonly string[], failedElements?: number): void;
  /** The same document recomposed (an edit, a layer): new warnings, the added ones are kept. */
  updateModel(warnings: readonly string[], failedElements?: number): void;
  /** Warnings that do not come from the model text, e.g. those of the IFC conversion. */
  add(category: DiagnosticCategory, items: readonly string[]): void;
  groups(): DiagnosticGroup[];
  open(): void;
  close(): void;
  readonly isOpen: boolean;
  dispose(): void;
}

export interface DiagnosticsPanelOptions {
  /** Copies the report; reports success or failure itself. */
  copy(text: string): void;
}

/** Mounts the counter in the status bar (before `before`, if given) and the panel above it. */
export function mountDiagnosticsPanel(statusEl: HTMLElement, opts: DiagnosticsPanelOptions, before?: Element | null): DiagnosticsPanel {
  let name = '';
  let warnings: readonly string[] = [];
  let failed = 0;
  let extra = new Map<DiagnosticCategory, string[]>();
  let groups: DiagnosticGroup[] = [];

  const button = el('button', 'ws-status-diag');
  button.type = 'button';
  button.hidden = true;
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-expanded', 'false');
  statusEl.insertBefore(button, before ?? null);

  const panel = el('div', 'diag-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Model diagnostics');
  panel.tabIndex = -1;
  panel.hidden = true;
  const head = el('div', 'diag-head');
  const title = el('div', 'diag-title');
  const summary = el('div', 'diag-summary');
  const copyBtn = el('button', 'diag-btn', 'Copy report');
  copyBtn.type = 'button';
  const closeBtn = el('button', 'diag-btn diag-close');
  closeBtn.type = 'button';
  closeBtn.title = 'Close';
  closeBtn.setAttribute('aria-label', 'Close');
  closeBtn.append(svgIcon('close', 14));
  const titles = el('div', 'diag-titles');
  titles.append(title, summary);
  head.append(titles, copyBtn, closeBtn);
  const body = el('div', 'diag-body');
  panel.append(head, body);
  document.body.append(panel);

  function recompute(): void {
    const extras: Partial<Record<DiagnosticCategory, string[]>> = Object.fromEntries(extra);
    if (failed > 0) extras.geometry = [`${failed} ${failed === 1 ? 'element' : 'elements'} could not be drawn (see console)`, ...(extras.geometry ?? [])];
    groups = diagnose(warnings, extras);
    const counts = countDiagnostics(groups);
    const text = countText(counts);
    button.hidden = !text;
    button.classList.toggle('has-errors', counts.errors > 0);
    button.replaceChildren(svgIcon('warning', 14), document.createTextNode(String(counts.errors + counts.warnings)));
    button.title = text ? `${text} on load. Show the model diagnostics.` : '';
    button.setAttribute('aria-label', text ? `Diagnostics: ${text}` : 'Diagnostics');
    if (!text && api.isOpen) api.close();
    render();
  }

  function render(): void {
    title.textContent = name ? `Diagnostics · ${name}` : 'Diagnostics';
    summary.textContent = countText(countDiagnostics(groups)) || 'No issues';
    body.replaceChildren(...groups.map(renderGroup));
  }

  function renderGroup(g: DiagnosticGroup): HTMLElement {
    const box = el('details', `diag-group diag-${g.severity}`);
    box.open = g.severity === 'error' || groups.length === 1;
    const sum = el('summary', 'diag-group-head');
    sum.append(
      el('span', 'diag-dot'),
      el('span', 'diag-group-title', g.title),
      el('span', 'diag-group-count', String(g.items.length)),
      el('span', 'diag-severity', g.severity === 'error' ? 'Error' : 'Warning'),
    );
    const hint = el('p', 'diag-hint', g.hint);
    const list = el('ul', 'diag-items');
    // always text: the lines carry names and paths that come from the model
    for (const w of g.items.slice(0, MAX_ITEMS)) list.append(el('li', 'diag-item', w));
    if (g.items.length > MAX_ITEMS) list.append(el('li', 'diag-item diag-more', `+${g.items.length - MAX_ITEMS} more (in the copied report)`));
    box.append(sum, hint, list);
    return box;
  }

  function place(): void {
    const r = statusEl.getBoundingClientRect();
    panel.style.bottom = `${Math.max(0, window.innerHeight - r.top) + 4}px`;
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !api.isOpen) return;
    e.preventDefault();
    e.stopPropagation(); // Esc closes the panel, it does not cancel the active tool
    api.close();
    button.focus();
  };
  const onDown = (e: MouseEvent) => {
    const t = e.target as Node;
    if (api.isOpen && !panel.contains(t) && !button.contains(t)) api.close();
  };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('mousedown', onDown, true);

  button.addEventListener('click', () => (api.isOpen ? api.close() : api.open()));
  closeBtn.addEventListener('click', () => {
    api.close();
    button.focus();
  });
  copyBtn.addEventListener('click', () => opts.copy(reportText(name || 'Model', groups)));

  const api: DiagnosticsPanel = {
    setModel(n, w, f = 0) {
      name = n ?? '';
      warnings = w;
      failed = f;
      extra = new Map();
      recompute();
    },
    updateModel(w, f = 0) {
      warnings = w;
      failed = f;
      recompute();
    },
    add(category, items) {
      if (!items.length) return;
      extra.set(category, [...(extra.get(category) ?? []), ...items]);
      recompute();
    },
    groups: () => groups,
    open() {
      if (!groups.length) return;
      place();
      panel.hidden = false;
      button.setAttribute('aria-expanded', 'true');
      panel.focus();
    },
    close() {
      panel.hidden = true;
      button.setAttribute('aria-expanded', 'false');
    },
    get isOpen() {
      return !panel.hidden;
    },
    dispose() {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onDown, true);
      panel.remove();
      button.remove();
    },
  };
  recompute();
  return api;
}
