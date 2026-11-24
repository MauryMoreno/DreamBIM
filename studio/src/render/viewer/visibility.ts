import { focusRole, type LevelFocus } from '../levels';
import { ancestorsOf, applyNodeVisibility, EMPTY_TEMPORARY, underAny, type TemporaryView } from '../visibility';
import type { ViewerCore } from './core';

/**
 * Classes hidden when a model opens: spaces (IfcSpace) would cover the interior, as in Revit, and
 * axis grids (IfcGrid) cross the whole model.
 */
export const DEFAULT_HIDDEN_CLASSES: readonly string[] = ['IfcSpace', 'IfcGrid'];

/** Drawing state the visibility pass refreshes after changing what is shown. */
interface VisibilityPeers {
  levelFocus(): LevelFocus | null;
  syncBatches(): void;
  syncMirrors(): void;
  edgesPossible(): boolean;
  markEdgesDirty(): void;
  refreshWalk(): void;
  onVisibilityChange(): void;
  requestRender(): void;
}

/** Hidden paths, hidden classes and the view's temporary hide/isolate; applies them to the model objects. */
export class ViewerVisibility {
  private hiddenPaths = new Set<string>();
  private hiddenClasses = new Set(DEFAULT_HIDDEN_CLASSES);
  private temporary: TemporaryView = EMPTY_TEMPORARY;

  constructor(private core: ViewerCore, private peers: VisibilityPeers) {}

  setHidden(paths: Set<string>) {
    this.hiddenPaths = paths;
    this.apply();
  }

  setHiddenClasses(codes: Set<string>) {
    this.hiddenClasses = codes;
    this.apply();
  }

  /** Temporary Hide/Isolate of the active view (null clears it). */
  setTemporary(t: TemporaryView | null) {
    this.temporary = t ?? EMPTY_TEMPORARY;
    this.apply();
  }

  apply() {
    const t = this.temporary;
    const iso = t.isolate;
    const isoAncestors = iso ? ancestorsOf(iso) : null;
    const hiddenClasses = t.hideClasses.size ? new Set([...this.hiddenClasses, ...t.hideClasses]) : this.hiddenClasses;
    for (const [path, obj] of this.core.objects) {
      // Hidden classes do not enter here: applyNodeVisibility removes them without inheriting to children.
      let visible = !this.hiddenPaths.has(path) && !t.hide.has(path);
      let layerOn = true;
      if (iso && visible) {
        const ancestor = isoAncestors!.has(path);
        visible = ancestor || underAny(path, iso);
        // an ancestor with geometry of its own must not be drawn when isolating a descendant
        if (ancestor && !iso.has(path) && obj.userData.baseMaterial) layerOn = false;
      }
      // isolating a category only draws the geometry of its elements; the tree stays as it is
      if (t.isolateClasses && !t.isolateClasses.has(obj.userData.cls as string)) layerOn = false;
      const focus = this.peers.levelFocus();
      if (focus && visible) {
        const role = focusRole(path, focus);
        if (role === 'hidden') visible = false;
        // an ancestor of the shown levels with geometry of its own (e.g. the terrain) is not drawn
        else if (role === 'ancestor' && obj.userData.baseMaterial) layerOn = false;
      }
      applyNodeVisibility(obj, visible, hiddenClasses, layerOn);
    }
    this.peers.syncBatches();
    this.peers.syncMirrors();
    if (this.peers.edgesPossible()) {
      this.peers.markEdgesDirty();
    }
    this.peers.refreshWalk();
    this.peers.onVisibilityChange();
    this.peers.requestRender();
  }
}
