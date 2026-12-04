// Colores que el Asistente guarda en el modelo: viven en `<modelo>.colors.ifcx` y se componen encima
// como diffuseColor y opacity de IFC. Puro: sin DOM ni visor.
import type { IfcxFile, IfcxNode } from '../ifcx/types';
import { hexToRgb, rgbToHex } from '../ifcx/color';
import type { ElementColor } from '../render/coloroverride';
import type { SidecarKind } from '../modeling/sidecars';

export const K_DIFFUSE = 'bsi::ifc::presentation::diffuseColor';
export const K_OPACITY = 'bsi::ifc::presentation::opacity';

export interface ColorsState {
  /** Key: edit path (`editPath`) of the element. */
  readonly assign: Readonly<Record<string, ElementColor>>;
}

export const EMPTY_COLORS: ColorsState = { assign: {} };

export { hexToRgb, rgbToHex };

const SIDECAR = '.colors.ifcx';

const nodes = (s: ColorsState): IfcxNode[] =>
  Object.entries(s.assign).map(([path, c]) => ({
    path,
    attributes: { [K_DIFFUSE]: hexToRgb(c.color), [K_OPACITY]: c.opacity },
  }));

const fileOf = (id: string, data: IfcxNode[]): IfcxFile => ({
  header: { id, ifcxVersion: '', dataVersion: '', author: '', timestamp: '' },
  imports: [],
  schemas: {},
  data,
});

export const COLORS_KIND: SidecarKind<ColorsState> = {
  suffix: SIDECAR,
  empty: EMPTY_COLORS,
  isEmpty: (s) => Object.keys(s.assign).length === 0,
  toFile: (s, docName) => fileOf(`studio-colors/${docName}`, nodes(s)),
  fromFile(f) {
    const assign: Record<string, ElementColor> = {};
    for (const n of f.data ?? []) {
      const rgb = n.attributes?.[K_DIFFUSE];
      if (typeof n.path !== 'string' || !Array.isArray(rgb) || rgb.length < 3 || !rgb.every((c) => typeof c === 'number')) continue;
      const op = n.attributes?.[K_OPACITY];
      assign[n.path] = { color: rgbToHex(rgb), opacity: typeof op === 'number' ? op : 1 };
    }
    return Object.keys(assign).length ? { assign } : EMPTY_COLORS;
  },
  overlay: (s) => (Object.keys(s.assign).length ? fileOf('studio-colors/overlay', nodes(s)) : null),
};
