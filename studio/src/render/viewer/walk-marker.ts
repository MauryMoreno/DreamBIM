// First-person entry helpers: the pegman drop marker and the floors a walker can stand on.

import * as THREE from 'three';

/** Drop marker: a translucent disc with a ring, 0.4 m radius at scale 1, drawn over the floor. */
function walkMarker(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'walk-marker';
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(0.4, 40),
    new THREE.MeshBasicMaterial({ color: 0xf4b400, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.36, 0.42, 40),
    new THREE.MeshBasicMaterial({ color: 0xf4b400, transparent: true, opacity: 0.95, depthWrite: false }),
  );
  for (const m of [disc, ring]) {
    m.renderOrder = 10;
    m.raycast = () => {}; // never picked
    g.add(m);
  }
  return g;
}

/** Z component of the hit face normal, in world coordinates. */
export function upward(hit: THREE.Intersection): number {
  if (!hit.face) return 0;
  return hit.face.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize().z;
}

/**
 * Shows the drop marker at `at` (a ring on the floor, created and added to `scene` the first time), or hides it
 * when `at` is null. The ring keeps a readable size on screen from far away, but never gets smaller than a person.
 */
export function placeWalkMarker(marker: THREE.Group | null, at: THREE.Vector3 | null, scene: THREE.Scene, eye: THREE.Vector3): THREE.Group | null {
  if (!at) {
    if (marker) marker.visible = false;
    return marker;
  }
  marker ??= walkMarker();
  if (!marker.parent) scene.add(marker);
  marker.scale.setScalar(Math.max(1, eye.distanceTo(at) * 0.03));
  marker.position.set(at.x, at.y, at.z + 0.02);
  marker.visible = true;
  return marker;
}

/** Floor (almost horizontal face) at the centre of the screen, if one is being looked at. */
export function floorUnderView(ray: THREE.Raycaster, camera: THREE.Camera, colliders: THREE.Object3D[]): THREE.Vector3 | null {
  ray.setFromCamera(new THREE.Vector2(0, 0), camera);
  const hit = ray.intersectObjects(colliders, false)[0];
  return hit && Math.abs(upward(hit)) > 0.7 ? hit.point : null;
}

/** The lowest floor under a point (ground floor), or the model base if there is none. */
export function lowestFloor(ray: THREE.Raycaster, colliders: THREE.Object3D[], at: THREE.Vector3, bbox: THREE.Box3): THREE.Vector3 {
  ray.set(new THREE.Vector3(at.x, at.y, bbox.max.z + 1), new THREE.Vector3(0, 0, -1));
  const floors = ray.intersectObjects(colliders, false).filter(h => upward(h) > 0.7);
  const z = floors.length ? floors[floors.length - 1].point.z : bbox.min.z;
  return new THREE.Vector3(at.x, at.y, z);
}
