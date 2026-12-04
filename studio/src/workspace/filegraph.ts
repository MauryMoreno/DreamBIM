// Controller of the Graph view tab: builds the file graph when the tab is shown, rebuilds it when
// the document changes, and drops the result of a build that is no longer the latest one.
import { buildFileGraph, type GraphReader } from '../composer/filegraph';
import { mountFileGraphView, type FileGraphView } from '../composer/filegraph-view';
import { readIfcx } from '../model/read-ifcx';
import { locateImport } from '../model/schemas';
import { files } from '../platform/files';
import type { WorkspaceContext } from './context';

export interface FileGraphDeps {
  /** Injected in tests; the default reads with the app's own disk and locator. */
  build?: typeof buildFileGraph;
  view?: FileGraphView;
}

export interface FileGraphController {
  shown(): void;
  hidden(): void;
}

export function mountFileGraph(
  ctx: WorkspaceContext,
  host: HTMLElement,
  deps: FileGraphDeps = {},
): FileGraphController {
  const view = deps.view ?? mountFileGraphView({ open: (path) => ctx.opts.openReference?.(path) });
  host.replaceChildren(view.element);
  const build = deps.build ?? buildFileGraph;
  let visible = false;
  let dirty = true;
  let gen = 0;

  const reader = (g: number): GraphReader => ({
    read: (p) => readIfcx(p).then((x) => x.file),
    exists: (p) => files().exists(p),
    locate: locateImport,
    onProgress: (done) => {
      if (g === gen) view.setBuilding(done);
    },
  });

  const run = () => {
    const m = ctx.state.model;
    const g = ++gen;
    dirty = false;
    if (!m?.layer) {
      view.setGraph(null);
      return;
    }
    view.setBuilding(0);
    const file = ctx.opts.fileGraphSource?.() ?? m.layer.file;
    void build({ file, path: m.path, name: m.name }, reader(g))
      .then((graph) => {
        if (g === gen) view.setGraph(graph); // a newer build already started: this result is stale
      })
      .catch(() => {
        if (g === gen) {
          view.setBuilding(null);
          view.setGraph(null);
        }
      });
  };

  ctx.dispose.add(ctx.state.on('model', () => {
    dirty = true;
    if (visible) run();
  }));
  ctx.dispose.add(() => view.dispose());

  return {
    shown: () => {
      visible = true;
      view.shown();
      if (dirty) run();
    },
    hidden: () => {
      visible = false;
      view.hidden();
    },
  };
}
