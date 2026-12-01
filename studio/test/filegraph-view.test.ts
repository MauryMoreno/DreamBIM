import type { FileGraph } from '../src/composer/filegraph';
import type { LaidNode } from '../src/composer/filegraph-layout';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const stub = vi.hoisted(() => ({ hit: null as LaidNode | null }));

vi.mock('../src/composer/filegraph-geom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/composer/filegraph-geom')>();
  return {
    ...actual,
    hit: (nodes: LaidNode[], xf: Parameters<typeof actual.hit>[1], sx: number, sy: number) =>
      stub.hit ?? actual.hit(nodes, xf, sx, sy),
  };
});

const { mountFileGraphView } = await import('../src/composer/filegraph-view');

const graph = (missing = false): FileGraph => ({
  root: 'C:/p/fed.ifcx',
  nodes: [
    { key: 'C:/p/fed.ifcx', name: 'fed.ifcx', label: './fed.ifcx', group: 'fed', depth: 0 },
    { key: 'C:/p/a.ifcx', name: 'a.ifcx', label: './a.ifcx', group: 'arch', depth: 1 },
    {
      key: 'C:/p/x.ifcx', name: 'x.ifcx', label: './x.ifcx', group: 'other', depth: 1,
      ...(missing && { missing: 'not found' }),
    },
  ],
  edges: [
    { from: 'C:/p/fed.ifcx', to: 'C:/p/a.ifcx', kind: 'import' },
    { from: 'C:/p/fed.ifcx', to: 'C:/p/x.ifcx', kind: 'import' },
  ],
});

const laid = (key: string, group: LaidNode['group']): LaidNode => ({
  key, name: key, label: key, group, depth: 0, x: 0, y: 0, r: 9,
});

describe('mountFileGraphView', () => {
  let open: ReturnType<typeof vi.fn>;
  let view: ReturnType<typeof mountFileGraphView>;
  const status = () => view.element.querySelector('.fg-status')!.textContent;

  beforeEach(() => {
    stub.hit = null;
    document.body.innerHTML = '';
    open = vi.fn();
    view = mountFileGraphView({ open });
    document.body.append(view.element);
  });

  it('the status line counts files and missing ones', () => {
    view.setGraph(graph());
    expect(status()).toBe('3 files · 0 missing');
    view.setGraph(graph(true));
    expect(status()).toBe('3 files · 1 missing');
    view.setGraph(null);
    expect(status()).toBe('No document');
  });

  it('setBuilding shows and hides the progress text', () => {
    view.setGraph(graph());
    view.setBuilding(42);
    expect(status()).toContain('42');
    view.setBuilding(null);
    expect(status()).toBe('3 files · 0 missing');
  });

  it('double click opens the file under the cursor, but not Schemas nor missing', () => {
    view.setGraph(graph());
    view.shown(); // the view must survive a canvas with no 2D context
    const canvas = view.element.querySelector('canvas')!;
    stub.hit = laid('C:/p/fed.ifcx', 'fed');
    canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(open).toHaveBeenCalledWith('C:/p/fed.ifcx');
    open.mockClear();
    stub.hit = laid('schemas', 'schemas');
    canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(open).not.toHaveBeenCalled();
    stub.hit = { ...laid('C:/p/x.ifcx', 'other'), missing: 'not found' };
    canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(open).not.toHaveBeenCalled();
    view.hidden();
    view.dispose();
  });

  it('without a graph it paints an empty state and can be disposed', () => {
    view.setGraph(null);
    view.shown();
    view.hidden();
    view.setGraph(graph());
    view.dispose();
    expect(view.element.isConnected).toBe(true); // removal is the owner's job; dispose only unbinds
  });
});
