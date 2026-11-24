import type * as THREE from 'three';

/** Drawn: layer 0 enabled and the whole ancestor chain visible. */
export function isShown(o: THREE.Object3D) {
  if (!o.layers.isEnabled(0)) return false;
  for (let c: THREE.Object3D | null = o; c; c = c.parent) if (!c.visible) return false;
  return true;
}

/**
 * Visibility of a model object.
 *
 * - `visible` (hiding a node in the tree, isolating, storeys) goes in Object3D.visible and is inherited:
 *   hiding a storey hides everything it contains.
 * - Hiding a class only removes the geometry of the elements of that class (userData.cls, the owning
 *   element's class), with layer 0, which is not inherited. Thus hiding IfcSpace does not take what is
 *   inside the room (Revit equipment hangs from the space) and hiding IfcWall does not take the wall's
 *   windows.
 *
 * `layerOn` is what isolating and the storeys decided about the layer (an ancestor with geometry of its
 * own is not drawn when isolating a descendant). userData.classHidden is left for whoever copies the
 * tree looking only at Object3D.visible (thumbnails).
 */
export function applyNodeVisibility(o: THREE.Object3D, visible: boolean, hiddenClasses: ReadonlySet<string>, layerOn = true) {
  const cls = o.userData.cls as string | undefined;
  const classHidden = !!cls && hiddenClasses.has(cls);
  o.userData.classHidden = classHidden;
  o.visible = visible;
  if (layerOn && !classHidden) o.layers.enable(0);
  else o.layers.disable(0);
}

/**
 * Temporary Hide/Isolate of a view (like Revit's sunglasses): it lives on top of what the tree hides and
 * is undone with Reset, without touching the model.
 *
 * - `isolate`: only these elements (and what hangs from them) are shown; null when there is no isolation.
 * - `isolateClasses`: only the geometry of these classes is drawn; null when there is none.
 * - `hide`: elements hidden with what hangs from them.
 * - `hideClasses`: classes whose geometry is not drawn (not inherited, like the hidden classes).
 */
export interface TemporaryView {
  isolate: ReadonlySet<string> | null;
  isolateClasses: ReadonlySet<string> | null;
  hide: ReadonlySet<string>;
  hideClasses: ReadonlySet<string>;
}

export const EMPTY_TEMPORARY: TemporaryView = { isolate: null, isolateClasses: null, hide: new Set(), hideClasses: new Set() };

/** The view has something hidden or isolated temporarily. */
export function hasTemporary(t: TemporaryView | null | undefined): boolean {
  return !!t && (t.isolate !== null || t.isolateClasses !== null || t.hide.size > 0 || t.hideClasses.size > 0);
}

/** The path or one of its ancestors is in `set` (paths are separated by `/`). */
export function underAny(path: string, set: ReadonlySet<string>): boolean {
  if (set.has(path)) return true;
  for (let i = path.lastIndexOf('/'); i > 0; i = path.lastIndexOf('/', i - 1)) {
    if (set.has(path.slice(0, i))) return true;
  }
  return false;
}

/** All the proper ancestors of the paths in `set`. */
export function ancestorsOf(set: ReadonlySet<string>): Set<string> {
  const out = new Set<string>();
  for (const p of set) {
    for (let i = p.lastIndexOf('/'); i > 0; i = p.lastIndexOf('/', i - 1)) {
      const a = p.slice(0, i);
      if (out.has(a)) break; // its own ancestors are already in
      out.add(a);
    }
  }
  return out;
}
