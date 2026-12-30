import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * Run 2.14 test model: Ronald Grump as a collectible bobblehead.
 *
 * This is a SEPARATE test model. It does not replace the default operative: it is only used
 * when the page is opened with `?bobble=1` (in-game test) or on `bobblehead.html` (studio
 * renders). It is built on the original delivered Grump GLB (the Run 2.13 caricature pass
 * was later reverted, so this is the default form again): the same 34 bones, the same 14
 * animation clips and the same material palette. The original meshes are removed from the cloned scene and replaced with
 * original procedural meshes:
 *
 *  - one smooth head mesh (superellipsoid with integrated ear bumps) with a painted face
 *    texture (large simple eyes, thick eyebrows, simple nose, clear open smile, cheek blush);
 *  - one sculpted hair mesh (a cap with a swept quiff roll as one surface);
 *  - one matte vertex-coloured body mesh (chunky torso, short legs, big shoes, big hands,
 *    long red tie, shirt bib, collar, lapels, red armband, cuffs).
 *
 * Compatibility: the skeleton keeps its bone names and hierarchy, but the rest offsets are
 * rewritten to bobblehead proportions (short legs and torso, big head pivot). The animation
 * clips are copied with their translation tracks re-based onto the new rest offsets, so all
 * 14 clips still play through the normal AnimationMixer. Rotations are unchanged.
 */

export const BOBBLEHEAD_POLITICIAN_ID = "ronald-grump";

/** True when the page URL asks for the in-game bobblehead test (`?bobble=1`). */
export function isBobbleheadTestActive(): boolean {
  try {
    return new URLSearchParams(window.location.search).get("bobble") === "1";
  } catch {
    return false;
  }
}

export interface BobbleheadInstall {
  /** Animation clips with translation tracks re-based onto the bobblehead rest pose. */
  animations: THREE.AnimationClip[];
  /**
   * Re-base another clip from the original operative skeleton (for example the shared emote
   * clips in operative-emotes.glb) onto the bobblehead rest pose, so its bone position tracks
   * do not stretch the short legs or pull the shoes off the ankles.
   */
  rebaseClip: (clip: THREE.AnimationClip) => THREE.AnimationClip;
  /** Per-rig resources created by the install; the owner must dispose them with the rig. */
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
  /** Measured rest-pose proportions (metres). */
  metrics: {
    totalHeight: number;
    headHeight: number;
    headFraction: number;
    headOnlyFraction: number;
    width: number;
    footY: number;
  };
}

/** New rest translations (parent-local, metres). Bone rotations are untouched. */
const BOBBLE_REST: Record<string, readonly [number, number, number]> = {
  Hips: [0, 0.5, 0],
  Spine: [0, 0.05, 0],
  Chest: [0, 0.11, 0],
  Neck: [0, 0.185, 0],
  Head: [0, 0.075, 0],
  LeftShoulder: [-0.05, 0.165, 0],
  RightShoulder: [0.05, 0.165, 0],
  LeftUpperArm: [0, 0.125, 0],
  RightUpperArm: [0, 0.125, 0],
  LeftLowerArm: [0, 0.185, 0],
  RightLowerArm: [0, 0.185, 0],
  LeftHand: [0, 0.165, 0],
  RightHand: [0, 0.165, 0],
  LeftUpperLeg: [-0.095, -0.02, 0],
  RightUpperLeg: [0.095, -0.02, 0],
  LeftLowerLeg: [0, 0.2, 0],
  RightLowerLeg: [0, 0.2, 0],
  LeftFoot: [0, 0.165, 0],
  RightFoot: [0, 0.165, 0],
};

/** Vertical motion of the hips is scaled with the shorter legs (jump, crouch, slide, land). */
const HIPS_MOTION_SCALE = 0.58;

/**
 * Per-clip Hips lift (metres) for the bobblehead body. The short legs, deep torso and long shoes
 * change ground contact in each clip, so each clip is lifted until its lowest point meets y = 0.
 */
const BOBBLE_CLIP_LIFT: Record<string, number> = {
  idle: 0.006,
  run: 0.104,
  sprint: 0.118,
  aim_idle: 0.011,
  aim_walk: 0.068,
  fire: 0.011,
  reload: 0.011,
  crouch: 0.148,
  slide: 0.152,
  jump: 0.1,
  land: 0.058,
  taunt_wave: 0.009,
  taunt_dance: 0.02,
  knockout: 0.246,
};

/** Test-model display scale of the attached weapon in GlbOperative. */
export const BOBBLEHEAD_WEAPON_SCALE = 1.15;
/**
 * Shared emote clips (operative-emotes.glb) Hips lift in metres. Measured without it: the shoes
 * sank up to 3.5 cm below the floor during Rally Dance on the bobblehead's shorter legs.
 */
export const BOBBLE_EMOTE_LIFT = 0.033;
/**
 * Nameplate heights for the shorter figure. The stack sits 0.14 m higher than the first pass so
 * raised emote hands and hair (peak top about 1.74 m) never cover the GRUMP pill (plate bottom
 * about 2.01 m).
 */
