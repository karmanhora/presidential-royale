import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CANOPY_COLUMNS, CANOPY_HEIGHT, DECK, RAMPS, ZONES, type DistrictZone } from "../map";
import { SIGN_ATLAS_COLS, SIGN_ATLAS_ROWS, type ArenaTextureKey } from "./arenaTextures";
import { SUN_AZIMUTH } from "./sun";

type ColorInput = THREE.ColorRepresentation;
type Bucket = THREE.BufferGeometry[];
type PaintKey = "opaque" | "gloss" | "glow" | "tv" | "rings" | ArenaTextureKey;

/**
 * Maple Heights arena geometry. Layout, footprints and cover volumes match the
 * gameplay map in map.ts. Surfaces are grouped into material buckets so the
 * whole town renders in a handful of merged draw calls.
 */

const C = {
  lawn: "#8b9d86",
  lawnDark: "#7c9078",
  lawnWarm: "#8f9a78",
  asphalt: "#6f6e7a",
  asphaltDark: "#646370",
  sidewalk: "#b9ae9d",
  sidewalkDark: "#a09588",
  concrete: "#c8baa6",
  concreteDark: "#a0958a",
  cream: "#efe3ce",
  creamBright: "#f6ecd9",
  townHall: "#dccdb2",
  townHallDark: "#b8a78e",
  brick: "#a55f4d",
  brickDark: "#8a4c42",
  library: "#dac7a0",
  libraryBase: "#96614f",
  diner: "#ecdcc0",
  dinerRed: "#b04a3a",
  slate: "#4b4d60",
  roofTeal: "#456a6a",
  roofBrown: "#6b4f47",
  roofMauve: "#584658",
  roofDark: "#3d3e4c",
  blue: "#1d4e9e",
  blueDark: "#183c78",
  red: "#b3232a",
  redDark: "#8a242b",
  blueBrick: "#6877ae",
  redBrick: "#ad6467",
  blueStucco: "#8d96b8",
  redStucco: "#bb9a99",
  window: "#ffd894",
  windowSoft: "#f6c07a",
  windowCool: "#9fb6d6",
  windowDim: "#56657e",
  windowDark: "#343a4c",
  wood: "#6a4c3b",
  woodLight: "#91694d",
  hedge: "#4c6e56",
  hedgeLight: "#5d8364",
  hedgeDark: "#3c5946",
  flower: "#e07a7d",
  flowerGold: "#e7b54a",
  flowerCream: "#f3e6cc",
  pine: "#3c6252",
  pineDark: "#2f4f43",
  treeRound: "#4f7358",
  treeRoundLight: "#658c6b",
  trunk: "#5a4538",
  pole: "#2f2735",
  ink: "#241423",
  stone: "#a8a092",
  stoneCap: "#cfc6b6",
  door: "#3a3348",
  trim: "#f3e8d6",
  trimShade: "#d8ccb8",
  roadLine: "#d4c4a4",
  roadLineWorn: "#b9aa8d",
  gold: "#e7b54a",
  plum: "#4b3a5c",
  tire: "#1f1c24",
  glassCar: "#6d86a3",
  chrome: "#c9c4bc",
  warmGlow: "#ffbe74",
  busCream: "#f1e6d2",
  tvBlue: "#8fb8ff",
  tvDeep: "#3d63c8",
} as const;

/** Metres covered by one repeat of each tile texture. */
const UV_SCALE: Record<ArenaTextureKey, number> = {
  grass: 3.2,
  asphalt: 4.6,
  sidewalk: 2.4,
  pavers: 2.0,
  brick: 1.25,
  stucco: 2.6,
  roof: 2.2,
  wood: 1.3,
  stone: 1.8,
  concrete: 2.6,
};

const TEXTURED = new Set<PaintKey>([
  "grass",
  "asphalt",
  "sidewalk",
  "pavers",
  "brick",
  "stucco",
  "roof",
  "wood",
  "stone",
  "concrete",
]);

interface Buckets {
  opaque: Bucket;
  gloss: Bucket;
  glow: Bucket;
  tv: Bucket;
  rings: Bucket;
  tex: Record<ArenaTextureKey, Bucket>;
  signs: THREE.BufferGeometry[];
  pools: THREE.BufferGeometry[];
  cones: THREE.BufferGeometry[];
  decals: THREE.BufferGeometry[];
  mists: THREE.BufferGeometry[];
}

let bk: Buckets;

function resetBuckets(): void {
  bk = {
    opaque: [],
    gloss: [],
    glow: [],
    tv: [],
    rings: [],
    tex: {
      grass: [],
      asphalt: [],
      sidewalk: [],
      pavers: [],
      brick: [],
      stucco: [],
      roof: [],
      wood: [],
      stone: [],
      concrete: [],
    },
    signs: [],
    pools: [],
    cones: [],
    decals: [],
    mists: [],
  };
}

const tmpColor = new THREE.Color();

function bucketFor(key: PaintKey): Bucket {
  if (key === "opaque" || key === "gloss" || key === "glow" || key === "tv" || key === "rings") {
    return bk[key];
  }
  return bk.tex[key];
}

// Per-building UV jitter so the same tile never lines up wall to wall.
let uvJ = { s: 1, ou: 0, ov: 0 };

function setTileJitter(seed: number): void {
  const a = Math.sin(seed * 12.9898) * 43758.5453;
  const b = Math.sin(seed * 78.233 + 1.7) * 24634.6345;
  const c = Math.sin(seed * 37.719 + 3.1) * 14375.854;
  uvJ = {
    s: 0.93 + (a - Math.floor(a)) * 0.14,
    ou: b - Math.floor(b),
    ov: c - Math.floor(c),
  };
}

function resetTileJitter(): void {
  uvJ = { s: 1, ou: 0, ov: 0 };
}

/** World-space box projection: consistent texel density, no stretched faces. */
function projectUV(geom: THREE.BufferGeometry, scale: number): void {
  const pos = geom.getAttribute("position");
  const nor = geom.getAttribute("normal");
  const uvs = new Float32Array(pos.count * 2);
  const inv = 1 / (scale * uvJ.s);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    const nz = Math.abs(nor.getZ(i));
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    let u: number;
    let v: number;
    if (ny >= nx && ny >= nz) {
      u = x;
      v = z;
    } else if (nx >= nz) {
      u = z;
      v = y;
    } else {
      u = x;
      v = y;
    }
    uvs[i * 2] = u * inv + uvJ.ou;
    uvs[i * 2 + 1] = v * inv + uvJ.ov;
  }
  geom.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
}

/**
 * Paints a geometry with one colour and files it into a material bucket. Textured
 * buckets also get world-space UVs. Optional shadeFn lets columns carry baked
 * flute shading without a second material.
 */
function paint(
  geom: THREE.BufferGeometry,
  color: ColorInput,
  key: PaintKey,
  uv?: number,
  shadeFn?: (x: number, y: number, z: number) => number,
): void {
  const g = geom.index ? geom.toNonIndexed() : geom;
  if (g !== geom) geom.dispose();
  if (g.getAttribute("color")) g.deleteAttribute("color");
  if (g.getAttribute("uv")) g.deleteAttribute("uv");
  if (g.getAttribute("uv1")) g.deleteAttribute("uv1");
  if (!g.getAttribute("normal")) g.computeVertexNormals();
  const c = tmpColor.set(color);
  const pos = g.getAttribute("position");
  const nor = g.getAttribute("normal");
  const count = pos.count;
  const colors = new Float32Array(count * 3);
  // Baked AO, skipped on unlit buckets: vertical faces darken toward the ground
  // (wall bases, kerbs, trunks, vehicle sills), and downward-facing faces darken
  // as soffits under awnings, eaves, porch roofs and canopies.
  const aoOn = key !== "glow" && key !== "tv" && key !== "rings";
  for (let i = 0; i < count; i++) {
    let k = shadeFn ? Math.max(0, shadeFn(pos.getX(i), pos.getY(i), pos.getZ(i))) : 1;
    if (aoOn) {
      const nyRaw = nor.getY(i);
      const y = pos.getY(i);
      if (nyRaw < -0.35) {
        k *= 1 - 0.26 * Math.min(1, (-nyRaw - 0.35) / 0.45);
      } else if (y < 1.6) {
        const ny = Math.abs(nyRaw);
        const side = 1 - Math.min(1, Math.max(0, ny - 0.35) / 0.45);
        const t = Math.min(1, Math.max(0, (y - 0.05) / 1.45));
        const hf = t * t * (3 - 2 * t);
        k *= 1 - 0.32 * side * (1 - hf);
      }
    }
    colors[i * 3] = c.r * k;
    colors[i * 3 + 1] = c.g * k;
    colors[i * 3 + 2] = c.b * k;
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  if (TEXTURED.has(key)) projectUV(g, uv ?? UV_SCALE[key as ArenaTextureKey]);
  bucketFor(key).push(g);
}

interface BoxOptions {
  rx?: number;
  ry?: number;
  rz?: number;
  uv?: number;
  shade?: (x: number, y: number, z: number) => number;
}

function box(
  key: PaintKey,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  color: ColorInput,
  options: BoxOptions = {},
): void {
  const g = new THREE.BoxGeometry(w, h, d);
  if (options.rx) g.rotateX(options.rx);
  if (options.ry) g.rotateY(options.ry);
  if (options.rz) g.rotateZ(options.rz);
  g.translate(x, y, z);
  paint(g, color, key, options.uv, options.shade);
}

interface CylOptions {
  rx?: number;
  ry?: number;
  rz?: number;
  uv?: number;
  open?: boolean;
  shade?: (x: number, y: number, z: number) => number;
}

function cyl(
  key: PaintKey,
  rTop: number,
  rBottom: number,
  height: number,
  segments: number,
  x: number,
  y: number,
  z: number,
  color: ColorInput,
  options: CylOptions = {},
): void {
  const g = new THREE.CylinderGeometry(rTop, rBottom, height, segments, 1, options.open ?? false);
  if (options.rx) g.rotateX(options.rx);
  if (options.ry) g.rotateY(options.ry);
  if (options.rz) g.rotateZ(options.rz);
  g.translate(x, y, z);
  paint(g, color, key, options.uv, options.shade);
}

function cone(
  key: PaintKey,
  radius: number,
  height: number,
  segments: number,
  x: number,
  y: number,
  z: number,
  color: ColorInput,
  ry = 0,
): void {
  const g = new THREE.ConeGeometry(radius, height, segments);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  paint(g, color, key);
}

/** Flat slab: occupies y .. y + h. */
function flatBox(
  key: PaintKey,
  w: number,
  d: number,
  x: number,
  y: number,
  z: number,
  color: ColorInput,
  h = 0.02,
): void {
  box(key, w, h, d, x, y + h / 2, z, color);
}

/**
 * Extruded 2D shape (in metres). axis "z" builds a wall that faces +/-Z from an
 * XY outline; axis "x" builds a wall that faces +/-X from a ZY outline.
 */
function prism(
  key: PaintKey,
  pts: Array<[number, number]>,
  depth: number,
  x: number,
  y: number,
  z: number,
  color: ColorInput,
  axis: "z" | "x" = "z",
): void {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });
  g.translate(0, 0, -depth / 2);
  if (axis === "x") g.rotateY(Math.PI / 2);
  g.translate(x, y, z);
  paint(g, color, key);
}

/** Local frame for vehicle and prop builders: position + yaw. */
interface Frame {
  x: number;
  y: number;
  z: number;
  ry: number;
}

function frame(x: number, y: number, z: number, ry = 0): Frame {
  return { x, y, z, ry };
}

function place(g: THREE.BufferGeometry, f: Frame, lx: number, ly: number, lz: number): void {
  if (f.ry) g.rotateY(f.ry);
  const c = Math.cos(f.ry);
  const s = Math.sin(f.ry);
  g.translate(f.x + lx * c + lz * s, f.y + ly, f.z - lx * s + lz * c);
}

function fbox(
  key: PaintKey,
  f: Frame,
  w: number,
  h: number,
  d: number,
  lx: number,
  ly: number,
  lz: number,
  color: ColorInput,
  options: BoxOptions = {},
): void {
  const g = new THREE.BoxGeometry(w, h, d);
  if (options.rx) g.rotateX(options.rx);
  if (options.ry) g.rotateY(options.ry);
  if (options.rz) g.rotateZ(options.rz);
  place(g, f, lx, ly, lz);
  paint(g, color, key, options.uv, options.shade);
}

function fcyl(
  key: PaintKey,
  f: Frame,
  rTop: number,
  rBottom: number,
  height: number,
  segments: number,
  lx: number,
  ly: number,
  lz: number,
  color: ColorInput,
  options: CylOptions = {},
): void {
  const g = new THREE.CylinderGeometry(rTop, rBottom, height, segments, 1, options.open ?? false);
  if (options.rx) g.rotateX(options.rx);
  if (options.ry) g.rotateY(options.ry);
  if (options.rz) g.rotateZ(options.rz);
  place(g, f, lx, ly, lz);
  paint(g, color, key, options.uv, options.shade);
}

/** Fluted column shaft: baked flute shading on a 24-sided cylinder. */
function flutedColumn(
  x: number,
  z: number,
  yBase: number,
  yTop: number,
  rBase: number,
  rTop: number,
  color: ColorInput,
  flutes = 8,
): void {
  const h = yTop - yBase;
  const g = new THREE.CylinderGeometry(rTop, rBase, h, 24, 1, true);
  paint(g, color, "opaque", undefined, (px, _py, pz) => {
    const a = Math.atan2(pz, px);
    return 0.84 + 0.16 * Math.pow(0.5 + 0.5 * Math.cos(a * flutes + Math.PI), 0.7);
  });
  // Reposition the batched shaft: paint() already consumed the local coordinates, so
  // the flutes are computed around the cylinder axis and the geometry is translated
  // into place here.
  const placed = bucketFor("opaque").pop();
  if (placed) {
    placed.translate(x, (yBase + yTop) / 2, z);
    bucketFor("opaque").push(placed);
  }
}

interface WindowStyle {
  frame?: ColorInput;
  panes?: 1 | 2 | 4;
  shutters?: ColorInput;
  bar?: ColorInput;
  /** Flickering blue TV screen instead of a warm lamp-lit window. */
  tv?: boolean;
}

const BAR = "#392f3f";

