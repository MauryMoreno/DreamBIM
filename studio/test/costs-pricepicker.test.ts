// "Price from…": the popover that lists the UPAs and inputs of the imported price files, filters by text and
// answers the chosen option (Enter or click) or null (Escape, outside click).
import { beforeEach, describe, expect, it } from 'vitest';
import { pickPrice } from '../src/costs/pricepicker';
import type { PriceOption } from '../src/costs/reference';

const options: PriceOption[] = [
  { path: 'upa-zap', kind: 'upa', code: 'EST-HA-ZAP', description: 'Isolated footing', unit: 'm³', price: 1580.4 },
  { path: 'upa-lit', kind: 'upa', code: 'EST-HA-LIT', description: 'Grade beam', unit: 'm', price: 320.1 },
  { path: 'ins-con', kind: 'input', code: 'MAT-CON', description: 'Concrete f’c=21', unit: 'm³', price: 380 },
];
const anchor = () => {
  const a = document.createElement('button');
  document.body.append(a);
  return a;
};
const pop = () => document.querySelector<HTMLElement>('.price-picker');
const filter = () => pop()!.querySelector<HTMLInputElement>('.price-picker-filter')!;
const rows = () => [...pop()!.querySelectorAll<HTMLButtonElement>('.price-picker-row')];

beforeEach(() => {
  document.body.replaceChildren();
});

describe('pickPrice', () => {
  it('lists every option with code, description, unit and price', async () => {
    const done = pickPrice(anchor(), options, null);
    expect(pop()).not.toBeNull();
    expect(rows().map((r) => r.textContent)).toEqual([
      'EST-HA-ZAP · Isolated footing · m³ · 1,580.40',
      'EST-HA-LIT · Grade beam · m · 320.10',
      'MAT-CON · Concrete f’c=21 · m³ · 380.00',
    ]);
    rows()[0].click();
    expect(await done).toEqual(options[0]);
  });

  it('the filter leaves the options whose code or description match, case-insensitive', async () => {
    const done = pickPrice(anchor(), options, null);
    filter().value = 'zap';
    filter().dispatchEvent(new Event('input', { bubbles: true }));
    expect(rows().map((r) => r.textContent)).toEqual(['EST-HA-ZAP · Isolated footing · m³ · 1,580.40']);
    rows()[0].click();
    expect(await done).toEqual(options[0]);
  });

  it('a filter with no matches leaves no rows; Enter then does nothing and Escape cancels', async () => {
    const done = pickPrice(anchor(), options, null);
    filter().value = 'zzz';
    filter().dispatchEvent(new Event('input', { bubbles: true }));
    expect(rows()).toHaveLength(0);
    filter().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(pop()).not.toBeNull();
    pop()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(await done).toBeNull();
  });

  it('Enter chooses the first visible option', async () => {
    const done = pickPrice(anchor(), options, null);
    filter().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(await done).toEqual(options[0]);
  });

  it('Escape cancels', async () => {
    const done = pickPrice(anchor(), options, 'upa-lit');
    expect(rows()[1].getAttribute('aria-selected')).toBe('true');
    pop()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(await done).toBeNull();
    expect(pop()).toBeNull();
  });

  it('a click outside cancels', async () => {
    const done = pickPrice(anchor(), options, null);
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(await done).toBeNull();
    expect(pop()).toBeNull();
  });
});
