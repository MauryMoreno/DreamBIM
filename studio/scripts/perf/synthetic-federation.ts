// A synthetic federation with the shape of Snowdon Towers, for the performance budget in CI (where the real,
// unversioned project does not exist). Deterministic: the same scale and seed write the same bytes.
//
// The proportions come from measuring Snowdon (2026-12-06): per discipline the number of elements, meshes, points
// and indices per mesh, axis curves and library types; 712 library files with LODs; a material catalog whose weight
// is its base64 textures; an OmniClass overlay on the elements; and a federating file with composer layers.
// Scale 1 ≈ Snowdon; counts scale, the size of each mesh does not.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

interface Discipline {
  code: string;
  folder: 'ARCH' | 'STR' | 'MEP';
  file: string;
  classes: string[];
  /** At scale 1. */
  elements: number;
  meshes: number;
  pointsPerMesh: number;
  indicesPerMesh: number;
  curves: number;
  libraryTypes: number;
  props: [name: string, kind: 'Real' | 'Boolean' | 'String'][];
  mep: boolean;
}

const COMMON_PROPS: Discipline['props'] = [
  ['Reference', 'String'], ['NetSurfaceArea', 'Real'], ['NetVolume', 'Real'], ['IsExternal', 'Boolean'],
  ['Length', 'Real'], ['GrossVolume', 'Real'], ['GrossSurfaceArea', 'Real'],
];

const DISCIPLINES: Discipline[] = [
  {
    code: 'A', folder: 'ARCH', file: 'PRJ-SYN-ZZ-ZZ-M3-A-0001', elements: 6600, meshes: 2089, pointsPerMesh: 767, indicesPerMesh: 1015,
    curves: 927, libraryTypes: 260, mep: false,
    classes: ['IfcWall', 'IfcSlab', 'IfcDoor', 'IfcWindow', 'IfcSpace', 'IfcCovering', 'IfcFurniture', 'IfcRailing', 'IfcStair', 'IfcCurtainWall'],
    props: [...COMMON_PROPS, ['Width', 'Real'], ['Height', 'Real'], ['LoadBearing', 'Boolean'], ['FireRating', 'String'], ['GrossSideArea', 'Real']],
  },
  {
    code: 'S', folder: 'STR', file: 'PRJ-SYN-ZZ-ZZ-M3-S-0001', elements: 1340, meshes: 493, pointsPerMesh: 257, indicesPerMesh: 476,
    curves: 436, libraryTypes: 4, mep: false,
    classes: ['IfcBeam', 'IfcColumn', 'IfcSlab', 'IfcFooting', 'IfcMember'],
    props: [...COMMON_PROPS, ['LoadBearing', 'Boolean'], ['Slope', 'Real'], ['Roll', 'Real'], ['Span', 'Real'], ['CrossSectionArea', 'Real']],
  },
  {
    code: 'M', folder: 'MEP', file: 'PRJ-SYN-ZZ-ZZ-M3-M-0001', elements: 6700, meshes: 754, pointsPerMesh: 160, indicesPerMesh: 373,
    curves: 71, libraryTypes: 100, mep: true,
    classes: ['IfcDuctSegment', 'IfcDuctFitting', 'IfcAirTerminal', 'IfcUnitaryEquipment'],
    props: [...COMMON_PROPS, ['GrossCrossSectionArea', 'Real'], ['OuterSurfaceArea', 'Real']],
  },
  {
    code: 'P', folder: 'MEP', file: 'PRJ-SYN-ZZ-ZZ-M3-P-0001', elements: 16500, meshes: 2662, pointsPerMesh: 106, indicesPerMesh: 300,
    curves: 15, libraryTypes: 225, mep: true,
    classes: ['IfcPipeSegment', 'IfcPipeFitting', 'IfcValve', 'IfcSanitaryTerminal'],
    props: [...COMMON_PROPS, ['InvertElevation', 'Real'], ['GrossCrossSectionArea', 'Real'], ['OuterSurfaceArea', 'Real']],
  },
  {
    code: 'E', folder: 'MEP', file: 'PRJ-SYN-ZZ-ZZ-M3-E-0001', elements: 5000, meshes: 377, pointsPerMesh: 106, indicesPerMesh: 299,
    curves: 16, libraryTypes: 123, mep: true,
    classes: ['IfcCableCarrierSegment', 'IfcLightFixture', 'IfcOutlet', 'IfcElectricDistributionBoard'],
    props: [...COMMON_PROPS, ['CrossSectionArea', 'Real'], ['TotalWattage', 'Real']],
  },
];