/** Framed window on a wall that faces +/-Z. */
function windowZ(
  x: number,
  y: number,
  zFace: number,
  dir: 1 | -1,
  w: number,
  h: number,
  glass: ColorInput,
  style: WindowStyle = {},
): void {
  const frame = style.frame ?? C.trim;
  const bar = style.bar ?? BAR;
  const panes = style.panes ?? 2;
  box("opaque", w + 0.18, h + 0.18, 0.08, x, y, zFace + dir * 0.02, frame);
  box(style.tv ? "tv" : "glow", w, h, 0.05, x, y, zFace + dir * 0.055, glass);
  box("opaque", w + 0.34, 0.1, 0.2, x, y - h / 2 - 0.1, zFace + dir * 0.08, frame);
  box("opaque", w + 0.3, 0.11, 0.13, x, y + h / 2 + 0.12, zFace + dir * 0.04, frame);
  if (panes >= 2) {
    box("opaque", 0.055, h, 0.07, x, y, zFace + dir * 0.085, bar);
  }
  if (panes === 2 || panes === 4) {
    box("opaque", w, 0.055, 0.07, x, y + h * 0.12, zFace + dir * 0.085, bar);
  }
  if (panes === 4) {
    box("opaque", w, 0.055, 0.07, x, y - h * 0.24, zFace + dir * 0.085, bar);
  }
  if (style.shutters) {
    for (const side of [-1, 1]) {
      const sx = x + side * (w / 2 + 0.22);
      box("opaque", 0.26, h + 0.08, 0.06, sx, y, zFace + dir * 0.03, style.shutters);
      box("opaque", 0.28, 0.07, 0.08, sx, y + h / 2 + 0.02, zFace + dir * 0.035, style.shutters);
      box("opaque", 0.28, 0.07, 0.08, sx, y - h / 2 - 0.02, zFace + dir * 0.035, style.shutters);
    }
  }
}

/** Framed window on a wall that faces +/-X. */
function windowX(
  z: number,
  y: number,
  xFace: number,
  dir: 1 | -1,
  w: number,
  h: number,
  glass: ColorInput,
  style: WindowStyle = {},
): void {
  const frame = style.frame ?? C.trim;
  const bar = style.bar ?? BAR;
  const panes = style.panes ?? 2;
  box("opaque", 0.08, h + 0.18, w + 0.18, xFace + dir * 0.02, y, z, frame);
  box(style.tv ? "tv" : "glow", 0.05, h, w, xFace + dir * 0.055, y, z, glass);
  box("opaque", 0.2, 0.1, w + 0.34, xFace + dir * 0.08, y - h / 2 - 0.1, z, frame);
  box("opaque", 0.13, 0.11, w + 0.3, xFace + dir * 0.04, y + h / 2 + 0.12, z, frame);
  if (panes >= 2) {
    box("opaque", 0.07, h, 0.055, xFace + dir * 0.085, y, z, bar);
  }
  if (panes === 2 || panes === 4) {
    box("opaque", 0.07, 0.055, w, xFace + dir * 0.085, y + h * 0.12, z, bar);
  }
  if (panes === 4) {
    box("opaque", 0.07, 0.055, w, xFace + dir * 0.085, y - h * 0.24, z, bar);
  }
}

/** Panelled door on a wall that faces +/-Z. */
function doorZ(
  x: number,
  yBase: number,
  zFace: number,
  dir: 1 | -1,
  w: number,
  h: number,
  color: ColorInput,
  frame: ColorInput,
  glass?: ColorInput,
): void {
  const y = yBase + h / 2;
  box("opaque", 0.2, h + 0.16, 0.2, x - w / 2 - 0.1, y + 0.08, zFace + dir * 0.04, frame);
  box("opaque", 0.2, h + 0.16, 0.2, x + w / 2 + 0.1, y + 0.08, zFace + dir * 0.04, frame);
  box("opaque", w + 0.5, 0.22, 0.24, x, y + h / 2 + 0.11, zFace + dir * 0.04, frame);
  box("opaque", w, h, 0.1, x, y, zFace + dir * 0.04, color);
  // Recessed panels.
  for (const side of [-1, 1]) {
    box("opaque", w * 0.34, h * 0.34, 0.04, x + side * w * 0.22, yBase + h * 0.27, zFace + dir * 0.095, color);
    box("opaque", w * 0.34, h * 0.3, 0.04, x + side * w * 0.22, yBase + h * 0.72, zFace + dir * 0.095, color);
  }
  if (glass) {
    box("glow", w * 0.56, h * 0.26, 0.04, x, yBase + h * 0.72, zFace + dir * 0.1, glass);
    box("opaque", 0.045, h * 0.26, 0.05, x, yBase + h * 0.72, zFace + dir * 0.105, frame);
  }
  // Handle.
  cyl("opaque", 0.035, 0.035, 0.09, 8, x + (dir > 0 ? -1 : 1) * w * 0.32, yBase + h * 0.48, zFace + dir * 0.12, C.gold, {
    rx: Math.PI / 2,
  });
  // Stoop.
  box("concrete", w + 0.7, 0.16, 0.7, x, yBase - 0.02, zFace + dir * 0.3, C.concreteDark);
}

/** Quad that samples one cell of the sign text atlas. */
function signQuad(
  cell: number,
  w: number,
  h: number,
  x: number,
  y: number,
  z: number,
  ry = 0,
  rx = 0,
): void {
  const g = new THREE.PlaneGeometry(w, h);
  const col = cell % SIGN_ATLAS_COLS;
  const row = Math.floor(cell / SIGN_ATLAS_COLS);
  const pad = 0.004;
  const u0 = (col + pad) / SIGN_ATLAS_COLS;
  const u1 = (col + 1 - pad) / SIGN_ATLAS_COLS;
  const vTop = 1 - (row + pad) / SIGN_ATLAS_ROWS;
  const vBottom = 1 - (row + 1 - pad) / SIGN_ATLAS_ROWS;
  const uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(i, u0 + (u1 - u0) * u, vBottom + (vTop - vBottom) * v);
  }
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  const flat = g.index ? g.toNonIndexed() : g;
  if (flat !== g) g.dispose();
  bk.signs.push(flat);
}

/** Warm pool of light on the ground under a street lamp. */
function lightPool(x: number, z: number, sx: number, sz: number, y = 0.072): void {
  const g = new THREE.PlaneGeometry(sx, sz);
  g.rotateX(-Math.PI / 2);
  g.translate(x, y, z);
  bk.pools.push(g);
}

/** Soft contact shadow under a vehicle or large prop. */
function contactShadow(x: number, z: number, sx: number, sz: number, ry = 0, y = 0.068): void {
  const g = new THREE.PlaneGeometry(sx, sz);
  g.rotateX(-Math.PI / 2);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  bk.decals.push(g);
}

/** Additive cone of warm light hanging under a lamp head. */
function lightCone(x: number, z: number, topY: number, radius: number, bottomY = 0.35): void {
  const height = topY - bottomY;
  const g = new THREE.ConeGeometry(radius, height, 12, 1, true);
  const pos = g.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  const warm = tmpColor.set(C.warmGlow);
  const wr = warm.r;
  const wg = warm.g;
  const wb = warm.b;
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) + height / 2) / height;
    const k = 0.06 + 0.94 * Math.pow(Math.max(0, t), 1.35);
    colors[i * 3] = wr * k;
    colors[i * 3 + 1] = wg * k;
    colors[i * 3 + 2] = wb * k;
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  if (g.getAttribute("uv")) g.deleteAttribute("uv");
  g.translate(x, bottomY + height / 2, z);
  bk.cones.push(g);
}

/** Low curb along a lane edge, split into segments so junctions stay open. */
function curbRow(z: number, segments: Array<[number, number]>, color: ColorInput = C.sidewalk): void {
  for (const [x0, x1] of segments) {
    box("concrete", x1 - x0, 0.09, 0.17, (x0 + x1) / 2, 0.045, z, color);
  }
}

const INNER_SPAN: Array<[number, number]> = [
  [-28.6, -8.1],
  [8.1, 28.6],
];
const OUTER_SPANS: Array<[number, number]> = [
  [-49, -35],
  [-28.6, 28.6],
  [35, 49],
];

function buildGround(): void {
  // Base lawn.
  box("grass", 132, 0.4, 104, 0, -0.2, 0, C.lawn);

  // Lanes and cross streets.
  flatBox("asphalt", 98, 8.0, 0, 0, 0, C.asphalt);
  flatBox("asphalt", 98, 6.2, 0, 0, -19, C.asphalt);
  flatBox("asphalt", 98, 6.2, 0, 0, 19, C.asphalt);
  flatBox("asphalt", 5.6, 60, -31.8, 0.004, 0, C.asphaltDark);
  flatBox("asphalt", 5.6, 60, 31.8, 0.004, 0, C.asphaltDark);

  // Curbs along the lane edges.
  for (const z of [-4.25, 4.25]) {
    curbRow(z, INNER_SPAN);
  }
  for (const z of [-15.82, -22.18, 15.82, 22.18]) {
    curbRow(z, OUTER_SPANS);
  }

  // Sidewalk bands.
  for (const z of [-4.75, 4.75]) {
    flatBox("sidewalk", 98, 0.95, 0, 0.012, z, C.sidewalk, 0.03);
  }
  for (const z of [-22.75, -15.25, 15.25, 22.75]) {
    flatBox("sidewalk", 98, 0.95, 0, 0.012, z, C.sidewalk, 0.03);
  }
  for (const x of [-28.4, -35.2, 28.4, 35.2]) {
    flatBox("sidewalk", 0.9, 60, x, 0.016, 0, C.sidewalk, 0.03);
  }

  // Lane dashes.
  for (const z of [0, -19, 19]) {
    for (let x = -45; x <= 45; x += 6) {
      if (z === 0 && Math.abs(x) < 10) continue;
      flatBox("opaque", 1.9, 0.15, x, 0.036, z, C.roadLineWorn, 0.012);
    }
  }

  // Crosswalks at the HQ ends of each lane.
  for (const zCenter of [0, -19, 19]) {
    for (const side of [-1, 1]) {
      for (let i = -2; i <= 2; i++) {
        flatBox("opaque", 2.3, 0.42, side * 30.6, 0.038, zCenter + i * 0.82, C.roadLineWorn, 0.012);
      }
    }
  }

  // HQ plazas with a paver texture.
  for (const side of [-1, 1]) {
    const x0 = side * 42.4;
    const x1 = side * 30.8;
    const cx = (x0 + x1) / 2;
    const w = Math.abs(x1 - x0);
    flatBox("pavers", w, 18.2, cx, 0.02, 0, C.concrete, 0.04);
    flatBox("opaque", 0.3, 18.2, side * 41.25, 0.03, 0, side < 0 ? C.blueDark : C.redDark, 0.05);
    flatBox("opaque", 0.2, 18.2, side * 30.95, 0.03, 0, side < 0 ? C.blueDark : C.redDark, 0.05);
    box("concrete", 0.34, 0.16, 18.2, side * 30.72, 0.08, 0, C.stone);
  }

  // District rings.
  for (const zone of ZONES) {
    addDistrictRing(zone);
  }

  // Small green front yards for the mid blocks.
  flatBox("grass", 12.5, 1.4, -20, 0.022, 7.15, C.lawnDark);
  flatBox("grass", 12.5, 1.4, 20, 0.022, 7.15, C.lawnDark);

  // Decorative round paving around the town hall steps.
  flatBox("sidewalk", 13.5, 2.4, 0, 0.024, 6.5, C.sidewalk, 0.02);
}

function addDistrictRing(zone: DistrictZone): void {
  // Light team tints: the rings material multiplies these over the bloom threshold.
  // Dashes and the inner ring only: a centre dot would sit under the operative at
  // both HQ spawns, bloom, and cover the player's contact shadow.
  const color = zone.team ? (zone.team === "red" ? "#ff9a90" : "#98b6ff") : "#fff0da";
  const dashes = 20;
  const radius = zone.radius;
  const thickness = zone.team ? 0.19 : 0.16;
  const y = 0.082;
  for (let i = 0; i < dashes; i++) {
    const arc = (Math.PI * 2) / dashes;
    const start = i * arc + arc * 0.16;
    const g = new THREE.RingGeometry(radius - thickness, radius + thickness, 5, 1, start, arc * 0.68);
    g.rotateX(-Math.PI / 2);
    g.translate(zone.x, y, zone.z);
    paint(g, color, "rings");
  }
  const inner = new THREE.RingGeometry(radius - 0.5, radius - 0.44, 48);
  inner.rotateX(-Math.PI / 2);
  inner.translate(zone.x, y, zone.z);
  paint(inner, color, "rings");
}

function clockFace(cx: number, cy: number, face: number, dir: 1 | -1, axis: "z" | "x"): void {
  const f = face;
  const rim = "#3b2f46";
  const hand = (len: number, rz: number, thick = 0.07): void => {
    if (axis === "z") {
      box("opaque", thick, len, 0.04, cx - Math.sin(rz) * len * 0.36, cy + Math.cos(rz) * len * 0.36, f + dir * 0.1, C.ink, { rz });
    } else {
      box("opaque", 0.04, len, thick, f + dir * 0.1, cy + Math.cos(rz) * len * 0.36, cx + Math.sin(rz) * len * 0.36, C.ink, { rx: rz });
    }
  };
  const rot = axis === "z" ? ({ rx: Math.PI / 2 } as const) : ({ rz: Math.PI / 2 } as const);
  if (axis === "z") {
    cyl("opaque", 1.1, 1.1, 0.08, 22, cx, cy, f - dir * 0.02, rim, { ...rot });
    cyl("glow", 0.96, 0.96, 0.06, 22, cx, cy, f + dir * 0.03, "#f9edd4", { ...rot });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const long = i % 3 === 0;
      box("opaque", long ? 0.07 : 0.045, long ? 0.2 : 0.12, 0.04, cx + Math.cos(a) * 0.78, cy + Math.sin(a) * 0.78, f + dir * 0.075, C.ink, { rz: a + Math.PI / 2 });
    }
    box("opaque", 0.09, 0.52, 0.04, cx - 0.2, cy + 0.15, f + dir * 0.09, C.ink, { rz: 0.95 });
    box("opaque", 0.065, 0.78, 0.04, cx + 0.27, cy + 0.23, f + dir * 0.095, C.ink, { rz: -0.9 });
    cyl("opaque", 0.08, 0.08, 0.05, 10, cx, cy, f + dir * 0.11, C.gold, { ...rot });
    void hand;
  } else {
    cyl("opaque", 1.1, 1.1, 0.08, 22, f - dir * 0.02, cy, cx, rim, { rz: Math.PI / 2 });
    cyl("glow", 0.96, 0.96, 0.06, 22, f + dir * 0.03, cy, cx, "#f9edd4", { rz: Math.PI / 2 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const long = i % 3 === 0;
      box("opaque", 0.04, long ? 0.2 : 0.12, long ? 0.07 : 0.045, f + dir * 0.075, cy + Math.sin(a) * 0.78, cx + Math.cos(a) * 0.78, C.ink, { rx: a + Math.PI / 2 });
    }
    box("opaque", 0.04, 0.52, 0.09, f + dir * 0.09, cy + 0.15, cx - 0.2, C.ink, { rx: 0.95 });
    box("opaque", 0.04, 0.78, 0.065, f + dir * 0.095, cy + 0.23, cx + 0.27, C.ink, { rx: -0.9 });
    cyl("opaque", 0.08, 0.08, 0.05, 10, f + dir * 0.11, cy, cx, C.gold, { rz: Math.PI / 2 });
  }
}

