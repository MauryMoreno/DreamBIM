// Minimal Vite config for the Node performance scripts: the app's config (dev server, sample and OCR plugins)
// only adds startup time here.
import { defineConfig } from 'vite';

export default defineConfig({ resolve: { dedupe: ['three'] }, logLevel: 'warn' });
