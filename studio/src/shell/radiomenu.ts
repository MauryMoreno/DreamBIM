// Dropdown menu of radio options (Levels ▾ of the ribbon, Visual Style of the view bar).
// It is mounted on <body> while open; only one is open at a time. Esc or a click outside close it.

export interface RadioOption {
  value: string;
  label: string;
  /** Text at the right of the label (a keyboard shortcut). */
  hint?: string;
}

export interface RadioMenu {
  setSelected(value: string): void;
  close(): void;
}

let current: { anchor: HTMLElement; menu: RadioMenu } | null = null;

/**
 * Opens the menu below (or above) `anchor`; if it was already open for that button, it closes it and returns null.
 * Choosing an option closes the menu and calls `onChoose`; `onClose` reports any closing.
 */
export function toggleRadioMenu(
  anchor: HTMLElement,
  options: RadioOption[],
  selected: string | null,
  onChoose: (value: string) => void,
  /**
   * `commands`: a menu of actions, without the radio marks. `at`: opens at that point of the screen (a
   * context menu) instead of under the anchor, and opening it again does not close it.
   */
  opts: { above?: boolean; onClose?: () => void; commands?: boolean; at?: { x: number; y: number } } = {},
): RadioMenu | null {
  const wasOpen = !opts.at && current?.anchor === anchor;
  current?.menu.close();
  if (wasOpen) return null;

  const root = document.createElement('div');
  root.className = 'ribbon-menu';
  root.setAttribute('role', 'menu');
  const items = new Map<string, HTMLElement>();
  for (const o of options) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'theme-radio';
    const text = document.createElement('span');
    text.textContent = o.label;
    if (opts.commands) {
      item.setAttribute('role', 'menuitem');
      item.append(text);
    } else {
      item.setAttribute('role', 'menuitemradio');
      item.setAttribute('aria-checked', String(selected === o.value));
      const mark = document.createElement('span');
      mark.className = 'theme-radio-mark';
      item.append(mark, text);
    }
    if (o.hint) {
      const hint = document.createElement('span');
      hint.className = 'menu-hint';
      hint.textContent = o.hint;
      item.append(hint);
    }
    item.addEventListener('click', () => {
      menu.close();
      onChoose(o.value);
    });
    items.set(o.value, item);
    root.append(item);
  }

  if (opts.at) {
    root.style.left = `${opts.at.x}px`;
    root.style.top = `${opts.at.y}px`;
  } else {
    const r = anchor.getBoundingClientRect();
    root.style.left = `${r.left}px`;
    if (opts.above) root.style.bottom = `${window.innerHeight - r.top}px`;
    else root.style.top = `${r.bottom}px`;
  }
  document.body.append(root);
  if (opts.at) {
    // a context menu stays inside the window
    const m = root.getBoundingClientRect();
    if (m.right > window.innerWidth) root.style.left = `${Math.max(0, opts.at.x - m.width)}px`;
    if (m.bottom > window.innerHeight) root.style.top = `${Math.max(0, opts.at.y - m.height)}px`;
  }
  anchor.setAttribute('aria-expanded', 'true');

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') menu.close();
  };
  const onDown = (e: Event): void => {
    const t = e.target as Node;
    if (root.contains(t)) return;
    // a context menu (opened at a point) closes on any press outside it, also on its anchor (the
    // viewer canvas: pressing to orbit or pan); a dropdown leaves its button to toggle it
    if (opts.at || !anchor.contains(t)) menu.close();
  };
  document.addEventListener('keydown', onKey);
  document.addEventListener('pointerdown', onDown, true);

  const menu: RadioMenu = {
    setSelected(value) {
      for (const [v, item] of items) item.setAttribute('aria-checked', String(v === value));
    },
    close() {
      if (current?.menu !== menu) return;
      current = null;
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown, true);
      root.remove();
      anchor.setAttribute('aria-expanded', 'false');
      opts.onClose?.();
    },
  };
  current = { anchor, menu };
  return menu;
}