function buildTownHall(): void {
  // Stone plinth and water table.
  box("stone", 15.5, 1.1, 10.5, 0, 0.55, 0, C.stone);
  box("stone", 15.3, 0.14, 10.3, 0, 1.17, 0, C.stoneCap);
  // Main stucco block.
  box("stucco", 15, 7.06, 10, 0, 4.63, 0, C.townHall);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box("opaque", 0.62, 6.95, 0.62, sx * 7.22, 4.65, sz * 4.72, C.trim);
      box("opaque", 0.76, 0.18, 0.76, sx * 7.24, 1.34, sz * 4.74, C.trim);
      box("opaque", 0.76, 0.2, 0.76, sx * 7.26, 8.06, sz * 4.76, C.trim);
    }
  }
  // Belt course and cornice with dentils.
  box("opaque", 15.2, 0.16, 10.2, 0, 5.46, 0, C.trim);
  box("opaque", 15.8, 0.28, 10.8, 0, 8.24, 0, C.trim);
  box("opaque", 16.0, 0.16, 11.0, 0, 8.48, 0, C.creamBright);
  box("roof", 14.6, 0.2, 9.6, 0, 8.68, 0, C.roofDark);
  for (let x = -7.2; x <= 7.21; x += 0.6) {
    box("opaque", 0.24, 0.16, 0.16, x, 8.02, 5.07, C.trim);
    box("opaque", 0.24, 0.16, 0.16, x, 8.02, -5.07, C.trim);
  }

  // Tower, cornice, pyramid roof, finial and weathervane.
  box("stucco", 4.6, 3.5, 4.6, 0, 9.82, 0, C.townHall);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box("opaque", 0.36, 3.1, 0.36, sx * 2.14, 9.82, sz * 2.14, C.trim);
    }
  }
  box("opaque", 5.1, 0.32, 5.1, 0, 11.62, 0, C.trim);
  box("opaque", 4.86, 0.14, 4.86, 0, 11.85, 0, C.creamBright);
  cone("roof", 3.65, 2.7, 4, 0, 13.12, 0, C.roofMauve, Math.PI / 4);
  box("opaque", 5.0, 0.12, 5.0, 0, 11.99, 0, C.trimShade);
  cyl("opaque", 0.05, 0.09, 1.1, 8, 0, 14.85, 0, C.gold);
  box("opaque", 0.95, 0.07, 0.07, 0.1, 15.18, 0, C.gold);
  prism("opaque", [[0, 0.16], [0.38, 0], [0, -0.16]], 0.07, 0.55, 15.18, 0, C.gold, "z");
  cyl("opaque", 0.17, 0.17, 0.1, 10, 0, 14.25, 0, C.gold);

  // Clock faces on four sides.
  clockFace(0, 10.02, 2.3, 1, "z");
  clockFace(0, 10.02, -2.3, -1, "z");
  clockFace(0, 10.02, 2.3, 1, "x");
  clockFace(0, 10.02, -2.3, -1, "x");

  // Portico steps (same tiers as before) with nosing strips.
  box("stone", 9.2, 0.55, 1.25, 0, 0.275, 5.55, C.stone);
  box("stone", 8.4, 0.46, 1.0, 0, 0.23, 6.35, C.concreteDark);
  box("stone", 7.6, 0.38, 0.9, 0, 0.19, 7.05, C.sidewalk);
  box("opaque", 9.2, 0.05, 0.14, 0, 0.55, 6.12, C.stoneCap);
  box("opaque", 8.4, 0.05, 0.13, 0, 0.46, 6.8, C.stoneCap);
  box("opaque", 7.6, 0.05, 0.12, 0, 0.38, 7.45, C.stoneCap);

  // Fluted columns with bases and capitals.
  for (const x of [-5.1, -3.1, -1.05, 1.05, 3.1, 5.1]) {
    box("opaque", 0.74, 0.24, 0.74, x, 0.67, 6.05, C.trim);
    cyl("opaque", 0.3, 0.36, 0.16, 14, x, 0.87, 6.05, C.creamBright);
    flutedColumn(x, 6.05, 0.95, 4.72, 0.25, 0.215, C.creamBright, 8);
    cyl("opaque", 0.36, 0.265, 0.2, 14, x, 4.82, 6.05, C.creamBright);
    box("opaque", 0.86, 0.18, 0.86, x, 5.07, 6.05, C.trim);
  }
  // Entablature, frieze, triglyphs, roof cap.
  box("opaque", 12.0, 0.36, 2.5, 0, 5.36, 5.95, C.trim);
  box("opaque", 11.2, 0.28, 2.26, 0, 5.66, 5.95, C.creamBright);
  for (let x = -5.1; x <= 5.11; x += 0.85) {
    box("opaque", 0.18, 0.26, 0.08, x, 5.66, 7.12, C.trimShade);
  }
  box("opaque", 11.5, 0.2, 1.95, 0, 5.9, 5.95, C.trimShade);
  // Pediment: real triangular prism with recessed tympanum and medallion.
  prism("opaque", [[-3.4, 0], [3.4, 0], [0, 1.44]], 2.3, 0, 5.98, 5.9, C.trim, "z");
  prism("opaque", [[-2.72, 0.18], [2.72, 0.18], [0, 1.2]], 2.36, 0, 5.98, 5.9, C.townHallDark, "z");
  cyl("opaque", 0.28, 0.28, 0.08, 16, 0, 6.42, 7.1, C.gold, { rx: Math.PI / 2 });
  cyl("opaque", 0.16, 0.16, 0.05, 12, 0, 6.42, 7.15, C.ink, { rx: Math.PI / 2 });
  box("opaque", 4.3, 0.92, 0.1, 0, 5.38, 7.15, C.ink);
  box("opaque", 4.4, 0.07, 0.14, 0, 5.88, 7.15, C.trim);
  box("opaque", 4.4, 0.07, 0.14, 0, 4.88, 7.15, C.trim);

  // Arched double entrance with fanlight, lanterns and handles.
  box("opaque", 2.7, 3.06, 0.2, 0, 2.15, 5.02, C.trim);
  box("opaque", 2.3, 3.0, 0.14, 0, 2.12, 5.07, C.door);
  box("opaque", 0.06, 2.98, 0.08, 0, 2.12, 5.13, C.ink);
  for (const side of [-1, 1]) {
    box("glow", 0.6, 0.82, 0.05, side * 0.52, 3.02, 5.13, C.window);
    box("opaque", 0.5, 0.1, 0.06, side * 0.52, 2.6, 5.15, C.trimShade);
    box("opaque", 0.5, 0.14, 0.06, side * 0.52, 1.88, 5.15, C.trimShade);
    cyl("opaque", 0.035, 0.035, 0.1, 8, side * 0.2, 2.12, 5.18, C.gold, { rx: Math.PI / 2 });
  }
  box("opaque", 2.52, 0.12, 0.28, 0, 3.66, 5.08, C.trim);
  const fan = new THREE.CircleGeometry(0.86, 18, 0, Math.PI);
  fan.translate(0, 3.7, 5.08);
  paint(fan, C.window, "glow");
  const fanArc = new THREE.TorusGeometry(0.9, 0.075, 6, 18, Math.PI);
  fanArc.translate(0, 3.7, 5.11);
  paint(fanArc, C.trim, "opaque");
  box("opaque", 0.3, 0.3, 0.32, 0, 4.6, 5.14, C.trim);
  for (const side of [-1, 1]) {
    box("opaque", 0.08, 0.08, 0.34, side * 1.85, 2.95, 5.17, C.pole);
    box("opaque", 0.2, 0.3, 0.2, side * 1.85, 2.76, 5.32, C.ink);
    box("glow", 0.13, 0.2, 0.13, side * 1.85, 2.76, 5.32, "#ffd28c");
    cone("opaque", 0.17, 0.14, 4, side * 1.85, 2.98, 5.32, C.pole, Math.PI / 4);
  }

  // Side windows on the east and west faces.
  const glassCycle = [C.window, C.windowSoft, C.windowCool, C.window];
  for (const side of [-1, 1] as const) {
    let gi = side > 0 ? 0 : 2;
    for (const z of [-3.3, -1.1, 1.1, 3.3]) {
      windowX(z, 4.55, side * 7.5, side, 0.86, 2.3, glassCycle[gi++ % glassCycle.length], { panes: 4 });
    }
    for (const z of [-2.9, 0, 2.9]) {
      windowX(z, 1.85, side * 7.5, side, 0.96, 0.92, C.windowSoft, { panes: 2 });
    }
    for (const z of [-2.6, 2.6]) {
      const tv = side > 0 && z < 0;
      windowX(z, 6.62, side * 7.5, side, 0.86, 0.86, tv ? C.tvBlue : C.window, { panes: 2, tv });
    }
  }

  // Flag poles and team-neutral bunting across the entrance.
  const poleX = 6.9;
  const poleZ = 8.3;
  for (const side of [-1, 1]) {
    cyl("opaque", 0.055, 0.085, 7.3, 10, side * poleX, 3.75, poleZ, C.chrome);
    cyl("stone", 0.3, 0.36, 0.3, 12, side * poleX, 0.15, poleZ, C.stone);
    cyl("opaque", 0.18, 0.26, 0.16, 12, side * poleX, 0.38, poleZ, C.stoneCap);
    cone("opaque", 0.12, 0.26, 8, side * poleX, 7.52, poleZ, C.gold);
    // Hanging banner from a short arm.
    box("opaque", 0.86, 0.06, 0.06, side * (poleX - 0.4), 6.9, poleZ, C.chrome);
    const stripe = 0.26;
    for (let i = 0; i < 3; i++) {
      const col = [C.creamBright, C.gold, C.plum][i];
      box("opaque", stripe, 1.25, 0.03, side * (poleX - 0.4) - 0.86 + stripe / 2 + i * stripe, 6.26, poleZ, col);
    }
  }
  const ropeY = (x: number): number => 6.98 - 0.56 * (1 - (x / poleX) * (x / poleX));
  for (let i = 0; i < 8; i++) {
    const x0 = -poleX + (i / 8) * poleX * 2;
    const x1 = -poleX + ((i + 1) / 8) * poleX * 2;
    const y0 = ropeY(x0);
    const y1 = ropeY(x1);
    const len = Math.hypot(x1 - x0, y1 - y0);
    box("opaque", len + 0.02, 0.035, 0.035, (x0 + x1) / 2, (y0 + y1) / 2, poleZ, C.ink, { rz: Math.atan2(y1 - y0, x1 - x0) });
  }
  for (let i = 0; i < 12; i++) {
    const x = -poleX + 0.6 + i * ((poleX * 2 - 1.2) / 11);
    const y = ropeY(x) - 0.02;
    const col = [C.creamBright, C.gold, C.plum][i % 3];
    prism("opaque", [[-0.17, 0], [0.17, 0], [0, -0.36]], 0.03, x, y, poleZ, col, "z");
  }
}

function addRampGeometry(ramp: (typeof RAMPS)[number], color: ColorInput): void {
  const { minZ, maxZ, lowX, highX, yHigh } = ramp;
  const lowAtMin = lowX < highX;
  const xl = Math.min(lowX, highX);
  const xh = Math.max(lowX, highX);
  const yL = lowAtMin ? 0 : yHigh;
  const yH = lowAtMin ? yHigh : 0;
  const a = [xl, yL, minZ];
  const b = [xh, yH, minZ];
  const c = [xh, yH, maxZ];
  const d = [xl, yL, maxZ];
  const e = [xh, 0, minZ];
  const f = [xh, 0, maxZ];
  const p: number[] = [];
  const tri = (v1: number[], v2: number[], v3: number[]) => {
    p.push(v1[0], v1[1], v1[2], v2[0], v2[1], v2[2], v3[0], v3[1], v3[2]);
  };
  const quad = (v1: number[], v2: number[], v3: number[], v4: number[]) => {
    tri(v1, v2, v3);
    tri(v1, v3, v4);
  };
  // Top slope, side faces, high vertical face, bottom.
  quad(a, d, c, b);
  tri(a, b, e);
  tri(d, f, c);
  quad(b, c, f, e);
  quad(a, e, f, d);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  paint(g, color, "concrete");
}

