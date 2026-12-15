import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LevelInfo } from '../src/render/levels';
import { fmtElevation, layoutTable, mountLevelList, ROW_H } from '../src/workspace/levellist';

const L: LevelInfo[] = [
  { path: '/a', name: 'Level 1', minZ: 0, maxZ: 3 },
  { path: '/b', name: 'Level 2', minZ: 3.25, maxZ: 6 },
  { path: '/c', name: 'Roof', minZ: 6.5, maxZ: 7 },
];
const lv = (path: string, minZ: number): LevelInfo => ({ path, name: path, minZ, maxZ: minZ + 1 });

describe('layoutTable', () => {
  it('without levels there is nothing to draw', () => {
    expect(layoutTable([])).toEqual({ height: 0, rows: [], ticks: [] });
  });

  it('one row per level, top to bottom, all the same height', () => {
    const t = layoutTable(L);
    expect(t.rows.map((r) => r.level.path)).toEqual(['/c', '/b', '/a']);
    expect(t.rows.map((r) => r.y)).toEqual([ROW_H / 2, ROW_H * 1.5, ROW_H * 2.5]);
    expect(t.height).toBe(3 * ROW_H);
  });

  it('the rail keeps the true scale: each dot at its elevation between the highest and the lowest', () => {
    const [roof, l2, l1] = layoutTable(L).rows;
    expect(roof.markY).toBeLessThan(l2.markY);
    expect(l2.markY).toBeLessThan(l1.markY);
    expect((l1.markY - l2.markY) / (l1.markY - roof.markY)).toBeCloseTo(3.25 / 6.5);
  });

  it('levels at the same elevation get their own rows and share the dot', () => {
    const t = layoutTable([lv('/a', 0), lv('/b', 3), lv('/c', 3)]);
    expect(t.rows).toHaveLength(3);
    expect(t.rows[0].markY).toBe(t.rows[1].markY);
    expect(t.rows[0].y).not.toBe(t.rows[1].y);
  });

  it('the rail is dimensioned: evenly spaced meter ticks, round labels far enough apart', () => {
    const t = layoutTable(L); // 0 … 6.5 m in 3 rows
    const ys = t.ticks.map((k) => k.y);
    for (let i = 2; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeCloseTo(ys[1] - ys[0]);
    const labeled = t.ticks.filter((k) => k.label !== null);
    expect(labeled.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < labeled.length; i++) expect(labeled[i].y - labeled[i - 1].y).toBeGreaterThanOrEqual(13);
    const [roof, , l1] = t.rows; // the dots span the whole rail
    expect(roof.markY).toBeLessThan(l1.markY);
    expect(t.ticks[0].y).toBeGreaterThanOrEqual(roof.markY - 1e-9);
    expect(t.ticks.at(-1)!.y).toBeLessThanOrEqual(l1.markY + 1e-9);
  });

  it('each dot sits exactly at its elevation on the ticks', () => {
    const t = layoutTable([lv('/a', 0), lv('/b', 10), lv('/c', 20), lv('/d', 30), lv('/e', 40)]);
    const at = (m: number) => t.ticks.find((k) => k.meters === m)!.y;
    expect(t.rows.find((r) => r.level.path === '/c')!.markY).toBeCloseTo(at(20));
  });

  it('a single level or negative elevations still get a rail', () => {
    const one = layoutTable([lv('/a', -2)]);
    expect(one.ticks.length).toBeGreaterThan(1);
    expect(one.rows[0].markY).toBeCloseTo(one.ticks.find((k) => k.meters === -2)!.y);
    const neg = layoutTable([lv('/p', -6.9), lv('/a', 0), lv('/r', 21.6)]);
    expect(neg.ticks.every((k) => k.meters >= -6.9 && k.meters <= 21.6)).toBe(true);
    expect(neg.ticks.some((k) => k.label === '0')).toBe(true);
  });
});

describe('fmtElevation', () => {
  it('millimetres in metres, negatives kept and no minus on zero', () => {
    expect(fmtElevation(18.263)).toBe('18.263 m');
    expect(fmtElevation(-6.9)).toBe('-6.900 m');
    expect(fmtElevation(-0.0001)).toBe('0.000 m');
  });
});

describe('mountLevelList', () => {
  let host: HTMLElement;
  beforeEach(() => {
    document.body.innerHTML = '<div id="h"></div>';
    host = document.getElementById('h')!;
  });
  const rows = () => [...host.querySelectorAll<HTMLElement>('.level-list .level-item')];
  const marks = () => [...host.querySelectorAll<SVGGElement>('.level-list .level-mark')];

  it('a click on a level reports its path', () => {
    const onSelect = vi.fn();
    mountLevelList(host, onSelect).update(L, []);
    rows().find((r) => r.dataset.path === '/b')!.click();
    expect(onSelect).toHaveBeenCalledWith('/b');
  });

  it('each row shows the name and the elevation, and carries the full ones', () => {
    mountLevelList(host).update(L, []);
    expect(rows().map((r) => r.querySelector('.level-item-name')!.textContent)).toEqual(['Roof', 'Level 2', 'Level 1']);
    expect(rows().map((r) => r.querySelector('.level-item-z')!.textContent)).toEqual(['6.500 m', '3.250 m', '0.000 m']);
    expect(rows()[1].title).toBe('Level 2');
    expect(rows()[1].getAttribute('aria-label')).toBe('Level 2: 3.250 m');
  });

  it('draws a dot and a link on the rail for every level', () => {
    mountLevelList(host).update(L, []);
    expect(marks()).toHaveLength(3);
    expect(marks().every((m) => m.querySelector('path') && m.querySelector('circle'))).toBe(true);
    expect(host.querySelector('.level-rail')!.getAttribute('height')).toBe(String(3 * ROW_H));
    expect(host.querySelectorAll('.level-rail-tick').length).toBeGreaterThan(2);
    expect([...host.querySelectorAll('.level-rail-label')].map((e) => e.textContent)).toContain('0');
  });

  it('Enter or Space on a focused level selects it', () => {
    const onSelect = vi.fn();
    mountLevelList(host, onSelect).update(L, []);
    const row = rows().find((r) => r.dataset.path === '/c')!;
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    row.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(onSelect).toHaveBeenCalledTimes(2);
    expect(onSelect).toHaveBeenCalledWith('/c');
  });

  it('highlights the given levels, row and link', () => {
    mountLevelList(host).update(L, ['/b']);
    expect(rows().filter((r) => r.classList.contains('active')).map((r) => r.dataset.path)).toEqual(['/b']);
    const active = marks().filter((m) => m.classList.contains('active'));
    expect(active).toHaveLength(1);
    expect(marks().at(-1)).toBe(active[0]); // drawn over the others
  });

  it('the row under the pointer lights up its link', () => {
    mountLevelList(host).update(L, []);
    rows()[2].dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    expect(marks().filter((m) => m.classList.contains('hot'))).toHaveLength(1);
    rows()[2].dispatchEvent(new PointerEvent('pointerout', { bubbles: true }));
    expect(marks().some((m) => m.classList.contains('hot'))).toBe(false);
  });

  it('a pointerdown on the panel does not reach the view (no orbit)', () => {
    const down = vi.fn();
    host.addEventListener('pointerdown', down);
    mountLevelList(host).update(L, []);
    rows()[0].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(down).not.toHaveBeenCalled();
  });

  /** Gives the scroll box of the list fixed sizes (the test DOM has no layout). */
  const sized = (scrollHeight: number, clientHeight: number) => {
    const body = host.querySelector<HTMLElement>('.level-body')!;
    Object.defineProperty(body, 'scrollHeight', { configurable: true, get: () => scrollHeight });
    Object.defineProperty(body, 'clientHeight', { configurable: true, get: () => clientHeight });
    body.scrollBy = vi.fn() as never;
    return body;
  };
  const arrows = () => ({
    up: host.querySelector<HTMLButtonElement>('.level-scroll.up')!,
    down: host.querySelector<HTMLButtonElement>('.level-scroll.down')!,
  });

  it('when every level fits there are no arrows', () => {
    mountLevelList(host).update(L, []);
    sized(48, 48).dispatchEvent(new Event('scroll'));
    expect(host.querySelector('.level-list')!.classList.contains('scrolls')).toBe(false);
  });

  it('when they do not fit the arrows on the rail scroll them, each one off at its end', () => {
    mountLevelList(host).update(L, []);
    const body = sized(400, 160);
    body.dispatchEvent(new Event('scroll'));
    expect(host.querySelector('.level-list')!.classList.contains('scrolls')).toBe(true);
    expect(arrows().up.disabled).toBe(true);
    expect(arrows().down.disabled).toBe(false);
    arrows().down.click();
    expect(body.scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 160 - 2 * ROW_H }));
    body.scrollTop = 240;
    body.dispatchEvent(new Event('scroll'));
    expect(arrows().up.disabled).toBe(false);
    expect(arrows().down.disabled).toBe(true);
    arrows().up.click();
    expect(body.scrollBy).toHaveBeenLastCalledWith(expect.objectContaining({ top: -(160 - 2 * ROW_H) }));
  });

  it('a new update replaces the previous one', () => {
    const list = mountLevelList(host);
    list.update(L, []);
    list.update([L[0]], []);
    expect(rows()).toHaveLength(1);
    expect(marks()).toHaveLength(1);
  });

  it('without levels it stays hidden', () => {
    const list = mountLevelList(host);
    list.update([], []);
    expect(host.querySelector<HTMLElement>('.level-list')!.hidden).toBe(true);
    list.update(L, []);
    expect(host.querySelector<HTMLElement>('.level-list')!.hidden).toBe(false);
  });

  it('paints names as text, never as markup', () => {
    mountLevelList(host).update([{ path: '/x', name: '<b>x</b>', minZ: 0, maxZ: 1 }], []);
    expect(rows()[0].querySelector('b')).toBeNull();
    expect(rows()[0].querySelector('.level-item-name')!.textContent).toBe('<b>x</b>');
  });
});
