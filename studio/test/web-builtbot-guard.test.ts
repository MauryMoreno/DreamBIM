// @vitest-environment node
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHAT_BRANCH, chatDir, checkChatSource } from '../scripts/web/builtbot-guard';

describe('source of the chat interface', () => {
  it('is the dreambim-chat folder next to the DreamBIM checkout', () => {
    expect(chatDir(undefined, '/x/DreamBIM/studio')).toBe(resolve('/x/dreambim-chat'));
    expect(chatDir('', '/x/DreamBIM/studio')).toBe(resolve('/x/dreambim-chat'));
  });

  it('DREAMBIM_CHAT_DIR points to another folder', () => {
    expect(chatDir('/y/chat', '/x/DreamBIM/studio')).toBe(resolve('/y/chat'));
  });

  it('the branch that is published is main', () => {
    expect(CHAT_BRANCH).toBe('main');
  });

  it('on the branch and without changes in frontend/ it lets it build and gives the commit', () => {
    expect(checkChatSource({ branch: 'main', dirtyFrontend: [], commit: 'abc1234' })).toEqual({ ok: true, commit: 'abc1234' });
  });

  it('on another branch it refuses and says which one it is on', () => {
    expect(checkChatSource({ branch: 'feat/redesign', dirtyFrontend: [], commit: 'abc1234' })).toEqual({
      ok: false,
      reason: 'dreambim-chat must be on branch main (is on feat/redesign)',
    });
  });

  it('with uncommitted changes in frontend/ it refuses and names them', () => {
    expect(
      checkChatSource({ branch: 'main', dirtyFrontend: ['frontend/src/a.ts', 'frontend/src/b.tsx'], commit: 'abc1234' }),
    ).toEqual({ ok: false, reason: 'dreambim-chat/frontend has uncommitted changes: frontend/src/a.ts, frontend/src/b.tsx' });
  });

  it('on a detached branch (HEAD) it also refuses', () => {
    expect(checkChatSource({ branch: 'HEAD', dirtyFrontend: [], commit: 'abc1234' }).ok).toBe(false);
  });

  it('the branch comes before the changes: the branch is warned about first', () => {
    const r = checkChatSource({ branch: 'feat/x', dirtyFrontend: ['frontend/x'], commit: 'abc' });
    expect(r).toMatchObject({ ok: false, reason: expect.stringContaining('must be on branch main') });
  });
});