function buildAnnex(): void {
  // Arcade under the rooftop lane: brick base, stucco upper, concrete deck.
  box("brick", 32.2, 1.5, 6.2, 0, 0.75, -10, C.brickDark);
  box("stone", 32.28, 0.14, 6.28, 0, 1.5, -10, C.stoneCap);
  box("stucco", 32, 2.92, 6, 0, 2.96, -10, "#c9bba4");
  box("opaque", 32.24, 0.14, 6.24, 0, 4.38, -10, C.trim);
  box("concrete", 32.5, 0.22, 6.5, 0, 4.55, -10, C.concreteDark);
  flatBox("concrete", 31.9, 6.0, 0, 4.66, -10, "#9a8f86", 0.02);
  // Rooftop lane center stripe and markers.
  flatBox("opaque", 29.0, 0.16, 0, 4.69, -10, C.roadLineWorn, 0.012);
  for (const x of [-12, -4, 4, 12]) {
    flatBox("opaque", 1.6, 0.18, x, 4.69, -10, C.cream, 0.012);
  }
  // Corner pilasters.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box("opaque", 0.36, 2.84, 0.24, sx * 15.86, 2.92, -10 + sz * 3.0, C.trim);
      box("opaque", 0.46, 0.18, 0.34, sx * 15.86, 4.26, -10 + sz * 3.0, C.trim);
    }
  }

  // Parapets, with a gap on each side of the center.
  for (const side of [-1, 1]) {
    for (const x of [-10.5, 10.5]) {
      box("brick", 11, 0.85, 0.25, x, 4.93, side < 0 ? -13.08 : -6.92, C.brick);
      box("opaque", 11.12, 0.12, 0.36, x, 5.4, side < 0 ? -13.08 : -6.92, C.stoneCap);
    }
  }

  // Rooftop air handlers, matching the collision blocks.
  for (const side of [-1, 1]) {
    box("concrete", 2.0, 0.65, 1.4, side * 8.6, DECK.y + 0.325, -10.2, C.concrete);
    box("opaque", 2.1, 0.1, 1.5, side * 8.6, DECK.y + 0.7, -10.2, C.ink);
    cyl("opaque", 0.42, 0.42, 0.06, 14, side * 8.6, DECK.y + 0.76, -10.2, C.concreteDark);
    box("opaque", 0.78, 0.04, 0.06, side * 8.6, DECK.y + 0.8, -10.2, C.ink, { ry: 0.45 });
    box("opaque", 0.78, 0.04, 0.06, side * 8.6, DECK.y + 0.8, -10.2, C.ink, { ry: -0.45 });
    for (let i = 0; i < 4; i++) {
      box("opaque", 0.06, 0.06, 1.05, side * 8.6 - side * 1.03, DECK.y + 0.14 + i * 0.12, -10.2, C.ink);
    }
  }

  // Storefronts on the north and south faces.
  for (const side of [-1, 1]) {
    const z = side < 0 ? -13.0 : -7.0;
    const dir: 1 | -1 = side < 0 ? -1 : 1;
    for (let i = 0; i < 6; i++) {
      const x = -13.2 + i * 4.9;
      // Framed display window.
      box("opaque", 2.9, 1.9, 0.12, x, 1.95, z + dir * 0.03, C.wood);
      box("glow", 2.44, 1.44, 0.06, x, 1.95, z + dir * 0.075, i % 3 === 0 ? C.window : C.windowSoft);
      box("opaque", 0.07, 1.46, 0.07, x, 1.95, z + dir * 0.1, C.wood);
      box("opaque", 2.46, 0.07, 0.07, x, 2.1, z + dir * 0.1, C.wood);
      box("opaque", 3.06, 0.12, 0.24, x, 0.98, z + dir * 0.1, C.stoneCap);
      box("opaque", 3.06, 0.12, 0.2, x, 2.96, z + dir * 0.08, C.trim);
      // Door on alternating bays.
      if (i % 2 === 0) {
        box("opaque", 1.28, 2.44, 0.13, x + 1.3, 1.3, z + dir * 0.05, C.trim);
        box("opaque", 1.02, 2.28, 0.1, x + 1.3, 1.24, z + dir * 0.1, C.door);
        box("glow", 0.62, 1.0, 0.05, x + 1.3, 1.74, z + dir * 0.14, C.windowSoft);
        box("opaque", 0.05, 1.02, 0.06, x + 1.3, 1.74, z + dir * 0.16, C.trimShade);
      }
      // Striped awning with a hanging valance.
      const colA = side < 0 ? C.blueDark : C.redDark;
      const stripes = 5;
      for (let s = 0; s < stripes; s++) {
        const sx = x - 1.5 + (s + 0.5) * 0.6;
        box("opaque", 0.6, 0.13, 1.05, sx, 3.32, z + dir * 0.52, s % 2 === 0 ? colA : C.trim, {
          rx: side < 0 ? 0.22 : -0.22,
        });
        box("opaque", 0.6, 0.2, 0.05, sx, 3.02, z + dir * 1.03, s % 2 === 0 ? colA : C.trim);
      }
      box("opaque", 3.2, 0.16, 0.18, x, 3.66, z + dir * 0.06, C.trim);
      // Wall lantern above each door bay.
      if (i % 2 === 0) {
        box("opaque", 0.06, 0.06, 0.16, x + 1.3, 3.16, z + dir * 0.16, C.pole);
        box("opaque", 0.16, 0.22, 0.14, x + 1.3, 3.06, z + dir * 0.26, C.ink);
        box("glow", 0.1, 0.15, 0.1, x + 1.3, 3.06, z + dir * 0.26, "#ffd28c");
      }
    }
  }

  // Ramps as solid architecture.
  for (const ramp of RAMPS) {
    buildRamp(ramp);
  }
}

function buildRamp(ramp: (typeof RAMPS)[number]): void {
  addRampGeometry(ramp, "#b9ac99");
  const { minZ, maxZ, lowX, highX, yHigh } = ramp;
  const lowAtMin = lowX < highX;
  const midX = (ramp.minX + ramp.maxX) / 2;
  const midZ = (minZ + maxZ) / 2;
  const run = ramp.maxX - ramp.minX;
  const rawAngle = Math.atan2(yHigh, run);
  const angle = lowAtMin ? rawAngle : -rawAngle;
  const slopeLen = Math.hypot(run, yHigh);

  // Solid concrete parapet bands and connected handrails along both edges.
  for (const zEdge of [minZ + 0.17, maxZ - 0.17]) {
    box("concrete", slopeLen, 0.34, 0.22, midX, yHigh / 2 + 0.14, zEdge, C.concreteDark, { rz: angle });
    box("concrete", slopeLen + 0.06, 0.07, 0.3, midX, yHigh / 2 + 0.34, zEdge, C.stoneCap, { rz: angle });
    box("opaque", slopeLen, 0.06, 0.07, midX, yHigh / 2 + 0.96, zEdge, C.pole, { rz: angle });
    box("opaque", slopeLen, 0.04, 0.05, midX, yHigh / 2 + 0.66, zEdge, C.pole, { rz: angle });
    for (const f of [0.012, 0.25, 0.5, 0.75, 0.988]) {
      const px = lowX + (highX - lowX) * f;
      const py = yHigh * f;
      box("opaque", 0.065, 0.95, 0.065, px, py + 0.475, zEdge, C.pole);
    }
  }
  // Yellow safety nosing inset from the parapets.
  for (const zEdge of [minZ + 0.46, maxZ - 0.46]) {
    box("opaque", slopeLen, 0.03, 0.12, midX, yHigh / 2 + 0.04, zEdge, C.gold, { rz: angle });
  }
  // Landing plate where the ramp meets the roof deck.
  box("concrete", 0.7, 0.1, maxZ - minZ - 0.2, highX, yHigh + 0.03, midZ, C.concreteDark);
  // Dashed lane marks up the ramp.
  for (let i = 0; i < 5; i++) {
    const f = (i + 0.5) / 5;
    const x = lowX + (highX - lowX) * f;
    const y = yHigh * f;
    box("opaque", 0.72, 0.04, 0.16, x, y + 0.05, midZ, C.roadLineWorn, { rz: angle });
  }
  // ROOF ACCESS sign beside the foot of the ramp.
  const signX = lowX + (lowAtMin ? -0.65 : 0.65);
  const signZ = maxZ + 0.55;
  box("wood", 0.08, 1.7, 0.08, signX, 0.85, signZ, C.wood);
  box("opaque", 1.2, 0.62, 0.06, signX, 1.78, signZ, C.ink);
  signQuad(7, 1.12, 0.56, signX, 1.78, signZ + 0.034, 0);
  signQuad(7, 1.12, 0.56, signX, 1.78, signZ - 0.034, Math.PI);
}

function buildLibrary(): void {
  const cx = -20;
  const cz = 11.5;
  // Brick base, stucco walls, corner pilasters.
  box("brick", 12.2, 1.1, 7.2, cx, 0.55, cz, C.libraryBase);
  box("stone", 12.3, 0.12, 7.3, cx, 1.13, cz, C.stoneCap);
  box("stucco", 12, 4.98, 7, cx, 3.7, cz, C.library);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box("opaque", 0.48, 4.94, 0.48, cx + sx * 5.8, 3.7, cz + sz * 3.3, C.trim);
    }
  }
  box("opaque", 12.14, 0.16, 7.14, cx, 3.66, cz, C.trim);
  box("opaque", 12.7, 0.3, 7.7, cx, 6.28, cz, C.trim);
  box("opaque", 12.92, 0.16, 7.92, cx, 6.51, cz, C.creamBright);
  for (let x = cx - 5.7; x <= cx + 5.71; x += 0.6) {
    box("opaque", 0.24, 0.16, 0.16, x, 6.07, 7.66, C.trim);
  }
  // Gable roof with a ridge cap and closed gable ends.
  box("roof", 13.0, 0.26, 4.3, cx, 7.2, cz - 1.86, C.roofTeal, { rx: -0.4 });
  box("roof", 13.0, 0.26, 4.3, cx, 7.2, cz + 1.86, C.roofTeal, { rx: 0.4 });
  box("opaque", 13.1, 0.22, 0.38, cx, 8.07, cz, C.trim);
  for (const sx of [-1, 1]) {
    prism("stucco", [[-3.95, 0], [3.95, 0], [0, 1.72]], 0.2, cx + sx * 6.02, 6.36, cz, C.library, "x");
  }

  // Front portico: two steps, four columns, pediment and sign board.
  box("stone", 7.2, 0.26, 0.8, cx, 0.48, 7.45, C.stone);
  box("stone", 8.0, 0.3, 0.44, cx, 0.2, 8.1, C.sidewalk);
  box("opaque", 7.24, 0.05, 0.1, cx, 0.61, 7.82, C.stoneCap);
  box("opaque", 6.8, 0.34, 1.3, cx, 4.55, 7.55, C.trim);
  box("opaque", 7.0, 0.22, 1.4, cx, 4.82, 7.55, C.roofTeal);
  prism("opaque", [[-3.3, 0], [3.3, 0], [0, 0.92]], 0.26, cx, 4.93, 8.1, C.trim, "z");
  for (const x of [-22.8, -21.2, -18.8, -17.2]) {
    box("opaque", 0.62, 0.2, 0.62, x, 0.71, 7.5, C.trim);
    flutedColumn(x, 7.5, 0.81, 4.14, 0.21, 0.175, C.creamBright, 8);
    cyl("opaque", 0.28, 0.2, 0.16, 12, x, 4.22, 7.5, C.creamBright);
    box("opaque", 0.56, 0.11, 0.56, x, 4.35, 7.5, C.trim);
  }
  // Sign board across the portico roof edge (faces the green at -Z).
  box("opaque", 4.3, 0.9, 0.1, cx, 4.95, 6.82, C.ink);
  box("opaque", 4.4, 0.07, 0.14, cx, 5.44, 6.82, C.trim);
  box("opaque", 4.4, 0.07, 0.14, cx, 4.46, 6.82, C.trim);

  // Entrance and windows (front faces -Z).
  doorZ(cx, 0.61, 8.0, -1, 1.8, 2.6, C.wood, C.trim, C.window);
  windowZ(-24.4, 3.05, 8.0, -1, 1.2, 2.45, C.tvBlue, { frame: C.wood, panes: 4, bar: C.ink, tv: true });
  windowZ(-15.6, 3.05, 8.0, -1, 1.2, 2.45, C.windowSoft, { frame: C.wood, panes: 4, bar: C.ink });
  for (const x of [-23.8, -16.2]) {
    windowZ(x, 5.3, 8.0, -1, 1.02, 0.9, x < -20 ? C.windowCool : C.window, { frame: C.wood, panes: 2, bar: C.ink });
  }
  for (const z of [10.1, 12.9]) {
    for (const y of [2.1, 5.0]) {
      windowX(z, y, -26.0, -1, 1.1, y > 3 ? 1.05 : 1.35, y > 3 ? C.windowSoft : C.window, { frame: C.wood, panes: 2, bar: C.ink });
      windowX(z, y, -14.0, 1, 1.1, y > 3 ? 1.05 : 1.35, y > 3 ? C.windowCool : C.window, { frame: C.wood, panes: 2, bar: C.ink });
    }
  }
  // Entry lanterns.
  for (const side of [-1, 1]) {
    box("opaque", 0.08, 0.08, 0.3, cx + side * 1.5, 3.35, 7.95, C.pole);
    box("opaque", 0.2, 0.28, 0.2, cx + side * 1.5, 3.16, 7.8, C.ink);
    box("glow", 0.13, 0.19, 0.13, cx + side * 1.5, 3.16, 7.8, "#ffd28c");
  }
  // Low hedges along the front corners.
  for (const x of [-24.4, -15.6]) {
    box("opaque", 2.6, 0.52, 0.78, x, 0.42, 7.5, C.hedge);
    for (const dx of [-0.8, 0, 0.8]) {
      const g = new THREE.IcosahedronGeometry(0.56, 1);
      g.scale(1.15, 0.62, 0.86);
      g.translate(x + dx, 0.8, 7.5);
      paint(g, dx === 0 ? C.hedgeLight : C.hedge, "opaque");
    }
    box("stone", 2.74, 0.16, 0.92, x, 0.16, 7.5, C.stoneCap);
  }
}

function buildDiner(): void {
  const cx = 20;
  const cz = 11.5;
  // Brick lower wall, cream stucco upper wall, teal roof.
  box("brick", 12.25, 1.85, 7.25, cx, 0.925, cz, C.dinerRed);
  box("opaque", 12.35, 0.14, 7.35, cx, 2.02, cz, C.trim);
  box("stucco", 12, 2.92, 7, cx, 3.55, cz, C.diner);
  box("opaque", 12.2, 0.12, 7.2, cx, 3.46, cz, C.trim);
  box("roof", 12.8, 0.34, 7.7, cx, 5.08, cz, C.roofTeal);
  // Coping strips around the roof edge (the shingled roof stays visible from above).
  for (const sz of [-1, 1]) box("opaque", 12.96, 0.16, 0.3, cx, 5.31, cz + sz * 3.78, C.trim);
  for (const sx of [-1, 1]) box("opaque", 0.3, 0.16, 7.26, cx + sx * 6.33, 5.31, cz, C.trim);
  // Corner trim.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box("opaque", 0.34, 2.9, 0.34, cx + sx * 5.9, 3.55, cz + sz * 3.4, C.trim);
    }
  }

  // Front wrap-around windows and glazed door (front faces -Z).
  windowZ(16.4, 2.95, 8.0, -1, 2.3, 1.45, C.window, { frame: C.ink, panes: 2, bar: C.trim });
  windowZ(23.6, 2.95, 8.0, -1, 2.3, 1.45, C.windowSoft, { frame: C.ink, panes: 2, bar: C.trim });
  doorZ(20, 0.16, 8.0, -1, 1.35, 2.55, C.dinerRed, C.ink, C.windowSoft);

  // Striped awning with a hanging valance.
  for (let i = 0; i < 16; i++) {
    const x = 14.35 + i * 0.75 + 0.375;
    box("opaque", 0.75, 0.14, 1.4, x, 3.95, 7.5, i % 2 === 0 ? C.dinerRed : C.trim, { rx: 0.22 });
  }
  for (let i = 0; i < 12; i++) {
    const x = 14.3 + i * 0.95 + 0.475;
    box("opaque", 0.95, 0.24, 0.05, x, 3.68, 6.8, i % 2 === 0 ? C.dinerRed : C.trim);
  }
  box("opaque", 12.2, 0.2, 0.2, cx, 4.28, 7.93, C.ink);

  // Retro roof sign board with warm bulbs.
  box("opaque", 6.4, 1.35, 0.28, cx, 5.95, 8.35, C.ink);
  box("opaque", 6.7, 0.14, 0.42, cx, 6.68, 8.35, C.dinerRed);
  box("opaque", 6.7, 0.14, 0.42, cx, 5.22, 8.35, C.dinerRed);
  for (const x of [17.6, 22.4]) {
    box("opaque", 0.16, 1.25, 0.16, x, 4.7, 8.35, C.pole);
  }
  for (let i = 0; i < 11; i++) {
    const x = 17.2 + i * 0.56;
    box("glow", 0.14, 0.14, 0.06, x, 6.68, 8.58, "#ffe2a4");
    box("glow", 0.14, 0.14, 0.06, x, 5.22, 8.58, "#ffe2a4");
  }
  // Side windows.
  for (const z of [10.2, 12.8]) {
    windowX(z, 2.95, 14.0, -1, 1.2, 1.1, C.windowSoft, { frame: C.ink, panes: 2, bar: C.trim });
    windowX(z, 2.95, 26.0, 1, 1.2, 1.1, C.tvBlue, { frame: C.ink, panes: 2, bar: C.trim, tv: true });
  }
  // Rooftop vent.
  box("concrete", 1.7, 0.7, 1.3, 23.6, 5.78, 11.4, C.concrete);
  box("opaque", 1.9, 0.12, 1.5, 23.6, 6.18, 11.4, C.concreteDark);
  cyl("opaque", 0.3, 0.34, 0.3, 10, 18.2, 5.5, 11.4, C.concreteDark);
  box("opaque", 0.9, 0.1, 0.9, 18.2, 5.69, 11.4, C.ink);
  // Menu board beside the door.
  box("opaque", 0.62, 0.86, 0.08, 21.9, 1.95, 8.06, C.ink);
  box("glow", 0.5, 0.7, 0.05, 21.9, 1.95, 8.11, "#f7e2b8");
}

