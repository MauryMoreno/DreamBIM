import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ViewerSun } from '../src/render/viewer/sun';
import type { ViewerCore } from '../src/render/viewer/core';

describe('ViewerSun', () => {
  it('the shadow ground counts as opaque for ambient occlusion (contact shadow where the building meets it)', () => {
    const core = { scene: new THREE.Scene(), requestRender() {} } as unknown as ViewerCore;
    const sun = new ViewerSun(core, new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(10, 10, 10)));
    sun.updateSun();
    expect(sun.groundMesh?.userData.treatAsOpaque).toBe(true);
  });
});
