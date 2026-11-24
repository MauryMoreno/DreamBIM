// Collapsible sections of the Material panel: the open/closed state of each one is remembered in this computer.
const KEY = 'ifcx-studio.materialSection.';

function readOpen(id: string): boolean | null {
  try {
    const v = localStorage.getItem(KEY + id);
    return v === null ? null : v === '1';
  } catch {
    return null;
  }
}

function writeOpen(id: string, open: boolean): void {
  try {
    localStorage.setItem(KEY + id, open ? '1' : '0');
  } catch {
    // no storage: the state is only valid for this session
  }
}

/** A `details` with a `summary` and a body div; its state survives the next mount under the given id. */
export function section(id: string, title: string, openByDefault: boolean): { root: HTMLElement; body: HTMLElement } {
  const root = document.createElement('details');
  root.className = 'mat-section';
  root.dataset.section = id;
  const summary = document.createElement('summary');
  summary.className = 'mat-section-title';
  summary.textContent = title;
  const body = document.createElement('div');
  body.className = 'mat-section-body';
  root.open = readOpen(id) ?? openByDefault;
  root.append(summary, body);
  root.addEventListener('toggle', () => writeOpen(id, root.open));
  return { root, body };
}