const LEVELS = 20;
const PALETTE = 40;
const MATERIALS = 95;
/** Base64 characters of one material texture (the catalog is ~13.6 MB for 95 materials). */
const TEXTURE_CHARS = 140_000;
/** Library mesh: two per type, ~77 % with a LOD. */
const LIB_POINTS = 300;
const LIB_INDICES = 600;
/** Share of the elements without geometry of their own that reuse another element's body (instancing). */
const SHARED_BODIES = 0.35;
/** Elements per library type that carry its geometry. */
const LIBRARY_USES = 3;
/** Share of the elements the OmniClass overlay classifies. */
const CLASSIFIED = 0.9;

const STANDARD = [
  'https://ifcx.dev/@standards.buildingsmart.org/ifc/core/ifc@v5a.ifcx',
  'https://ifcx.dev/@standards.buildingsmart.org/ifc/core/prop@v5a.ifcx',
  'https://ifcx.dev/@openusd.org/usd@v1.ifcx',
];
const CLASS_URI = 'https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/';
const FED = '02_SHARED/FED';
const Z1 = 'PRJ-SYN-ZZ-ZZ-M3-Z-0001.ifcx';
const Z2 = 'PRJ-SYN-ZZ-ZZ-M3-Z-0002.ifcx';
const Z5 = 'PRJ-SYN-ZZ-ZZ-M3-Z-0005.ifcx';
const CATALOG = '06_LIBRARY/MATERIALS/material-catalog.ifcx';

type Node = { path: string; children?: Record<string, string>; inherits?: Record<string, string>; attributes?: Record<string, unknown> };

export interface SyntheticFederation {
  /** The federating file (what is opened). */
  entry: string;
  files: number;
  bytes: number;
}

