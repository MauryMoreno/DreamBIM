// The Assistant's interface comes from the private dreambim-chat repository (frontend/). This says where it is and,
// so that the demo always comes from a known commit and not from whatever is half done on disk, the deploy only
// builds it from its main branch and with `frontend/` without pending changes.
import { resolve } from 'node:path';

export const CHAT_BRANCH = 'main';

/**
 * Folder of dreambim-chat: `DREAMBIM_CHAT_DIR` or the sibling of the DreamBIM checkout. It is not
 * `IFCX_CHATBOT_DIR`: that one is chatbot-revit, where the desktop app finds the Python agent.
 */
export function chatDir(env: string | undefined, studio: string): string {
  return env ? resolve(env) : resolve(studio, '..', '..', 'dreambim-chat');
}

export interface ChatGit {
  /** `git rev-parse --abbrev-ref HEAD` (a detached HEAD gives `HEAD`). */
  branch: string;
  /** Paths with uncommitted changes inside `frontend/` (`git status --porcelain -- frontend`). */
  dirtyFrontend: string[];
  /** `git rev-parse --short HEAD`. */
  commit: string;
}

export function checkChatSource(git: ChatGit): { ok: true; commit: string } | { ok: false; reason: string } {
  if (git.branch !== CHAT_BRANCH) {
    return { ok: false, reason: `dreambim-chat must be on branch ${CHAT_BRANCH} (is on ${git.branch})` };
  }
  if (git.dirtyFrontend.length) {
    return { ok: false, reason: `dreambim-chat/frontend has uncommitted changes: ${git.dirtyFrontend.join(', ')}` };
  }
  return { ok: true, commit: git.commit };
}
