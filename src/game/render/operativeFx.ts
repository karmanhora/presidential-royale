import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clamp } from "../math";
import { READING_TAUNT_LINE } from "../meme";

/**
 * Geometry, material, canvas and FX builders shared by both operative rigs (the GLB rig and the
 * primitive fallback). One part list and one material recipe per prop, so every weapon, redaction
 * bar, speed line, microphone, laser eye, book and sprite canvas is identical on both backends.
 * Render-side only: the helpers never read simulation state, and each builder returns fresh
 * geometry, materials and textures for its owning rig to dispose.
 */

export type BoxBuilder = (
  w: number,
  h: number,
  d: number,
  r: number,
  x?: number,
  y?: number,
  z?: number,
  rx?: number,
  ry?: number,
  rz?: number,
) => THREE.BufferGeometry;

/* ------------------------------ boxes ------------------------------ */

/** Rounded box for the primitive rig: soft bevels on the hand-built figure and props. */
export function roundedBox(
  w: number,
  h: number,
  d: number,
  r: number,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  const rad = Math.max(0.001, Math.min(r, Math.min(w, h, d) / 2 - 0.0005));
  const g = new RoundedBoxGeometry(w, h, d, 2, rad);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

/**
 * Sharp box for the GLB rig. Same argument order as roundedBox; the radius is ignored so the
 * GLB FX props stay simple flat-shaded boxes.
 */
export function sharpBox(
  w: number,
  h: number,
  d: number,
  _r: number,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

/* --------------------------- primitives ---------------------------- */

export function ellipsoid(
  r: number,
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1,
  rx = 0,
  ry = 0,
  rz = 0,
  ws = 14,
  hs = 10,
): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, ws, hs);
  g.scale(sx, sy, sz);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

export function cylZ(rTop: number, rBottom: number, len: number, seg: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBottom, len, seg);
  g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

export function cylY(rTop: number, rBottom: number, len: number, seg: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBottom, len, seg);
  g.translate(x, y, z);
  return g;
}

export function cylX(r: number, len: number, seg: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

/** Merge primitive parts into one non-indexed geometry with positions + normals only. */
export function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const list: THREE.BufferGeometry[] = [];
  for (const part of parts) {
    const g = part.index ? part.toNonIndexed() : part;
    if (g !== part) part.dispose();
    if (g.getAttribute("uv")) g.deleteAttribute("uv");
    if (g.getAttribute("uv1")) g.deleteAttribute("uv1");
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    list.push(g);
  }
  const merged = mergeGeometries(list, false);
  for (const g of list) g.dispose();
  if (!merged) throw new Error("Could not merge operative geometry.");
  return merged;
}

/* ----------------------------- math -------------------------------- */

export function approach(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

export function dampAngle(current: number, target: number, rate: number, dt: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-rate * dt));
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function easeOutCubic(t: number): number {
  const u = 1 - t;
  return 1 - u * u * u;
}

export function hex(n: number): string {
  return `#${n.toString(16).padStart(6, "0")}`;
}

export function round(n: number, digits = 3): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

/* ---------------------------- canvas ------------------------------- */

export function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/* ------------------- presentation constants ------------------------ */

/** Debate Mic pop-in duration (seconds). */
export const MIC_FLASH_TIME = 0.7;
/** Open-book pose for the deadpan reading taunt. */
export const BOOK_PITCH = -0.95;
export const BOOK_YAW = 0.2;
/** Alter-ego speed lines: x, y, z, length, z-tilt (root space, behind and beside the operative). */
export const SPEED_STREAKS: readonly (readonly [number, number, number, number, number])[] = [
  [-0.55, 1.5, 0.35, 2.4, 0.06],
  [0.58, 1.2, 0.32, 2.2, -0.05],
  [-0.42, 0.9, -0.15, 1.9, 0.1],
  [0.48, 1.8, 0.45, 2.6, -0.08],
  [-0.72, 1.1, 0.5, 2.5, 0.04],
  [0.72, 0.75, 0.18, 1.8, -0.03],
  [-0.34, 2.0, 0.28, 2.0, 0.12],
  [0.36, 0.55, 0.42, 2.0, -0.1],
  [-0.6, 0.5, 0.2, 2.2, 0.05],
  [0.62, 1.55, 0.08, 2.3, -0.06],
];

/* ----------------------- geometry builders ------------------------- */

