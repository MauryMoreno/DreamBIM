import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { DRONE_SPEED_MAX, DRONE_SPEED_MIN, DroneMode, droneSpeedFor, easeVelocity, stepSpeed, wishVelocity } from '../src/render/drone';

describe('drone flight', () => {
  it('moves level wherever it looks: forward and right come from the yaw only', () => {
    const fwd = wishVelocity(Math.PI / 2, 1, 0, 0, 10);
    expect(fwd.x).toBeCloseTo(0);
    expect(fwd.y).toBeCloseTo(10);
    expect(fwd.z).toBe(0);
    const right = wishVelocity(Math.PI / 2, 0, 1, 0, 10);
    expect(right.x).toBeCloseTo(10);
    expect(right.y).toBeCloseTo(0);
    expect(wishVelocity(0, 0, 0, 1, 4).toArray()).toEqual([0, 0, 4]);
  });

  it('diagonals are not faster and no keys means no wish', () => {
    expect(wishVelocity(0.3, 1, 1, 1, 6).length()).toBeCloseTo(6);
    expect(wishVelocity(0.3, 0, 0, 0, 6).lengthSq()).toBe(0);
  });

  it('accelerates and brakes smoothly, whatever the frame rate', () => {
    const wish = new THREE.Vector3(10, 0, 0);
    const once = easeVelocity(new THREE.Vector3(), wish, 0.1);
    const v = new THREE.Vector3();
    for (let i = 0; i < 10; i++) easeVelocity(v, wish, 0.01);
    expect(once.x).toBeGreaterThan(0);
    expect(once.x).toBeLessThan(10);
    expect(v.x).toBeCloseTo(once.x, 6);
  });

  it('cruise speed suits the model and the wheel steps stay within limits', () => {
    expect(droneSpeedFor(150)).toBeCloseTo(10);
    expect(droneSpeedFor(0)).toBe(5);
    expect(droneSpeedFor(1e6)).toBe(DRONE_SPEED_MAX);
    expect(stepSpeed(4, 1)).toBeCloseTo(5);
    expect(stepSpeed(5, -1)).toBeCloseTo(4);
    expect(stepSpeed(DRONE_SPEED_MIN, -3)).toBe(DRONE_SPEED_MIN);
  });

  describe('DroneMode', () => {
    let drone: DroneMode | null = null;
    afterEach(() => { drone?.stop(); drone = null; });

    function fly(ground = 0) {
      const camera = new THREE.PerspectiveCamera();
      const element = document.createElement('canvas');
      let changes = 0;
      drone = new DroneMode({ camera, element, groundZ: () => ground, requestRender: () => {}, onChange: () => { changes++; } });
      drone.start(new THREE.Vector3(0, 0, 10), 0, 0, 5);
      return { camera, element, d: drone, changes: () => changes };
    }
    const key = (type: 'keydown' | 'keyup', code: string) => document.dispatchEvent(new KeyboardEvent(type, { code }));

    it('flies forward with W, climbs with E and coasts to a stop', () => {
      const { camera, d } = fly();
      key('keydown', 'KeyW');
      key('keydown', 'KeyE');
      for (let i = 0; i < 60; i++) d.update(1 / 60);
      expect(camera.position.x).toBeGreaterThan(1);
      expect(camera.position.z).toBeGreaterThan(11);
      key('keyup', 'KeyW');
      key('keyup', 'KeyE');
      const x = camera.position.x;
      d.update(1 / 60);
      expect(camera.position.x).toBeGreaterThan(x); // inertia
      for (let i = 0; i < 300; i++) d.update(1 / 60);
      expect(d.update(1 / 60)).toBe(false);
    });

    it('does not dig under the ground', () => {
      const { camera, d } = fly(9);
      key('keydown', 'KeyQ');
      for (let i = 0; i < 200; i++) d.update(1 / 60);
      key('keyup', 'KeyQ');
      expect(camera.position.z).toBeCloseTo(9.2);
    });

    it('the mouse does not turn it nor capture the pointer', () => {
      const { camera, element, d } = fly();
      const before = camera.getWorldDirection(new THREE.Vector3());
      element.click();
      document.dispatchEvent(new MouseEvent('mousemove', { movementX: 300, movementY: 200 } as MouseEventInit));
      d.update(1 / 60);
      expect(camera.getWorldDirection(new THREE.Vector3()).toArray()).toEqual(before.toArray());
      expect(d.locked).toBe(false);
    });

    it('turns with the arrows and changes speed with the wheel and + / -', () => {
      const { camera, element, d, changes } = fly();
      key('keydown', 'ArrowLeft');
      for (let i = 0; i < 30; i++) d.update(1 / 60);
      key('keyup', 'ArrowLeft');
      const dir = camera.getWorldDirection(new THREE.Vector3());
      expect(dir.y).toBeGreaterThan(0.5); // turned left (counter-clockwise from +X)
      element.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true }));
      expect(d.speed).toBeCloseTo(6.25);
      key('keydown', 'Minus');
      key('keydown', 'Minus');
      expect(d.speed).toBeCloseTo(4);
      expect(changes()).toBe(3);
    });
  });
});
