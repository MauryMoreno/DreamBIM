import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ancestorsOf, applyNodeVisibility, EMPTY_TEMPORARY, hasTemporary, isShown, underAny } from '../src/render/visibility';
import { ViewerVisibility } from '../src/render/viewer/visibility';
import type { ViewerCore } from '../src/render/viewer/core';

/**
 * Tree like the one the viewer builds from a Revit IFC: the refrigerator hangs from the room
 * (L2 / 202 / Refrigerator) and the window from the wall. userData.cls is the class of the owning element.
 */
function model() {
  const mat = new THREE.MeshBasicMaterial();
  const mesh = (cls: string) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(), mat);
    m.userData.cls = cls;
    return m;
  };
  const group = (cls: string) => {
    const g = new THREE.Group();
    g.userData.cls = cls;
    return g;
  };

  const storey = group('IfcBuildingStorey');
  const space = group('IfcSpace');
  const spaceBody = mesh('IfcSpace');
  const fridge = group('IfcBuildingElementProxy');
  const fridgeBody = mesh('IfcBuildingElementProxy');
  const wall = group('IfcWall');
  const wallBody = mesh('IfcWall');
  const window = group('IfcWindow');
  const windowBody = mesh('IfcWindow');

  storey.add(space, wall);
  space.add(spaceBody, fridge);
  fridge.add(fridgeBody);
  wall.add(wallBody, window);
  window.add(windowBody);

  const all = [storey, space, spaceBody, fridge, fridgeBody, wall, wallBody, window, windowBody];
  return { all, storey, space, spaceBody, fridgeBody, wallBody, windowBody };
}

function apply(objs: THREE.Object3D[], hiddenClasses: string[], hiddenNodes: THREE.Object3D[] = []) {
  const classes = new Set(hiddenClasses);
  for (const o of objs) applyNodeVisibility(o, !hiddenNodes.includes(o), classes);
}

describe('ocultar por clase', () => {
  it('hiding IfcSpace does not hide what is inside the room', () => {
    const m = model();
    apply(m.all, ['IfcSpace']);
    expect(isShown(m.spaceBody)).toBe(false);
    expect(isShown(m.fridgeBody)).toBe(true);
  });

  it('hiding IfcWall leaves visible the windows that hang from the wall', () => {
    const m = model();
    apply(m.all, ['IfcWall']);
    expect(isShown(m.wallBody)).toBe(false);
    expect(isShown(m.windowBody)).toBe(true);
  });

  it('volver a mostrar la clase la recupera', () => {
    const m = model();
    apply(m.all, ['IfcSpace']);
    apply(m.all, []);
    expect(isShown(m.spaceBody)).toBe(true);
    expect(m.spaceBody.userData.classHidden).toBe(false);
  });

  it('it sets classHidden for whoever copies the tree without looking at the layers', () => {
    const m = model();
    apply(m.all, ['IfcSpace']);
    expect(m.spaceBody.userData.classHidden).toBe(true);
    expect(m.fridgeBody.userData.classHidden).toBe(false);
  });
});

describe('ocultar un nodo', () => {
  it('hiding a level in the tree still hides everything it contains', () => {
    const m = model();
    apply(m.all, [], [m.storey]);
    expect(isShown(m.fridgeBody)).toBe(false);
    expect(isShown(m.windowBody)).toBe(false);
  });
});

describe('ocultar/aislar temporal', () => {
  it('underAny finds the path or one of its ancestors', () => {
    const set = new Set(['a/b']);
    expect(underAny('a/b', set)).toBe(true);
    expect(underAny('a/b/c/d', set)).toBe(true);
    expect(underAny('a/bc', set)).toBe(false);
    expect(underAny('a', set)).toBe(false);
  });

  it('ancestorsOf gives every proper ancestor, once', () => {
    expect([...ancestorsOf(new Set(['a/b/c', 'a/b/d', 'x/y']))].sort()).toEqual(['a', 'a/b', 'x']);
  });

  it('hasTemporary is false for the empty state', () => {
    expect(hasTemporary(EMPTY_TEMPORARY)).toBe(false);
    expect(hasTemporary(null)).toBe(false);
    expect(hasTemporary({ ...EMPTY_TEMPORARY, hide: new Set(['a']) })).toBe(true);
  });

  /** The model tree of `model()` keyed by path, as ViewerCore.objects. */
  function viewer() {
    const m = model();
    const objects = new Map<string, THREE.Object3D>([
      ['L2', m.storey], ['L2/202', m.all[1]], ['L2/202/body', m.spaceBody], ['L2/202/fridge', m.all[3]],
      ['L2/202/fridge/body', m.fridgeBody], ['L2/wall', m.all[5]], ['L2/wall/body', m.wallBody],
      ['L2/wall/win', m.all[7]], ['L2/wall/win/body', m.windowBody],
    ]);
    const noop = () => {};
    const v = new ViewerVisibility({ objects } as unknown as ViewerCore, {
      levelFocus: () => null, syncBatches: noop, syncMirrors: noop, edgesPossible: () => false,
      markEdgesDirty: noop, refreshWalk: noop, onVisibilityChange: noop, requestRender: noop,
    });
    v.setHiddenClasses(new Set());
    return { m, v };
  }

  it('isolating elements shows only them and what hangs from them', () => {
    const { m, v } = viewer();
    v.setTemporary({ ...EMPTY_TEMPORARY, isolate: new Set(['L2/wall/win', 'L2/202/fridge']) });
    expect(isShown(m.windowBody)).toBe(true);
    expect(isShown(m.fridgeBody)).toBe(true);
    expect(isShown(m.wallBody)).toBe(false); // the wall is an ancestor: its own geometry is not drawn
    expect(isShown(m.spaceBody)).toBe(false);
  });

  it('hiding elements takes what hangs from them; Reset brings them back', () => {
    const { m, v } = viewer();
    v.setTemporary({ ...EMPTY_TEMPORARY, hide: new Set(['L2/wall']) });
    expect(isShown(m.wallBody)).toBe(false);
    expect(isShown(m.windowBody)).toBe(false);
    expect(isShown(m.fridgeBody)).toBe(true);
    v.setTemporary(null);
    expect(isShown(m.wallBody)).toBe(true);
    expect(isShown(m.windowBody)).toBe(true);
  });

  it('isolating a category draws only its geometry, not what hangs from it', () => {
    const { m, v } = viewer();
    v.setTemporary({ ...EMPTY_TEMPORARY, isolateClasses: new Set(['IfcWall']) });
    expect(isShown(m.wallBody)).toBe(true);
    expect(isShown(m.windowBody)).toBe(false);
    expect(isShown(m.fridgeBody)).toBe(false);
  });

  it('hiding a category leaves the other classes that hang from it', () => {
    const { m, v } = viewer();
    v.setTemporary({ ...EMPTY_TEMPORARY, hideClasses: new Set(['IfcWall']) });
    expect(isShown(m.wallBody)).toBe(false);
    expect(isShown(m.windowBody)).toBe(true);
  });
});
