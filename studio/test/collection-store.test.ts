import { afterEach, describe, expect, it, vi } from 'vitest';
import { cardKey, indexedDbStore, memoryStore, seededStore } from '../src/collection/store';

describe('CardStore', () => {
  it('fromFile ignores nodes without a valid diffuseColor', async () => {
    const s = memoryStore();
    await s.put('k', { error: 'x' });
    await s.put('k', { thumb: 'data:image/png;base64,AA' });
    expect(await s.get('k')).toEqual({ error: 'x', thumb: 'data:image/png;base64,AA' });
    expect(await s.get('otra')).toBeUndefined();
  });

  it('getMany returns only the keys found', async () => {
    const s = memoryStore();
    await s.put('a', { error: 'x' });
    await s.put('c', { error: 'z' });
    const m = await s.getMany(['a', 'b', 'c']);
    expect([...m.keys()]).toEqual(['a', 'c']);
    expect(m.get('c')).toEqual({ error: 'z' });
  });

  it('cardKey cambia con mtime', () => {
    const a = cardKey({ name: 'a', path: '/p/a.ifcx', isDir: false, mtime: 1 });
    expect(cardKey({ name: 'a', path: '/p/a.ifcx', isDir: false, mtime: 2 })).not.toBe(a);
    expect(cardKey({ name: 'a', path: '/p/a.ifcx', isDir: false })).toBe('/p/a.ifcx|0');
  });

  describe('sin IndexedDB', () => {
    const real = (globalThis as { indexedDB?: unknown }).indexedDB;
    afterEach(() => {
      (globalThis as { indexedDB?: unknown }).indexedDB = real;
    });

    it('indexedDbStore funciona en memoria', async () => {
      (globalThis as { indexedDB?: unknown }).indexedDB = undefined;
      const s = indexedDbStore('test-db');
      await s.put('k', { error: 'e' });
      expect(await s.get('k')).toEqual({ error: 'e' });
      expect((await s.getMany(['k', 'x'])).get('k')).toEqual({ error: 'e' });
    });
  });

  it('seededStore fills itself once, on the first read, and then behaves like its base', async () => {
    const seed = vi.fn(async () => ({ a: { error: 'from deploy' }, junk: {} }));
    const s = seededStore(memoryStore(), seed);
    expect(seed).not.toHaveBeenCalled();
    expect((await s.getMany(['a', 'junk'])).get('a')).toEqual({ error: 'from deploy' });
    await s.put('b', { error: 'b' });
    expect(await s.get('b')).toEqual({ error: 'b' });
    expect(await s.get('junk')).toBeUndefined();
    expect(seed).toHaveBeenCalledTimes(1);
  });

  it('seededStore with a failing seed starts empty', async () => {
    const s = seededStore(memoryStore(), async () => {
      throw new Error('offline');
    });
    expect(await s.get('a')).toBeUndefined();
  });
});
