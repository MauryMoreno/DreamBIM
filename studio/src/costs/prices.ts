// Prices from an IFCx file: the UPAs (`studio::cost::price` with `prj::upa::analysis`) and their inputs
// (`prj::upa::input`), also read in the Spanish format (`prj::apu::detalle` / `prj::apu::insumo`). The price of a UPA is
// the sum of quantity × price of its inputs. Puro.
import type { IfcxFile } from '../ifcx/types';

export interface Price {
  code: string;
  description: string;
  unit: string;
  price: number;
  /** Unit price analysis: the inputs `price` comes from (empty if the price is written). */
  breakdown?: UpaLine[];
  /** Table 21 codes the UPA applies to, with what hangs from them (`prj::upa::analysis.classification`: one or several). */
  classifications?: string[];
  /** Code of the material it applies to, if the UPA depends on it (`prj::upa::analysis.material`). */
  material?: string;
  /** IFC class it applies to, if the UPA depends on it (`prj::upa::analysis.class`, e.g. IfcColumn). */
  ifcClass?: string;
  /** Table 23 (Products) codes it applies to (`prj::upa::analysis.product`: one or several). */
  products?: string[];
}

/** A line of a UPA: an input with its yield. `price` is that of the input; partial = quantity × price. */
export interface UpaLine {
  tipo: string;
  codigo: string;
  descripcion: string;
  unidad: string;
  cantidad: number;
  precio: number;
}

export const K_COST_PRICE = 'studio::cost::price';
/** The analysis of the UPA: `{ inputs: [{ ref?, quantity, … }] }`. */
export const K_UPA = 'prj::upa::analysis';
/** An input (material, labor, equipment) with its price; UPAs reference it with `ref`. */
export const K_UPA_INPUT = 'prj::upa::input';
/** Spanish keys: only read. */
export const K_UPA_LEGACY = 'prj::apu::detalle';
export const K_UPA_INPUT_LEGACY = 'prj::apu::insumo';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const finite = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** The value of an analysis or input field, new name first, Spanish fallback: `pick(o, 'price', 'precio')`. */
const pick = (o: Record<string, unknown>, en: string, es: string): unknown => (o[en] !== undefined ? o[en] : o[es]);

/** The analysis of a price node: the new key wins over the Spanish one. */
const analysisOf = (attrs: Record<string, unknown>): Record<string, unknown> | null => {
  const v = attrs[K_UPA] !== undefined ? attrs[K_UPA] : attrs[K_UPA_LEGACY];
  return isObject(v) ? v : null;
};

/** The string list of a field, new name first: a single string counts as a one-element list. */
const list = (o: Record<string, unknown>, en: string, es: string): string[] => {
  const raw = pick(o, en, es);
  return (Array.isArray(raw) ? raw : [raw]).filter((c): c is string => typeof c === 'string' && c !== '');
};

/** The inputs of an analysis: `inputs` or the Spanish `insumos`. */
const linesOf = (a: Record<string, unknown>): unknown[] | null => {
  const l = pick(a, 'inputs', 'insumos');
  return Array.isArray(l) ? l : null;
};

/**
 * The price of a UPA (`prj::upa::analysis.inputs`): Σ quantity × price of its inputs, rounded to 2 decimals. An
 * input with `ref` takes the price of the `prj::upa::input` node given by `input(path)`. null if there are no inputs or if
 * some line lacks the price: then the written price applies.
 */
export function apuPrice(attrs: Record<string, unknown>, input: (path: string) => Record<string, unknown> | null): number | null {
  const apu = analysisOf(attrs);
  const raw0 = apu ? linesOf(apu) : null;
  if (!raw0 || !raw0.length) return null;
  let total = 0;
  for (const raw of raw0) {
    if (!isObject(raw)) continue;
    const ins = typeof raw.ref === 'string' ? input(raw.ref) : null;
    const price = finite(ins ? pick(ins, 'price', 'precio') : undefined) ?? finite(pick(raw, 'price', 'precio'));
    if (price === null) return null;
    total += (finite(pick(raw, 'quantity', 'cantidad')) ?? 0) * price;
  }
  return Math.round(total * 100) / 100;
}

/**
 * The prices of a file. A price with a UPA (`prj::upa::analysis.inputs`) is worth Σ quantity × price of its
 * inputs; an input with `ref` to a `prj::upa::input` node of the file takes from it description, unit, type and
 * price, so that changing an input changes all the UPAs that use it. If some line lacks the price,
 * the written `price` applies. The Spanish `prj::apu::…` format is read the same.
 */
export function pricesFromFile(file: IfcxFile): Price[] {
  const inputs = new Map<string, Record<string, unknown>>();
  for (const n of file.data ?? []) {
    const v = n.attributes?.[K_UPA_INPUT] ?? n.attributes?.[K_UPA_INPUT_LEGACY];
    if (isObject(v)) inputs.set(n.path, v);
  }
  const out: Price[] = [];
  for (const n of file.data ?? []) {
    const v = n.attributes?.[K_COST_PRICE] as Record<string, unknown> | undefined;
    if (!v || typeof v !== 'object' || typeof v.code !== 'string' || typeof v.price !== 'number') continue;
    const price: Price = {
      code: v.code,
      description: typeof v.description === 'string' ? v.description : '',
      unit: typeof v.unit === 'string' ? v.unit : '',
      price: v.price,
    };
    const apu = n.attributes ? analysisOf(n.attributes) : null;
    if (apu) {
      const classifications = list(apu, 'classification', 'clasificacion');
      if (classifications.length) price.classifications = classifications;
      if (typeof apu.material === 'string' && apu.material) price.material = apu.material;
      const cls = pick(apu, 'class', 'clase');
      if (typeof cls === 'string' && cls) price.ifcClass = cls;
      const products = list(apu, 'product', 'producto');
      if (products.length) price.products = products;
    }
    const raw0 = apu ? linesOf(apu) : null;
    if (raw0 && raw0.length) {
      const lines: UpaLine[] = [];
      for (const raw of raw0) {
        if (!isObject(raw)) continue;
        const ins = typeof raw.ref === 'string' ? inputs.get(raw.ref) : undefined;
        const g = (en: string, es: string): unknown => (ins ? ins[en] ?? ins[es] ?? undefined : undefined) ?? raw[en] ?? raw[es];
        const price2 = finite(g('price', 'precio')) ?? 0;
        lines.push({
          tipo: text(g('type', 'tipo')),
          codigo: text(g('code', 'codigo')),
          descripcion: text(g('description', 'descripcion')),
          unidad: text(g('unit', 'unidad')),
          cantidad: finite(g('quantity', 'cantidad')) ?? 0,
          precio: price2,
        });
      }
      price.breakdown = lines;
      const total = apuPrice(n.attributes ?? {}, (path) => inputs.get(path) ?? null);
      if (total !== null) price.price = total;
    }
    out.push(price);
  }
  return out;
}