export const BOBBLEHEAD_NAMEPLATE_Y = 2.18;
export const BOBBLEHEAD_REDACTED_Y = 2.13;
export const BOBBLEHEAD_BUBBLE_Y = 2.70;
export const BOBBLEHEAD_CALLOUT_Y = 2.75;
/** Height of the painted eyes / treated as head centre above the Head bone pivot. */
export const BOBBLEHEAD_HEAD_CENTER_Y = 0.315;
export const BOBBLEHEAD_HEAD_FRONT_Z = -0.3;

const PALETTE = {
  suit: "#1c7a54",
  shirt: "#f2ecdf",
  tie: "#b3232a",
  pants: "#e9dfc7",
  shoe: "#5b3622",
  sole: "#37200f",
  skin: "#e7a97c",
  hair: "#f2c149",
  hairShade: "#dca636",
  button: "#d2ac4d",
} as const;

/* ------------------------------------------------------------------ */
/* Math helpers                                                        */
/* ------------------------------------------------------------------ */

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};
const gauss = (x: number, w: number): number => Math.exp(-(x / w) * (x / w));
const wrapPi = (a: number): number => {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
};
const sp = (w: number, m: number): number => {
  const s = Math.sin(w);
  return Math.sign(s) * Math.pow(Math.abs(s), m);
};
const cp = (w: number, m: number): number => {
  const c = Math.cos(w);
  return Math.sign(c) * Math.pow(Math.abs(c), m);
};

/* ------------------------------------------------------------------ */
/* Parametric surface grid with finite-difference smooth normals       */
/* ------------------------------------------------------------------ */

type EvalFn = (u: number, v: number, out: THREE.Vector3) => void;