function buildHQ(team: "blue" | "red"): void {
  const side = team === "blue" ? -1 : 1;
  const frontX = side * 42.6;
  const faceDir: 1 | -1 = side === -1 ? 1 : -1;
  const color = team === "blue" ? C.blue : C.red;
  const wall = team === "blue" ? C.blueBrick : C.redBrick;
  const upper = team === "blue" ? C.blueStucco : C.redStucco;
  const glass = [C.window, C.windowSoft, C.windowCool, C.window];

  // Stone base, brick lower storey, stucco upper storey, cornice and roof.
  box("stone", 5.9, 1.05, 17.3, side * 45.4, 0.525, 0, C.stone);
  box("stone", 6.02, 0.12, 17.42, side * 45.4, 1.08, 0, C.stoneCap);
  box("brick", 5.6, 3.2, 17, side * 45.4, 2.7, 0, wall);
  box("opaque", 5.74, 0.16, 17.14, side * 45.4, 4.36, 0, C.trim);
  box("stucco", 5.6, 4.04, 17, side * 45.4, 6.38, 0, upper);
  box("opaque", 6.0, 0.34, 17.5, side * 45.4, 8.55, 0, C.trim);
  box("opaque", 6.16, 0.16, 17.66, side * 45.4, 8.8, 0, C.creamBright);
  box("roof", 5.2, 0.3, 16.5, side * 45.4, 9.0, 0, C.roofMauve);
  box("opaque", 1.4, 0.5, 2.2, side * 45.8, 9.35, 4.6, C.concreteDark);
  box("opaque", 1.5, 0.1, 2.3, side * 45.8, 9.65, 4.6, C.ink);

  // Pilasters on the plaza face.
  for (const z of [-8.2, -4.1, 4.1, 8.2]) {
    const px = frontX + faceDir * 0.1;
    box("opaque", 0.34, 7.2, 0.58, px, 4.76, z, C.trim);
    box("opaque", 0.44, 0.5, 0.68, px, 1.33, z, C.stoneCap);
    box("opaque", 0.44, 0.28, 0.68, px, 8.26, z, C.trim);
  }

  // Framed windows, varied glass, two floors.
  for (const z of [-6.15, -2.05, 2.05, 6.15]) {
    for (const y of [2.75, 5.5]) {
      windowX(z, y, frontX, faceDir, 1.22, y > 4 ? 1.6 : 1.75, glass[(Math.round(Math.abs(z) * 2) + (y > 4 ? 1 : 0)) % glass.length], {
        frame: C.trim,
        panes: 4,
        bar: C.ink,
      });
    }
  }

  // Entrance canopy with slim fluted columns (shared positions with map.ts).
  box("opaque", 2.8, 0.3, 8.6, frontX + faceDir * 1.3, 4.45, 0, color);
  box("opaque", 2.66, 0.1, 8.46, frontX + faceDir * 1.3, 4.27, 0, C.trim);
  box("opaque", 2.92, 0.1, 8.72, frontX + faceDir * 1.3, 4.64, 0, C.trim);
  box("glow", 0.34, 0.05, 6.0, frontX + faceDir * 1.3, 4.24, 0, "#ffd9a0");
  for (const column of CANOPY_COLUMNS) {
    if (Math.sign(column.x) !== side) continue;
    box("stone", 0.44, 0.24, 0.44, column.x, 0.12, column.z, C.stone);
    cyl("opaque", 0.18, 0.25, 0.14, 12, column.x, 0.31, column.z, C.creamBright);
    flutedColumn(column.x, column.z, 0.38, CANOPY_HEIGHT - 0.2, 0.19, 0.155, C.creamBright, 8);
    cyl("opaque", 0.26, 0.19, 0.14, 12, column.x, CANOPY_HEIGHT - 0.13, column.z, C.creamBright);
    box("opaque", 0.44, 0.16, 0.44, column.x, CANOPY_HEIGHT - 0.01, column.z, C.trim);
  }

  // Central double doors with warm glass, handles and two steps.
  const doorX = frontX + faceDir * 0.06;
  box("opaque", 0.3, 3.5, 0.28, doorX, 2.0, -1.62, C.trim);
  box("opaque", 0.3, 3.5, 0.28, doorX, 2.0, 1.62, C.trim);
  box("opaque", 0.32, 0.34, 3.52, doorX, 3.9, 0, C.trim);
  box("opaque", 0.14, 3.3, 2.96, doorX + faceDir * 0.04, 2.03, 0, C.ink);
  box("glow", 0.08, 2.3, 2.1, doorX + faceDir * 0.13, 2.2, 0, team === "red" ? "#ffd9a6" : C.window);
  box("opaque", 0.1, 2.32, 0.1, doorX + faceDir * 0.17, 2.2, 0, C.trimShade);
  box("opaque", 0.1, 0.12, 2.14, doorX + faceDir * 0.17, 2.55, 0, C.trimShade);
  for (const z of [-0.22, 0.22]) {
    cyl("opaque", 0.035, 0.035, 0.1, 8, doorX + faceDir * 0.2, 1.9, z, C.gold, { rz: Math.PI / 2 });
  }
  box("stone", 1.3, 0.12, 4.4, frontX + faceDir * 0.68, 0.12, 0, C.stone);
  box("stone", 0.62, 0.12, 3.6, frontX + faceDir * 1.04, 0.24, 0, C.stoneCap);

  // Flagpoles at plaza corners.
  for (const z of [-8.1, 8.1]) {
    const px = side * 41.6;
    cyl("stone", 0.24, 0.3, 0.3, 12, px, 0.15, z, C.stone);
    cyl("opaque", 0.06, 0.095, 7.0, 10, px, 3.7, z, C.chrome);
    cone("opaque", 0.12, 0.26, 8, px, 7.33, z, C.gold);
    box("opaque", 1.8, 1.05, 0.07, px - side * 0.95, 6.55, z, color);
    box("opaque", 0.45, 1.05, 0.08, px - side * 2.0, 6.55, z, C.cream);
    box("opaque", 1.8, 0.1, 0.09, px - side * 0.95, 7.08, z, C.creamBright);
  }
  // Team band at the base of the plaza front.
  box("opaque", 0.35, 0.5, 17.0, side * 41.55, 0.29, 0, color);
  box("opaque", 0.44, 0.08, 17.1, side * 41.55, 0.57, 0, C.trim);
}

function buildHouse(
  cx: number,
  cz: number,
  width: number,
  depth: number,
  height: number,
  body: string,
  roof: string,
  front: 1 | -1,
  variant: number,
): void {
  const wallKey: PaintKey = variant % 3 === 1 ? "wood" : "stucco";
  const shutter = variant % 2 === 0 ? "#4e5f70" : C.wood;
  const glassCycle = [C.window, C.windowSoft, C.windowCool, C.window, C.windowDark];
  const half = depth / 2 + 0.45;
  const rise = 1.45 + (variant % 2) * 0.22;
  const slopeLen = Math.hypot(half, rise);
  const angle = Math.atan2(rise, half);
  const roofY = height + rise / 2 - 0.05;

  // Foundation, walls and corner boards.
  box("stone", width + 0.16, 0.62, depth + 0.16, cx, 0.31, cz, C.stone);
  box(wallKey, width, height - 0.62, depth, cx, height / 2 + 0.31, cz, body);
  box("opaque", width + 0.14, 0.16, depth + 0.14, cx, height - 0.12, cz, C.trim);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box("opaque", 0.18, height - 0.66, 0.18, cx + sx * (width / 2 - 0.02), height / 2 + 0.31, cz + sz * (depth / 2 - 0.02), C.trim);
    }
  }

  // Gable roof, ridge cap, closed gable ends.
  box("roof", width + 0.8, 0.24, slopeLen, cx, roofY, cz - half / 2, roof, { rx: -angle });
  box("roof", width + 0.8, 0.24, slopeLen, cx, roofY, cz + half / 2, roof, { rx: angle });
  box("opaque", width + 0.9, 0.2, 0.32, cx, height + rise - 0.02, cz, C.trim);
  for (const sx of [-1, 1]) {
    prism(wallKey, [[-depth / 2 + 0.02, 0], [depth / 2 - 0.02, 0], [0, rise - 0.16]], 0.14, cx + sx * (width / 2 + 0.01), height - 0.06, cz, body, "x");
    // Eave returns (soffit boards) close the overhang.
    box("opaque", 0.16, 0.16, depth + 0.9, cx + sx * (width / 2 + 0.42), height + 0.02, cz, C.trim);
  }

  // Brick chimney with stone cap and pot.
  const chX = cx + (variant % 2 === 0 ? width * 0.28 : -width * 0.26);
  const chZ = cz + (front > 0 ? 0.72 : -0.72);
  box("brick", 0.72, 1.9, 0.72, chX, height + rise * 0.7, chZ, C.brick);
  box("opaque", 0.86, 0.16, 0.86, chX, height + rise * 0.7 + 1.02, chZ, C.stoneCap);
  cyl("opaque", 0.16, 0.2, 0.34, 10, chX, height + rise * 0.7 + 1.26, chZ, C.brickDark);
  cyl("opaque", 0.11, 0.11, 0.06, 10, chX, height + rise * 0.7 + 1.46, chZ, C.ink);

  // Front face: porch, door, shuttered windows.
  const faceZ = cz + front * (depth / 2);
  const doorX = cx - width * 0.18;
  doorZ(doorX, 0.52, faceZ, front, 1.02, 2.1, variant % 3 === 0 ? C.dinerRed : C.diner, C.trim, variant % 2 === 0 ? C.windowSoft : undefined);
  // Porch slab, steps, posts, porch roof.
  const porchZ = cz + front * (depth / 2 + 0.68);
  box("wood", 2.9, 0.16, 1.36, doorX, 0.44, porchZ, C.woodLight);
  box("stone", 1.36, 0.16, 0.46, doorX, 0.3, cz + front * (depth / 2 + 1.58), C.concreteDark);
  box("stone", 1.36, 0.16, 0.42, doorX, 0.14, cz + front * (depth / 2 + 1.96), C.concrete);
  for (const side of [-1, 1]) {
    box("opaque", 0.13, 2.6, 0.13, doorX + side * 1.28, 1.82, cz + front * (depth / 2 + 1.24), C.trim);
    box("opaque", 0.2, 0.12, 0.2, doorX + side * 1.28, 0.56, cz + front * (depth / 2 + 1.24), C.trim);
  }
  box("roof", 3.16, 0.16, 1.62, doorX, 3.18, cz + front * (depth / 2 + 0.68), roof, { rx: front > 0 ? 0.22 : -0.22 });
  box("opaque", 3.24, 0.14, 0.12, doorX, 3.02, cz + front * (depth / 2 + 1.44), C.trim);
  box("opaque", 3.1, 0.12, 0.14, doorX, 3.38, faceZ + front * 0.05, C.trim);

  for (const x of [cx + width * 0.18, cx + width * 0.34]) {
    if (x > cx + width / 2 - 0.5) continue;
    const fitsShutters = x + 0.98 <= cx + width / 2;
    windowZ(x, 1.9, faceZ, front, 1.12, 1.2, glassCycle[variant % glassCycle.length], {
      frame: C.trim,
      panes: 4,
      shutters: fitsShutters ? shutter : undefined,
    });
  }

  // Side windows on the gable walls, plus an attic window up in the gable.
  for (const side of [-1, 1] as const) {
    const gx = cx + side * (width / 2);
    for (const zz of [-depth * 0.24, depth * 0.24]) {
      windowX(cz + zz, 1.9, gx, side, 1.0, 1.1, glassCycle[(variant + (side > 0 ? 2 : 0)) % glassCycle.length], {
        frame: C.trim,
        panes: 4,
      });
    }
    windowX(cz, height + 0.34, gx, side, 0.66, 0.6, C.windowSoft, { frame: C.trim, panes: 2 });
  }

  // Front walk and driveway.
  flatBox("concrete", 1.15, 2.6, doorX, 0.05, cz + front * (depth / 2 + 2.9), C.concreteDark, 0.025);
  flatBox("concrete", 2.7, 3.3, cx + width * 0.24, 0.06, cz + front * (depth / 2 + 1.75), C.concreteDark, 0.025);
  flatBox("grass", width + 0.5, 1.0, cx, 0.022, cz + front * (depth / 2 + 0.55), C.lawnDark);
  // Porch light.
  box("glow", 0.16, 0.22, 0.1, doorX + 0.86, 2.62, faceZ + front * 0.1, "#ffd28c");
  box("opaque", 0.22, 0.06, 0.16, doorX + 0.86, 2.78, faceZ + front * 0.08, C.ink);
}

