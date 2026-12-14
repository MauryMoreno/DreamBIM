// Pegman: a little figure in the view bar. Drag it onto a floor of the view and the walk starts
// standing there (like Street View); a ring on the floor shows where it would land. Only surfaces facing
// up accept it: walls, ceilings and the sky do not. A plain click walks from the centre of the view.
import type * as THREE from 'three';
import { svgIcon } from '../shell/icons';
import type { WorkspaceViewer } from './types';

/** Pixels the pointer must travel before a press becomes a drag. */
const DRAG_THRESHOLD = 4;

export interface PegmanDeps {
  /** Walk from the centre of the view (same as the Walk button). */
  toggleWalk(): void;
  /** Walk standing on a floor point. */
  walkAt(at: THREE.Vector3): void;
}

export interface Pegman {
  /** Hides the pegman while walking on foot (the walker is the pegman); it stays next to the drone. */
  sync(): void;
}

export function mountPegman(host: HTMLElement, viewer: WorkspaceViewer, deps: PegmanDeps): Pegman {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ws-vb-btn pegman';
  btn.title = 'Drag onto a floor to walk there';
  btn.setAttribute('aria-label', 'Walk: drag onto a floor');
  btn.append(svgIcon('pegman', 16));
  host.append(btn);

  let ghost: HTMLElement | null = null;
  let start: { x: number; y: number } | null = null;
  let last: { x: number; y: number } | null = null;
  let queued = false;

  /** Floor under the pointer, at most once per frame (raycasting a big model is not free). */
  const track = () => {
    queued = false;
    if (!ghost || !last) return;
    const target = viewer.walkFloorAt(last.x, last.y);
    viewer.setWalkMarker(target);
    ghost.classList.toggle('ok', target !== null);
  };

  const begin = (x: number, y: number) => {
    ghost = document.createElement('div');
    ghost.className = 'pegman-ghost';
    ghost.append(svgIcon('pegman', 30));
    document.body.append(ghost);
    btn.classList.add('dragging');
    document.body.classList.add('pegman-dragging');
    move(x, y);
  };

  const move = (x: number, y: number) => {
    last = { x, y };
    if (ghost) ghost.style.transform = `translate(${x}px, ${y}px)`;
    if (!queued) {
      queued = true;
      requestAnimationFrame(track);
    }
  };

  const end = (drop: boolean) => {
    const wasDrag = ghost !== null;
    // the floor under the final position, not the one of the last frame
    const at = drop && last && wasDrag ? viewer.walkFloorAt(last.x, last.y) : null;
    ghost?.remove();
    ghost = null;
    start = null;
    last = null;
    btn.classList.remove('dragging');
    document.body.classList.remove('pegman-dragging');
    viewer.setWalkMarker(null);
    window.removeEventListener('keydown', onKey, true);
    if (at) deps.walkAt(at);
    return wasDrag;
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    e.preventDefault();
    end(false);
  };

  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    btn.setPointerCapture(e.pointerId);
    start = { x: e.clientX, y: e.clientY };
    window.addEventListener('keydown', onKey, true);
  });
  btn.addEventListener('pointermove', (e) => {
    if (!start) return;
    if (!ghost) {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_THRESHOLD) return;
      begin(e.clientX, e.clientY);
    } else move(e.clientX, e.clientY);
  });
  btn.addEventListener('pointerup', (e) => {
    if (!start) return;
    const dragged = end(true);
    if (btn.hasPointerCapture(e.pointerId)) btn.releasePointerCapture(e.pointerId);
    if (!dragged) deps.toggleWalk(); // a click, not a drag
  });
  btn.addEventListener('pointercancel', () => { if (start) end(false); });
  btn.addEventListener('lostpointercapture', () => { if (start) end(false); });

  const sync = () => { btn.hidden = viewer.walking && !viewer.droning; };
  sync();
  return { sync };
}