export function writeSyntheticFederation(dir: string, opts: { scale: number; seed?: number }): SyntheticFederation {
  const rnd = mulberry32(opts.seed ?? 1);
  const n = (atScale1: number, min = 1) => Math.max(min, Math.round(atScale1 * opts.scale));
  const uuid = () => {
    const h = () => Math.floor(rnd() * 0x10000).toString(16).padStart(4, '0');
    return `${h()}${h()}-${h()}-${h()}-${h()}-${h()}${h()}${h()}`;
  };
  const real = (max: number) => rnd() * max; // full float digits, as the converter writes them
  const fixed = (v: number) => Math.round(v * 1e6) / 1e6;
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
  const cls = (code: string) => ({ code, uri: CLASS_URI + code });
  // a shared palette, as Snowdon (~48 colours): a colour per mesh would make a material per mesh
  const palette = Array.from({ length: PALETTE }, () => [fixed(rnd()), fixed(rnd()), fixed(rnd())]);
  const mesh = (points: number, indices: number, size: number) => ({
    faceVertexIndices: Array.from({ length: indices - (indices % 3) }, () => Math.floor(rnd() * points)),
    points: Array.from({ length: points }, () => [fixed(real(size) - size / 2), fixed(real(size) - size / 2), fixed(real(size))]),
  });
  const xform = () => {
    const a = rnd() * Math.PI * 2;
    const c = fixed(Math.cos(a));
    const s = fixed(Math.sin(a));
    return { transform: [[c, s, 0, 0], [-s, c, 0, 0], [0, 0, 1, 0], [fixed(real(100) - 50), fixed(real(60) - 30), 0, 1]] };
  };

  let files = 0;
  let bytes = 0;
  // the geometry files are one line, as the converter writes them; the small and hand-edited ones are indented
  const write = (rel: string, json: unknown, indent?: number) => {
    const p = join(dir, rel);
    mkdirSync(dirname(p), { recursive: true });
    const text = JSON.stringify(json, null, indent);
    writeFileSync(p, text);
    files++;
    bytes += Buffer.byteLength(text);
  };
  const header = (id: string, author: string) => ({ id, ifcxVersion: 'ifcx_alpha', dataVersion: '1.0.0', author, timestamp: '2026-12-06T00:00:00+00:00' });
  const schema = (dataType: string) => ({ value: { dataType } });

  // Z-0001: project, site, building and the levels the disciplines hang their elements from
  const project = uuid();
  const site = uuid();
  const building = uuid();
  const levels = Array.from({ length: LEVELS }, (_, i) => ({ path: uuid(), name: `L${i + 1}`, elevation: fixed(i * 3.6 - 7) }));
  write(`${FED}/${Z1}`, {
    header: header(Z1, 'SYN · Coordinates and levels'),
    imports: STANDARD.map((uri) => ({ uri })),
    schemas: { 'ifcx-studio::level': schema('Object') },
    data: [
      { path: project, children: { Site: site }, attributes: { 'bsi::ifc::class': cls('IfcProject'), 'bsi::ifc::prop::Name': 'SYN' } },
      { path: site, children: { Building: building }, attributes: { 'bsi::ifc::class': cls('IfcSite'), 'bsi::ifc::prop::Name': 'Site' } },
      {
        path: building,
        children: Object.fromEntries(levels.map((l) => [l.name, l.path])),
        attributes: { 'bsi::ifc::class': cls('IfcBuilding'), 'bsi::ifc::prop::Name': 'Building' },
      },
      ...levels.map((l) => ({
        path: l.path,
        attributes: {
          'bsi::ifc::class': cls('IfcBuildingStorey'),
          'bsi::ifc::prop::Name': l.name,
          'ifcx-studio::level': { elevation: l.elevation },
          'usd::xformop': { transform: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, l.elevation, 1]] },
        },
      })),
    ],
  }, 1);

  // the material catalog: what makes it heavy are the textures
  const materials = Array.from({ length: n(MATERIALS, 4) }, () => uuid());
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  write(CATALOG, {
    header: header('material-catalog.ifcx', 'SYN · Materials'),
    imports: STANDARD.slice(0, 2).map((uri) => ({ uri })),
    schemas: {
      'bsi::ifc::presentation::diffuseColor': { value: { dataType: 'Array', arrayRestrictions: { min: 3, max: 3, value: { dataType: 'Real' } } } },
      'prj::material::densidad': schema('Real'),
      'gltf::material': schema('Object'),
    },
    data: materials.map((path, i) => ({
      path,
      attributes: {
        'bsi::ifc::material': { code: `Material ${i + 1}`, uri: '' },
        'bsi::ifc::presentation::diffuseColor': palette[i % PALETTE],
        'prj::material::densidad': fixed(real(8000)),
        'gltf::material': {
          pbrMetallicRoughness: {
            baseColorFactor: [1, 1, 1, 1],
            metallicFactor: 0,
            roughnessFactor: 0.85,
            baseColorTexture: `data:image/jpeg;base64,${Array.from({ length: TEXTURE_CHARS }, () => B64[Math.floor(rnd() * 64)]).join('')}`,
          },
        },
      },
    })),
  }, 1);

  // the disciplines, each with its library of types
  const classifiable: string[] = [];
  const layers: { uri: string; name: string }[] = [{ uri: `../../${FED}/${Z1}`, name: 'Z-0001 Coordinates and levels' }];
  for (const d of DISCIPLINES) {
    const libRel: string[] = [];
    const libRoots: string[] = [];
    for (let t = 0; t < n(d.libraryTypes); t++) {
      const name = `${d.code} Type ${String(t + 1).padStart(4, '0')}`; // M, P and E share the MEP folder
      const rel = `06_LIBRARY/${d.folder}/${name}/${name}.ifcx`;
      const root = uuid();
      const parts = [uuid(), uuid()];
      write(rel, {
        header: header(`${name}.ifcx`, 'SYN · Library'),
        imports: [...STANDARD.map((uri) => ({ uri })), { uri: '../../MATERIALS/material-catalog.ifcx' }],
        schemas: {
          'studio::lod': schema('Object'),
          'bsi::ifc::presentation::diffuseColor': { value: { dataType: 'Array', arrayRestrictions: { min: 3, max: 3, value: { dataType: 'Real' } } } },
        },
        data: [
          {
            path: root,
            children: { Part1: parts[0], Part2: parts[1] },
            attributes: { 'bsi::ifc::class': cls(pick(d.classes)), 'bsi::ifc::prop::Name': name, 'bsi::ifc::prop::TypeName': name },
          },
          ...parts.map((path) => ({
            path,
            inherits: { material: pick(materials) },
            attributes: {
              'usd::usdgeom::mesh': mesh(LIB_POINTS, LIB_INDICES, 1.5),
              ...(rnd() < 0.77 ? { 'studio::lod': { '-1': { error: fixed(real(0.2)), ...mesh(LIB_POINTS / 2, LIB_INDICES / 2, 1.5) } } } : {}),
            },
          })),
        ],
      });
      libRel.push(`../../${rel}`);
      libRoots.push(root);
    }

    const data: Node[] = [];
    const usedSchemas: Record<string, unknown> = { customdata: schema('Object') };
    for (const [p, kind] of d.props) usedSchemas[`bsi::ifc::prop::${p}`] = schema(kind);
    if (d.mep) {
      usedSchemas['bsi::ifc::system::flowdirection'] = schema('String');
      usedSchemas['bsi::ifc::system::partofsystem'] = schema('Array');
      usedSchemas['bsi::ifc::system::connectsto'] = schema('Array');
    }
    const systems = d.mep ? Array.from({ length: n(20, 2) }, () => uuid()) : [];
    if (systems.length) {
      data.push({ path: building, children: Object.fromEntries(systems.map((s, i) => [`${d.code}_System_${i + 1}`, s])) });
      for (const [i, s] of systems.entries()) {
        data.push({ path: s, attributes: { 'bsi::ifc::class': cls('IfcDistributionSystem'), 'bsi::ifc::prop::Name': `${d.code} System ${i + 1}` } });
      }
    }
    const types = Array.from({ length: n(d.elements / 8) }, (_, i) => {
      const path = uuid();
      const name = `${d.code} Type ${i + 1}:${Math.floor(rnd() * 1e6)}`;
      const c = pick(d.classes);
      data.push({
        path,
        attributes: {
          'bsi::ifc::class': cls(c),
          customdata: { originalStepInstance: `#${i + 1}=${c}Type('${uuid()}',#6,'${name}',$,$,$,$,'${i}',$,.NOTDEFINED.)` },
          'bsi::ifc::prop::Name': name,
          'bsi::ifc::prop::TypeName': name,
        },
      });
      return path;
    });

    const E = n(d.elements);
    const M = n(d.meshes);
    const C = n(d.curves, 0);
    const L = Math.min(E, libRoots.length * LIBRARY_USES);
    const spread = (i: number, k: number) => Math.floor(((i + 1) * k) / E) > Math.floor((i * k) / E);
    const bodies: string[] = [];
    const byLevel = new Map<string, Record<string, string>>();
    let prev: string | null = null;
    for (let i = 0; i < E; i++) {
      const path = uuid();
      const c = pick(d.classes);
      const name = `${c.slice(3)} ${i + 1}`;
      const attributes: Record<string, unknown> = {
        'bsi::ifc::class': cls(c),
        customdata: { originalStepInstance: `#${1000 + i}=${c}('${uuid()}',#6,'${name}',$,$,#${999 + i},#${998 + i},'${i}',.NOTDEFINED.)` },
        'bsi::ifc::prop::Name': name,
        'usd::xformop': xform(),
      };
      for (const [p, kind] of d.props) {
        if (rnd() < 0.3) continue; // not every element has every property
        attributes[`bsi::ifc::prop::${p}`] = kind === 'Real' ? real(500) : kind === 'Boolean' ? rnd() < 0.5 : `${p} ${Math.floor(rnd() * 40)}`;
      }
      if (d.mep) {
        attributes['bsi::ifc::system::partofsystem'] = [{ ref: pick(systems) }];
        attributes['bsi::ifc::system::flowdirection'] = pick(['SOURCE', 'SINK', 'SOURCEANDSINK']);
        if (prev) attributes['bsi::ifc::system::connectsto'] = [{ ref: prev }];
      }
      const children: Record<string, string> = {};
      const inherits: Record<string, string> = { type: pick(types) };
      if (spread(i, M)) {
        const body = uuid();
        children.Body = body;
        bodies.push(body);
        // the colour goes with the material, as in Snowdon: random pairs would make a material per pair
        const m = Math.floor(rnd() * materials.length);
        data.push({
          path: body,
          inherits: { material: materials[m] },
          attributes: { 'usd::usdgeom::mesh': mesh(d.pointsPerMesh, d.indicesPerMesh, 4), 'bsi::ifc::presentation::diffuseColor': palette[m % PALETTE] },
        });
      } else if (spread(i, L)) {
        inherits.ficha = libRoots[i % libRoots.length];
      } else if (bodies.length && rnd() < SHARED_BODIES) {
        children.Body = pick(bodies);
      }
      if (C && spread(i, C)) {
        const axis = uuid();
        children.Axis = axis;
        data.push({
          path: axis,
          attributes: { 'usd::usdgeom::basiscurves': { points: Array.from({ length: 2 + Math.floor(rnd() * 4) }, () => [fixed(real(10)), fixed(real(10)), 0]) } },
        });
      }
      data.push({ path, ...(Object.keys(children).length ? { children } : {}), inherits, attributes });
      const level = pick(levels).path;
      const list = byLevel.get(level) ?? {};
      list[`${name.replaceAll(' ', '_')}_${i}`] = path;
      byLevel.set(level, list);
      classifiable.push(path);
      prev = path;
    }
    for (const [level, children] of byLevel) data.push({ path: level, children });

    const rel = `02_SHARED/${d.folder}/${d.file}.ifcx`;
    write(rel, {
      header: header(`${d.file}.ifcx`, `SYN · ${d.folder} ${d.code}`),
      imports: [
        ...STANDARD.map((uri) => ({ uri })),
        { uri: `../../${FED}/${Z1}` },
        { uri: `../../${CATALOG}` },
        ...libRel.map((uri) => ({ uri })),
      ],
      schemas: usedSchemas,
      data,
    });
    layers.push({ uri: `../../${rel}`, name: `${d.code}-0001 ${d.folder}` });
  }

  // Z-0005: OmniClass overlay on the elements
  const classified = classifiable.filter(() => rnd() < CLASSIFIED);
  write(`${FED}/${Z5}`, {
    header: header(Z5, 'SYN · OmniClass classification'),
    imports: [],
    schemas: {
      'omniclass::Table21': {
        value: { dataType: 'Object', objectRestrictions: { values: { code: { dataType: 'String' }, name: { dataType: 'String' } } } },
      },
    },
    data: classified.map((path) => ({ path, attributes: { 'omniclass::Table21': { code: `21-0${Math.floor(rnd() * 9)} 20 20`, name: 'Element' } } })),
  }, 1);
  layers.push({ uri: `../../${FED}/${Z5}`, name: 'Z-0005 OmniClass classification' });

  // Z-0002: the federating file, as Studio saves it
  write(`${FED}/${Z2}`, {
    header: header(Z2, 'SYN · Federated model'),
    imports: [...STANDARD.map((uri) => ({ uri })), ...layers.map((l) => ({ uri: l.uri }))],
    schemas: { 'ifcx-studio::composer': schema('Object') },
    data: [
      {
        path: project,
        attributes: {
          'ifcx-studio::composer': {
            layers: layers.map((l, i) => ({ uri: l.uri, name: l.name, color: `#${(0x3182bd + i * 0x101010).toString(16).slice(-6)}`, enabled: true, editsEnabled: true, edits: [] })),
            placements: [],
          },
        },
      },
    ],
  }, 1);

  return { entry: join(dir, FED, Z2), files, bytes };
}

/** Small seeded PRNG (mulberry32): deterministic between runs and machines. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