/** Muzzle confetti: a cluster of small coloured paper cones instead of fire. */
export function createConfettiPuffMesh(teamHex: number): THREE.Mesh {
  const palette = [0xf6eee0, teamHex, 0xff8a3a, 0xf6eee0, 0xffd9a6, teamHex];
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 12; i++) {
    const g = new THREE.ConeGeometry(0.03 + (i % 3) * 0.008, 0.1 + (i % 2) * 0.05, 4);
    g.rotateX(-Math.PI / 2 + ((i % 5) - 2) * 0.16);
    g.rotateY(((i * 2.4) % 5 - 2) * 0.22);
    g.translate(((i % 4) - 1.5) * 0.035, ((i % 3) - 1) * 0.03, -0.02 - (i % 3) * 0.075);
    const ng = g.index ? g.toNonIndexed() : g;
    if (ng !== g) g.dispose();
    if (ng.getAttribute("uv")) ng.deleteAttribute("uv");
    const c = new THREE.Color(palette[i % palette.length]);
    const count = ng.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    for (let k = 0; k < count; k++) {
      colors[k * 3] = c.r;
      colors[k * 3 + 1] = c.g;
      colors[k * 3 + 2] = c.b;
    }
    ng.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(ng);
  }
  const geo = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!geo) throw new Error("Could not build confetti puff.");
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 4;
  return mesh;
}

export interface ScattergunParts {
  cream: THREE.BufferGeometry[];
  dark: THREE.BufferGeometry[];
  team: THREE.BufferGeometry[];
  orange: THREE.BufferGeometry[];
  magCream: THREE.BufferGeometry[];
  magTeam: THREE.BufferGeometry[];
  magDark: THREE.BufferGeometry[];
}

/** Wave Scattergun part lists: chunky cream pump blaster with a wide orange-tipped choke. */
export function buildScattergunParts(box: BoxBuilder): ScattergunParts {
  return {
    cream: [
      box(0.082, 0.122, 0.26, 0.024, 0, 0.024, -0.04),
      box(0.07, 0.076, 0.28, 0.022, 0, 0.06, -0.34),
      box(0.082, 0.078, 0.16, 0.022, 0, 0.004, -0.3),
      box(0.062, 0.116, 0.24, 0.024, 0, 0.0, 0.22, -0.1),
      box(0.05, 0.034, 0.15, 0.014, 0, 0.07, 0.2),
    ],
    dark: [
      cylZ(0.026, 0.026, 0.43, 14, 0, 0.06, -0.4),
      cylZ(0.019, 0.019, 0.3, 10, 0, 0.012, -0.34),
      cylZ(0.022, 0.022, 0.02, 10, 0, 0.012, -0.492),
      box(0.066, 0.13, 0.032, 0.012, 0, -0.012, 0.346),
      box(0.05, 0.13, 0.062, 0.02, 0, -0.08, 0.078, 0.32),
      box(0.02, 0.013, 0.095, 0.005, 0, -0.054, 0.0),
      box(0.02, 0.055, 0.013, 0.005, 0, -0.028, -0.044),
      box(0.013, 0.036, 0.013, 0.005, 0, -0.038, 0.004, -0.2),
      box(0.032, 0.02, 0.4, 0.006, 0, 0.108, -0.2),
      box(0.012, 0.03, 0.014, 0.005, -0.02, 0.13, -0.055),
      box(0.012, 0.03, 0.014, 0.005, 0.02, 0.13, -0.055),
      box(0.052, 0.012, 0.014, 0.005, 0, 0.152, -0.055),
      box(0.074, 0.012, 0.036, 0.005, 0, 0.06, -0.26),
      box(0.074, 0.012, 0.036, 0.005, 0, 0.06, -0.32),
      box(0.074, 0.012, 0.036, 0.005, 0, 0.06, -0.38),
      box(0.086, 0.012, 0.03, 0.005, 0, 0.004, -0.28),
      box(0.086, 0.012, 0.03, 0.005, 0, 0.004, -0.34),
      box(0.014, 0.045, 0.085, 0.005, 0.042, 0.045, -0.07),
      cylZ(0.031, 0.031, 0.02, 12, 0, 0.06, -0.59),
    ],
    team: [
      box(0.088, 0.042, 0.12, 0.01, 0, 0.04, -0.04),
      box(0.088, 0.03, 0.05, 0.01, 0, 0.004, -0.24),
      box(0.067, 0.026, 0.05, 0.009, 0, 0.03, 0.27),
      cylY(0.013, 0.013, 0.052, 10, -0.052, 0.036, 0.0),
      cylY(0.013, 0.013, 0.052, 10, -0.052, 0.036, 0.034),
      cylY(0.013, 0.013, 0.052, 10, -0.052, 0.036, 0.068),
    ],
    orange: [
      cylZ(0.031, 0.031, 0.075, 14, 0, 0.06, -0.642),
      cylZ(0.036, 0.036, 0.018, 14, 0, 0.06, -0.684),
      ellipsoid(0.009, 0, 0.124, -0.5, 1, 1, 1, 0, 0, 0, 8, 6),
      cylY(0.014, 0.014, 0.012, 10, -0.052, 0.013, 0.0),
      cylY(0.014, 0.014, 0.012, 10, -0.052, 0.013, 0.034),
      cylY(0.014, 0.014, 0.012, 10, -0.052, 0.013, 0.068),
    ],
    magCream: [box(0.052, 0.15, 0.095, 0.014, 0, 0, 0)],
    magTeam: [box(0.055, 0.028, 0.098, 0.01, 0, 0.012, 0)],
    magDark: [box(0.057, 0.024, 0.1, 0.008, 0, -0.08, 0)],
  };
}