function buildHouses(): void {
  const houses: Array<[number, number, number, number, number, string, string, 1 | -1, number]> = [
    // North row, fronts face +Z.
    [-35, -25.5, 6, 5, 4.5, "#cdb994", C.roofBrown, 1, 0],
    [-25, -25.35, 6, 4.3, 3.9, "#93a4a3", C.roofMauve, 1, 1],
    [-7, -25.75, 6, 4.5, 4.2, "#bf9282", C.roofTeal, 1, 2],
    [7, -25.75, 6, 4.5, 4.2, "#d8c39d", C.roofBrown, 1, 3],
    [25, -25.35, 6, 4.3, 3.9, "#a394a8", C.roofTeal, 1, 4],
    [35, -25.5, 6, 5, 4.5, "#c8a87e", C.roofMauve, 1, 5],
    // South row, fronts face -Z.
    [-35, 25, 6, 5, 4.3, "#bea684", C.roofTeal, -1, 6],
    [-24.75, 25.25, 4.5, 4.5, 3.8, "#c99683", C.roofBrown, -1, 7],
    [24.75, 25.25, 4.5, 4.5, 3.8, "#92a4a9", C.roofMauve, -1, 8],
    [35, 25, 6, 5, 4.3, "#d3ba92", C.roofBrown, -1, 9],
  ];
  for (const h of houses) {
    buildHouse(h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], h[8]);
  }
}

function buildCover(): void {
  const planter = (minX: number, maxX: number, minZ: number, maxZ: number, h: number): void => {
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const w = maxX - minX;
    const d = maxZ - minZ;
    box("concrete", w, h * 0.58, d, cx, h * 0.29, cz, C.concrete);
    box("opaque", w + 0.1, 0.12, d + 0.1, cx, h * 0.58, cz, C.stoneCap);
    box("opaque", w - 0.14, h * 0.4, d - 0.14, cx, h * 0.8, cz, C.hedgeDark);
    const n = Math.max(2, Math.round(w / 0.85));
    for (let i = 0; i < n; i++) {
      const fx = -w / 2 + 0.35 + (i / Math.max(1, n - 1)) * (w - 0.7);
      const g = new THREE.IcosahedronGeometry(0.4, 1);
      g.scale(1.05, 0.66, Math.min(0.9, (d - 0.24) / 0.8));
      g.translate(cx + fx, h * 0.58 + 0.19, cz);
      paint(g, i % 2 === 0 ? C.hedge : C.hedgeLight, "opaque");
      // Small flowers nested in the foliage.
      for (let f = 0; f < 3; f++) {
        const fl = new THREE.IcosahedronGeometry(0.055, 0);
        fl.translate(cx + fx + Math.sin(i * 7.3 + f * 2.1) * 0.24, h * 0.58 + 0.36, cz + Math.cos(i * 3.1 + f * 1.7) * (d * 0.22));
        paint(fl, [C.flower, C.flowerGold, C.flowerCream][(i + f) % 3], "opaque");
      }
    }
  };
  const barrier = (minX: number, maxX: number, minZ: number, maxZ: number, h: number): void => {
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    box("concrete", maxX - minX, h * 0.46, maxZ - minZ, cx, h * 0.23, cz, C.concrete);
    box("concrete", maxX - minX, h * 0.34, maxZ - minZ - 0.34, cx, h * 0.63, cz, C.concreteDark);
    box("opaque", maxX - minX - 0.12, 0.1, maxZ - minZ - 0.24, cx, h * 0.84, cz, C.stoneCap);
    box("opaque", 0.66, h * 0.34, maxZ - minZ + 0.04, cx, h * 0.6, cz, C.dinerRed);
    for (const dx of [-0.22, 0.22]) {
      box("glow", 0.14, 0.1, maxZ - minZ + 0.08, cx + dx, h * 0.8, cz, "#ffd68a");
    }
  };
  const crates = (minX: number, maxX: number, minZ: number, maxZ: number, h: number): void => {
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const w = maxX - minX;
    const d = maxZ - minZ;
    const bigX = cx - w * 0.18;
    const bigZ = cz;
    const bigD = d * 0.9;
    box("wood", w * 0.62, h, bigD, bigX, h / 2, bigZ, C.woodLight);
    box("wood", w * 0.52, h * 0.76, d * 0.82, cx + w * 0.25, h * 0.38, cz + 0.06, C.wood);
    // Straps, lid trim and drop slot.
    for (const dz of [-bigD * 0.3, bigD * 0.3]) {
      box("opaque", w * 0.64, 0.09, 0.08, bigX, h * 0.97, bigZ + dz, C.ink);
      box("opaque", 0.08, h * 0.9, 0.08, bigX + w * 0.29, h * 0.48, bigZ + dz, C.ink);
    }
    box("opaque", 0.42, 0.035, 0.07, bigX, h + 0.015, bigZ, C.ink);
    box("opaque", w * 0.56, 0.07, d * 0.86, cx + w * 0.25, h * 0.74, cz + 0.06, C.trim);
    // BALLOT BOX labels on both long faces of the tall crate.
    signQuad(5, Math.min(0.72, w * 0.52), Math.min(0.36, w * 0.26), bigX, h * 0.56, bigZ + bigD / 2 + 0.012, 0);
    signQuad(5, Math.min(0.72, w * 0.52), Math.min(0.36, w * 0.26), bigX, h * 0.56, bigZ - bigD / 2 - 0.012, Math.PI);
    // Seal sticker on the small crate.
    box("opaque", 0.2, 0.2, 0.02, cx + w * 0.25, h * 0.5, cz + 0.06 + d * 0.41 + 0.012, C.flowerGold);
  };

  for (const side of [-1, 1]) {
    const sx = (a: number, b: number): [number, number] => (side < 0 ? [a, b] : [-b, -a]);
    let r = sx(33.0, 35.2);
    planter(r[0], r[1], 5.8, 7.0, 1.05);
    planter(r[0], r[1], -7.0, -5.8, 1.05);
    r = sx(9.7, 11.3);
    planter(r[0], r[1], -1.3, 1.3, 1.05);
    r = sx(26.4, 28.0);
    planter(r[0], r[1], -1.5, 1.5, 1.05);
    r = sx(18.2, 21.8);
    planter(r[0], r[1], 5.6, 6.6, 0.95);
    r = sx(8.6, 10.6);
    barrier(r[0], r[1], -20.0, -18.3, 1.1);
    r = sx(28.5, 30.7);
    crates(r[0], r[1], -20.5, -18.5, 1.35);
    r = sx(9.8, 12.0);
    planter(r[0], r[1], 18.4, 19.6, 1.05);
    r = sx(29.0, 31.0);
    crates(r[0], r[1], 17.4, 19.4, 1.25);
  }
}

/** Yard sign: printed board on a wooden stake, readable from both sides. */
function yardSign(cell: number, x: number, z: number, ry = 0, w = 0.82, h = 0.42): void {
  const f = frame(x, 0, z, ry);
  fbox("wood", f, 0.05, 0.62, 0.035, 0, 0.31, 0, C.wood);
  fbox("opaque", f, w + 0.05, h + 0.05, 0.03, 0, 0.7, 0, C.creamBright);
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  signQuad(cell, w, h, x + s * 0.018, 0.7, z + c * 0.018, ry);
  signQuad(cell, w, h, x - s * 0.019, 0.7, z - c * 0.019, ry + Math.PI);
}

function bench(x: number, z: number, ry: number): void {
  const f = frame(x, 0, z, ry);
  for (const lx of [-0.66, 0.66]) {
    fbox("opaque", f, 0.08, 0.44, 0.56, lx, 0.22, 0, C.pole);
    fbox("opaque", f, 0.08, 0.9, 0.08, lx, 0.45, 0.26, C.pole, { rx: -0.16 });
    fbox("opaque", f, 0.08, 0.06, 0.6, lx, 0.65, 0.02, C.pole);
  }
  for (let i = 0; i < 3; i++) {
    fbox("wood", f, 1.62, 0.06, 0.14, 0, 0.46, -0.17 + i * 0.17, C.woodLight);
  }
  for (let i = 0; i < 2; i++) {
    fbox("wood", f, 1.62, 0.15, 0.05, 0, 0.66 + i * 0.2, 0.3 + i * 0.03, C.woodLight, { rx: -0.16 });
  }
  contactShadow(x, z + 0.05, 1.9, 0.95, ry);
}

function hydrant(x: number, z: number): void {
  cyl("opaque", 0.13, 0.15, 0.5, 10, x, 0.28, z, "#b8403a");
  cyl("opaque", 0.17, 0.17, 0.06, 10, x, 0.55, z, "#b8403a");
  cone("opaque", 0.13, 0.16, 8, x, 0.66, z, "#b8403a");
  cyl("opaque", 0.07, 0.07, 0.36, 8, x, 0.4, z, "#8e2f2c", { rx: Math.PI / 2 });
  cyl("opaque", 0.08, 0.08, 0.14, 8, x, 0.38, z, C.gold, { rx: Math.PI / 2 });
  cyl("opaque", 0.1, 0.12, 0.08, 10, x, 0.04, z, C.stoneCap);
}

function trashBin(x: number, z: number): void {
  cyl("opaque", 0.27, 0.23, 0.82, 12, x, 0.43, z, "#3d5a4a");
  cyl("opaque", 0.3, 0.3, 0.08, 12, x, 0.86, z, C.pole);
  cyl("opaque", 0.1, 0.1, 0.06, 8, x, 0.93, z, C.pole);
  contactShadow(x, z, 0.85, 0.85);
}

function mailbox(x: number, z: number, body: ColorInput): void {
  box("wood", 0.09, 1.1, 0.09, x, 0.55, z, C.wood);
  box("opaque", 0.26, 0.18, 0.46, x, 1.16, z, body);
  cyl("opaque", 0.115, 0.115, 0.46, 10, x, 1.25, z, body, { rx: Math.PI / 2 });
  box("opaque", 0.03, 0.2, 0.09, x + 0.15, 1.3, z - 0.1, C.dinerRed);
}

function framePoint(f: Frame, lx: number, ly: number, lz: number): [number, number, number] {
  const c = Math.cos(f.ry);
  const s = Math.sin(f.ry);
  return [f.x + lx * c + lz * s, f.y + ly, f.z - lx * s + lz * c];
}

/** Parked low-poly sedan (visual only, kept off the driving lanes). */
function car(x: number, z: number, ry: number, body: string, roofColor?: string): void {
  const f = frame(x, 0, z, ry);
  for (const lx of [-1.3, 1.3]) {
    for (const lz of [-0.82, 0.82]) {
      fcyl("opaque", f, 0.33, 0.33, 0.24, 14, lx, 0.33, lz, C.tire, { rx: Math.PI / 2 });
      fcyl("gloss", f, 0.17, 0.17, 0.26, 10, lx, 0.33, lz, C.chrome, { rx: Math.PI / 2 });
    }
  }
  fbox("gloss", f, 4.2, 0.56, 1.78, 0, 0.63, 0, body);
  fbox("opaque", f, 4.24, 0.14, 1.82, 0, 0.36, 0, C.tire);
  fbox("gloss", f, 1.25, 0.1, 1.66, 1.46, 0.9, 0, body);
  fbox("gloss", f, 1.0, 0.1, 1.66, -1.56, 0.92, 0, body);
  fbox("gloss", f, 2.05, 0.54, 1.56, -0.12, 1.2, 0, roofColor ?? body);
  fbox("gloss", f, 0.06, 0.44, 1.42, 0.9, 1.2, 0, C.glassCar, { rz: -0.45 });
  fbox("gloss", f, 0.06, 0.4, 1.4, -1.12, 1.21, 0, C.glassCar, { rz: 0.42 });
  fbox("gloss", f, 1.62, 0.36, 0.04, -0.12, 1.24, 0.785, C.glassCar);
  fbox("gloss", f, 1.62, 0.36, 0.04, -0.12, 1.24, -0.785, C.glassCar);
  fbox("opaque", f, 0.16, 0.18, 1.86, 2.12, 0.52, 0, C.tire);
  fbox("opaque", f, 0.16, 0.18, 1.86, -2.12, 0.52, 0, C.tire);
  for (const lz of [-0.56, 0.56]) {
    fbox("opaque", f, 0.06, 0.13, 0.3, 2.11, 0.72, lz, "#ffe6b4");
    fbox("opaque", f, 0.06, 0.12, 0.28, -2.11, 0.72, lz, "#c9483f");
  }
  contactShadow(x, z, 4.9, 2.5, ry);
}

/** Campaign bus parked on the HQ lawn (visual only). */
function campaignBus(x: number, z: number, ry: number, team: "blue" | "red"): void {
  const f = frame(x, 0, z, ry);
  const teamColor = team === "blue" ? C.blue : C.red;
  const teamDark = team === "blue" ? C.blueDark : C.redDark;
  for (const lx of [-2.25, 2.25]) {
    for (const lz of [-1.02, 1.02]) {
      fcyl("opaque", f, 0.44, 0.44, 0.3, 16, lx, 0.44, lz, C.tire, { rx: Math.PI / 2 });
      fcyl("gloss", f, 0.22, 0.22, 0.32, 10, lx, 0.44, lz, C.chrome, { rx: Math.PI / 2 });
    }
  }
  fbox("gloss", f, 7.2, 1.3, 2.26, 0, 1.05, 0, teamColor);
  fbox("gloss", f, 7.24, 0.14, 2.3, 0, 0.42, 0, teamDark);
  fbox("gloss", f, 7.1, 1.06, 2.24, 0, 2.23, 0, C.busCream);
  fbox("gloss", f, 7.18, 0.14, 2.3, 0, 2.78, 0, C.trimShade);
  fbox("opaque", f, 4.9, 0.08, 2.06, 0, 2.86, 0, C.busCream);
  fbox("opaque", f, 1.9, 0.22, 1.3, -0.9, 3.0, 0, C.concreteDark);
  fbox("opaque", f, 0.56, 0.12, 0.56, 2.1, 2.94, 0.3, C.concreteDark);
  for (const side of [-1, 1] as const) {
    const wz = side * 1.135;
    for (let i = 0; i < 5; i++) {
      const wx = -2.72 + i * 1.18;
      fbox("glow", f, 0.98, 0.58, 0.04, wx, 2.24, wz, i === 3 ? C.windowCool : "#f4cf93");
    }
    fbox("opaque", f, 2.6, 0.14, 0.05, 0, 1.6, side * 1.14, C.busCream);
    const [sx, sy, sz] = framePoint(f, 0, 1.08, side * 1.15);
    signQuad(team === "red" ? 8 : 9, 2.5, 1.1, sx, sy, sz, side > 0 ? ry : ry + Math.PI);
  }
  // Cab door, windshield, rear glass, bumpers and lights.
  fbox("gloss", f, 0.85, 1.85, 0.06, 2.7, 1.5, 1.145, C.glassCar);
  fbox("gloss", f, 0.05, 0.86, 1.94, 3.59, 2.24, 0, C.glassCar, { rz: -0.05 });
  fbox("gloss", f, 0.05, 0.68, 1.76, -3.58, 2.22, 0, C.glassCar);
  fbox("opaque", f, 0.16, 0.22, 2.28, 3.64, 0.6, 0, C.tire);
  fbox("opaque", f, 0.16, 0.22, 2.28, -3.64, 0.6, 0, C.tire);
  for (const lz of [-0.72, 0.72]) {
    fbox("opaque", f, 0.06, 0.16, 0.34, 3.66, 0.84, lz, "#ffe6b4");
    fbox("opaque", f, 0.06, 0.3, 0.2, -3.66, 1.12, lz * 1.2, "#d25045");
  }
  contactShadow(x, z, 8.2, 3.1, ry);
}

