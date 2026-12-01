// Builds the file graph of the open document: every .ifcx it brings, recursively.
// Pure logic: the files come through an injected GraphReader, so it runs in the app and in tests.
import type { IfcxFile } from '../ifcx/types';
import type { Locator } from '../ifcx/layers';
import { sidecarFor } from '../modeling/sidecars';
import { fileGroup, SIDECAR_SUFFIXES, type FileGroup } from './filegraph-groups';
import { linkUri } from './uri';

export interface GraphNode {
  key: string;
  name: string;
  label: string;
  group: FileGroup;
  depth: number;
  missing?: string;
}

export interface GraphEdge {
  from: string;
  to: string;
  kind: 'import' | 'payload' | 'sidecar';
}

export interface FileGraph {
  root: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface GraphReader {
  /** Parses the file at this resolved location; throws when it cannot be read. */
  read(location: string): Promise<IfcxFile>;
  exists(location: string): Promise<boolean>;
  locate: Locator;
  /** Files read at once (default 8). */
  concurrency?: number;
  onProgress?(done: number): void;
}

const REMOTE = /^[a-z][a-z0-9+.-]*:\/\//i;
const last = (p: string) => p.split('/').pop() ?? p;

/** Identity of a resolved location: like `sameFile`, but usable as a Map key. */
function identity(loc: string): string {
  const s = loc.replace(/\\/g, '/');
  const drive = /^[A-Za-z]:(?=\/|$)/.exec(s);
  if (drive) return drive[0].toLowerCase() + s.slice(2);
  if (s.startsWith('//')) {
    const end = s.indexOf('/', 2);
    return end < 0 ? s.toLowerCase() : s.slice(0, end).toLowerCase() + s.slice(end);
  }
  return s;
}

/**
 * Walks `root` ("what it brings" only): imports, payload uris and sidecar files found by name.
 * A location is read once (a file imported by several files is one node); cycles end on the visited
 * set; a file that cannot be read is a node with `missing` and the rest of the graph goes on.
 */
export async function buildFileGraph(
  root: { file: IfcxFile; path: string | null; name: string },
  r: GraphReader,
): Promise<FileGraph> {
  const concurrency = Math.max(1, Math.floor(r.concurrency ?? 8));
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const byId = new Map<string, GraphNode>();
  const linked = new Set<string>(); // `fromId\0toId\0kind`

  const rootKey = root.path ?? root.name;
  const addNode = (key: string, label: string, group: FileGroup, depth: number): GraphNode => {
    const node: GraphNode = { key, name: last(key), label, group, depth };
    byId.set(identity(key), node);
    nodes.push(node);
    return node;
  };
  const addEdge = (from: GraphNode, to: GraphNode, kind: GraphEdge['kind']): boolean => {
    const id = `${identity(from.key)}\0${identity(to.key)}\0${kind}`;
    if (linked.has(id)) return false;
    linked.add(id);
    edges.push({ from: from.key, to: to.key, kind });
    return true;
  };

  // --- job pool: at most `concurrency` files read at once, and every job awaited ------------------
  const queue: (() => Promise<void>)[] = [];
  let workers = 0;
  let outstanding = 0;
  let finish!: () => void;
  const drained = new Promise<void>((res) => (finish = res));
  const addJob = (job: () => Promise<void>) => {
    queue.push(job);
    outstanding++;
    if (workers < concurrency) {
      workers++;
      void (async () => {
        while (queue.length) {
          const run = queue.shift()!;
          try {
            await run();
          } catch {
            /* a job that throws only means that file is not explored further */
          }
          outstanding--;
        }
        workers--;
        if (workers === 0 && outstanding === 0) finish();
      })();
    }
  };

  const rootLabel = root.path ? linkUri(root.path, rootKey) : rootKey;
  const rootNode = addNode(rootKey, rootLabel, fileGroup(rootKey), 0);
  const scheduled = new Set<string>([identity(rootKey)]);
  /** Schedules the read of a fresh node exactly once. */
  const schedule = (node: GraphNode) => {
    const id = identity(node.key);
    if (scheduled.has(id) || node.missing !== undefined) return;
    scheduled.add(id);
    addJob(() => readNode(node));
  };
  let done = 0;

  /** The Schemas node, created the first time a remote import appears at `depth`. */
  let schemasNode: GraphNode | null = null;
  const schemas = (depth: number) => (schemasNode ??= addNode('schemas', 'Schemas', 'schemas', depth));

  /** `from` can resolve a relative uri only when it lives at a real path (the root when saved). */
  const link = (from: GraphNode, uri: string, kind: GraphEdge['kind']) => {
    if (REMOTE.test(uri)) {
      addEdge(from, schemas(from.depth + 1), kind);
      return;
    }
    const locatable = identity(from.key) === identity(rootKey) ? root.path !== null : true;
    const where = locatable ? r.locate(uri, from.key) : uri;
    let to = byId.get(identity(where));
    if (!to) to = addNode(where, root.path ? linkUri(root.path, where) : where, fileGroup(where), from.depth + 1);
    if (!addEdge(from, to, kind)) return;
    if (!locatable && to.missing === undefined) to.missing = 'Unsaved document: the import cannot be resolved';
    schedule(to);
  };

  /** Extracts the uris the file brings; the parsed file stays local and is dropped after this. */
  const explore = (node: GraphNode, f: IfcxFile) => {
    for (const imp of f.imports ?? []) link(node, imp.uri, 'import');
    for (const d of f.data ?? []) for (const p of Object.values(d.payloads ?? {})) link(node, p.uri, 'payload');
  };

  const sidecars = async (node: GraphNode) => {
    if (node.group === 'library' || node.group === 'schemas' || node.missing !== undefined) return;
    const saved = identity(node.key) !== identity(rootKey) || root.path !== null;
    if (!saved) return;
    for (const suffix of SIDECAR_SUFFIXES) {
      const where = sidecarFor(node.key, { suffix });
      const id = identity(where);
      if (linked.has(`${identity(node.key)}\0${id}\0import`) || linked.has(`${identity(node.key)}\0${id}\0payload`)) continue;
      const known = byId.get(id);
      if (!known && !(await r.exists(where))) continue;
      const to = known ?? addNode(where, root.path ? linkUri(root.path, where) : where, fileGroup(where), node.depth + 1);
      if (!addEdge(node, to, 'sidecar')) continue;
      schedule(to);
    }
  };

  const readNode = async (node: GraphNode) => {
    try {
      const f = await r.read(node.key);
      explore(node, f);
    } catch (e) {
      node.missing = e instanceof Error ? e.message : String(e);
    }
    r.onProgress?.(++done);
    await sidecars(node);
  };

  // the root is in memory already: it is explored directly, then its children flow through the pool
  explore(rootNode, root.file);
  await sidecars(rootNode);
  if (workers === 0 && outstanding === 0) finish();
  await drained;
  return { root: rootKey, nodes, edges };
}