/** Tiny open book held during the deadpan reading taunt. */
export function buildBookGeometries(box: BoxBuilder): { pages: THREE.BufferGeometry; cover: THREE.BufferGeometry } {
  return {
    pages: mergeParts([
      box(0.112, 0.165, 0.02, 0.004, -0.057, 0, 0, 0, 0, -0.14),
      box(0.112, 0.165, 0.02, 0.004, 0.057, 0, 0, 0, 0, 0.14),
    ]),
    cover: mergeParts([box(0.255, 0.19, 0.014, 0.005, 0, 0, 0.018), box(0.022, 0.195, 0.036, 0.007, 0, 0, 0.006)]),
  };
}

/** Alter-ego speed lines: one merged additive mesh behind and beside the operative. */
export function buildSpeedLinesGeometry(box: BoxBuilder): THREE.BufferGeometry {
  const streaks: THREE.BufferGeometry[] = [];
  for (const [x, y, z, len, rz] of SPEED_STREAKS) {
    streaks.push(box(0.03, len, 0.03, 0.01, x, y, z, 0, 0, rz));
  }
  return mergeParts(streaks);
}

/** Debate Mic geometry: handle, team band, mesh head and grille rings. */
export function buildMicGeometries(): {
  dark: THREE.BufferGeometry;
  band: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  rings: THREE.BufferGeometry;
} {
  const dark = mergeParts([
    cylY(0.027, 0.034, 0.6, 12, 0, 0.3, 0),
    cylY(0.056, 0.044, 0.055, 12, 0, 0.615, 0),
    cylY(0.036, 0.036, 0.05, 12, 0, 0.02, 0),
  ]);
  const band = cylY(0.04, 0.04, 0.1, 12, 0, 0.12, 0);
  const head = ellipsoid(0.145, 0, 0.79, 0, 1, 1.06, 1, 0, 0, 0, 16, 12);
  const ringParts: THREE.BufferGeometry[] = [];
  for (const [ry, rr] of [
    [0.72, 0.118],
    [0.79, 0.148],
    [0.86, 0.118],
  ] as const) {
    const tg = new THREE.TorusGeometry(rr, 0.011, 6, 20);
    tg.rotateX(Math.PI / 2);
    tg.translate(0, ry, 0);
    ringParts.push(tg);
  }
  ringParts.push(cylY(0.012, 0.012, 0.3, 6, 0, 0.79, 0), cylX(0.012, 0.3, 6, 0, 0.79, 0));
  const rings = mergeParts(ringParts);
  return { dark, band, head, rings };
}

/** Alter-ego laser eyes: two glowing eyes with forward beams. */
export function buildLaserEyesGeometry(eyeRadius: number, eyeX: number, beamRadius: number): THREE.BufferGeometry {
  return mergeParts([
    ellipsoid(eyeRadius, -eyeX, 0, 0, 1.15, 0.85, 0.4, 0, 0, 0, 10, 6),
    ellipsoid(eyeRadius, eyeX, 0, 0, 1.15, 0.85, 0.4, 0, 0, 0, 10, 6),
    cylZ(beamRadius, 0.006, 0.55, 8, -eyeX, 0, -0.33),
    cylZ(beamRadius, 0.006, 0.55, 8, eyeX, 0, -0.33),
  ]);
}

/** Soft halo that sits over the head behind the laser eyes. */
export function buildLaserHaloGeometry(): THREE.BufferGeometry {
  return ellipsoid(0.2, 0, -0.027, 0.168, 0.9, 1.06, 0.95, 0, 0, 0, 14, 10);
}

/** Redacted Files: two black censor bars that cover the eyes. */
export function buildRedactionBarsGeometry(
  box: BoxBuilder,
  width: number,
  height: number,
  depth: number,
  radius: number,
  offsetX: number,
  y: number,
  z: number,
): THREE.BufferGeometry {
  return mergeParts([box(width, height, depth, radius, -offsetX, y, z), box(width, height, depth, radius, offsetX, y, z)]);
}

/* --------------------------- FX materials -------------------------- */