/** Maple Heights News van with a roof dish (visual only). */
function newsVan(x: number, z: number, ry: number): void {
  const f = frame(x, 0, z, ry);
  for (const lx of [-1.55, 1.55]) {
    for (const lz of [-0.86, 0.86]) {
      fcyl("opaque", f, 0.37, 0.37, 0.26, 14, lx, 0.37, lz, C.tire, { rx: Math.PI / 2 });
      fcyl("gloss", f, 0.19, 0.19, 0.28, 10, lx, 0.37, lz, C.chrome, { rx: Math.PI / 2 });
    }
  }
  fbox("gloss", f, 3.0, 1.36, 2.0, -0.95, 1.2, 0, C.plum);
  fbox("opaque", f, 3.04, 0.12, 2.04, -0.95, 0.5, 0, C.ink);
  fbox("gloss", f, 1.75, 0.96, 1.94, 1.5, 1.02, 0, C.plum);
  fbox("gloss", f, 1.72, 0.1, 1.9, 1.5, 1.54, 0, C.busCream);
  fbox("gloss", f, 0.06, 0.6, 1.7, 2.24, 1.72, 0, C.glassCar, { rz: -0.42 });
  fbox("gloss", f, 1.1, 0.44, 0.04, 1.42, 1.76, 0.975, C.windowCool);
  fbox("gloss", f, 1.1, 0.44, 0.04, 1.42, 1.76, -0.975, C.windowCool);
  fbox("gloss", f, 2.94, 0.1, 2.02, -0.95, 1.9, 0, C.busCream);
  for (const side of [-1, 1] as const) {
    const [sx, sy, sz] = framePoint(f, -0.95, 1.28, side * 1.02);
    signQuad(6, 2.5, 1.1, sx, sy, sz, side > 0 ? ry : ry + Math.PI);
  }
  // Satellite dish on a short mast.
  fcyl("gloss", f, 0.04, 0.05, 0.42, 8, -1.5, 2.14, 0, C.chrome);
  fcyl("gloss", f, 0.44, 0.44, 0.08, 14, -1.5, 2.46, 0, C.busCream, { rx: 0.95 });
  fcyl("opaque", f, 0.07, 0.07, 0.3, 8, -1.5, 2.56, -0.2, C.pole, { rx: 0.6 });
  fbox("opaque", f, 1.7, 0.12, 2.02, 2.24, 0.52, 0, C.tire);
  fbox("opaque", f, 1.7, 0.12, 2.02, -2.42, 0.52, 0, C.tire);
  for (const lz of [-0.64, 0.64]) {
    fbox("opaque", f, 0.06, 0.14, 0.32, 2.36, 0.76, lz, "#ffe6b4");
    fbox("opaque", f, 0.06, 0.24, 0.18, -2.46, 1.0, lz * 1.15, "#d25045");
  }
  contactShadow(x, z, 5.9, 2.8, ry);
}

/** Folding debate table with a "PROVE ME WRONG-ISH" banner (set dressing only, no people). */
function debateTable(x: number, z: number, ry: number): void {
  const f = frame(x, 0, z, ry);
  // Folding top with edge trim.
  fbox("opaque", f, 1.84, 0.06, 0.74, 0, 0.75, 0, C.creamBright);
  fbox("wood", f, 1.84, 0.045, 0.74, 0, 0.705, 0, C.woodLight);
  fbox("opaque", f, 1.88, 0.035, 0.06, 0, 0.76, 0.37, C.stoneCap);
  fbox("opaque", f, 1.88, 0.035, 0.06, 0, 0.76, -0.37, C.stoneCap);
  // Folding legs and cross braces.
  for (const sx of [-0.76, 0.76]) {
    fbox("opaque", f, 0.05, 0.72, 0.05, sx, 0.36, 0.25, C.pole, { rx: 0.16 });
    fbox("opaque", f, 0.05, 0.72, 0.05, sx, 0.36, -0.25, C.pole, { rx: -0.16 });
    fbox("opaque", f, 0.045, 0.045, 0.56, sx, 0.26, 0, C.pole);
  }
  // Hanging banner panels front (+Z) and back (-Z), each carrying the sign text.
  fbox("opaque", f, 1.42, 0.42, 0.035, 0, 0.5, 0.36, C.ink);
  fbox("opaque", f, 1.42, 0.42, 0.03, 0, 0.5, -0.36, C.ink);
  const [fx, fy, fz] = framePoint(f, 0, 0.5, 0.384);
  signQuad(19, 1.28, 0.34, fx, fy, fz, ry);
  const [bx, by, bz] = framePoint(f, 0, 0.5, -0.384);
  signQuad(19, 1.28, 0.34, bx, by, bz, ry + Math.PI);
  // Tabletop microphone and folded name card.
  fcyl("opaque", f, 0.11, 0.13, 0.035, 12, -0.48, 0.8, -0.02, C.ink);
  fcyl("opaque", f, 0.02, 0.025, 0.2, 8, -0.48, 0.9, -0.02, C.pole);
  const micBall = new THREE.SphereGeometry(0.055, 10, 8);
  place(micBall, f, -0.48, 1.02, -0.02);
  paint(micBall, C.chrome, "opaque");
  fbox("opaque", f, 0.24, 0.1, 0.035, 0.44, 0.83, 0.03, C.creamBright, { rx: -0.3 });
  fbox("opaque", f, 0.22, 0.1, 0.03, 0.44, 0.79, -0.06, C.creamBright, { rx: 0.3 });
  contactShadow(x, z, 2.2, 1.05, ry);
}

/** "THE FILES (REDACTED)" crate with black redaction bars (set dressing, no real case). */
function redactedCrate(x: number, z: number, ry: number): void {
  // Sits on the library pavement strip, so the frame starts at pavement height.
  const f = frame(x, 0.04, z, ry);
  const w = 0.95;
  const h = 0.68;
  const d = 0.72;
  // Skids and slatted wooden body.
  fbox("wood", f, w - 0.06, 0.08, 0.1, 0, 0.04, d / 2 - 0.14, C.wood);
  fbox("wood", f, w - 0.06, 0.08, 0.1, 0, 0.04, -(d / 2 - 0.14), C.wood);
  for (let i = 0; i < 3; i++) {
    const y = 0.16 + i * 0.2;
    fbox("wood", f, w, 0.17, d, 0, y, 0, i === 1 ? C.woodLight : C.wood);
  }
  // Lid with overhang and steel corner strips.
  fbox("wood", f, w + 0.08, 0.07, d + 0.08, 0, h + 0.05, 0, C.woodLight);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      fbox("opaque", f, 0.07, 0.66, 0.07, sx * (w / 2 - 0.02), 0.37, sz * (d / 2 - 0.02), C.pole);
    }
  }
  // Paper sheets peeking out below the lid.
  fbox("opaque", f, 0.3, 0.025, 0.2, -0.18, 0.635, d / 2 + 0.07, C.creamBright, { rz: 0.06, rx: -0.18 });
  fbox("opaque", f, 0.26, 0.025, 0.16, 0.2, 0.615, -(d / 2 + 0.06), C.creamBright, { rz: -0.05, rx: 0.16 });
  // Dark label panels on the front (+Z) and back (-Z), with black redaction bars.
  for (const side of [1, -1] as const) {
    fbox("opaque", f, 0.82, 0.42, 0.02, 0, 0.4, side * (d / 2 + 0.012), C.ink);
    const [sx, sy, sz] = framePoint(f, 0, 0.4, side * (d / 2 + 0.028));
    signQuad(20, 0.78, 0.39, sx, sy, sz, side > 0 ? ry : ry + Math.PI);
    fbox("opaque", f, 0.6, 0.055, 0.016, -0.05, 0.5, side * (d / 2 + 0.036), "#08060c");
    fbox("opaque", f, 0.4, 0.05, 0.016, 0.09, 0.31, side * (d / 2 + 0.036), "#08060c");
  }
  contactShadow(x, z, 1.5, 1.2, ry);
}

function buildProps(): void {
  // Yard signs across lawns and HQ greens (fictional parody slogans only).
  const signs: Array<[number, number, number, number]> = [
    [2, -12.6, 9.2, 0],
    [3, -8.1, 9.6, 0],
    [0, 8.2, 9.2, 0],
    [1, 12.9, 9.6, 0],
    [1, -9.3, 7.0, 0],
    [0, 9.5, 6.9, 0],
    [3, -36.6, 10.1, 0],
    [2, -45.8, 15.0, 0],
    [0, 36.0, 10.1, 0],
    [1, 45.4, 15.1, 0],
    [1, 13.4, -14.3, Math.PI],
    [2, -13.4, -14.3, Math.PI],
    [4, -7.6, 8.3, 0],
    [4, 7.6, 8.3, 0],
    [14, -33.0, 10.4, 0],
    [14, 33.0, 10.4, 0],
    // Meme-format signs (original text only).
    [18, -2.9, 9.0, 0],
    [17, 26.6, 15.5, 0],
    [16, -22.8, 15.5, 0],
    [17, -30.6, 14.3, 0],
    [16, 30.6, 14.3, 0],
    [18, 7.4, -14.6, Math.PI],
  ];
  for (const [cell, x, z, ry] of signs) yardSign(cell, x, z, ry);

  // Meme set dressing: debate table at Town Hall, redacted files crate at the Library.
  debateTable(-5.1, 7.25, 0.14);
  redactedCrate(-18.3, 15.44, -0.22);

  // Benches on the HQ plazas, facing the centre lane.
  bench(-33.0, 8.45, 0);
  bench(33.0, 8.45, 0);
  // Barrel planters by the library steps.
  for (const x of [-24.6, -15.4]) {
    cyl("concrete", 0.36, 0.3, 0.52, 12, x, 0.26, 8.95, C.concrete);
    cyl("opaque", 0.4, 0.4, 0.07, 12, x, 0.54, 8.95, C.stoneCap);
    for (const [dx, dz, col] of [
      [-0.14, 0.05, C.flowerGold],
      [0.12, -0.08, C.flower],
      [0.02, 0.14, C.hedgeLight],
      [-0.05, -0.14, C.flowerCream],
    ] as Array<[number, number, string]>) {
      const g = new THREE.IcosahedronGeometry(0.11, 1);
      g.translate(x + dx, 0.64, 8.95 + dz);
      paint(g, col, "opaque");
    }
    contactShadow(x, 8.95, 1.0, 1.0);
  }
  // Hydrants, bins and mailboxes.
  hydrant(12.9, 15.0);
  hydrant(-12.9, 15.0);
  hydrant(-28.2, -14.9);
  hydrant(28.2, 14.9);
  trashBin(26.7, 8.7);
  trashBin(-26.7, 8.7);
  mailbox(-34.6, 9.85, C.blue);
  mailbox(34.6, 9.85, C.red);
  mailbox(-8.4, 16.4, C.cream);
  mailbox(8.4, 16.4, C.cream);

  // Campaign buses on the HQ lawns and parked cars off the driving lanes.
  campaignBus(-39.3, 12.4, 0, "blue");
  campaignBus(39.3, 12.4, Math.PI, "red");
  newsVan(-9.4, 13.2, Math.PI / 2);
  car(-46.6, 12.6, 0, "#d9c9ac", "#f1e6d2");
  car(46.6, 12.6, Math.PI, "#8f3d46", "#f1e6d2");
  car(-11.9, 13.5, Math.PI / 2, "#4f7d7c", "#e6dcc8");
  car(10.9, 13.4, Math.PI / 2, "#6a5878", "#e6dcc8");
}

function treePine(x: number, z: number, h: number, seed: number): void {
  cyl("opaque", 0.14, 0.26, h * 0.48, 7, x, h * 0.24, z, C.trunk);
  const tiers: Array<[number, number, number, string]> = [
    [2.35, 2.3, 0.4, C.pineDark],
    [1.95, 2.1, 0.55, C.pine],
    [1.55, 1.9, 0.7, C.pineDark],
    [1.1, 1.7, 0.84, C.pine],
  ];
  tiers.forEach(([r, th, f, col], i) => {
    cone("opaque", r, th, 8 + (i % 2), x + Math.sin(seed + i * 2.1) * 0.08, h * f, z + Math.cos(seed * 1.3 + i) * 0.08, col, seed * 0.7 + i * 0.5);
  });
}

function treeRound(x: number, z: number, h: number, seed: number): void {
  cyl("opaque", 0.17, 0.28, h * 0.52, 7, x, h * 0.26, z, C.trunk);
  const blobs: Array<[number, number, number, number, string]> = [
    [0, 0, h * 0.7, 2.05, C.treeRound],
    [1.25, 0.5, h * 0.62, 1.5, C.treeRoundLight],
    [-1.1, -0.55, h * 0.62, 1.55, C.treeRound],
    [0.15, -0.1, h * 0.84, 1.35, C.treeRoundLight],
    [0.1, 0.75, h * 0.52, 1.2, C.hedgeDark],
  ];
  blobs.forEach(([dx, dz, y, r, col], i) => {
    const g = new THREE.IcosahedronGeometry(r * (1 + Math.sin(seed + i) * 0.06), 1);
    g.scale(1, 0.84, 1);
    g.translate(x + dx * (0.8 + (seed % 1) * 0.2), y, z + dz);
    paint(g, col, "opaque");
  });
}

function streetLamp(x: number, z: number): void {
  const armDir = Math.abs(z) < 10 ? -Math.sign(z) : Math.abs(z) < 20 ? Math.sign(z) : -Math.sign(z);
  box("opaque", 0.36, 0.34, 0.36, x, 0.17, z, C.pole);
  box("opaque", 0.44, 0.08, 0.44, x, 0.38, z, C.pole);
  flutedColumn(x, z, 0.42, 4.16, 0.095, 0.07, C.pole, 6);
  // Bracket arm, brace and lamp housing.
  box("opaque", 0.07, 0.07, 0.84, x, 4.34, z + armDir * 0.42, C.pole);
  box("opaque", 0.055, 0.055, 0.62, x, 4.08, z + armDir * 0.22, C.pole, { rx: armDir * -0.72 });
  const headZ = z + armDir * 0.92;
  box("opaque", 0.36, 0.12, 0.62, x, 4.3, headZ, C.pole);
  box("opaque", 0.3, 0.06, 0.5, x, 4.36, headZ, C.pole);
  box("glow", 0.28, 0.07, 0.46, x, 4.21, headZ, "#ffe3ae");
  lightCone(x, headZ, 4.18, 2.05, 0.36);
  lightPool(x, headZ, 5.6, 5.6, 0.07);
}