function parametricGrid(
  nu: number,
  nv: number,
  evalFn: EvalFn,
  opts: { closedU?: boolean; flip?: boolean; uvFn?: (u: number, v: number) => [number, number] } = {},
): THREE.BufferGeometry {
  const closedU = opts.closedU ?? true;
  const cols = nu + 1;
  const rows = nv + 1;
  const pos = new Float32Array(cols * rows * 3);
  const nor = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const wrapU = (u: number): number => (closedU ? ((u % 1) + 1) % 1 : clamp01(u));
  const p = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const d = new THREE.Vector3();
  const t1 = new THREE.Vector3();
  const t2 = new THREE.Vector3();
  const n = new THREE.Vector3();
  const eu = 0.0015;
  const ev = 0.0015;
  for (let j = 0; j < rows; j++) {
    const v = j / nv;
    for (let i = 0; i < cols; i++) {
      const u = i / nu;
      evalFn(wrapU(u), v, p);
      const k = (j * cols + i) * 3;
      pos[k] = p.x;
      pos[k + 1] = p.y;
      pos[k + 2] = p.z;
      // d/du (periodic when closed)
      evalFn(wrapU(u + eu), v, a);
      evalFn(wrapU(u - eu), v, b);
      t1.subVectors(a, b);
      const vHi = Math.min(1, v + ev);
      const vLo = Math.max(0, v - ev);
      evalFn(wrapU(u), vHi, c);
      evalFn(wrapU(u), vLo, d);
      t2.subVectors(c, d);
      n.crossVectors(t2, t1);
      if (n.lengthSq() < 1e-14) {
        // Degenerate end ring: point the normal roughly along the surface direction.
        n.set(0, v > 0.5 ? 1 : -1, 0);
      } else {
        n.normalize();
      }
      if (opts.flip) n.negate();
      nor[k] = n.x;
      nor[k + 1] = n.y;
      nor[k + 2] = n.z;
      const uv = opts.uvFn ? opts.uvFn(u, v) : [u, v];
      const q = (j * cols + i) * 2;
      uvs[q] = uv[0];
      uvs[q + 1] = uv[1];
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a0 = j * cols + i;
      const a1 = a0 + 1;
      const b0 = a0 + cols;
      const b1 = b0 + 1;
      idx.push(a0, b0, a1, a1, b0, b1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  return geo;
}

/* ------------------------------------------------------------------ */
/* Head: one smooth mesh + painted face texture                        */
/* ------------------------------------------------------------------ */

const HEAD = {
  cx: 0,
  cy: 1.235,
  cz: 0,
  rx: 0.3,
  ry: 0.275,
  rz: 0.285,
  e1: 0.84,
  e2: 0.88,
};

function headPoint(lon: number, lat: number, out: THREE.Vector3): void {
  const cl = cp(lat, HEAD.e1);
  const sl = sp(lat, HEAD.e1);
  const cn = cp(lon, HEAD.e2);
  const sn = sp(lon, HEAD.e2);
  let x = HEAD.rx * cl * sn;
  const y = HEAD.ry * sl;
  let z = -HEAD.rz * cl * cn;
  // Fuller lower cheeks and a soft chin.
  const low = gauss(lat + 0.42, 0.5);
  x *= 1 + 0.06 * low;
  z -= 0.015 * gauss(lat + 0.78, 0.3) * Math.max(0, cn);
  // Ears: smooth bumps grown from the same surface, so the head stays one mesh.
  const ear = gauss(Math.abs(Math.abs(lon) - Math.PI / 2), 0.2) * gauss(lat + 0.1, 0.27);
  x += Math.sign(x) * 0.055 * ear;
  z += 0.014 * ear;
  out.set(HEAD.cx + x, HEAD.cy + y, HEAD.cz + z);
}

function makeHeadGeometry(): THREE.BufferGeometry {
  const latMax = Math.PI / 2 - 0.018;
  return parametricGrid(
    96,
    64,
    (u, v, out) => {
      const lon = (u - 0.5) * Math.PI * 2;
      const lat = lerp(-latMax, latMax, v);
      headPoint(lon, lat, out);
    },
    { closedU: true },
  );
}

/** Painted toy face on the head texture. Uniform angular scale: 2048 px = 2*PI rad. */
function paintFaceTexture(): THREE.CanvasTexture {
  const W = 2048;
  const H = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const X = (lon: number): number => (0.5 + lon / (Math.PI * 2)) * W;
    const Y = (lat: number): number => (0.5 - lat / Math.PI) * H;
    const PX = W / (Math.PI * 2);

    // Skin base with soft painted cheek blush.
    ctx.fillStyle = PALETTE.skin;
    ctx.fillRect(0, 0, W, H);
    for (const side of [-1, 1]) {
      const bx = X(side * 0.64);
      const by = Y(-0.24);
      const blush = ctx.createRadialGradient(bx, by, 4, bx, by, PX * 0.16);
      blush.addColorStop(0, "rgba(226, 116, 92, 0.42)");
      blush.addColorStop(0.6, "rgba(226, 116, 92, 0.2)");
      blush.addColorStop(1, "rgba(226, 116, 92, 0)");
      ctx.fillStyle = blush;
      ctx.beginPath();
      ctx.ellipse(bx, by, PX * 0.17, PX * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Large simple eyes: white oval, ink outline, big dark pupil, small highlight.
    for (const side of [-1, 1]) {
      const ex = X(side * 0.345);
      const ey = Y(0.1);
      const rx = PX * 0.205;
      const ry = PX * 0.15;
      ctx.beginPath();
      ctx.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#f8f3e7";
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = "#33231c";
      ctx.stroke();
      // Pupil sits slightly inward and low, looking ahead with a friendly intensity.
      const px = X(side * 0.305);
      const py = Y(0.066);
      ctx.beginPath();
      ctx.arc(px, py, PX * 0.082, 0, Math.PI * 2);
      ctx.fillStyle = "#2a1c17";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px - PX * 0.026, py - PX * 0.03, PX * 0.024, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
      ctx.fill();
    }

    // Thick eyebrows: bold golden-brown arcs, inner ends a little lower.
    ctx.strokeStyle = "#8f5f1e";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = PX * 0.118;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(X(side * 0.665), Y(0.36));
      ctx.quadraticCurveTo(X(side * 0.41), Y(0.505), X(side * 0.095), Y(0.385));
      ctx.stroke();
    }

    // Very simple nose: one rounded peach-wedge oval between the eyes and the mouth.
    const nx = X(0);
    const ny = Y(-0.125);
    ctx.beginPath();
    ctx.ellipse(nx, ny, PX * 0.082, PX * 0.1, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#d18c5d";
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(128, 74, 43, 0.45)";
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(nx - PX * 0.022, ny - PX * 0.035, PX * 0.026, PX * 0.018, -0.3, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 233, 205, 0.5)";
    ctx.fill();

    // Clear mouth shape: a wide open smile with a white upper band and a soft tongue.
    const mx = X(0);
    const my = Y(-0.4);
    const halfW = PX * 0.34;
    const cornerY = my - PX * 0.06;
    const mouth = new Path2D();
    mouth.moveTo(mx - halfW, cornerY);
    mouth.quadraticCurveTo(mx, cornerY + PX * 0.11, mx + halfW, cornerY);
    mouth.quadraticCurveTo(mx + halfW * 0.86, cornerY + PX * 0.44, mx, cornerY + PX * 0.44);
    mouth.quadraticCurveTo(mx - halfW * 0.86, cornerY + PX * 0.44, mx - halfW, cornerY);
    mouth.closePath();
    ctx.fillStyle = "#5c221f";
    ctx.fill(mouth);
    ctx.save();
    ctx.clip(mouth);
    ctx.fillStyle = "#fff8ec";
    ctx.fillRect(mx - halfW, cornerY - 20, halfW * 2, PX * 0.16);
    ctx.beginPath();
    ctx.ellipse(mx, cornerY + PX * 0.42, PX * 0.17, PX * 0.095, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#c85c4e";
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 9;
    ctx.strokeStyle = "#3f1b18";
    ctx.stroke(mouth);
    // Small smile dimples at the corners.
    ctx.lineWidth = 7;
    ctx.strokeStyle = "rgba(110, 62, 38, 0.55)";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(mx + side * (halfW + PX * 0.035), cornerY - PX * 0.01, PX * 0.045, side > 0 ? -1.1 : Math.PI - 1.1, side > 0 ? 1.1 : Math.PI + 1.1);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/* Hair: one sculpted cap with a swept quiff roll                      */
/* ------------------------------------------------------------------ */

function hairlineLat(lon: number): number {
  const c = Math.cos(lon);
  const s = Math.sin(lon);
  // High on the forehead, lower over the ears, lowest at the nape; a slight side part.
  return 0.14 + 0.5 * c - 0.08 * c * c + 0.03 * s;
}

function hairPoint(lon: number, lat: number, out: THREE.Vector3): void {
  const e1 = 0.84;
  const e2 = 0.88;
  const cl = cp(lat, e1);
  const sl = sp(lat, e1);
  const cn = cp(lon, e2);
  const sn = sp(lon, e2);
  const rx = 0.326;
  const ry = 0.3;
  const rz = 0.312;
  let x = rx * cl * sn;
  let y = ry * sl;
  let z = -rz * cl * cn;

  // Big swept quiff: one broad diagonal roll running from the right forehead over the top
  // toward the left crown, plus a front lift roll that pushes up and forward over the brow,
  // so the silhouette reads far away.
  const alongT = clamp01((lat - 0.34) / (1.22 - 0.34));
  const ridge = 0.86 - 1.22 * smooth((lat - 0.42) / 0.8);
  const across = gauss(wrapPi(lon - ridge), 0.62);
  const along = Math.pow(Math.sin(alongT * Math.PI), 0.62);
  const d = across * along;
  const lift = gauss(wrapPi(lon - 0.02), 0.82) * gauss(lat - 0.9, 0.35);
  const nrm = new THREE.Vector3(x / (rx * rx), y / (ry * ry), z / (rz * rz)).normalize();
  const push = 0.087 * d + 0.082 * lift;
  x += nrm.x * push * 0.9;
  y += nrm.y * push + 0.33 * push;
  z += nrm.z * push - 0.58 * push;
  // A small wave curl at the right temple end of the roll.
  const curl = gauss(wrapPi(lon - 1.0), 0.26) * gauss(lat - 0.52, 0.24);
  x += 0.052 * curl;
  y += 0.036 * curl;
  z -= 0.048 * curl;
  out.set(HEAD.cx + x, HEAD.cy + y, HEAD.cz + z);
}

function makeHairGeometry(): THREE.BufferGeometry {
  const latTop = Math.PI / 2 - 0.03;
  return parametricGrid(96, 44, (u, v, out) => {
    const lon = (u - 0.5) * Math.PI * 2;
    const lat0 = hairlineLat(lon);
    const lat = lerp(lat0, latTop, v);
    hairPoint(lon, lat, out);
  });
}

/* ------------------------------------------------------------------ */
/* Body: one vertex-coloured matte mesh                                */
/* ------------------------------------------------------------------ */

const TORSO = {
  cy: 0.665,
  cz: 0.012,
  rx: 0.295,
  ry: 0.255,
  rz: 0.205,
  e1: 0.82,
  e2: 0.86,
};

function torsoSurfaceZ(x: number, y: number): number {
  const ax = Math.pow(Math.abs(x) / TORSO.rx, 2 / TORSO.e2);
  const ay = Math.pow(Math.abs(y - TORSO.cy) / TORSO.ry, 2 / TORSO.e1);
  const rem = Math.max(0, 1 - ax - ay);
  return TORSO.cz - TORSO.rz * Math.pow(rem, TORSO.e2 / 2);
}

function tieWidth(y: number): number {
  const top = 0.046;
  const mid = 0.064;
  const bottom = 0.082;
  if (y > 0.8) return lerp(0.036, top, clamp01((0.85 - y) / 0.05));
  if (y > 0.64) return lerp(top, mid, (0.8 - y) / 0.16);
  if (y > 0.44) return lerp(mid, bottom, (0.64 - y) / 0.2);
  if (y > 0.32) return bottom;
  return Math.max(0.006, bottom * clamp01((y - 0.262) / 0.058));
}

function tieZ(y: number): number {
  const body = torsoSurfaceZ(0, Math.max(0.44, Math.min(0.9, y))) - 0.062;
  return Math.min(body, -0.2);
}

function makeTieGeometry(): THREE.BufferGeometry {
  const yTop = 0.85;
  const yTip = 0.262;
  return parametricGrid(
    28,
    56,
    (u, v, out) => {
      // Non-linear spacing gives the pointed tip more rows.
      const yy = v < 0.82 ? lerp(yTop, 0.335, v / 0.82) : lerp(0.335, yTip, (v - 0.82) / 0.18);
      const a = u * Math.PI * 2;
      const sw = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.72);
      const cw = Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.72);
      const w = tieWidth(yy);
      const th = 0.021 * clamp01(0.25 + w / 0.1);
      out.set(w * sw, yy, tieZ(yy) + th * cw);
    },
    { closedU: true },
  );
}

/* ------------------------------------------------------------------ */
/* Geometry assembly helpers                                           */
/* ------------------------------------------------------------------ */

type WeightFn = (x: number, y: number, z: number) => Array<[string, number]>;

function makeEllipsoidGeo(
  rx: number,
  ry: number,
  rz: number,
  e1 = 1,
  e2 = 1,
  lonSegs = 26,
  latSegs = 16,
  deform?: (p: THREE.Vector3, lon: number, lat: number) => void,
): THREE.BufferGeometry {
  const latMax = Math.PI / 2 - 0.035;
  return parametricGrid(lonSegs, latSegs, (u, v, out) => {
    const lon = (u - 0.5) * Math.PI * 2;
    const lat = lerp(-latMax, latMax, v);
    const cl = cp(lat, e1);
    const x = rx * cl * sp(lon, e2);
    const y = ry * sp(lat, e1);
    const z = -rz * cl * cp(lon, e2);
    out.set(x, y, z);
    if (deform) deform(out, lon, lat);
  }, { closedU: true });
}

/** Ellipsoid stretched along the segment a -> b (chunky limb segment). */
function makeSegmentGeo(
  a: THREE.Vector3,
  b: THREE.Vector3,
  rPerp: number,
  halfAlong: number,
  lonSegs = 22,
  latSegs = 14,
): THREE.BufferGeometry {
  const geo = makeEllipsoidGeo(rPerp, halfAlong, rPerp, 1, 1, lonSegs, latSegs);
  const dir = new THREE.Vector3().subVectors(b, a).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  geo.applyQuaternion(q);
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  geo.translate(mid.x, mid.y, mid.z);
  return geo;
}

function rotateGeoZ(geo: THREE.BufferGeometry, angle: number): THREE.BufferGeometry {
  geo.applyMatrix4(new THREE.Matrix4().makeRotationZ(angle));
  return geo;
}

interface BodyPart {
  geo: THREE.BufferGeometry;
  color: string;
  weight: WeightFn;
}

function attachColorAndSkin(
  source: THREE.BufferGeometry,
  color: string,
  weight: WeightFn,
  boneIndex: Map<string, number>,
): THREE.BufferGeometry {
  const geo = source.index ? source.toNonIndexed() : source;
  const count = geo.attributes.position.count;
  geo.deleteAttribute("tangent");
  geo.deleteAttribute("color");
  geo.deleteAttribute("skinIndex");
  geo.deleteAttribute("skinWeight");
  if (!geo.attributes.uv) geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  const c = new THREE.Color(color);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const skinIndex = new Uint16Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  const pos = geo.attributes.position;
  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const weights = weight(x, y, z)
      .map(([name, w]) => [boneIndex.get(name) ?? 0, w] as [number, number])
      .filter(([, w]) => w > 0.0001)
      .sort((p, q) => q[1] - p[1])
      .slice(0, 4);
    const total = weights.reduce((sum, [, w]) => sum + w, 0) || 1;
    for (let k = 0; k < 4; k++) {
      const entry = weights[k];
      skinIndex[i * 4 + k] = entry ? entry[0] : 0;
      skinWeight[i * 4 + k] = entry ? entry[1] / total : 0;
    }
  }
  geo.setAttribute("skinIndex", new THREE.BufferAttribute(skinIndex, 4));
  geo.setAttribute("skinWeight", new THREE.BufferAttribute(skinWeight, 4));
  return geo;
}

/* ------------------------------------------------------------------ */
/* Install                                                             */
/* ------------------------------------------------------------------ */

const REMOVE_NODES = ["Body", "HeadMesh", "HairMesh", "Confetti"];
const HIDE_NODES = ["TeamAccent_Red", "TeamAccent_Blue", "Blaster", "Blaster_Magazine", "Blaster_Stripe_Red", "Blaster_Stripe_Blue"];

export function installBobbleheadGrump(scene: THREE.Object3D, animations: THREE.AnimationClip[]): BobbleheadInstall {
  // 1. Collect bones and remember the original rest translations (for clip re-basing).
  const boneList: THREE.Bone[] = [];
  const boneIndex = new Map<string, number>();
  const boneByName = new Map<string, THREE.Bone>();
  scene.traverse((obj) => {
    if (!(obj as THREE.Bone).isBone) return;
    const bone = obj as THREE.Bone;
    boneIndex.set(bone.name, boneList.length);
    boneByName.set(bone.name, bone);
    boneList.push(bone);
  });
  const origRest = new Map<string, THREE.Vector3>();
  for (const [name, bone] of boneByName) origRest.set(name, bone.position.clone());

  // 2. Remove the delivered skinned meshes; hide the old built-in blaster and team accents.
  for (const name of REMOVE_NODES) {
    const node = scene.getObjectByName(name);
    if (node?.parent) node.parent.remove(node);
  }
  for (const name of HIDE_NODES) {
    const node = scene.getObjectByName(name);
    node?.traverse((obj) => {
      obj.visible = false;
    });
  }

  // 3. Re-base the rest pose to bobblehead proportions.
  for (const [name, rest] of Object.entries(BOBBLE_REST)) {
    const bone = boneByName.get(name);
    if (bone) bone.position.set(rest[0], rest[1], rest[2]);
  }
  scene.updateMatrixWorld(true);
  const restWorld = new Map<string, THREE.Vector3>();
  for (const [name, bone] of boneByName) restWorld.set(name, bone.getWorldPosition(new THREE.Vector3()));
  const rw = (name: string): THREE.Vector3 => restWorld.get(name) ?? new THREE.Vector3();

  // 4. Build the new meshes, all bound to one skeleton built from the re-based rest pose.
  const skeleton = new THREE.Skeleton(boneList);
  const parent = scene.getObjectByName("OperativeRig") ?? scene;

  const addMesh = (geometry: THREE.BufferGeometry, material: THREE.Material, name: string): THREE.SkinnedMesh => {
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.bind(skeleton, new THREE.Matrix4());
    parent.add(mesh);
    return mesh;
  };

  // ---- Head (single smooth mesh, painted texture) ----
  const headGeo = makeHeadGeometry();
  {
    const count = headGeo.attributes.position.count;
    const uv = headGeo.attributes.uv as THREE.BufferAttribute;
    // Spherical UVs: u = 0.5 + lon/(2*PI), v = 0.5 + lat/PI.
    const latMax = Math.PI / 2 - 0.018;
    for (let i = 0; i < count; i++) {
      // Grid u runs lon -PI..PI (front centre u = 0.5), grid v runs lat -latMax..latMax.
      const u = uv.getX(i);
      const lat = lerp(-latMax, latMax, Math.max(0, Math.min(1, uv.getY(i))));
      uv.setXY(i, u, 0.5 + lat / Math.PI);
    }
    uv.needsUpdate = true;
  }
  const headMat = new THREE.MeshStandardMaterial({
    name: "BobbleSkin",
    map: paintFaceTexture(),
    roughness: 0.66,
    metalness: 0,
  });
  const headWrapped = attachColorAndSkin(headGeo, "#ffffff", () => [["Head", 1]], boneIndex);
  // attachColorAndSkin adds a vertex colour; keep the white colour so the texture shows as painted.
  addMesh(headWrapped, headMat, "BobbleHead");

  // ---- Hair (one sculpted mesh) ----
  const hairGeo = makeHairGeometry();
  const hairMat = new THREE.MeshStandardMaterial({
    name: "BobbleHair",
    color: PALETTE.hair,
    roughness: 0.72,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const hairWrapped = attachColorAndSkin(hairGeo, PALETTE.hair, () => [["Head", 1]], boneIndex);
  addMesh(hairWrapped, hairMat, "BobbleHair");

  // ---- Body (one vertex-coloured matte mesh) ----
  const bodyWeight: WeightFn = (_x, y) => {
    if (y < 0.46) return [["Hips", 1]];
    if (y < 0.58) {
      const t = (y - 0.46) / 0.12;
      return [
        ["Hips", 1 - t],
        ["Spine", t],
      ];
    }
    if (y < 0.68) return [["Spine", 1]];
    if (y < 0.8) {
      const t = (y - 0.68) / 0.12;
      return [
        ["Spine", 1 - t],
        ["Chest", t],
      ];
    }
    return [["Chest", 1]];
  };
  const tieWeight: WeightFn = (_x, y) => {
    if (y <= 0.55) return [["Spine", 1]];
    if (y <= 0.72) {
      const t = (y - 0.55) / 0.17;
      return [
        ["Spine", 1 - t],
        ["Chest", t],
      ];
    }
    return [["Chest", 1]];
  };
  const single = (bone: string): WeightFn => () => [[bone, 1]];
  const parts: BodyPart[] = [];

  // Torso: chunky barrel with a fuller belly.
  const torsoGeo = makeEllipsoidGeo(0.295, 0.255, 0.205, 0.82, 0.86, 40, 26, (p, _lon, lat) => {
    const low = gauss(lat + 0.35, 0.62);
    p.x *= 1 + 0.055 * low;
    p.z *= 1 + 0.035 * low;
  });
  torsoGeo.translate(0, TORSO.cy, TORSO.cz);
  parts.push({ geo: torsoGeo, color: PALETTE.suit, weight: bodyWeight });

  // Shirt bib (wide enough to read as a white shirt around the long tie).
  const bibZ = torsoSurfaceZ(0, 0.8) + 0.034;
  const bibGeo = makeEllipsoidGeo(0.152, 0.152, 0.075, 0.9, 0.9, 28, 16);
  bibGeo.translate(0, 0.8, bibZ);
  parts.push({ geo: bibGeo, color: PALETTE.shirt, weight: tieWeight });

  // Short neck peg between the collar and the head.
  const neckGeo = makeEllipsoidGeo(0.086, 0.068, 0.086, 1, 1, 20, 12);
  neckGeo.translate(0, 0.945, 0.008);
  parts.push({
    geo: neckGeo,
    color: PALETTE.skin,
    weight: (_x, y) => {
      const t = clamp01((y - 0.9) / 0.1);
      return [
        ["Neck", 1 - t * 0.45],
        ["Head", t * 0.45],
      ];
    },
  });

  // Collar wings.
  for (const side of [-1, 1]) {
    const collarGeo = makeEllipsoidGeo(0.062, 0.04, 0.032, 0.9, 0.9, 18, 10);
    rotateGeoZ(collarGeo, side * 0.52);
    collarGeo.translate(side * 0.072, 0.886, -0.158);
    parts.push({ geo: collarGeo, color: PALETTE.shirt, weight: tieWeight });
  }

  // Tie knot + long tie blade.
  const knotGeo = makeEllipsoidGeo(0.056, 0.046, 0.044, 0.9, 0.9, 20, 12);
  knotGeo.translate(0, 0.868, -0.205);
  parts.push({ geo: knotGeo, color: PALETTE.tie, weight: tieWeight });
  parts.push({ geo: makeTieGeometry(), color: PALETTE.tie, weight: tieWeight });

  // Two small gold buttons on the jacket front, beside the tie.
  for (const by of [0.72, 0.63]) {
    const buttonGeo = makeEllipsoidGeo(0.023, 0.023, 0.016, 1, 1, 14, 8);
    const bx = 0.105;
    buttonGeo.translate(bx, by, torsoSurfaceZ(bx, by) - 0.016);
    parts.push({ geo: buttonGeo, color: PALETTE.button, weight: bodyWeight });
  }

  // Arms: chunky sleeves, red armband on the left sleeve, white cuffs, big hands with thumbs.
  for (const side of ["Left", "Right"] as const) {
    const sign = side === "Left" ? -1 : 1;
    const shoulder = rw(`${side}UpperArm`);
    const elbow = rw(`${side}LowerArm`);
    const hand = rw(`${side}Hand`);
    const upperDir = new THREE.Vector3().subVectors(elbow, shoulder);
    const armLen = upperDir.length();
    upperDir.normalize();
    // Shoulder ball.
    const shoulderGeo = makeEllipsoidGeo(0.092, 0.092, 0.09, 0.95, 0.95, 22, 14);
    shoulderGeo.translate(shoulder.x, shoulder.y, shoulder.z);
    parts.push({ geo: shoulderGeo, color: PALETTE.suit, weight: single(`${side}UpperArm`) });
    // Upper sleeve.
    parts.push({
      geo: makeSegmentGeo(shoulder, elbow, 0.08, armLen / 2 + 0.05, 22, 14),
      color: PALETTE.suit,
      weight: single(`${side}UpperArm`),
    });
    // Red armband on the left upper arm (team colour, like the default model).
    if (side === "Left") {
      const bandCenter = shoulder.clone().addScaledVector(upperDir, armLen * 0.56);
      const band = makeEllipsoidGeo(0.092, 0.046, 0.092, 1, 1, 22, 10);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), upperDir);
      band.applyQuaternion(q);
      band.translate(bandCenter.x, bandCenter.y, bandCenter.z);
      parts.push({ geo: band, color: PALETTE.tie, weight: single(`${side}UpperArm`) });
    }
    // Forearm sleeve.
    const foreDir = new THREE.Vector3().subVectors(hand, elbow);
    const foreLen = foreDir.length();
    foreDir.normalize();
    parts.push({
      geo: makeSegmentGeo(elbow, hand, 0.072, foreLen / 2 + 0.04, 22, 14),
      color: PALETTE.suit,
      weight: single(`${side}LowerArm`),
    });
    // White cuff near the wrist.
    const cuffCenter = elbow.clone().addScaledVector(foreDir, foreLen * 0.88);
    const cuff = makeEllipsoidGeo(0.079, 0.03, 0.079, 1, 1, 20, 10);
    const cq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), foreDir);
    cuff.applyQuaternion(cq);
    cuff.translate(cuffCenter.x, cuffCenter.y, cuffCenter.z);
    parts.push({ geo: cuff, color: PALETTE.shirt, weight: single(`${side}LowerArm`) });

    // Big hand (oversized mitt) plus a thumb bump, both on the Hand bone.
    const handCenter = hand.clone().addScaledVector(foreDir, 0.062);
    const handGeo = makeEllipsoidGeo(0.1, 0.115, 0.104, 0.92, 0.92, 26, 16);
    const hq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), foreDir);
    handGeo.applyQuaternion(hq);
    handGeo.translate(handCenter.x, handCenter.y, handCenter.z);
    parts.push({ geo: handGeo, color: PALETTE.skin, weight: single(`${side}Hand`) });
    const thumbGeo = makeEllipsoidGeo(0.045, 0.066, 0.048, 1, 1, 18, 12);
    const tq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.25, 0, sign * -0.55));
    thumbGeo.applyQuaternion(tq);
    thumbGeo.translate(handCenter.x - sign * 0.078, handCenter.y - 0.012, handCenter.z - 0.062);
    parts.push({ geo: thumbGeo, color: PALETTE.skin, weight: single(`${side}Hand`) });
  }

  // Lower body: chunky pants block, short legs, big shoes.
  const hipGeo = makeEllipsoidGeo(0.238, 0.108, 0.172, 0.85, 0.88, 34, 18);
  hipGeo.translate(0, 0.432, 0.008);
  parts.push({ geo: hipGeo, color: PALETTE.pants, weight: single("Hips") });

  for (const side of ["Left", "Right"] as const) {
    const hip = rw(`${side}UpperLeg`);
    const knee = rw(`${side}LowerLeg`);
    const ankle = rw(`${side}Foot`);
    // Thigh.
    parts.push({
      geo: makeSegmentGeo(hip, knee, 0.098, hip.distanceTo(knee) / 2 + 0.045, 22, 14),
      color: PALETTE.pants,
      weight: single(`${side}UpperLeg`),
    });
    // Shin.
    parts.push({
      geo: makeSegmentGeo(knee, ankle, 0.09, knee.distanceTo(ankle) / 2 + 0.035, 22, 14),
      color: PALETTE.pants,
      weight: single(`${side}LowerLeg`),
    });
    // Big chunky shoe, toe pointing forward (-Z), on the Foot bone.
    const footX = ankle.x;
    const footZ = ankle.z;
    const shoeGeo = makeEllipsoidGeo(0.114, 0.084, 0.2, 0.86, 0.92, 32, 18, (p) => {
      // Rounder, slightly lower toe box at the front, fuller heel at the back.
      if (p.z < 0) {
        const t = clamp01(-p.z / 0.2);
        p.y *= 1 - 0.14 * t;
        p.x *= 1 + 0.05 * t;
      } else {
        p.y *= 1.04;
      }
    });
    shoeGeo.translate(footX, 0.088, footZ - 0.065);
    parts.push({ geo: shoeGeo, color: PALETTE.shoe, weight: single(`${side}Foot`) });
    // Thick sole slab.
    const soleGeo = makeEllipsoidGeo(0.121, 0.024, 0.21, 0.62, 0.82, 32, 12);
    soleGeo.translate(footX, 0.021, footZ - 0.065);
    parts.push({ geo: soleGeo, color: PALETTE.sole, weight: single(`${side}Foot`) });
  }

  // Merge the body parts into one matte mesh.
  const skinnedParts = parts.map((part) => attachColorAndSkin(part.geo, part.color, part.weight, boneIndex));
  const bodyGeo = mergeGeometries(skinnedParts, false);
  if (!bodyGeo) throw new Error("Bobblehead body geometry could not be merged.");
  const bodyMat = new THREE.MeshStandardMaterial({
    name: "BobbleSuit",
    vertexColors: true,
    color: 0xffffff,
    roughness: 0.76,
    metalness: 0,
  });
  addMesh(bodyGeo, bodyMat, "BobbleBody");

  // 5. Re-base the clips: translation tracks keep their animated offset from rest, applied to
  //    the new rest pose. Hips vertical motion is scaled with the shorter legs.
  const mappedNames = new Set(Object.keys(BOBBLE_REST));
  const rebase = (clip: THREE.AnimationClip, clipLift: number): THREE.AnimationClip => {
    const tracks = clip.tracks.map((track) => {
      const dot = track.name.lastIndexOf(".");
      if (dot < 0) return track.clone();
      const boneName = track.name.slice(0, dot);
      const prop = track.name.slice(dot + 1);
      if (prop !== "position" || !mappedNames.has(boneName)) return track.clone();
      const rest = BOBBLE_REST[boneName];
      const old = origRest.get(boneName);
      if (!rest || !old) return track.clone();
      const src = track.values;
      const dst = new Float32Array(src.length);
      const sy = boneName === "Hips" ? HIPS_MOTION_SCALE : 1;
      const lift = boneName === "Hips" ? clipLift : 0;
      for (let i = 0; i + 2 < src.length; i += 3) {
        dst[i] = rest[0] + (src[i] - old.x);
        dst[i + 1] = rest[1] + lift + (src[i + 1] - old.y) * sy;
        dst[i + 2] = rest[2] + (src[i + 2] - old.z);
      }
      return new THREE.VectorKeyframeTrack(track.name, Array.from(track.times), Array.from(dst));
    });
    return new THREE.AnimationClip(clip.name, clip.duration, tracks);
  };
  const clips = animations.map((clip) => rebase(clip, BOBBLE_CLIP_LIFT[clip.name] ?? 0));

  // 6. Measure rest pose proportions.
  headWrapped.computeBoundingBox();
  hairWrapped.computeBoundingBox();
  bodyGeo.computeBoundingBox();
  const headBox = headWrapped.boundingBox as THREE.Box3;
  const hairBox = hairWrapped.boundingBox as THREE.Box3;
  const bodyBox = bodyGeo.boundingBox as THREE.Box3;
  const footY = Math.min(bodyBox.min.y, headBox.min.y, hairBox.min.y);
  const topY = Math.max(bodyBox.max.y, headBox.max.y, hairBox.max.y);
  const totalHeight = topY - footY;
  const headHeight = topY - headBox.min.y;
  const metrics = {
    totalHeight,
    headHeight,
    headFraction: headHeight / totalHeight,
    headOnlyFraction: (headBox.max.y - headBox.min.y) / totalHeight,
    width: Math.max(bodyBox.max.x, headBox.max.x, hairBox.max.x) - Math.min(bodyBox.min.x, headBox.min.x, hairBox.min.x),
    footY,
  };

  return {
    animations: clips,
    rebaseClip: (clip: THREE.AnimationClip) => rebase(clip, BOBBLE_EMOTE_LIFT),
    metrics,
    geometries: [headWrapped, hairWrapped, bodyGeo],
    materials: [headMat, hairMat, bodyMat],
    textures: headMat.map ? [headMat.map] : [],
  };
}
