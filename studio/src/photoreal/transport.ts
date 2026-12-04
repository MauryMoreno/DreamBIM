// Where the render request goes. The BytePlus CORS preflight does not allow `Authorization`, so a browser cannot
// call it directly: the web and `vite` call the same origin (CloudFront / the Vite proxy forward `api/v3/*` to
// BytePlus as is), and the desktop uses the Tauri HTTP plugin, which is not subject to CORS.
import { BYTEPLUS_HOST, type Transport } from './byteplus';

const inTauri = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export async function renderTransport(): Promise<Transport> {
  if (!inTauri()) return { base: '', fetch: globalThis.fetch.bind(globalThis) };
  // dynamic import: the web bundle never loads the plugin
  const { fetch } = await import('@tauri-apps/plugin-http');
  return { base: BYTEPLUS_HOST, fetch };
}
