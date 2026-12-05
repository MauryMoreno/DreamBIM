export type ToastKind = 'info' | 'error';

/** A button in the notice, e.g. «View» to open the panel the notice summarizes. */
export interface ToastAction {
  label: string;
  run(): void;
}

const DURATION_MS = 4000;
/** With a button there is something to do: it stays longer. */
const ACTION_DURATION_MS = 8000;

function host(): HTMLElement {
  let el = document.getElementById('toasts');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toasts';
    document.body.appendChild(el);
  }
  return el;
}

/** Mensaje flotante que se descarta solo. Nunca usa alert(). */
export function toast(message: string, kind: ToastKind = 'info', action?: ToastAction): void {
  const item = document.createElement('div');
  item.className = kind === 'error' ? 'toast toast-error' : 'toast';
  item.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.textContent = message;
  item.append(text);
  if (action) {
    item.classList.add('toast-with-action');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-action';
    b.textContent = action.label;
    b.addEventListener('click', () => {
      item.remove();
      action.run();
    });
    item.append(b);
  }
  host().appendChild(item);
  setTimeout(() => item.remove(), action ? ACTION_DURATION_MS : DURATION_MS);
}
