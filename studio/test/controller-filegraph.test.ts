// The file graph starts from the document as it is on disk, not from the minimal layer Studio paints.
import { describe, expect, it, vi } from 'vitest';

const tauri = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: tauri.invoke }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn(), save: vi.fn() }));

import { DocumentController, type ControllerDeps, type DocWorkspace } from '../src/document/controller';
import { foreignFromFile } from '../src/modeling/foreign';
import { newSession, sessionModel, type EditSession } from '../src/modeling/session';
import type { LoadedModel } from '../src/model/load';
import type { IfcxFile } from '../src/ifcx/types';

class FakeWs implements DocWorkspace {
  setModel(_m: LoadedModel | null) {}
  updateModel(_m: LoadedModel) {}
  setEditable() {}
  setDirty() {}
  showPlan() {}
  setComposer() {}
}

function controller(): DocumentController {
  const deps = {
    ws: new FakeWs(),
    pickSavePath: vi.fn(async () => null),
    askSaveChanges: vi.fn(async () => 'discard' as const),
    toast: vi.fn(),
    remember: vi.fn(async () => {}),
    buildModel: sessionModel,
    readText: vi.fn(async (p: string): Promise<string> => {
      throw new Error(`not found: ${p}`);
    }),
    exists: vi.fn(async () => false),
    confirm: vi.fn(async () => true),
  } satisfies ControllerDeps;
  return new DocumentController(deps);
}

async function open(ctrl: DocumentController, s: EditSession): Promise<void> {
  await ctrl.opened(await sessionModel(s), s);
}

const converted = (): IfcxFile => ({
  header: { id: 's.ifcx', ifcxVersion: 'ifcx_alpha', dataVersion: '1.0.0', author: '', timestamp: '' },
  imports: [
    { uri: 'https://ifcx.dev/@standards.buildingsmart.org/ifc/core/ifc@v5a.ifcx' },
    { uri: '../../02_SHARED/FED/Z-0001.ifcx' },
    { uri: '../../library/materials/materiales.test1.ifcx' },
  ],
  schemas: {},
  data: [
    { path: 'P', children: { s: 'S' }, attributes: { 'bsi::ifc::class': { code: 'IfcProject' } } },
    { path: 'S', attributes: { 'bsi::ifc::class': { code: 'IfcSite' } }, payloads: { door: { uri: './s_assets/door.ifcx' } } },
  ],
});

describe('DocumentController.fileGraphSource', () => {
  it('is null without a document', () => {
    expect(controller().fileGraphSource()).toBeNull();
  });

  it('a foreign file gives its own imports and nodes', async () => {
    const ctrl = controller();
    await open(ctrl, foreignFromFile(converted(), 'C:/p/01_WIP/STR/s.ifcx'));
    const f = ctrl.fileGraphSource()!;
    const uris = f.imports.map((i) => i.uri);
    expect(uris).toContain('../../02_SHARED/FED/Z-0001.ifcx');
    expect(uris).toContain('../../library/materials/materiales.test1.ifcx');
    expect(f.data.some((n) => n.payloads?.door?.uri === './s_assets/door.ifcx')).toBe(true);
  });

  it('a Studio document gives its imports', async () => {
    const ctrl = controller();
    const s = newSession();
    s.path = 'C:/p/casa.ifcx';
    s.doc.imports = [...s.doc.imports, './casa.cost-system.ifcx'];
    await open(ctrl, s);
    expect(ctrl.fileGraphSource()!.imports.map((i) => i.uri)).toContain('./casa.cost-system.ifcx');
  });
});
