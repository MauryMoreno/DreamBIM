// Copies the Assistant's interface into Studio (npm run sync-builtbot):
//   1. builds dreambim-chat/frontend with the /builtbot prefix;
//   2. copies it to studio/public/builtbot/ (outside git).
import { execSync } from 'node:child_process';
import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chatDir } from './web/builtbot-guard';

const studio = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const frontend = join(chatDir(process.env.DREAMBIM_CHAT_DIR, studio), 'frontend');
const out = join(frontend, 'out');
const dest = join(studio, 'public', 'builtbot');

if (!existsSync(join(frontend, 'package.json'))) {
  throw new Error(`The chat was not found at ${frontend}. Set DREAMBIM_CHAT_DIR to the dreambim-chat folder.`);
}
if (!existsSync(join(frontend, 'node_modules'))) {
  throw new Error(`The chat has no dependencies installed. Run pnpm install in ${frontend}.`);
}

console.log(`Building the chat (${frontend}) with base path /builtbot…`);
// without the NODE_ENV that vite-node sets: with a value other than production, Next fails to pre-render
const { NODE_ENV: _nodeEnv, ...env } = process.env;
execSync('npm run build', { cwd: frontend, stdio: 'inherit', env: { ...env, BUILTBOT_BASE_PATH: '/builtbot' } });
rmSync(dest, { recursive: true, force: true });
cpSync(out, dest, { recursive: true });

console.log(`Chat copied to ${dest}.`);