/** Black censor-bar material for the Redacted Files eye bars. */
export function createRedactionMaterial(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: 0x08080b, toneMapped: false });
}

/** Additive eye-glow material for the alter-ego laser eyes. */
export function createLaserMaterial(teamHex: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: teamHex,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
}

/** Faint additive head halo behind the laser eyes. */
export function createLaserHaloMaterial(teamHex: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: teamHex,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
}

/** Additive speed-line material for the alter-ego streaks. */
export function createSpeedLineMaterial(teamHex: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: teamHex,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
}

/** Dark handle and metal grille materials for the Debate Mic prop. */
export function createMicMaterials(): { dark: THREE.MeshStandardMaterial; metal: THREE.MeshStandardMaterial } {
  return {
    dark: new THREE.MeshStandardMaterial({ color: 0x262430, roughness: 0.45, metalness: 0.25 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xa7adba, roughness: 0.28, metalness: 0.8 }),
  };
}

/** Paper and cover materials for the deadpan reading book. */
export function createBookMaterials(): { pages: THREE.MeshStandardMaterial; cover: THREE.MeshStandardMaterial } {
  return {
    pages: new THREE.MeshStandardMaterial({
      color: 0xf3ead7,
      roughness: 0.82,
      metalness: 0,
      emissive: 0x241f16,
      emissiveIntensity: 0.25,
    }),
    cover: new THREE.MeshStandardMaterial({ color: 0x7a1f2a, roughness: 0.55, metalness: 0.05 }),
  };
}

/* --------------------------- FX textures --------------------------- */

/** Redacted nameplate: a black redaction bar that draws over the nameplate pill. */
export function createRedactedPlateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, 512, 128);
    roundedRectPath(ctx, 8, 14, 496, 100, 50);
    ctx.fillStyle = "#0a0a0d";
    ctx.fill();
    ctx.save();
    roundedRectPath(ctx, 8, 14, 496, 100, 50);
    ctx.clip();
    ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
    ctx.fillRect(42, 38, 322, 10);
    ctx.fillRect(122, 60, 348, 30);
    ctx.fillRect(66, 94, 244, 8);
    ctx.fillStyle = "rgba(246, 238, 224, 0.22)";
    ctx.fillRect(414, 42, 46, 42);
    ctx.restore();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(246, 238, 224, 0.3)";
    roundedRectPath(ctx, 8, 14, 496, 100, 50);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Deadpan reading speech bubble (cream pill with ink text, two lines). */
export function createSpeechBubbleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 250;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const parts = READING_TAUNT_LINE.split(". ");
    const line1 = parts.length > 1 ? `${parts[0]}.` : READING_TAUNT_LINE;
    const line2 = parts.length > 1 ? parts.slice(1).join(". ") : "";
    roundedRectPath(ctx, 14, 12, 612, 196, 44);
    ctx.fillStyle = "rgba(246, 238, 224, 0.98)";
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#241423";
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(96, 202);
    ctx.lineTo(64, 240);
    ctx.lineTo(150, 202);
    ctx.closePath();
    ctx.fillStyle = "rgba(246, 238, 224, 0.98)";
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(96, 206);
    ctx.lineTo(64, 240);
    ctx.lineTo(150, 206);
    ctx.stroke();
    ctx.fillStyle = "#241423";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = '700 italic 50px "Playfair Display", Georgia, serif';
    ctx.fillText(line1, 320, line2 ? 80 : 112);
    if (line2) ctx.fillText(line2, 320, 142);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Debate Mic starburst: 24-point cream star behind the microphone head. */
export function createStarburstTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.translate(128, 128);
    ctx.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const r = i % 2 === 0 ? 122 : 46;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = "rgba(246, 238, 224, 0.92)";
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/* --------------------------- FX sprites ---------------------------- */

/** Redacted nameplate sprite (the caller sets its height above the head and adds it to its FX group). */
export function createRedactedPlateSprite(texture: THREE.Texture): THREE.Sprite {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  sprite.scale.set(1.34, 0.335, 1);
  sprite.renderOrder = 7;
  sprite.visible = false;
  return sprite;
}

/** Deadpan reading speech bubble sprite (hidden until the reading taunt fades it in). */
export function createSpeechBubbleSprite(texture: THREE.Texture): THREE.Sprite {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      opacity: 0,
    }),
  );
  sprite.scale.set(2.3, 0.9, 1);
  sprite.renderOrder = 6;
  sprite.visible = false;
  return sprite;
}

/** Debate Mic starburst sprite (rides the mic prop). */
export function createStarburstSprite(texture: THREE.Texture): THREE.Sprite {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      opacity: 0.9,
    }),
  );
  sprite.scale.set(1, 1, 1);
  sprite.position.set(-0.08, 0.62, 0.12);
  return sprite;
}