/** Utility poles and sagging wires along the back walls, silhouetted against the dusk sky. */
function buildPowerLines(): void {
  const runs: Array<{ z: number; from: number; to: number; step: number }> = [
    { z: -29.3, from: -48, to: 48, step: 16 },
    { z: 29.3, from: -32, to: 32, step: 16 },
  ];
  const poleH = 8.4;
  const arms: Array<[number, number]> = [
    [poleH - 0.55, 1.05],
    [poleH - 1.35, 0.8],
  ];
  for (const run of runs) {
    const xs: number[] = [];
    for (let x = run.from; x <= run.to + 0.01; x += run.step) xs.push(x);
    xs.forEach((x, xi) => {
      cyl("opaque", 0.1, 0.15, poleH, 6, x, poleH / 2, run.z, C.pole);
      for (const [ay, half] of arms) {
        box("opaque", 0.09, 0.09, half * 2, x, ay, run.z, C.pole);
        for (const s of [-1, 1]) {
          cyl("opaque", 0.05, 0.06, 0.22, 6, x, ay + 0.14, run.z + s * half, C.stoneCap);
        }
      }
      if (xi % 2 === 0) cyl("opaque", 0.26, 0.26, 0.72, 10, x + 0.32, poleH - 2.3, run.z, "#4d4658");
    });
    // Three wires on each arm, sagging in four segments between poles.
    for (let i = 0; i < xs.length - 1; i++) {
      const x0 = xs[i];
      const x1 = xs[i + 1];
      for (const [ay, half] of arms) {
        const offsets = half > 1 ? [-half, 0, half] : [-half, half];
        for (const oz of offsets) {
          const segs = 4;
          let prevX = x0;
          let prevY = ay;
          for (let si = 1; si <= segs; si++) {
            const t = si / segs;
            const nx = x0 + (x1 - x0) * t;
            const ny = ay - 0.52 * (1 - (2 * t - 1) * (2 * t - 1));
            const len = Math.hypot(nx - prevX, ny - prevY);
            box(
              "opaque",
              len + 0.02,
              0.034,
              0.034,
              (prevX + nx) / 2,
              (prevY + ny) / 2,
              run.z + oz,
              C.ink,
              { rz: Math.atan2(ny - prevY, nx - prevX) },
            );
            prevX = nx;
            prevY = ny;
          }
        }
      }
    }
  }
}

/** Distant hills and a treeline ring so the arena edge never falls into the sky void. */
function buildBackdrop(): void {
  let s = 7731;
  const rand = (): number => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  // Azimuth of the low sun (shared with the sun disc and key light in sun.ts): keep a gap there so the disc stays visible.
  const sunAz = SUN_AZIMUTH;
  const sunGap = (ang: number): number => {
    let d = Math.abs(ang - sunAz) % (Math.PI * 2);
    if (d > Math.PI) d = Math.PI * 2 - d;
    return Math.min(1, d / 0.75);
  };
  const hillCols = ["#4f4266", "#5a4c73", "#463d5f", "#5f4f77"];
  for (let i = 0; i < 28; i++) {
    const ang = (i / 28) * Math.PI * 2 + (rand() - 0.5) * 0.12;
    const r = 94 + rand() * 22;
    const gap = sunGap(ang);
    const w = 26 + rand() * 16;
    const h = (6.5 + rand() * 6.5) * (0.35 + 0.65 * gap);
    const g = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    g.scale(w, h, 13 + rand() * 8);
    g.rotateY(-ang + Math.PI / 2);
    g.translate(Math.cos(ang) * r, -0.5, Math.sin(ang) * r);
    paint(g, hillCols[i % hillCols.length], "opaque");
  }
  const treeCols = ["#33334e", "#3b3a58", "#2d3049", "#423e5d"];
  for (let i = 0; i < 60; i++) {
    const ang = (i / 60) * Math.PI * 2 + (rand() - 0.5) * 0.1;
    if (sunGap(ang) < 0.32) continue;
    const rx = 60 + rand() * 6;
    const rz = 37 + rand() * 5;
    const h = 3.6 + rand() * 3.4;
    const rad = 2.0 + rand() * 2.0;
    const g = new THREE.IcosahedronGeometry(rad, 1);
    g.scale(1, h / (rad * 1.5), 1);
    g.translate(Math.cos(ang) * rx, h * 0.42, Math.sin(ang) * rz);
    paint(g, treeCols[i % treeCols.length], "opaque");
  }
}

/** Additive street-level mist sheets that catch the low sun and distant lamps. */
function mistPlane(x: number, z: number, y: number, sx: number, sz: number, ry = 0): void {
  const g = new THREE.PlaneGeometry(sx, sz);
  g.rotateX(-Math.PI / 2);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  bk.mists.push(g);
}

function buildMist(): void {
  mistPlane(-22, 0, 0.8, 30, 10);
  mistPlane(22, 0, 0.85, 25, 10);
  mistPlane(0, -19, 0.85, 34, 9);
  mistPlane(28, -19, 1.5, 20, 8);
  mistPlane(-14, 19, 0.85, 24, 9);
  mistPlane(19, 19, 1.3, 20, 8);
  mistPlane(0, 11.5, 0.9, 22, 9);
  mistPlane(0, 5.5, 2.4, 15, 6);
  mistPlane(-36, 8, 0.9, 16, 8);
  mistPlane(36, -8, 0.9, 16, 8);
}

function buildPerimeter(): void {
  // Boundary wall with brick piers and stone caps.
  for (const z of [-30.2, 30.2]) {
    box("stone", 104.4, 0.34, 0.8, 0, 0.17, z, C.stone);
    box("brick", 104, 1.86, 0.6, 0, 1.27, z, C.brickDark);
    box("opaque", 104.3, 0.2, 0.82, 0, 2.3, z, C.stoneCap);
    for (let i = 0; i <= 8; i++) {
      const px = -52 + i * 13;
      box("brick", 1.0, 2.56, 1.0, px, 1.28, z, C.brick);
      box("opaque", 1.2, 0.18, 1.2, px, 2.64, z, C.stoneCap);
      box("opaque", 0.7, 0.16, 0.7, px, 2.81, z, C.stoneCap);
    }
  }
  for (const x of [-51.6, 51.6]) {
    box("stone", 0.84, 0.34, 60.8, x, 0.17, 0, C.stone);
    box("brick", 0.6, 1.86, 60.6, x, 1.27, 0, C.brickDark);
    box("opaque", 0.86, 0.2, 61, x, 2.3, 0, C.stoneCap);
    for (let i = 0; i <= 4; i++) {
      const pz = -28 + i * 14;
      box("brick", 1.0, 2.56, 1.0, x, 1.28, pz, C.brick);
      box("opaque", 1.2, 0.18, 1.2, x, 2.64, pz, C.stoneCap);
      box("opaque", 0.7, 0.16, 0.7, x, 2.81, pz, C.stoneCap);
    }
  }

  // Distant skyline blocks with scattered lit windows.
  const skyline: Array<[number, number, number, number, number, string]> = [
    [-58, -38, 10, 8, 12, "#4b4356"],
    [-38, -42, 12, 7, 8, "#5a4a58"],
    [-16, -43, 10, 8, 15, "#433e52"],
    [8, -42, 14, 8, 9, "#5c4a57"],
    [30, -43, 11, 8, 13, "#484054"],
    [52, -39, 10, 8, 7, "#514859"],
    [-56, 41, 11, 8, 9, "#4a4255"],
    [-30, 42, 12, 8, 13, "#564757"],
    [-4, 43, 14, 9, 8, "#433d51"],
    [24, 42, 10, 8, 14, "#554758"],
    [50, 41, 12, 8, 9, "#473f52"],
  ];
  for (const [x, z, w, d, h, c] of skyline) {
    // Textured stucco keeps the far blocks from reading as flat colour cards.
    box("stucco", w, h, d, x, h / 2, z, c);
    box("stucco", w * 0.72, 0.4, d * 0.72, x, h + 0.2, z, "#3a3446");
    const face = z < 0 ? z + d / 2 + 0.03 : z - d / 2 - 0.03;
    const cols = Math.max(2, Math.floor(w / 2.4));
    const rows = Math.max(2, Math.floor(h / 2.8));
    for (let ix = 0; ix < cols; ix++) {
      for (let iy = 0; iy < rows; iy++) {
        const seed = (ix * 7 + iy * 13 + Math.abs(Math.round(x))) % 5;
        if (seed === 0 || seed === 3) continue;
        const wx = x - w / 2 + ((ix + 0.5) / cols) * w;
        const wy = 2.0 + iy * 2.5;
        box("glow", 0.9, 0.8, 0.05, wx, wy, face, seed === 1 ? C.windowSoft : seed === 2 ? C.windowDim : C.window);
      }
    }
  }

  // Trees around the perimeter and in the gaps between houses.
  const trees: Array<[number, number, number, "pine" | "round"]> = [
    [-47, -28.5, 7.2, "pine"],
    [-42, 28.7, 6.4, "round"],
    [-20.5, -29.1, 7.8, "pine"],
    [-15.5, 29.2, 6.8, "pine"],
    [-1.5, -29.4, 7.0, "round"],
    [1.5, 29.3, 7.6, "pine"],
    [15.5, -29.2, 6.9, "round"],
    [20.5, 29.0, 7.5, "pine"],
    [42, -28.6, 6.4, "round"],
    [47, 28.7, 7.3, "pine"],
    [-49.2, -14, 7.0, "pine"],
    [-49.3, 15, 6.2, "round"],
    [49.2, -15, 6.8, "pine"],
    [49.2, 14, 7.2, "pine"],
    [-49.2, 25.5, 6.6, "pine"],
    [49.2, -25.5, 7.0, "round"],
    [-44.2, -26.6, 6.2, "round"],
    [43.8, 26.6, 6.6, "round"],
  ];
  trees.forEach(([x, z, h, type], i) => {
    contactShadow(x, z, h * 0.66, h * 0.66);
    if (type === "pine") treePine(x, z, h, i * 1.7 + 0.4);
    else treeRound(x, z, h, i * 1.3 + 0.8);
  });

  // Street lamps along the lanes.
  const lampPositions: Array<[number, number]> = [
    [-25, -4.9],
    [-9, 4.9],
    [9, -4.9],
    [25, 4.9],
    [-34, -14.7],
    [-14, -23.1],
    [14, -14.8],
    [34, -23.1],
    [-10, 23.1],
    [10, 14.9],
    [34, 14.9],
    [40, -23.1],
  ];
  for (const [x, z] of lampPositions) streetLamp(x, z);

  // Bushes near the town hall and houses.
  const bushes: Array<[number, number, number]> = [
    [-9.5, 7.6, 1.0],
    [9.5, 7.6, 1.0],
    [-9.8, -7.5, 0.9],
    [9.8, -7.5, 0.9],
    [-29.5, 21.8, 1.15],
    [29.5, 21.8, 1.15],
    [-29.5, -22.1, 1.05],
    [29.5, -22.1, 1.05],
    [-4.2, -29.4, 1.1],
    [4.2, -29.4, 1.1],
    [-41.5, -29.0, 1.0],
    [41.5, -29.0, 1.0],
  ];
  for (const [x, z, s] of bushes) {
    contactShadow(x, z, 2.1 * s, 1.7 * s);
    const g = new THREE.IcosahedronGeometry(0.62 * s, 1);
    g.scale(1.3, 0.8, 0.95);
    g.translate(x, 0.46 * s, z);
    paint(g, C.hedge, "opaque");
    const g2 = new THREE.IcosahedronGeometry(0.42 * s, 1);
    g2.scale(1.2, 0.8, 1.0);
    g2.translate(x + 0.42 * s, 0.42 * s, z + 0.12);
    paint(g2, C.hedgeLight, "opaque");
  }
}

export interface ArenaGeometrySet {
  opaque: THREE.BufferGeometry;
  gloss: THREE.BufferGeometry | null;
  glow: THREE.BufferGeometry;
  tv: THREE.BufferGeometry | null;
  rings: THREE.BufferGeometry;
  textured: Partial<Record<ArenaTextureKey, THREE.BufferGeometry>>;
  signs: THREE.BufferGeometry | null;
  pools: THREE.BufferGeometry | null;
  cones: THREE.BufferGeometry | null;
  decals: THREE.BufferGeometry | null;
  mists: THREE.BufferGeometry | null;
}

function mergeBucket(list: Bucket, label: string): THREE.BufferGeometry | null {
  if (list.length === 0) return null;
  const merged = mergeGeometries(list, false);
  if (!merged) throw new Error(`Could not merge Maple Heights ${label} geometry.`);
  for (const g of list) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

export function buildArenaGeometries(): ArenaGeometrySet {
  resetBuckets();
  resetTileJitter();
  buildGround();
  // One UV scale/offset variant per building so tiles never line up wall to wall.
  setTileJitter(1);
  buildTownHall();
  setTileJitter(2);
  buildAnnex();
  setTileJitter(3);
  buildLibrary();
  setTileJitter(4);
  buildDiner();
  setTileJitter(5);
  buildHQ("blue");
  setTileJitter(6);
  buildHQ("red");
  setTileJitter(7);
  buildHouses();
  setTileJitter(8);
  buildCover();
  setTileJitter(9);
  buildPerimeter();
  resetTileJitter();
  buildPowerLines();
  buildBackdrop();
  buildMist();
  buildProps();

  const textured: Partial<Record<ArenaTextureKey, THREE.BufferGeometry>> = {};
  for (const key of Object.keys(bk.tex) as ArenaTextureKey[]) {
    const merged = mergeBucket(bk.tex[key], key);
    if (merged) textured[key] = merged;
  }
  const opaque = mergeBucket(bk.opaque, "opaque");
  const glow = mergeBucket(bk.glow, "glow");
  const rings = mergeBucket(bk.rings, "rings");
  if (!opaque || !glow || !rings) {
    throw new Error("Could not merge Maple Heights arena geometry.");
  }
  return {
    opaque,
    gloss: mergeBucket(bk.gloss, "gloss"),
    glow,
    tv: mergeBucket(bk.tv, "tv screens"),
    rings,
    textured,
    signs: mergeBucket(bk.signs, "signs"),
    pools: mergeBucket(bk.pools, "light pools"),
    cones: mergeBucket(bk.cones, "light cones"),
    decals: mergeBucket(bk.decals, "contact shadows"),
    mists: mergeBucket(bk.mists, "mist planes"),
  };
}
