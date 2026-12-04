import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IfcxFile } from '../src/ifcx/types';
import type { LoadedModel } from '../src/model/load';
import { WorkspaceState } from '../src/workspace/state';
import { Disposables } from '../src/workspace/context';
import type { WorkspaceContext } from '../src/workspace/context';
import type { FileGraph } from '../src/composer/filegraph';
import type { FileGraphView } from '../src/composer/filegraph-view';
import { mountFileGraph } from '../src/workspace/filegraph';

const ifcx = (): IfcxFile => ({
  header: { id: 'h', ifcxVersion: '', dataVersion: '', author: '', timestamp: '' },
  imports: [],
  schemas: {},
  data: [],
});

const model = (path: string): LoadedModel =>
  ({ name: path.split('/').pop()!, path, layer: { id: '1', name: 'x', file: ifcx(), enabled: true } }) as LoadedModel;

const fakeView = (): FileGraphView & { setGraph: ReturnType<typeof vi.fn>; setBuilding: ReturnType<typeof vi.fn> } => ({
  element: document.createElement('div'),
  setGraph: vi.fn(),
  setBuilding: vi.fn(),
  shown: vi.fn(),
  hidden: vi.fn(),
  dispose: vi.fn(),
});

describe('mountFileGraph', () => {
  let state: WorkspaceState;
  let ctx: WorkspaceContext;
  let view: ReturnType<typeof fakeView>;
  let graphs: FileGraph[];
  let resolveBuild: (() => void)[];
  let build: ReturnType<typeof vi.fn>;
  let host: HTMLElement;
  let ctl: ReturnType<typeof mountFileGraph>;

  const graphOf = (path: string): FileGraph => ({ root: path, nodes: [], edges: [] });

  beforeEach(() => {
    state = new WorkspaceState();
    state.model = model('C:/p/t.ifcx');
    ctx = { state, opts: {}, dispose: new Disposables() } as unknown as WorkspaceContext;
    view = fakeView();
    graphs = [];
    resolveBuild = [];
    build = vi.fn(() => {
      const g = graphOf(`C:/p/b${graphs.length + 1}.ifcx`);
      graphs.push(g);
      return new Promise<FileGraph>((res) => resolveBuild.push(() => res(g)));
    });
    host = document.createElement('div');
    ctl = mountFileGraph(ctx, host, { build, view });
  });

  const finishBuilds = () => {
    while (resolveBuild.length) resolveBuild.shift()!();
    return new Promise((res) => setTimeout(res, 0));
  };

  it('builds only when the tab is shown', async () => {
    expect(build).not.toHaveBeenCalled();
    ctl.shown();
    expect(build).toHaveBeenCalledTimes(1);
    await finishBuilds();
    expect(view.setGraph).toHaveBeenCalledTimes(1);
    ctl.hidden();
    expect(view.hidden).toHaveBeenCalled();
  });

  it('rebuilds on a model change while shown, marks dirty while hidden', async () => {
    ctl.shown();
    await finishBuilds();
    state.model = model('C:/p/other.ifcx'); // while shown: rebuild at once
    expect(build).toHaveBeenCalledTimes(2);
    await finishBuilds();
    ctl.hidden();
    state.model = model('C:/p/third.ifcx'); // while hidden: no build
    expect(build).toHaveBeenCalledTimes(2);
    ctl.shown();
    expect(build).toHaveBeenCalledTimes(3); // the pending change is built on show
  });

  it('drops the result of a stale build: only the latest reaches setGraph', async () => {
    ctl.shown();
    state.model = model('C:/p/b2.ifcx'); // a second model event right away
    expect(build).toHaveBeenCalledTimes(2);
    resolveBuild[1](); // the second finishes first
    await finishBuilds(); // this also settles the first one
    expect(view.setGraph).toHaveBeenCalledTimes(1);
    expect(view.setGraph).toHaveBeenCalledWith(graphs[1]);
  });

  it('walks the document source the app gives, not the painted layer', () => {
    const source = { ...ifcx(), imports: [{ uri: '../FED/Z-0001.ifcx' }] };
    (ctx.opts as { fileGraphSource?: () => IfcxFile | null }).fileGraphSource = () => source;
    ctl.shown();
    expect(build.mock.calls[0][0]).toEqual({ file: source, path: 'C:/p/t.ifcx', name: 't.ifcx' });
  });

  it('without a model it shows the empty state', async () => {
    state.model = null;
    ctl.shown();
    await finishBuilds();
    expect(view.setGraph).toHaveBeenCalledWith(null);
  });
});
