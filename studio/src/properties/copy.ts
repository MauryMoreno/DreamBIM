// Copies text to the clipboard and reports the result; it never throws.
import { toast } from '../shell/toast';

export function copyText(text: string, done: string, failed: string, notify: typeof toast = toast): void {
  const fail = () => notify(failed, 'error');
  try {
    // sin API de portapapeles (contexto no seguro) o con writeText que lanza: mismo aviso
    const written = navigator.clipboard?.writeText(text);
    if (!written) return fail();
    written.then(() => notify(done, 'info'), fail);
  } catch {
    fail();
  }
}

export function copyPath(text: string, notify: typeof toast = toast): void {
  copyText(text, 'Path copied', 'Could not copy the path', notify);
}
