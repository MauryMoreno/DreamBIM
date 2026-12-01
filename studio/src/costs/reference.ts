// Price references: an item of a cost system points with `prj::reference` at a UPA (`studio::cost::price`) or an
// input (`prj::upa::input`, or the Spanish keys still read) of an imported prices file, by node path. The UPA is
// worth the sum of quantity × price of its inputs (`apuPrice`), falling back to the price written on it. Pure.
import type { ComposeResult } from '../ifcx/compose';
import { apuPrice, K_COST_PRICE, K_UPA_INPUT, K_UPA_INPUT_LEGACY } from './prices';

/** Warning of an item whose reference does not point at a priced UPA or input of the composition. */
export const NO_REFERENCE = 'Reference not found';

/** A price the composition offers to an item: a UPA of a prices file or one of its inputs. */
export interface PriceOption {
  /** Node path in the composition: what an item stores as `prj::reference`. */
  path: string;
  kind: 'upa' | 'input';
  code: string;
  description: string;
  unit: string;
  price: number;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const finite = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** The value of the input attribute at a node path (new or Spanish key); null if the node is not an input. */
const inputAt = (provenance: ComposeResult['provenance'], path: string): Record<string, unknown> | null => {
  const attrs = provenance.attributesOf(path);
  if (!attrs) return null;
  const v = attrs[K_UPA_INPUT] ?? attrs[K_UPA_INPUT_LEGACY];
  return isObject(v) ? v : null;
};

/**
 * The price of the node `path` referred by an item: a UPA takes Σ quantity × price of its inputs, or its written
 * price when an input lacks one; an input takes its own price. null if the path is not in the composition, is not
 * a UPA or an input, or has no price at all.
 */
export function resolvePrice(provenance: ComposeResult['provenance'], path: string): PriceOption | null {
  const attrs = provenance.attributesOf(path);
  if (!attrs) return null;
  const upa = isObject(attrs[K_COST_PRICE]) ? attrs[K_COST_PRICE] : null;
  if (upa && typeof upa.code === 'string' && upa.code) {
    const price = apuPrice(attrs, (p) => inputAt(provenance, p)) ?? finite(upa.price);
    if (price === null) return null;
    return { path, kind: 'upa', code: upa.code, description: text(upa.description), unit: text(upa.unit), price };
  }
  const ins = isObject(attrs[K_UPA_INPUT]) ? attrs[K_UPA_INPUT] : isObject(attrs[K_UPA_INPUT_LEGACY]) ? attrs[K_UPA_INPUT_LEGACY] : null;
  if (ins) {
    const g = (en: string, es: string): unknown => (ins[en] !== undefined ? ins[en] : ins[es]);
    const code = g('code', 'codigo');
    const price = finite(g('price', 'precio'));
    if (typeof code !== 'string' || !code || price === null) return null;
    return { path, kind: 'input', code, description: text(g('description', 'descripcion')), unit: text(g('unit', 'unidad')), price };
  }
  return null;
}

/** Every UPA and input the composition prices, sorted by code: the list for "Price from…". */
export function priceOptions(result: ComposeResult): PriceOption[] {
  const provenance = result.provenance;
  const seen = new Set<string>();
  const out: PriceOption[] = [];
  const add = (key: string) => {
    for (const path of provenance.pathsWith(key)) {
      if (seen.has(path)) continue;
      seen.add(path);
      const o = resolvePrice(provenance, path);
      if (o) out.push(o);
    }
  };
  add(K_COST_PRICE);
  add(K_UPA_INPUT);
  add(K_UPA_INPUT_LEGACY);
  return out.sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }));
}
