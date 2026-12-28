import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Politician, Team } from "../../data/roster";
import { clamp, lerp } from "../math";
import { READING_TAUNT_LINE } from "../meme";
import type { SimulationState } from "../types";
import { WEAPONS, type WeaponId } from "../weapons";

/**
 * M0 campaign operative: a stylized low-poly figure built entirely from primitives
 * with canvas textures only for the nameplate. No external models or textures.
 * Render-side only; all state is read from SimulationState.
 *
 * Proportions: about 1.85 m tall (hair top), head about 0.31 m -> ~6 heads tall.
 * Facing is -Z in the arena; character right is +X. Root origin sits at the feet.
 */

export type HairStyle = "sweep" | "crop" | "white" | "neat";

export interface OperativeIdentity {
  skin: number;
  hair: number;
  hairStyle: HairStyle;
  tie: number;
  tieLength: "long" | "short";
  shades: boolean;
}

const IDENTITIES: Record<string, OperativeIdentity> = {
  "ronald-grump": {
    skin: 0xecb489,
    hair: 0xe8c258,
    hairStyle: "sweep",
    tie: 0xb3232a,
    tieLength: "long",
    shades: false,
  },
  "george-shrub": {
    skin: 0xe1b093,
    hair: 0xbdb9b1,
    hairStyle: "crop",
    tie: 0xb3232a,
    tieLength: "short",
    shades: false,
  },
  "joel-byden": {
    skin: 0xe8bea1,
    hair: 0xf2efe7,
    hairStyle: "white",
    tie: 0x1d4e9e,
    tieLength: "short",
    shades: true,
  },
  "barry-obama": {
    skin: 0x8a5a3d,
    hair: 0x1c1826,
    hairStyle: "neat",
    tie: 0x1d4e9e,
    tieLength: "short",
    shades: false,
  },
};

const TEAM_HEX: Record<Team, number> = { red: 0xb3232a, blue: 0x1d4e9e };
const SUIT_HEX = 0x262b3b;
const LAPEL_HEX = 0x333a50;

const WALK_SPEED = 5.1;
// Skeleton (metres).
const HIP_Y = 0.95;
const THIGH = 0.45;
const SHIN = 0.41;
const SHOE_H = 0.095;
const LEG_X = 0.105;
const SHOULDER_X = 0.215;
const SHOULDER_Y = 0.505;
const UPPER_ARM = 0.29;
const FOREARM = 0.27;
const HAND_REACH = 0.075; // wrist to palm centre
const HEAD_PIVOT_Y = 0.585;
const HEAD_CENTER_Y = 0.105;
const TIE_BASE_PITCH = -0.045;
const UP = new THREE.Vector3(0, 1, 0);

// Meme presentation constants (render-side only).
const MIC_FLASH_TIME = 0.7;
const DANCE_BEAT = 0.65;
const BOOK_PITCH = -0.95;
const BOOK_YAW = 0.2;
/** Arm-letter dance: left hand IK target in upper-body space for each beat. */
const DANCE_HAND: readonly (readonly [number, number, number])[] = [
  [-0.44, 0.88, -0.05], // both arms up
  [-0.64, 0.56, -0.08], // arms straight out
  [-0.28, 0.95, -0.06], // left up, blaster low
  [-0.5, 0.28, -0.1], // left low-out, blaster high
];
/** Arm-letter dance: weapon anchor in upper-body space: x, y, z, pitch, yaw, roll. */
const DANCE_WEAPON: readonly (readonly [number, number, number, number, number, number])[] = [
  [0.42, 0.68, -0.03, 0.18, -0.45, 0.25],
  [0.5, 0.47, -0.04, 0.05, -0.8, 0.1],
  [0.4, 0.34, -0.02, 0.45, -0.45, 0.2],
  [0.42, 0.68, -0.03, 0.25, -0.45, 0.3],
];
/** Alter-ego speed lines: x, y, z, length, z-tilt (root space, behind and beside the operative). */
const SPEED_STREAKS: readonly (readonly [number, number, number, number, number])[] = [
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

function identityFor(politician: Politician): OperativeIdentity {
  const found = IDENTITIES[politician.id];
  if (found) return found;
  const tie = TEAM_HEX[politician.team];
  return { skin: 0xe4b696, hair: 0x3a2a24, hairStyle: "crop", tie, tieLength: "short", shades: false };
}

function rb(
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

function ellipsoid(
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

function lathe(pts: Array<[number, number]>, seg: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  const profile = pts.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y));
  const g = new THREE.LatheGeometry(profile, seg);
  g.scale(sx, sy, sz);
  return g;
}

function cylZ(rTop: number, rBottom: number, len: number, seg: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBottom, len, seg);
  g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

function cylY(rTop: number, rBottom: number, len: number, seg: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBottom, len, seg);
  g.translate(x, y, z);
  return g;
}

function cylX(r: number, len: number, seg: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

/** Merge primitive parts into one non-indexed geometry with positions + normals only. */
function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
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

function approach(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

function dampAngle(current: number, target: number, rate: number, dt: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-rate * dt));
}

function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function easeInQuad(t: number): number {
  return t * t;
}

function easeOutCubic(t: number): number {
  const u = 1 - t;
  return 1 - u * u * u;
}

function hex(n: number): string {
  return `#${n.toString(16).padStart(6, "0")}`;
}

function round(n: number, digits = 3): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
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

interface WeaponModel {
  id: WeaponId;
  group: THREE.Group;
  flashPos: THREE.Vector3;
  gripR: THREE.Vector3;
  gripL: THREE.Vector3;
  magPos: THREE.Vector3;
  magRotX: number;
  mag: THREE.Group;
  spareMag: THREE.Group;
}

export interface CharacterDebugStats {
  pose: string;
  height: number;
  topY: number;
  feetMinY: number;
  groundDelta: number;
  heightFraction: number;
  widthFraction: number;
  centerXFraction: number;
  centerYFraction: number;
  bodyYaw: number;
  weaponSlot: number;
  activeWeapon: WeaponId;
  reloadDip: number;
  swapDip: number;
  aimBlend: number;
  sprintBlend: number;
  crouchBlend: number;
  slideBlend: number;
  airBlend: number;
  armReachError: number;
  suitHex: string;
  tieHex: string;
  armbandHex: string;
  hairStyle: HairStyle;
  skinHex: string;
  hairHex: string;
  /** Meme presentation state. */
  taunt: number;
  redacted: boolean;
  alterEgo: boolean;
}

export class OperativeRig {
  readonly root = new THREE.Group();
  readonly nameplate: THREE.Sprite;

  private readonly politician: Politician;
  private readonly identity: OperativeIdentity;
  private readonly teamHex: number;

  // Materials: one shared set per rig so draw calls stay low and roughness reads at dusk.
  private readonly suitMat: THREE.MeshStandardMaterial;
  private readonly lapelMat: THREE.MeshStandardMaterial;
  private readonly shirtMat: THREE.MeshStandardMaterial;
  private readonly teamMat: THREE.MeshStandardMaterial;
  private readonly skinMat: THREE.MeshStandardMaterial;
  private readonly hairMat: THREE.MeshStandardMaterial;
  private readonly shoeMat: THREE.MeshStandardMaterial;
  private readonly inkMat: THREE.MeshStandardMaterial;
  private readonly leatherMat: THREE.MeshStandardMaterial;
  private readonly eyeMat: THREE.MeshStandardMaterial;
  private readonly lensMat: THREE.MeshStandardMaterial;
  private readonly creamMat: THREE.MeshStandardMaterial;
  private readonly darkMat: THREE.MeshStandardMaterial;
  private readonly orangeMat: THREE.MeshStandardMaterial;

  private readonly hips = new THREE.Group();
  private readonly upper = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly tie = new THREE.Group();
  private readonly weaponRig = new THREE.Group();

  private readonly legL = new THREE.Group();
  private readonly legR = new THREE.Group();
  private readonly kneeL = new THREE.Group();
  private readonly kneeR = new THREE.Group();
  private readonly footL = new THREE.Group();
  private readonly footR = new THREE.Group();

  private readonly upperArmL = new THREE.Group();
  private readonly upperArmR = new THREE.Group();
  private readonly foreArmL = new THREE.Group();
  private readonly foreArmR = new THREE.Group();

  private readonly soleMarkers: THREE.Object3D[] = [];
  private readonly weaponModels: [WeaponModel, WeaponModel];
  private readonly flashMesh: THREE.Mesh;
  private readonly nameplateCanvas: HTMLCanvasElement;
  private readonly nameplateTex: THREE.CanvasTexture;

  // Meme FX. Presentational only; all hidden unless a meme item or taunt is active.
  // Sprites that sit outside the body (redacted nameplate, speech bubble) live in this.fx,
  // a child of root that getDebug() detaches so it never inflates the measured bounding box.
  private readonly fx = new THREE.Group();
  private readonly laserEyes = new THREE.Group();
  private readonly tauntTarget = new THREE.Vector3();
  private nameplateRedacted!: THREE.Sprite;
  private redactBars!: THREE.Mesh;
  private redactMat!: THREE.MeshBasicMaterial;
  private redactedTex!: THREE.CanvasTexture;
  private speechTex!: THREE.CanvasTexture;
  private speechBubble!: THREE.Sprite;
  private book!: THREE.Group;
  private bookPageMat!: THREE.MeshStandardMaterial;
  private bookCoverMat!: THREE.MeshStandardMaterial;
  private laserMat!: THREE.MeshBasicMaterial;
  private laserHaloMat!: THREE.MeshBasicMaterial;
  private speedLines!: THREE.Mesh;
  private speedMat!: THREE.MeshBasicMaterial;
  private micProp!: THREE.Group;
  private micBurst!: THREE.Sprite;
  private micBurstTex!: THREE.CanvasTexture;
  private micDarkMat!: THREE.MeshStandardMaterial;
  private micMetalMat!: THREE.MeshStandardMaterial;
  private bodyMats: THREE.Material[] = [];
  private tauntW = 0;
  private tauntKind = 0;
  private lastTaunt = 0;
  private lastRedacted = false;
  private lastAlterEgo = false;

  private readonly shoulderL = new THREE.Vector3(-SHOULDER_X, SHOULDER_Y, -0.03);
  private readonly shoulderR = new THREE.Vector3(SHOULDER_X, SHOULDER_Y, 0.0);
  private readonly poleL = new THREE.Vector3(-0.9, -0.55, 0.42).normalize();
  private readonly poleR = new THREE.Vector3(0.9, -0.55, 0.42).normalize();

  // Scratch vectors for IK and debug only.
  private readonly ikDir = new THREE.Vector3();
  private readonly ikPerp = new THREE.Vector3();
  private readonly ikElbow = new THREE.Vector3();
  private readonly ikWrist = new THREE.Vector3();
  private readonly ikGripDir = new THREE.Vector3();
  private readonly ikBone = new THREE.Vector3();
  private readonly gripRTarget = new THREE.Vector3();
  private readonly gripLTarget = new THREE.Vector3();
  private readonly magTarget = new THREE.Vector3();
  private readonly boxScratch = new THREE.Box3();
  private readonly projVec = new THREE.Vector3();
  private readonly groundVec = new THREE.Vector3();

  // Procedural animation state (render-side only).
  private bodyYaw = 0;
  private yawInit = false;
  private phase = 0;
  private aimW = 0;
  private sprintW = 0;
  private slideW = 0;
  private airW = 0;
  private lastCrouchW = 0;
  private lastShownSlot: 0 | 1 = 0;
  private lastPose = "idle";
  private lastReloadDip = 0;
  private lastSwapDip = 0;
  private lastReachError = 0;
  private lastPlayerY = 0;
  private lastSimTime = -1;

  private wasAir = false;
  private landTimer = 0;

  private flashTimer = 0;
  private flashBase = 1;
  private flashRot = 0;
  private reachError = 0;

  constructor(politician: Politician) {
    this.politician = politician;
    this.identity = identityFor(politician);
    this.teamHex = TEAM_HEX[politician.team];
    const teamTint = this.identity.tie;

    this.suitMat = new THREE.MeshStandardMaterial({
      color: SUIT_HEX,
      roughness: 0.88,
      metalness: 0.0,
      emissive: 0x0d101c,
      emissiveIntensity: 0.35,
    });
    this.lapelMat = new THREE.MeshStandardMaterial({
      color: LAPEL_HEX,
      roughness: 0.58,
      metalness: 0.0,
      emissive: 0x0f1220,
      emissiveIntensity: 0.3,
    });
    this.shirtMat = new THREE.MeshStandardMaterial({
      color: 0xf4edde,
      roughness: 0.78,
      metalness: 0.0,
      side: THREE.DoubleSide,
      emissive: 0x2a2418,
      emissiveIntensity: 0.3,
    });
    this.teamMat = new THREE.MeshStandardMaterial({
      color: teamTint,
      roughness: 0.42,
      metalness: 0.0,
      emissive: teamTint,
      emissiveIntensity: 0.16,
    });
    this.skinMat = new THREE.MeshStandardMaterial({
      color: this.identity.skin,
      roughness: 0.64,
      metalness: 0.0,
      emissive: this.identity.skin,
      emissiveIntensity: 0.05,
    });
    this.hairMat = new THREE.MeshStandardMaterial({
      color: this.identity.hair,
      roughness: 0.56,
      metalness: 0.0,
    });
    this.shoeMat = new THREE.MeshStandardMaterial({
      color: 0x1a1720,
      roughness: 0.22,
      metalness: 0.08,
    });
    this.inkMat = new THREE.MeshStandardMaterial({
      color: 0x1a1624,
      roughness: 0.48,
      metalness: 0.1,
    });
    this.leatherMat = new THREE.MeshStandardMaterial({
      color: 0x3a2a22,
      roughness: 0.7,
      metalness: 0.0,
    });
    this.eyeMat = new THREE.MeshStandardMaterial({
      color: 0xf5f2ea,
      roughness: 0.3,
      metalness: 0.0,
    });
    this.lensMat = new THREE.MeshStandardMaterial({
      color: 0x1d2c44,
      roughness: 0.08,
      metalness: 0.35,
    });
    this.creamMat = new THREE.MeshStandardMaterial({
      color: 0xf3ead7,
      roughness: 0.46,
      metalness: 0.0,
      emissive: 0x2a2418,
      emissiveIntensity: 0.22,
    });
    this.darkMat = new THREE.MeshStandardMaterial({
      color: 0x2b2a34,
      roughness: 0.42,
      metalness: 0.18,
    });
    this.orangeMat = new THREE.MeshStandardMaterial({
      color: 0xff7a2e,
      roughness: 0.46,
      metalness: 0.0,
      emissive: 0xff5a12,
      emissiveIntensity: 0.22,
    });

    this.weaponRig.rotation.order = "YXZ";
    this.upper.add(this.hips, this.head, this.tie, this.weaponRig);
    this.root.add(this.upper);

    this.buildLegs();
    this.buildPelvis();
    this.buildTorso();
    this.buildHead();
    this.buildArms();

    this.flashMesh = this.makeFlash();
    this.weaponRig.add(this.flashMesh);
    this.weaponModels = [this.buildWeapon(0), this.buildWeapon(1)];
    this.weaponRig.add(this.weaponModels[0].group, this.weaponModels[1].group);
    this.weaponModels[1].group.visible = false;
    this.flashMesh.position.copy(this.weaponModels[0].flashPos);
    this.flashMesh.visible = false;

    // Nameplate billboard (kept outside root so the debug bounding box stays on the body).
    this.nameplateCanvas = document.createElement("canvas");
    this.nameplateCanvas.width = 512;
    this.nameplateCanvas.height = 128;
    this.nameplateTex = new THREE.CanvasTexture(this.nameplateCanvas);
    this.nameplateTex.colorSpace = THREE.SRGBColorSpace;
    this.nameplateTex.anisotropy = 4;
    this.drawNameplate();
    this.nameplate = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.nameplateTex,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.nameplate.scale.set(1.34, 0.335, 1);
    this.nameplate.position.set(0, 2.2, 0);
    this.nameplate.renderOrder = 5;

    // Meme layer props (bars, book, laser eyes, speed lines, mic, redacted plate, speech bubble).
    this.root.add(this.fx);
    this.buildMemeFx();

    // Neutral stance until the first update so the inspect stage never sees a T-pose frame.
    this.applyNeutralPose();
  }

  private drawNameplate(): void {
    const ctx = this.nameplateCanvas.getContext("2d");
    if (!ctx) return;
    const teamColor = hex(this.teamHex);
    ctx.clearRect(0, 0, 512, 128);
    roundedRectPath(ctx, 8, 14, 496, 100, 50);
    ctx.fillStyle = "rgba(246, 238, 224, 0.94)";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(36, 20, 35, 0.22)";
    ctx.stroke();
    ctx.fillStyle = teamColor;
    ctx.beginPath();
    ctx.arc(64, 64, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f6eee0";
    ctx.font = '700 42px "Instrument Sans", Arial, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(this.politician.party, 64, 67);
    ctx.fillStyle = "#241423";
    ctx.font = 'italic 700 52px "Playfair Display", Georgia, serif';
    ctx.textAlign = "left";
    ctx.fillText(this.politician.lastName.toUpperCase(), 116, 69);
  }

  /** Builds every meme prop once. Everything starts hidden; updateMemeFx toggles it. */
  private buildMemeFx(): void {
    this.bodyMats = [
      this.suitMat,
      this.lapelMat,
      this.shirtMat,
      this.teamMat,
      this.skinMat,
      this.hairMat,
      this.shoeMat,
      this.inkMat,
      this.leatherMat,
      this.eyeMat,
      this.lensMat,
      this.creamMat,
      this.darkMat,
      this.orangeMat,
    ];

    // --- Redacted Files: black bars over the eyes (ride on the head group). ---
    this.redactMat = new THREE.MeshBasicMaterial({ color: 0x08080b, toneMapped: false });
    const bars = [
      rb(0.09, 0.05, 0.016, 0.004, -0.055, 0.133, -0.156),
      rb(0.09, 0.05, 0.016, 0.004, 0.055, 0.133, -0.156),
    ];
    this.redactBars = this.makeMesh(mergeParts(bars), this.redactMat, false);
    this.redactBars.visible = false;
    this.redactBars.renderOrder = 2;
    this.head.add(this.redactBars);

    // Redacted nameplate: a black redaction bar that draws over the nameplate pill.
    const rc = document.createElement("canvas");
    rc.width = 512;
    rc.height = 128;
    const rctx = rc.getContext("2d");
    if (rctx) {
      rctx.clearRect(0, 0, 512, 128);
      roundedRectPath(rctx, 8, 14, 496, 100, 50);
      rctx.fillStyle = "#0a0a0d";
      rctx.fill();
      rctx.save();
      roundedRectPath(rctx, 8, 14, 496, 100, 50);
      rctx.clip();
      rctx.fillStyle = "rgba(255, 255, 255, 0.07)";
      rctx.fillRect(42, 38, 322, 10);
      rctx.fillRect(122, 60, 348, 30);
      rctx.fillRect(66, 94, 244, 8);
      rctx.fillStyle = "rgba(246, 238, 224, 0.22)";
      rctx.fillRect(414, 42, 46, 42);
      rctx.restore();
      rctx.lineWidth = 4;
      rctx.strokeStyle = "rgba(246, 238, 224, 0.3)";
      roundedRectPath(rctx, 8, 14, 496, 100, 50);
      rctx.stroke();
    }
    this.redactedTex = new THREE.CanvasTexture(rc);
    this.redactedTex.colorSpace = THREE.SRGBColorSpace;
    this.nameplateRedacted = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.redactedTex,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.nameplateRedacted.scale.set(1.34, 0.335, 1);
    this.nameplateRedacted.position.set(0, 2.14, 0);
    this.nameplateRedacted.renderOrder = 7;
    this.nameplateRedacted.visible = false;
    this.fx.add(this.nameplateRedacted);

    // Deadpan reading speech bubble (cream pill with ink text, two lines).
    const sc = document.createElement("canvas");
    sc.width = 640;
    sc.height = 250;
    const sctx = sc.getContext("2d");
    if (sctx) {
      const parts = READING_TAUNT_LINE.split(". ");
      const line1 = parts.length > 1 ? `${parts[0]}.` : READING_TAUNT_LINE;
      const line2 = parts.length > 1 ? parts.slice(1).join(". ") : "";
      roundedRectPath(sctx, 14, 12, 612, 196, 44);
      sctx.fillStyle = "rgba(246, 238, 224, 0.98)";
      sctx.fill();
      sctx.lineWidth = 6;
      sctx.strokeStyle = "#241423";
      sctx.stroke();
      sctx.beginPath();
      sctx.moveTo(96, 202);
      sctx.lineTo(64, 240);
      sctx.lineTo(150, 202);
      sctx.closePath();
      sctx.fillStyle = "rgba(246, 238, 224, 0.98)";
      sctx.fill();
      sctx.beginPath();
      sctx.moveTo(96, 206);
      sctx.lineTo(64, 240);
      sctx.lineTo(150, 206);
      sctx.stroke();
      sctx.fillStyle = "#241423";
      sctx.textAlign = "center";
      sctx.textBaseline = "middle";
      sctx.font = '700 italic 50px "Playfair Display", Georgia, serif';
      sctx.fillText(line1, 320, line2 ? 80 : 112);
      if (line2) sctx.fillText(line2, 320, 142);
    }
    this.speechTex = new THREE.CanvasTexture(sc);
    this.speechTex.colorSpace = THREE.SRGBColorSpace;
    this.speechTex.anisotropy = 4;
    this.speechBubble = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.speechTex,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        opacity: 0,
      }),
    );
    this.speechBubble.scale.set(2.3, 0.9, 1);
    this.speechBubble.position.set(0, 2.86, 0);
    this.speechBubble.renderOrder = 6;
    this.speechBubble.visible = false;
    this.fx.add(this.speechBubble);

    // --- Alter-Ego Laser Eyes: additive eye glows, forward beams and a soft head halo. ---
    this.laserMat = new THREE.MeshBasicMaterial({
      color: this.teamHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    this.laserHaloMat = new THREE.MeshBasicMaterial({
      color: this.teamHex,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const eyeParts = [
      ellipsoid(0.036, -0.054, 0, 0, 1.15, 0.85, 0.4, 0, 0, 0, 10, 6),
      ellipsoid(0.036, 0.054, 0, 0, 1.15, 0.85, 0.4, 0, 0, 0, 10, 6),
      cylZ(0.024, 0.006, 0.55, 8, -0.054, 0, -0.33),
      cylZ(0.024, 0.006, 0.55, 8, 0.054, 0, -0.33),
    ];
    const eyesMesh = this.makeMesh(mergeParts(eyeParts), this.laserMat, false);
    eyesMesh.renderOrder = 3;
    const halo = this.makeMesh(
      ellipsoid(0.2, 0, -0.027, 0.168, 0.9, 1.06, 0.95, 0, 0, 0, 14, 10),
      this.laserHaloMat,
      false,
    );
    halo.renderOrder = 2;
    this.laserEyes.add(eyesMesh, halo);
    this.laserEyes.position.set(0, 0.133, -0.156);
    this.laserEyes.visible = false;
    this.head.add(this.laserEyes);

    // Speed lines: one merged additive mesh behind/beside the operative, sliding along Y.
    this.speedMat = new THREE.MeshBasicMaterial({
      color: this.teamHex,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const streaks: THREE.BufferGeometry[] = [];
    for (const [x, y, z, len, rz] of SPEED_STREAKS) {
      streaks.push(rb(0.03, len, 0.03, 0.01, x, y, z, 0, 0, rz));
    }
    this.speedLines = this.makeMesh(mergeParts(streaks), this.speedMat, false);
    this.speedLines.visible = false;
    this.speedLines.renderOrder = 3;
    this.fx.add(this.speedLines);

    // --- Debate Mic: giant microphone prop with a starburst that pops in for 0.7 s. ---
    this.micDarkMat = new THREE.MeshStandardMaterial({ color: 0x262430, roughness: 0.45, metalness: 0.25 });
    this.micMetalMat = new THREE.MeshStandardMaterial({ color: 0xa7adba, roughness: 0.28, metalness: 0.8 });
    this.micProp = new THREE.Group();
    this.micProp.add(
      this.makeMesh(
        mergeParts([
          cylY(0.027, 0.034, 0.6, 12, 0, 0.3, 0),
          cylY(0.056, 0.044, 0.055, 12, 0, 0.615, 0),
          cylY(0.036, 0.036, 0.05, 12, 0, 0.02, 0),
        ]),
        this.micDarkMat,
        false,
      ),
    );
    const micBand = this.makeMesh(cylY(0.04, 0.04, 0.1, 12, 0, 0.12, 0), this.teamMat, false);
    this.micProp.add(micBand);
    this.micProp.add(
      this.makeMesh(ellipsoid(0.145, 0, 0.79, 0, 1, 1.06, 1, 0, 0, 0, 16, 12), this.micMetalMat, false),
    );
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
    this.micProp.add(this.makeMesh(mergeParts(ringParts), this.micDarkMat, false));

    const bc = document.createElement("canvas");
    bc.width = 256;
    bc.height = 256;
    const bctx = bc.getContext("2d");
    if (bctx) {
      bctx.translate(128, 128);
      bctx.beginPath();
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const r = i % 2 === 0 ? 122 : 46;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) bctx.moveTo(px, py);
        else bctx.lineTo(px, py);
      }
      bctx.closePath();
      bctx.fillStyle = "rgba(246, 238, 224, 0.92)";
      bctx.fill();
    }
    this.micBurstTex = new THREE.CanvasTexture(bc);
    this.micBurstTex.colorSpace = THREE.SRGBColorSpace;
    this.micBurst = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.micBurstTex,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        opacity: 0.9,
      }),
    );
    this.micBurst.scale.set(1, 1, 1);
    this.micBurst.position.set(-0.08, 0.62, 0.12);
    this.micProp.add(this.micBurst);
    this.micProp.visible = false;
    this.fx.add(this.micProp);

    // --- Deadpan reading: a tiny open book in the left hand. ---
    this.bookPageMat = new THREE.MeshStandardMaterial({
      color: 0xf3ead7,
      roughness: 0.82,
      metalness: 0,
      emissive: 0x241f16,
      emissiveIntensity: 0.25,
    });
    this.bookCoverMat = new THREE.MeshStandardMaterial({ color: 0x7a1f2a, roughness: 0.55, metalness: 0.05 });
    this.book = new THREE.Group();
    this.book.add(
      this.makeMesh(
        mergeParts([
          rb(0.112, 0.165, 0.02, 0.004, -0.057, 0, 0, 0, 0, -0.14),
          rb(0.112, 0.165, 0.02, 0.004, 0.057, 0, 0, 0, 0, 0.14),
        ]),
        this.bookPageMat,
        false,
      ),
    );
    this.book.add(
      this.makeMesh(
        mergeParts([rb(0.255, 0.19, 0.014, 0.005, 0, 0, 0.018), rb(0.022, 0.195, 0.036, 0.007, 0, 0, 0.006)]),
        this.bookCoverMat,
        false,
      ),
    );
    // Hidden book collapses to the elbow origin so it never inflates the debug box while off.
    this.book.position.set(0, 0, 0);
    this.book.scale.setScalar(0.00001);
    this.book.visible = false;
    this.foreArmL.add(this.book);
  }

  /** Per-frame meme presentation: redaction fade, laser eyes, mic pop, book and speech bubble. */
  private updateMemeFx(sim: SimulationState, tw: number, tk: number): void {
    const p = sim.player;
    const time = sim.time;

    const redacted = p.redactedTimer > 0;
    if (redacted !== this.lastRedacted) {
      this.lastRedacted = redacted;
      for (const mat of this.bodyMats) {
        const sm = mat as THREE.MeshStandardMaterial;
        sm.transparent = redacted;
        sm.opacity = redacted ? 0.4 : 1;
        sm.depthWrite = !redacted;
      }
    }
    this.redactBars.visible = redacted;
    this.nameplateRedacted.visible = redacted;

    const alterEgo = p.laserTimer > 0;
    this.lastAlterEgo = alterEgo;
    this.laserEyes.visible = alterEgo;
    this.speedLines.visible = alterEgo;
    if (alterEgo) {
      this.laserEyes.scale.setScalar(1 + 0.24 * Math.sin(time * Math.PI * 2 * 8));
      const cycle = (time * 4.4) % 1;
      this.speedLines.position.y = (1 - cycle) * 0.6;
      this.speedMat.opacity = 0.42 + 0.22 * Math.sin(cycle * Math.PI);
    }

    const micOn = p.micFlash > 0;
    this.micProp.visible = micOn;
    if (micOn) {
      const micT = clamp(1 - p.micFlash / MIC_FLASH_TIME, 0, 1);
      const popIn = easeOutCubic(clamp(micT / 0.17, 0, 1));
      const popOut = 1 - smoothstep(0.72, 1, micT);
      this.micProp.scale.setScalar(Math.max(0.001, (0.2 + 1.05 * popIn) * popOut));
      this.micProp.position.set(0.56, 0.86 + 0.5 * easeOutCubic(micT), -0.48);
      this.micProp.rotation.set(0.28, 0.55, -0.42 + 0.55 * micT);
      (this.micBurst.material as THREE.SpriteMaterial).opacity = 0.9 * popOut;
    }

    const showRead = tk === 4 && tw > 0.06;
    this.book.visible = showRead;
    if (showRead) {
      this.book.position.set(0, 0.405, -0.07);
      this.book.scale.setScalar(1);
      this.book.rotation.set(BOOK_PITCH + Math.sin(time * 2.2) * 0.025, BOOK_YAW, 0.1);
    } else {
      this.book.position.set(0, 0, 0);
      this.book.scale.setScalar(0.00001);
    }
    this.speechBubble.visible = showRead;
    (this.speechBubble.material as THREE.SpriteMaterial).opacity = showRead
      ? smoothstep(0.06, 0.55, tw)
      : 0;
    this.lastTaunt = p.taunt;
  }

  /** Hidden pose for the loadout inspect stage: every meme prop off and materials opaque. */
  private hideMemeFx(): void {
    this.nameplateRedacted.visible = false;
    this.redactBars.visible = false;
    this.laserEyes.visible = false;
    this.speedLines.visible = false;
    this.micProp.visible = false;
    this.book.visible = false;
    this.speechBubble.visible = false;
    (this.speechBubble.material as THREE.SpriteMaterial).opacity = 0;
    this.tauntW = 0;
    this.tauntKind = 0;
    this.lastTaunt = 0;
    this.lastAlterEgo = false;
    if (this.lastRedacted) {
      this.lastRedacted = false;
      for (const mat of this.bodyMats) {
        const sm = mat as THREE.MeshStandardMaterial;
        sm.transparent = false;
        sm.opacity = 1;
        sm.depthWrite = true;
      }
    }
  }

  private makeMesh(geometry: THREE.BufferGeometry, material: THREE.Material, castShadow = true): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    return mesh;
  }

  private addMerged(
    parent: THREE.Object3D,
    parts: THREE.BufferGeometry[],
    material: THREE.Material,
    castShadow = true,
  ): THREE.Mesh {
    const mesh = this.makeMesh(mergeParts(parts), material, castShadow);
    parent.add(mesh);
    return mesh;
  }

  private buildLegs(): void {
    const thighParts: THREE.BufferGeometry[] = [
      lathe(
        [
          [0.0, 0.03],
          [0.082, 0.02],
          [0.094, -0.02],
          [0.09, -0.12],
          [0.079, -0.28],
          [0.068, -0.4],
          [0.065, -0.45],
          [0.04, -0.468],
          [0.0, -0.468],
        ],
        12,
        1,
        1,
        0.95,
      ),
      // Pressed trouser crease: a thin raised ridge that catches the key light.
      rb(0.013, THIGH - 0.1, 0.012, 0.005, 0, -0.22, -0.083),
    ];
    const shinParts: THREE.BufferGeometry[] = [
      lathe(
        [
          [0.0, 0.025],
          [0.06, 0.02],
          [0.067, -0.015],
          [0.064, -0.12],
          [0.055, -0.28],
          [0.052, -0.375],
          [0.058, -SHIN + 0.004],
          [0.028, -SHIN - 0.008],
          [0.0, -SHIN - 0.008],
        ],
        12,
        1,
        1,
        0.95,
      ),
      // Knee filler sits mostly inside the trouser silhouette so the joint bends without a ball.
      ellipsoid(0.058, 0, 0.008, 0.014, 0.95, 0.95, 0.78, 0, 0, 0, 12, 8),
      rb(0.012, SHIN - 0.12, 0.011, 0.004, 0, -SHIN * 0.48, -0.056),
    ];
    const shoeParts: THREE.BufferGeometry[] = [
      rb(0.1, 0.075, 0.255, 0.03, 0, -0.048, -0.066),
      ellipsoid(0.046, 0, -0.05, -0.155, 1.04, 0.8, 1.3, 0, 0, 0, 12, 8),
      rb(0.09, 0.105, 0.075, 0.022, 0, -0.036, 0.052),
      cylY(0.043, 0.047, 0.085, 10, 0, -0.01, 0.018),
    ];
    const soleParts: THREE.BufferGeometry[] = [
      rb(0.104, 0.022, 0.272, 0.008, 0, -0.084, -0.062),
      rb(0.092, 0.022, 0.08, 0.006, 0, -0.084, 0.05),
    ];

    for (const side of [-1, 1] as const) {
      const leg = side < 0 ? this.legL : this.legR;
      const knee = side < 0 ? this.kneeL : this.kneeR;
      const foot = side < 0 ? this.footL : this.footR;

      leg.add(this.makeMesh(mergeParts(thighParts.map((g) => g.clone())), this.suitMat));
      knee.position.y = -THIGH;
      knee.add(this.makeMesh(mergeParts(shinParts.map((g) => g.clone())), this.suitMat));
      foot.position.y = -SHIN;
      foot.add(this.makeMesh(mergeParts(shoeParts.map((g) => g.clone())), this.shoeMat));
      foot.add(this.makeMesh(mergeParts(soleParts.map((g) => g.clone())), this.leatherMat));
      knee.add(foot);
      leg.add(knee);
      leg.position.set(side * LEG_X, HIP_Y, 0);
      this.root.add(leg);

      for (const x of [-0.042, 0.042]) {
        for (const z of [-0.185, 0.06]) {
          const marker = new THREE.Object3D();
          marker.position.set(x, -SHOE_H, z);
          foot.add(marker);
          this.soleMarkers.push(marker);
        }
      }
    }
    for (const g of [...thighParts, ...shinParts, ...shoeParts, ...soleParts]) g.dispose();
  }

  private buildPelvis(): void {
    const pelvis = lathe(
      [
        [0.0, -0.09],
        [0.146, -0.08],
        [0.168, -0.04],
        [0.17, 0.02],
        [0.166, 0.07],
        [0.12, 0.095],
        [0.0, 0.1],
      ],
      14,
      1,
      1,
      0.66,
    );
    this.hips.add(this.addMerged(this.hips, [pelvis], this.suitMat));
    const belt = lathe(
      [
        [0.171, 0.028],
        [0.177, 0.03],
        [0.177, 0.062],
        [0.171, 0.064],
      ],
      16,
      1,
      1,
      0.67,
    );
    this.hips.add(this.addMerged(this.hips, [belt], this.leatherMat));
    this.hips.add(
      this.addMerged(this.hips, [rb(0.04, 0.034, 0.016, 0.006, 0, 0.046, -0.118)], this.inkMat),
    );
    this.hips.position.set(0, HIP_Y, 0);
    this.root.add(this.hips);
  }

  private buildTorso(): void {
    const jacket = lathe(
      [
        [0.0, -0.1],
        [0.168, -0.09],
        [0.2, -0.075],
        [0.196, -0.04],
        [0.179, 0.02],
        [0.183, 0.12],
        [0.205, 0.26],
        [0.222, 0.38],
        [0.226, 0.44],
        [0.205, 0.5],
        [0.15, 0.548],
        [0.09, 0.578],
        [0.0, 0.586],
      ],
      16,
      1,
      1,
      0.64,
    );
    // Open-jacket wedge below the top button: trousers showing with a belt line.
    const opening = new THREE.Shape();
    opening.moveTo(-0.015, 0.272);
    opening.lineTo(0.015, 0.272);
    opening.lineTo(0.066, -0.086);
    opening.lineTo(-0.066, -0.086);
    opening.closePath();
    const openingGeo = new THREE.ShapeGeometry(opening);
    openingGeo.rotateY(Math.PI);
    openingGeo.translate(0, 0, -0.139);
    this.upper.add(
      this.addMerged(
        this.upper,
        [
          jacket,
          openingGeo,
          ellipsoid(0.083, -0.2, 0.5, 0.0, 1.08, 0.86, 0.96, 0, 0, 0, 14, 8),
          ellipsoid(0.083, 0.2, 0.5, 0.0, 1.08, 0.86, 0.96, 0, 0, 0, 14, 8),
        ],
        this.suitMat,
      ),
    );

    // Lapels (notched), jacket front edges, breast pocket welt and hip pocket flaps.
    const lapelShape = new THREE.Shape();
    lapelShape.moveTo(0.012, 0.565);
    lapelShape.lineTo(0.094, 0.535);
    lapelShape.lineTo(0.132, 0.452);
    lapelShape.lineTo(0.08, 0.46);
    lapelShape.lineTo(0.102, 0.36);
    lapelShape.lineTo(0.02, 0.268);
    lapelShape.closePath();
    const lapelR = new THREE.ExtrudeGeometry(lapelShape, {
      depth: 0.012,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 1,
      steps: 1,
      curveSegments: 4,
    });
    lapelR.translate(0, 0, -0.012);
    const lapelL = lapelR.clone();
    lapelL.scale(-1, 1, 1);
    for (const g of [lapelR, lapelL]) {
      g.rotateX(0.05);
      g.translate(0, 0, -0.146);
    }
    void LAPEL_HEX;
    this.upper.add(
      this.addMerged(
        this.upper,
        [
          lapelR,
          lapelL,
          rb(0.014, 0.34, 0.012, 0.004, 0.036, 0.088, -0.143, 0, 0, -0.115),
          rb(0.014, 0.34, 0.012, 0.004, -0.036, 0.088, -0.143, 0, 0, 0.115),
          rb(0.068, 0.013, 0.012, 0.004, 0.112, 0.365, -0.128, 0, -0.42, 0),
          rb(0.104, 0.032, 0.014, 0.006, 0.122, 0.004, -0.1, 0, 0.44, 0),
          rb(0.104, 0.032, 0.014, 0.006, -0.122, 0.004, -0.1, 0, -0.44, 0),
        ],
        this.lapelMat,
      ),
    );

    // Shirt: chest V, collar band and spread collar points.
    const shirtShape = new THREE.Shape();
    shirtShape.moveTo(-0.064, 0.57);
    shirtShape.lineTo(0.064, 0.57);
    shirtShape.lineTo(0.016, 0.3);
    shirtShape.lineTo(0.0, 0.262);
    shirtShape.lineTo(-0.016, 0.3);
    shirtShape.closePath();
    const shirtV = new THREE.ShapeGeometry(shirtShape);
    shirtV.rotateY(Math.PI);
    shirtV.translate(0, 0, -0.137);
    const collarBand = lathe(
      [
        [0.075, 0.548],
        [0.086, 0.552],
        [0.086, 0.606],
        [0.078, 0.614],
      ],
      14,
      1,
      1,
      0.86,
    );
    collarBand.translate(0, 0, 0.012);
    this.upper.add(
      this.addMerged(
        this.upper,
        [
          shirtV,
          collarBand,
          rb(0.05, 0.078, 0.014, 0.006, 0.043, 0.552, -0.105, 0.3, 0, -0.52),
          rb(0.05, 0.078, 0.014, 0.006, -0.043, 0.552, -0.105, 0.3, 0, 0.52),
        ],
        this.shirtMat,
      ),
    );

    // Belt strip + buckle + jacket buttons on the upper body (visible through the opening).
    this.upper.add(
      this.addMerged(
        this.upper,
        [rb(0.108, 0.032, 0.014, 0.005, 0, 0.04, -0.136), rb(0.108, 0.032, 0.014, 0.005, 0, -0.01, -0.13)],
        this.leatherMat,
      ),
    );
    this.upper.add(
      this.addMerged(
        this.upper,
        [
          rb(0.036, 0.03, 0.014, 0.006, 0, 0.04, -0.145),
          cylX(0.013, 0.012, 10, 0.018, 0.253, -0.145),
          cylX(0.013, 0.012, 10, 0.0, 0.152, -0.142),
        ],
        this.inkMat,
        false,
      ),
    );

    // Lapel pin (team colour) on the wearer's left lapel.
    this.upper.add(
      this.addMerged(
        this.upper,
        [
          cylZ(0.017, 0.017, 0.01, 12, -0.078, 0.455, -0.158),
          cylZ(0.007, 0.007, 0.014, 8, -0.078, 0.455, -0.162),
        ],
        this.teamMat,
        false,
      ),
    );

    // Tie: knot, tapered blade with extrude bevel, pointed tip. Pivot at the collar.
    this.tie.position.set(0, 0.548, -0.152);
    const tieLen = this.identity.tieLength === "long" ? 0.37 : 0.265;
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.03, -0.025);
    bladeShape.lineTo(0.03, -0.025);
    bladeShape.lineTo(0.046, -tieLen);
    bladeShape.lineTo(0.0, -tieLen - 0.062);
    bladeShape.lineTo(-0.046, -tieLen);
    bladeShape.closePath();
    const blade = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.012,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 1,
      steps: 1,
    });
    blade.translate(0, 0, -0.01);
    const knot = rb(0.064, 0.06, 0.034, 0.012, 0, -0.006, 0.0);
    this.tie.add(this.addMerged(this.tie, [knot, blade], this.teamMat));
    this.upper.add(this.tie);
  }

  private buildHead(): void {
    this.head.position.y = HEAD_PIVOT_Y;
    const cy = HEAD_CENTER_Y;

    const neck = lathe(
      [
        [0.0, -0.135],
        [0.06, -0.125],
        [0.053, -0.06],
        [0.052, 0.0],
        [0.066, 0.036],
        [0.0, 0.045],
      ],
      12,
      1,
      1,
      0.95,
    );
    neck.translate(0, 0, 0.014);
    this.head.add(
      this.addMerged(
        this.head,
        [
          neck,
          ellipsoid(0.152, 0, cy, 0.004, 0.9, 1.02, 0.98, 0, 0, 0, 18, 14),
          ellipsoid(0.115, 0, 0.05, -0.02, 0.86, 0.82, 0.92, 0, 0, 0, 16, 12),
          ellipsoid(0.03, -0.137, 0.105, 0.02, 0.45, 1.05, 0.78, 0, 0, 0, 10, 8),
          ellipsoid(0.03, 0.137, 0.105, 0.02, 0.45, 1.05, 0.78, 0, 0, 0, 10, 8),
          ellipsoid(0.028, 0, 0.086, -0.15, 0.92, 1.25, 1.2, 0, 0, 0, 12, 8),
          ellipsoid(0.016, 0, 0.108, -0.146, 1.0, 1.5, 0.9, 0, 0, 0, 10, 6),
          ellipsoid(0.037, 0, -0.004, -0.104, 1.25, 0.8, 0.85, 0, 0, 0, 12, 8),
        ],
        this.skinMat,
      ),
    );

    // Eyes: whites + dark irises. Brows, mouth and glasses frames go in their own meshes below.
    this.head.add(
      this.addMerged(
        this.head,
        [
          ellipsoid(0.022, -0.054, 0.132, -0.125, 1, 0.74, 0.55, 0, 0, 0, 12, 8),
          ellipsoid(0.022, 0.054, 0.132, -0.125, 1, 0.74, 0.55, 0, 0, 0, 12, 8),
        ],
        this.eyeMat,
        false,
      ),
    );

    const inkParts: THREE.BufferGeometry[] = [
      ellipsoid(0.0115, -0.054, 0.131, -0.134, 1, 1, 0.6, 0, 0, 0, 10, 6),
      ellipsoid(0.0115, 0.054, 0.131, -0.134, 1, 1, 0.6, 0, 0, 0, 10, 6),
      // Mouth: a short line with slightly raised corners so it reads as a small smirk.
      rb(0.036, 0.008, 0.012, 0.004, 0, 0.014, -0.126),
      rb(0.016, 0.007, 0.012, 0.0035, -0.026, 0.018, -0.124, 0, 0, 0.35),
      rb(0.016, 0.007, 0.012, 0.0035, 0.026, 0.018, -0.124, 0, 0, -0.35),
    ];
    const lensParts: THREE.BufferGeometry[] = [];
    if (this.identity.shades) {
      inkParts.push(
        rb(0.15, 0.009, 0.012, 0.004, 0, 0.156, -0.136),
        rb(0.026, 0.008, 0.012, 0.003, 0, 0.136, -0.142),
        rb(0.06, 0.008, 0.012, 0.003, -0.056, 0.111, -0.138),
        rb(0.06, 0.008, 0.012, 0.003, 0.056, 0.111, -0.138),
        rb(0.009, 0.01, 0.135, 0.004, -0.095, 0.136, -0.07),
        rb(0.009, 0.01, 0.135, 0.004, 0.095, 0.136, -0.07),
      );
      lensParts.push(
        rb(0.059, 0.042, 0.01, 0.014, -0.056, 0.132, -0.14),
        rb(0.059, 0.042, 0.01, 0.014, 0.056, 0.132, -0.14),
      );
    }
    this.head.add(this.addMerged(this.head, inkParts, this.inkMat, false));
    if (lensParts.length) this.head.add(this.addMerged(this.head, lensParts, this.lensMat, false));

    // Hair: a closed cap per style plus brows, so every style reads from behind too.
    const style = this.identity.hairStyle;
    const hairParts: THREE.BufferGeometry[] = [];
    const browTilt = style === "sweep" ? 0.16 : 0.1;
    hairParts.push(
      rb(0.064, 0.016, 0.018, 0.008, -0.057, 0.168, -0.129, 0, 0, browTilt),
      rb(0.064, 0.016, 0.018, 0.008, 0.057, 0.168, -0.129, 0, 0, -browTilt),
    );
    if (style === "sweep") {
      hairParts.push(
        ellipsoid(0.16, 0, 0.192, 0.02, 0.975, 0.71, 1.03, 0, 0, 0, 16, 10),
        // Big swept-back quiff: deeply overlapped volumes swept up and toward the wearer's left.
        ellipsoid(0.09, -0.012, 0.252, -0.058, 1.2, 0.64, 1.0, -0.2, 0, 0.16, 16, 10),
        ellipsoid(0.066, -0.076, 0.258, -0.02, 1.0, 0.52, 0.92, -0.1, 0, 0.32, 14, 8),
        ellipsoid(0.075, 0.034, 0.232, 0.082, 1.12, 0.68, 0.92, 0, 0, 0, 14, 8),
        rb(0.022, 0.085, 0.05, 0.01, -0.132, 0.128, -0.012),
        rb(0.022, 0.085, 0.05, 0.01, 0.132, 0.128, -0.012),
      );
    } else if (style === "crop") {
      hairParts.push(
        ellipsoid(0.159, 0, 0.192, 0.024, 0.94, 0.66, 0.99, 0, 0, 0, 16, 10),
        ellipsoid(0.115, 0, 0.232, 0.004, 1.12, 0.42, 1.06, 0, 0, 0, 14, 8),
        ellipsoid(0.062, 0, 0.208, -0.094, 1.65, 0.4, 0.55, 0.25, 0, 0, 14, 8),
        rb(0.02, 0.065, 0.045, 0.008, -0.134, 0.13, -0.005),
        rb(0.02, 0.065, 0.045, 0.008, 0.134, 0.13, -0.005),
      );
    } else if (style === "white") {
      hairParts.push(
        ellipsoid(0.162, 0, 0.192, 0.026, 0.98, 0.75, 1.02, 0, 0, 0, 16, 10),
        ellipsoid(0.088, 0.012, 0.248, -0.03, 1.18, 0.56, 0.95, -0.12, 0, -0.06, 14, 8),
        ellipsoid(0.055, -0.134, 0.17, 0.03, 0.6, 0.95, 1.0, 0, 0, 0, 10, 8),
        ellipsoid(0.055, 0.134, 0.17, 0.03, 0.6, 0.95, 1.0, 0, 0, 0, 10, 8),
        ellipsoid(0.07, 0, 0.15, 0.115, 1.2, 0.8, 0.8, 0, 0, 0, 12, 8),
      );
    } else {
      hairParts.push(
        ellipsoid(0.16, 0, 0.194, 0.022, 0.95, 0.68, 1.01, 0, 0, 0, 16, 10),
        ellipsoid(0.06, 0, 0.226, -0.09, 1.75, 0.42, 0.55, 0.25, 0, 0, 14, 8),
        rb(0.02, 0.07, 0.045, 0.008, -0.134, 0.13, -0.005),
        rb(0.02, 0.07, 0.045, 0.008, 0.134, 0.13, -0.005),
      );
    }
    this.head.add(this.addMerged(this.head, hairParts, this.hairMat));
    this.upper.add(this.head);
  }

  private buildArms(): void {
    const upperParts: THREE.BufferGeometry[] = [
      lathe(
        [
          [0.0, -0.025],
          [0.06, -0.016],
          [0.079, 0.02],
          [0.078, 0.06],
          [0.068, 0.14],
          [0.06, 0.23],
          [0.057, UPPER_ARM],
          [0.0, UPPER_ARM],
        ],
        12,
      ),
      ellipsoid(0.076, 0, 0.004, 0, 1.02, 0.84, 0.92, 0, 0, 0, 14, 8),
    ];
    const foreParts: THREE.BufferGeometry[] = [
      lathe(
        [
          [0.0, 0.0],
          [0.06, -0.006],
          [0.061, 0.03],
          [0.054, 0.12],
          [0.047, 0.21],
          [0.045, 0.245],
          [0.0, 0.245],
        ],
        12,
      ),
    ];
    const cuffParts: THREE.BufferGeometry[] = [cylY(0.043, 0.041, 0.036, 12, 0, 0.262, 0)];

    for (const side of [-1, 1] as const) {
      const upperArm = side < 0 ? this.upperArmL : this.upperArmR;
      const foreArm = side < 0 ? this.foreArmL : this.foreArmR;
      upperArm.add(this.makeMesh(mergeParts(upperParts.map((g) => g.clone())), this.suitMat));
      if (side < 0) {
        // Team armband on the wearer's left sleeve.
        upperArm.add(
          this.makeMesh(mergeParts([cylY(0.0735, 0.076, 0.072, 12, 0, 0.14, 0)]), this.teamMat, false),
        );
      }
      foreArm.add(this.makeMesh(mergeParts(foreParts.map((g) => g.clone())), this.suitMat));
      foreArm.add(this.makeMesh(mergeParts(cuffParts.map((g) => g.clone())), this.shirtMat, false));

      // Hand: wrist, palm, four curled finger forms and a thumb wrapping the grip.
      const handParts: THREE.BufferGeometry[] = [
        cylY(0.029, 0.032, 0.055, 10, 0, 0.293, 0),
        rb(0.08, 0.094, 0.068, 0.026, 0, 0.345, -0.004),
        rb(0.026, 0.056, 0.03, 0.012, -side * 0.04, 0.352, -0.032, 0.4, 0, side * 0.55),
      ];
      for (let i = 0; i < 4; i++) {
        const fx = -0.0285 + i * 0.019;
        handParts.push(
          rb(0.0165, 0.044, 0.036, 0.007, fx, 0.374, -0.034, -0.35),
          rb(0.0165, 0.03, 0.03, 0.006, fx, 0.347, -0.05, 0.25),
        );
      }
      foreArm.add(this.makeMesh(mergeParts(handParts), this.skinMat));
      this.upper.add(upperArm, foreArm);
    }
    for (const g of [...upperParts, ...foreParts, ...cuffParts]) g.dispose();
  }

  private buildWeapon(slot: 0 | 1): WeaponModel {
    const cream: THREE.BufferGeometry[] = [];
    const dark: THREE.BufferGeometry[] = [];
    const team: THREE.BufferGeometry[] = [];
    const orange: THREE.BufferGeometry[] = [];
    const magCream: THREE.BufferGeometry[] = [];
    const magTeam: THREE.BufferGeometry[] = [];
    const magDark: THREE.BufferGeometry[] = [];

    let id: WeaponId;
    let flashPos: THREE.Vector3;
    let gripR: THREE.Vector3;
    let gripL: THREE.Vector3;
    let magPos: THREE.Vector3;
    let magRotX: number;

    if (slot === 0) {
      // Talking Point Rifle: cream foam carbine, all panels beveled.
      id = "rifle";
      cream.push(
        rb(0.072, 0.112, 0.32, 0.02, 0, 0.035, -0.06),
        rb(0.058, 0.1, 0.22, 0.022, 0, 0.004, 0.235, -0.06),
        rb(0.05, 0.036, 0.16, 0.014, 0, 0.068, 0.22),
        rb(0.062, 0.082, 0.27, 0.02, 0, 0.04, -0.37),
        cylZ(0.028, 0.028, 0.045, 12, 0, 0.04, -0.532),
        rb(0.04, 0.08, 0.046, 0.014, 0, -0.032, -0.4, 0.14),
        rb(0.042, 0.036, 0.11, 0.012, 0, 0.116, -0.1),
      );
      dark.push(
        rb(0.048, 0.028, 0.47, 0.008, 0, 0.108, -0.12),
        rb(0.064, 0.122, 0.032, 0.012, 0, -0.002, 0.352),
        rb(0.05, 0.13, 0.062, 0.02, 0, -0.078, 0.078, 0.32),
        rb(0.018, 0.012, 0.095, 0.005, 0, -0.052, 0.004),
        rb(0.018, 0.052, 0.012, 0.005, 0, -0.028, -0.04),
        rb(0.013, 0.036, 0.013, 0.005, 0, -0.036, 0.006, -0.2),
        cylZ(0.018, 0.018, 0.27, 12, 0, 0.04, -0.63),
        cylZ(0.011, 0.011, 0.2, 8, 0, 0.012, -0.55),
        cylZ(0.027, 0.027, 0.024, 12, 0, 0.04, -0.749),
        rb(0.068, 0.014, 0.048, 0.005, 0, 0.04, -0.31),
        rb(0.068, 0.014, 0.048, 0.005, 0, 0.04, -0.37),
        rb(0.068, 0.014, 0.048, 0.005, 0, 0.04, -0.43),
        rb(0.014, 0.04, 0.09, 0.005, 0.037, 0.052, -0.075),
        rb(0.022, 0.02, 0.06, 0.007, 0.046, 0.078, -0.185),
        cylX(0.011, 0.012, 8, -0.037, 0.048, -0.02),
        cylX(0.011, 0.012, 8, -0.037, 0.048, 0.115),
        rb(0.03, 0.032, 0.02, 0.007, 0, 0.142, -0.05),
        rb(0.012, 0.03, 0.012, 0.005, 0, 0.14, -0.146),
        rb(0.032, 0.026, 0.006, 0.004, 0, 0.142, -0.1),
      );
      team.push(
        rb(0.068, 0.026, 0.16, 0.009, 0, 0.058, -0.37),
        rb(0.063, 0.024, 0.05, 0.009, 0, 0.032, 0.285),
        rb(0.077, 0.032, 0.05, 0.009, 0, 0.066, -0.15),
        ellipsoid(0.007, 0, 0.144, -0.156, 1, 1, 0.5, 0, 0, 0, 8, 6),
      );
      orange.push(
        cylZ(0.025, 0.025, 0.07, 12, 0, 0.04, -0.792),
        cylZ(0.029, 0.029, 0.016, 12, 0, 0.04, -0.826),
        ellipsoid(0.008, 0, 0.126, -0.5, 1, 1, 1, 0, 0, 0, 8, 6),
      );
      magCream.push(rb(0.044, 0.165, 0.085, 0.014, 0, 0, 0));
      magTeam.push(rb(0.047, 0.03, 0.088, 0.01, 0, 0.012, 0));
      magDark.push(rb(0.049, 0.024, 0.09, 0.008, 0, -0.088, 0));
      flashPos = new THREE.Vector3(0, 0.04, -0.88);
      gripR = new THREE.Vector3(0, -0.062, 0.086);
      gripL = new THREE.Vector3(0, -0.036, -0.37);
      magPos = new THREE.Vector3(0, -0.11, -0.086);
      magRotX = 0.22;
    } else {
      // Wave Scattergun: chunky cream pump blaster with a wide orange-tipped choke.
      id = "scattergun";
      cream.push(
        rb(0.082, 0.122, 0.26, 0.024, 0, 0.024, -0.04),
        rb(0.07, 0.076, 0.28, 0.022, 0, 0.06, -0.34),
        rb(0.082, 0.078, 0.16, 0.022, 0, 0.004, -0.3),
        rb(0.062, 0.116, 0.24, 0.024, 0, 0.0, 0.22, -0.1),
        rb(0.05, 0.034, 0.15, 0.014, 0, 0.07, 0.2),
      );
      dark.push(
        cylZ(0.026, 0.026, 0.43, 14, 0, 0.06, -0.4),
        cylZ(0.019, 0.019, 0.3, 10, 0, 0.012, -0.34),
        cylZ(0.022, 0.022, 0.02, 10, 0, 0.012, -0.492),
        rb(0.066, 0.13, 0.032, 0.012, 0, -0.012, 0.346),
        rb(0.05, 0.13, 0.062, 0.02, 0, -0.08, 0.078, 0.32),
        rb(0.02, 0.013, 0.095, 0.005, 0, -0.054, 0.0),
        rb(0.02, 0.055, 0.013, 0.005, 0, -0.028, -0.044),
        rb(0.013, 0.036, 0.013, 0.005, 0, -0.038, 0.004, -0.2),
        rb(0.032, 0.02, 0.4, 0.006, 0, 0.108, -0.2),
        rb(0.012, 0.03, 0.014, 0.005, -0.02, 0.13, -0.055),
        rb(0.012, 0.03, 0.014, 0.005, 0.02, 0.13, -0.055),
        rb(0.052, 0.012, 0.014, 0.005, 0, 0.152, -0.055),
        rb(0.074, 0.012, 0.036, 0.005, 0, 0.06, -0.26),
        rb(0.074, 0.012, 0.036, 0.005, 0, 0.06, -0.32),
        rb(0.074, 0.012, 0.036, 0.005, 0, 0.06, -0.38),
        rb(0.086, 0.012, 0.03, 0.005, 0, 0.004, -0.28),
        rb(0.086, 0.012, 0.03, 0.005, 0, 0.004, -0.34),
        rb(0.014, 0.045, 0.085, 0.005, 0.042, 0.045, -0.07),
        cylZ(0.031, 0.031, 0.02, 12, 0, 0.06, -0.59),
      );
      team.push(
        rb(0.088, 0.042, 0.12, 0.01, 0, 0.04, -0.04),
        rb(0.088, 0.03, 0.05, 0.01, 0, 0.004, -0.24),
        rb(0.067, 0.026, 0.05, 0.009, 0, 0.03, 0.27),
        cylY(0.013, 0.013, 0.052, 10, -0.052, 0.036, 0.0),
        cylY(0.013, 0.013, 0.052, 10, -0.052, 0.036, 0.034),
        cylY(0.013, 0.013, 0.052, 10, -0.052, 0.036, 0.068),
      );
      orange.push(
        cylZ(0.031, 0.031, 0.075, 14, 0, 0.06, -0.642),
        cylZ(0.036, 0.036, 0.018, 14, 0, 0.06, -0.684),
        ellipsoid(0.009, 0, 0.124, -0.5, 1, 1, 1, 0, 0, 0, 8, 6),
        cylY(0.014, 0.014, 0.012, 10, -0.052, 0.013, 0.0),
        cylY(0.014, 0.014, 0.012, 10, -0.052, 0.013, 0.034),
        cylY(0.014, 0.014, 0.012, 10, -0.052, 0.013, 0.068),
      );
      magCream.push(rb(0.052, 0.15, 0.095, 0.014, 0, 0, 0));
      magTeam.push(rb(0.055, 0.028, 0.098, 0.01, 0, 0.012, 0));
      magDark.push(rb(0.057, 0.024, 0.1, 0.008, 0, -0.08, 0));
      flashPos = new THREE.Vector3(0, 0.06, -0.74);
      gripR = new THREE.Vector3(0, -0.064, 0.086);
      gripL = new THREE.Vector3(0, -0.002, -0.3);
      magPos = new THREE.Vector3(0, -0.1, -0.065);
      magRotX = 0.16;
    }

    const group = new THREE.Group();
    group.add(this.makeMesh(mergeParts(cream), this.creamMat));
    group.add(this.makeMesh(mergeParts(dark), this.darkMat));
    group.add(this.makeMesh(mergeParts(team), this.teamMat));
    group.add(this.makeMesh(mergeParts(orange), this.orangeMat));

    // Detachable magazine (separate group so the reload can slide it out and a fresh one in).
    const buildMag = (): THREE.Group => {
      const mag = new THREE.Group();
      mag.add(this.makeMesh(mergeParts(magCream.map((g) => g.clone())), this.creamMat, false));
      mag.add(this.makeMesh(mergeParts(magTeam.map((g) => g.clone())), this.teamMat, false));
      mag.add(this.makeMesh(mergeParts(magDark.map((g) => g.clone())), this.darkMat, false));
      return mag;
    };
    const mag = buildMag();
    const spareMag = buildMag();
    spareMag.visible = false;
    group.add(mag, spareMag);
    for (const g of [...cream, ...dark, ...team, ...orange, ...magCream, ...magTeam, ...magDark]) g.dispose();

    return { id, group, flashPos, gripR, gripL, magPos, magRotX, mag, spareMag };
  }

  private makeFlash(): THREE.Mesh {
    // Confetti puff instead of fire: a cluster of small coloured paper cones at the muzzle.
    const palette = [0xf6eee0, this.teamHex, 0xff8a3a, 0xf6eee0, 0xffd9a6, this.teamHex];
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

  /** Two-bone arm IK. The grip target is the palm centre; the wrist sits HAND_REACH back along the arm. */
  private solveArm(
    upperArm: THREE.Group,
    foreArm: THREE.Group,
    shoulder: THREE.Vector3,
    target: THREE.Vector3,
    pole: THREE.Vector3,
  ): void {
    const toGrip = this.ikGripDir.subVectors(target, shoulder);
    let gripDist = toGrip.length();
    if (gripDist < 1e-4) {
      toGrip.set(0, -1, 0);
      gripDist = 1e-4;
    } else {
      toGrip.multiplyScalar(1 / gripDist);
    }
    this.ikWrist.copy(target).addScaledVector(toGrip, -HAND_REACH);

    const dir = this.ikDir.subVectors(this.ikWrist, shoulder);
    let dist = dir.length();
    if (dist < 1e-4) {
      dir.set(0, -1, 0);
      dist = 1e-4;
    } else {
      dir.multiplyScalar(1 / dist);
    }
    const maxReach = UPPER_ARM + FOREARM - 0.004;
    if (dist > maxReach) {
      this.reachError = Math.max(this.reachError, dist - maxReach);
      dist = maxReach;
    }
    const cosA = clamp(
      (UPPER_ARM * UPPER_ARM + dist * dist - FOREARM * FOREARM) / (2 * UPPER_ARM * dist),
      -1,
      1,
    );
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const perp = this.ikPerp.copy(pole).addScaledVector(dir, -pole.dot(dir));
    if (perp.lengthSq() < 1e-6) perp.set(0, -1, 0).addScaledVector(dir, dir.y);
    perp.normalize();
    const elbow = this.ikElbow
      .copy(shoulder)
      .addScaledVector(dir, UPPER_ARM * cosA)
      .addScaledVector(perp, UPPER_ARM * sinA);
    const wrist = this.ikWrist.copy(shoulder).addScaledVector(dir, dist);

    upperArm.position.copy(shoulder);
    this.ikBone.subVectors(elbow, shoulder).normalize();
    upperArm.quaternion.setFromUnitVectors(UP, this.ikBone);

    foreArm.position.copy(elbow);
    this.ikBone.subVectors(wrist, elbow).normalize();
    foreArm.quaternion.setFromUnitVectors(UP, this.ikBone);
  }

  private applyNeutralPose(): void {
    this.hips.position.set(0, HIP_Y, 0);
    this.legL.position.set(-LEG_X, HIP_Y, 0);
    this.legR.position.set(LEG_X, HIP_Y, 0);
    this.legL.rotation.set(0.02, 0, -0.03);
    this.legR.rotation.set(-0.02, 0, 0.03);
    this.kneeL.rotation.x = -0.06;
    this.kneeR.rotation.x = -0.06;
    this.footL.rotation.x = 0.04;
    this.footR.rotation.x = 0.04;
    this.upper.position.set(0, HIP_Y, 0);
    this.upper.rotation.set(-0.02, -0.1, 0);
    this.head.position.set(0, HEAD_PIVOT_Y, 0);
    this.head.rotation.set(0.02, 0.08, 0);
    this.tie.rotation.set(TIE_BASE_PITCH, 0, 0);
    this.weaponRig.position.set(0.125, 0.405, -0.12);
    this.weaponRig.rotation.set(0.24, 0.0, -0.12);
    const model = this.weaponModels[0];
    const wq = this.weaponRig.quaternion;
    this.gripRTarget.copy(model.gripR).applyQuaternion(wq).add(this.weaponRig.position);
    this.gripLTarget.copy(model.gripL).applyQuaternion(wq).add(this.weaponRig.position);
    this.reachError = 0;
    this.solveArm(this.upperArmR, this.foreArmR, this.shoulderR, this.gripRTarget, this.poleR);
    this.solveArm(this.upperArmL, this.foreArmL, this.shoulderL, this.gripLTarget, this.poleL);
  }

  update(
    sim: SimulationState,
    px: number,
    py: number,
    pz: number,
    renderYaw: number,
    dt: number,
  ): void {
    const p = sim.player;
    const frameDt = clamp(dt, 0.001, 0.05);
    const advancing = sim.time !== this.lastSimTime;
    this.lastSimTime = sim.time;
    this.lastPlayerY = py;
    const speed = Math.hypot(p.vx, p.vz);
    const aiming = p.aiming;
    this.nameplate.visible = true;

    // Face movement by default. Square up to the aim direction while aiming, and
    // face the slide direction while sliding.
    let targetYaw = renderYaw;
    if (p.sliding) targetYaw = Math.atan2(-p.slideDirX, -p.slideDirZ);
    else if (!aiming && speed > 0.45) targetYaw = Math.atan2(-p.vx, -p.vz);
    if (!this.yawInit) {
      this.bodyYaw = targetYaw;
      this.yawInit = true;
    } else if (advancing) {
      this.bodyYaw = dampAngle(this.bodyYaw, targetYaw, aiming ? 16 : 10, frameDt);
    }

    if (advancing) {
      this.aimW = approach(this.aimW, aiming ? 1 : 0, 13, frameDt);
      this.sprintW = approach(this.sprintW, p.sprinting ? 1 : 0, 8, frameDt);
      this.slideW = approach(this.slideW, p.sliding ? 1 : 0, p.sliding ? 18 : 9, frameDt);
      this.airW = approach(this.airW, p.grounded ? 0 : 1, 13, frameDt);
      // Meme taunts blend in while one is active and relax back to the normal pose when it ends.
      this.tauntW = approach(this.tauntW, p.taunt > 0 ? 1 : 0, 10, frameDt);
      if (p.taunt > 0) this.tauntKind = p.taunt;
      if (p.taunt === 0 && this.tauntW < 0.01) {
        this.tauntW = 0;
        this.tauntKind = 0;
      }
      if (speed > 0.25) {
        // One cycle covers two steps; the cadence follows ground speed so planted feet read as gripping.
        this.phase += (4.0 + speed * 2.5) * frameDt;
        if (this.phase > Math.PI * 2) this.phase -= Math.PI * 2;
      }
      // Landing dip: knees and hips absorb the drop when the feet touch down.
      if (!p.grounded) this.wasAir = true;
      else if (this.wasAir) {
        this.wasAir = false;
        this.landTimer = 0.27;
      }
      if (this.landTimer > 0) this.landTimer = Math.max(0, this.landTimer - frameDt);
    }
    const landT = this.landTimer > 0 ? 1 - this.landTimer / 0.27 : 0;
    const landW = this.landTimer > 0 ? Math.sin(Math.PI * landT) : 0;

    const aimW = this.aimW;
    const sprintW = this.sprintW;
    const slideW = this.slideW;
    const airW = this.airW;
    const cW = clamp(clamp(p.crouchBlend, 0, 1) - slideW, 0, 1);
    this.lastCrouchW = cW;
    // Taunt weight/kind and beat clock (sim.time freezes while paused).
    const tw = this.tauntW;
    const tk = tw > 0.001 ? this.tauntKind : 0;
    const tauntT = sim.time;
    const danceBeat = tauntT / DANCE_BEAT;

    const cy = Math.cos(this.bodyYaw);
    const sy = Math.sin(this.bodyYaw);
    const localFwd = p.vx * -sy + p.vz * -cy;
    const localRight = p.vx * cy + p.vz * -sy;
    const speedNorm = clamp(speed / WALK_SPEED, 0, 1.5);
    const mobility = (1 - slideW) * (1 - cW) * (1 - airW) * (1 - landW * 0.4);
    const runMag = speedNorm * mobility;
    const strafeAim = aimW > 0.5;
    const strideDir = strafeAim && localFwd < -0.2 ? -1 : 1;
    const strideAmp = (sprintW > 0.5 ? 0.84 : 0.6) * runMag;
    const kneeAmp = (sprintW > 0.5 ? 1.15 : 0.9) * runMag;
    const phL = this.phase;
    const phR = this.phase + Math.PI;
    let hxL = strideDir * strideAmp * Math.sin(phL);
    let hxR = strideDir * strideAmp * Math.sin(phR);
    const swingL = Math.max(0, Math.cos(phL) * strideDir);
    const swingR = Math.max(0, Math.cos(phR) * strideDir);
    let kL = -(0.12 * runMag + kneeAmp * (0.35 + 0.65 * swingL));
    let kR = -(0.12 * runMag + kneeAmp * (0.35 + 0.65 * swingR));
    const strafeAmt = clamp(localRight / WALK_SPEED, -1.3, 1.3) * (strafeAim ? 1 : 0.2) * mobility;
    let hzL = 0.19 * strafeAmt * Math.sin(phL) - 0.04 * strafeAmt;
    let hzR = 0.19 * strafeAmt * Math.sin(phR) + 0.04 * strafeAmt;
    const idleSplay = 0.035 * (1 - runMag) * (1 - cW) * (1 - slideW);
    hzL -= idleSplay;
    hzR += idleSplay;

    // Crouch.
    hxL = lerp(hxL, 1.02, cW);
    hxR = lerp(hxR, 1.02, cW);
    kL = lerp(kL, -2.05, cW);
    kR = lerp(kR, -2.05, cW);
    hzL = lerp(hzL, -0.09, cW);
    hzR = lerp(hzR, 0.09, cW);

    // Slide: front leg long, back leg tucked.
    hxL = lerp(hxL, 1.3, slideW);
    hxR = lerp(hxR, -0.55, slideW);
    kL = lerp(kL, -0.25, slideW);
    kR = lerp(kR, -1.5, slideW);
    hzL = lerp(hzL, -0.04, slideW);
    hzR = lerp(hzR, 0.16, slideW);

    // Airborne tuck.
    const tuck = airW * 0.85;
    hxL = lerp(hxL, 0.4, tuck);
    hxR = lerp(hxR, 0.06, tuck);
    kL = lerp(kL, -0.88, tuck);
    kR = lerp(kR, -0.5, tuck);

    // Landing dip: both knees bend and the hips drop, then spring back.
    hxL += 0.3 * landW;
    hxR += 0.3 * landW;
    kL -= 0.62 * landW;
    kR -= 0.62 * landW;

    // Rally dance: knees dip and hips sway on every beat; the foot IK below keeps the soles planted.
    const danceBounce = tk === 3 ? Math.abs(Math.sin(danceBeat * Math.PI)) * tw : 0;
    const danceSide = (Math.floor(danceBeat) % 2 === 0 ? 1 : -1) * danceBounce;
    hxL += 0.22 * danceBounce;
    hxR += 0.22 * danceBounce;
    kL -= 0.38 * danceBounce;
    kR -= 0.38 * danceBounce;

    const hipDrop =
      (0.39 * cW + 0.47 * slideW) * (1 - airW * 0.5) + 0.075 * landW + 0.05 * danceBounce;
    const hipY = HIP_Y - hipDrop;
    const hipSway = Math.sin(this.phase) * 0.022 * runMag - 0.03 * danceSide;
    this.hips.position.set(hipSway * 0.5, hipY, 0);
    this.hips.rotation.set(
      0,
      -Math.sin(this.phase) * 0.05 * runMag,
      Math.sin(this.phase) * 0.025 * runMag + 0.055 * danceSide,
    );
    this.legL.position.set(-LEG_X, hipY, 0);
    this.legR.position.set(LEG_X, hipY, 0);
    this.legL.rotation.set(hxL, 0, hzL);
    this.legR.rotation.set(hxR, 0, hzR);
    this.kneeL.rotation.x = kL;
    this.kneeR.rotation.x = kR;
    this.footL.rotation.set(-(hxL + kL) * 0.92, 0, -hzL * 0.8);
    this.footR.rotation.set(-(hxR + kR) * 0.92, 0, -hzR * 0.8);

    // Torso: breathing, lean, hip sway and shoulder counter-rotation.
    const kick = clamp(p.muzzleKick, 0, 1);
    const idleW = clamp(1 - speed / 1.4, 0, 1) * (1 - slideW) * (1 - airW) * (1 - cW * 0.5);
    const locoLean = -(0.05 + 0.14 * sprintW) * clamp(speed / WALK_SPEED, 0, 1.3) - 0.028 * aimW;
    let lean = locoLean;
    lean = lerp(lean, -0.22, cW);
    lean = lerp(lean, 0.24, slideW);
    lean = lerp(lean, -0.05, airW * 0.8);
    lean = lerp(lean, -0.14, landW * 0.7);
    lean += kick * 0.03;
    const bodyRoll =
      -0.07 * clamp(localRight / WALK_SPEED, -1, 1) * aimW +
      0.04 * slideW +
      Math.sin(this.phase) * 0.022 * runMag;
    const breath =
      (Math.sin(sim.time * 2.0) * 0.007 + Math.sin(sim.time * 1.07) * 0.003) * idleW +
      Math.sin(sim.time * 1.4) * 0.002;
    const runTwist = Math.sin(this.phase) * 0.085 * runMag;
    const twist = -(0.2 + 0.1 * aimW) + runTwist;
    this.shoulderL.set(-0.212, 0.494, -0.05 + 0.05 * aimW - 0.02 * sprintW);
    this.shoulderR.set(0.212, 0.494, 0.04);
    this.shoulderR.z += kick * 0.025;
    this.upper.position.set(hipSway, hipY + breath, kick * 0.014);
    this.upper.rotation.set(lean, twist, bodyRoll);

    // Head stabilizes against torso lean, twist and sway; tilts toward the stock when aiming.
    this.head.position.set(hipSway * 0.4, HEAD_PIVOT_Y + breath * 0.5, 0);
    this.head.rotation.set(
      -lean * 0.62 + 0.05 * cW + 0.04 * landW - 0.03 * aimW + Math.sin(sim.time * 1.9 + 0.4) * 0.01 * idleW,
      -twist * 0.82 + 0.1 * aimW + Math.sin(sim.time * 0.7) * 0.02 * idleW,
      -bodyRoll * 0.7 - 0.1 * aimW - runTwist * 0.3,
    );

    const tieSway =
      Math.sin(this.phase * 2) * 0.06 * clamp(runMag, 0, 1) + Math.sin(sim.time * 2.4) * 0.025 * idleW;
    this.tie.rotation.set(
      TIE_BASE_PITCH - lean * 0.7 + tieSway - kick * 0.05 + 0.08 * sprintW + 0.06 * landW,
      0,
      Math.sin(this.phase) * 0.05 * runMag - bodyRoll * 0.6,
    );

    // Taunt body language, layered on top of the locomotion pose.
    if (tw > 0.001) {
      if (tk === 1) {
        const chuckle = Math.abs(Math.sin(tauntT * 13.5));
        this.upper.rotation.x += (0.07 + 0.035 * chuckle) * tw;
        this.upper.position.y += 0.012 * chuckle * tw;
        this.head.rotation.x -= (0.14 + 0.05 * chuckle) * tw;
        this.head.rotation.z += 0.05 * Math.sin(tauntT * 6.7) * tw;
      } else if (tk === 2) {
        this.head.rotation.z -= 0.08 * tw;
        this.upper.rotation.z += 0.035 * Math.sin(tauntT * 4.2) * tw;
      } else if (tk === 3) {
        this.upper.rotation.y += 0.12 * danceSide;
        this.upper.rotation.z += 0.07 * danceSide;
        this.upper.position.y += 0.02 * danceBounce;
        this.head.rotation.z -= 0.07 * danceSide;
        this.head.rotation.y -= 0.06 * danceSide;
      } else if (tk === 4) {
        this.head.rotation.x -= 0.19 * tw;
        this.head.rotation.z += 0.03 * tw;
        this.upper.rotation.x += 0.03 * tw;
      }
      this.tie.rotation.z += Math.sin(tauntT * 5.5) * 0.05 * tw;
    }

    // Weapon swap flips the visible model while the weapon is at the bottom of its dip.
    let shownSlot: 0 | 1 = p.weaponSlot;
    let swapDip = 0;
    if (p.swapToSlot !== null) {
      const total = WEAPONS[p.swapToSlot].swapTime;
      const progress = clamp(1 - p.swapTimer / total, 0, 1);
      swapDip = Math.sin(Math.PI * progress);
      if (progress >= 0.5) shownSlot = p.swapToSlot;
    }
    if (shownSlot !== this.lastShownSlot) {
      this.lastShownSlot = shownSlot;
      this.weaponModels[0].group.visible = shownSlot === 0;
      this.weaponModels[1].group.visible = shownSlot === 1;
      this.flashMesh.position.copy(this.weaponModels[shownSlot].flashPos);
      this.flashMesh.visible = false;
      this.flashTimer = 0;
    }
    const model = this.weaponModels[shownSlot];

    // Reload: the old magazine slides out, the support hand dips to the belt, a fresh magazine rises in.
    let reloadDip = 0;
    let magBlend = 0;
    let magHandY = 0;
    let magHandX = 0;
    model.mag.position.copy(model.magPos);
    model.mag.rotation.set(model.magRotX, 0, 0);
    model.mag.visible = true;
    model.spareMag.position.copy(model.magPos);
    model.spareMag.rotation.set(model.magRotX, 0, 0);
    model.spareMag.visible = false;
    if (p.reloading) {
      const total = WEAPONS[p.weaponSlot].reloadTime;
      const progress = clamp(1 - p.reloadTimer / total, 0, 1);
      reloadDip = Math.pow(Math.sin(Math.PI * progress), 0.8);
      magBlend = smoothstep(0.03, 0.14, progress) * (1 - smoothstep(0.86, 0.97, progress));
      if (progress >= 0.06 && progress < 0.3) {
        const e = easeInQuad((progress - 0.06) / 0.24);
        model.mag.position.y -= 0.3 * e;
        model.mag.position.x -= 0.02 * e;
        model.mag.position.z += 0.03 * e;
        model.mag.rotation.x += 0.4 * e;
        model.mag.rotation.z += 0.25 * e;
        magHandY = -0.3 * e;
        magHandX = -0.02 * e;
      } else if (progress >= 0.3 && progress < 0.56) {
        model.mag.visible = false;
        magHandY = -0.34;
        magHandX = -0.04;
      } else if (progress >= 0.56 && progress < 0.9) {
        const e = easeOutCubic((progress - 0.56) / 0.34);
        model.mag.visible = false;
        model.spareMag.visible = true;
        model.spareMag.position.y -= 0.3 * (1 - e);
        model.spareMag.position.x -= 0.03 * (1 - e);
        model.spareMag.position.z += 0.03 * (1 - e);
        model.spareMag.rotation.x += 0.35 * (1 - e);
        model.spareMag.rotation.z += 0.2 * (1 - e);
        magHandY = -0.3 * (1 - e);
        magHandX = -0.03 * (1 - e);
      } else if (progress >= 0.9) {
        model.spareMag.visible = false;
      }
    }

    // Blaster anchor in upper-body space. The weapon counter-rotates the chest twist so
    // the muzzle stays near the aim line: low-ready at the right side, shouldered when aiming.
    const aimW0 = aimW;
    let wx = lerp(0.125, 0.1, aimW0);
    let wy = lerp(0.405, 0.53, aimW0);
    let wz = lerp(-0.12, -0.15, aimW0);
    let wPitch = lerp(0.24, 0.02, aimW0);
    let worldYaw = lerp(-0.1, -0.18, aimW0);
    let wRoll = lerp(-0.12, 0.0, aimW0);

    wy -= 0.02 * sprintW;
    wz += 0.015 * sprintW;
    wPitch += 0.24 * sprintW;
    worldYaw -= 0.05 * sprintW;

    wy += 0.01 * cW;
    wPitch += 0.02 * cW;
    wy += 0.06 * slideW;
    wz += 0.02 * slideW;
    worldYaw = lerp(worldYaw, -0.08, slideW);
    wPitch += 0.05 * slideW;
    wy += 0.012 * airW;
    wy -= 0.014 * landW;
    wPitch += 0.03 * landW;

    const swayW = speedNorm * (1 - slideW) * (1 - cW) * (1 - airW);
    wy += (Math.abs(Math.sin(this.phase)) * 0.018 - 0.005) * swayW * (1 - aimW0 * 0.55);
    wx += Math.sin(this.phase) * 0.012 * swayW * (1 - aimW0 * 0.7);
    wRoll += Math.sin(this.phase) * 0.05 * swayW;
    wPitch += Math.sin(this.phase * 2) * 0.018 * swayW;

    wPitch += clamp(p.pitch * 0.55, -0.5, 0.32) * (0.35 + 0.65 * aimW0);

    // Recoil: the blaster kicks back and up, the chest and shoulder absorb it.
    wz += kick * 0.055;
    wy += kick * 0.008;
    wPitch += kick * 0.095;
    wRoll += kick * 0.022;

    // Reload: roll the weapon to expose the magazine well while the support hand works the swap.
    wy -= reloadDip * 0.06;
    wz += reloadDip * 0.06;
    wx -= reloadDip * 0.07;
    wPitch += reloadDip * 0.2;
    wRoll -= reloadDip * 0.5;
    worldYaw += reloadDip * 0.4;

    // Swap: the same cross-body swing with a deeper dip; the model flips at mid-swing.
    wy -= swapDip * 0.08;
    wz += swapDip * 0.06;
    wx -= swapDip * 0.04;
    worldYaw += swapDip * 0.5;
    wPitch += swapDip * 0.2;
    wRoll -= swapDip * 0.3;

    // Taunts carry the blaster one-handed out to the right side: it never crosses torso or face.
    if (tw > 0.001) {
      let tx = 0.37;
      let ty = 0.44;
      let tz = -0.02;
      let tPitch = 0.46;
      let tYaw = -0.5;
      let tRoll = 0.2;
      if (tk === 1) {
        const chuckle = Math.abs(Math.sin(tauntT * 13.5));
        tx = 0.37 + 0.02 * chuckle;
        ty = 0.44 + 0.025 * chuckle;
        tPitch = 0.42 + 0.08 * chuckle;
      } else if (tk === 2) {
        tx = 0.36;
        ty = 0.43;
        tPitch = 0.36;
        tYaw = -0.35;
        tRoll = 0.12;
      } else if (tk === 3) {
        const bi = Math.floor(danceBeat);
        const e = smoothstep(0.72, 1, danceBeat - bi);
        const i0 = ((bi % 4) + 4) % 4;
        const i1 = (i0 + 1) % 4;
        const a = DANCE_WEAPON[i0];
        const b = DANCE_WEAPON[i1];
        tx = lerp(a[0], b[0], e);
        ty = lerp(a[1], b[1], e) + 0.02 * danceBounce;
        tz = lerp(a[2], b[2], e);
        tPitch = lerp(a[3], b[3], e);
        tYaw = lerp(a[4], b[4], e);
        tRoll = lerp(a[5], b[5], e);
      } else if (tk === 4) {
        tx = 0.33;
        ty = 0.33;
        tz = 0;
        tPitch = 0.62;
        tYaw = -0.5;
        tRoll = -0.2;
      }
      wx = lerp(wx, tx, tw);
      wy = lerp(wy, ty, tw);
      wz = lerp(wz, tz, tw);
      wPitch = lerp(wPitch, tPitch, tw);
      worldYaw = lerp(worldYaw, tYaw, tw);
      wRoll = lerp(wRoll, tRoll, tw);
    }

    const wYaw = worldYaw - twist;
    this.weaponRig.position.set(wx, wy, wz);
    this.weaponRig.rotation.set(wPitch, wYaw, wRoll);

    this.head.rotation.x -= reloadDip * 0.16 + swapDip * 0.1;

    // Both hands stay on the blaster. During reload the support hand follows the magazine.
    const wq = this.weaponRig.quaternion;
    this.gripRTarget.copy(model.gripR).applyQuaternion(wq).add(this.weaponRig.position);
    this.gripLTarget.copy(model.gripL).applyQuaternion(wq).add(this.weaponRig.position);
    if (magBlend > 0.001) {
      this.magTarget.copy(model.magPos);
      this.magTarget.x += magHandX;
      this.magTarget.y += magHandY;
      this.magTarget.applyQuaternion(wq).add(this.weaponRig.position);
      this.gripLTarget.lerp(this.magTarget, magBlend);
    }

    // Taunts: the support hand leaves the blaster for the gag (IK keeps it reachable).
    if (tw > 0.001) {
      if (tk === 1) {
        const chuckle = Math.abs(Math.sin(tauntT * 13.5));
        this.tauntTarget.set(-0.25, 0.63 + 0.055 * chuckle, -0.57);
      } else if (tk === 2) {
        this.tauntTarget.set(
          -0.36 + 0.1 * Math.sin(tauntT * 18.85),
          0.86 + 0.02 * Math.sin(tauntT * 3.1),
          -0.06,
        );
      } else if (tk === 3) {
        const bi = Math.floor(danceBeat);
        const e = smoothstep(0.72, 1, danceBeat - bi);
        const i0 = ((bi % 4) + 4) % 4;
        const i1 = (i0 + 1) % 4;
        const a = DANCE_HAND[i0];
        const b = DANCE_HAND[i1];
        this.tauntTarget.set(lerp(a[0], b[0], e), lerp(a[1], b[1], e), lerp(a[2], b[2], e));
      } else {
        this.tauntTarget.set(-0.09, 0.5 + Math.sin(tauntT * 2.2) * 0.006, -0.3);
      }
      this.gripLTarget.lerp(this.tauntTarget, tw);
    }

    this.reachError = 0;
    this.solveArm(this.upperArmR, this.foreArmR, this.shoulderR, this.gripRTarget, this.poleR);
    this.solveArm(this.upperArmL, this.foreArmL, this.shoulderL, this.gripLTarget, this.poleL);
    this.lastReachError = this.reachError;
    this.lastReloadDip = reloadDip;
    this.lastSwapDip = swapDip;

    // Root placement and exact foot contact: the lowest sole corner sits at the player's feet height.
    this.root.position.set(px, py, pz);
    this.root.rotation.set(0, this.bodyYaw, 0);
    this.root.updateMatrixWorld(true);
    let lowest = Infinity;
    for (const marker of this.soleMarkers) {
      marker.getWorldPosition(this.groundVec);
      if (this.groundVec.y < lowest) lowest = this.groundVec.y;
    }
    if (Number.isFinite(lowest)) {
      this.root.position.y = py + (py - lowest);
    }
    this.nameplate.position.set(this.root.position.x, this.root.position.y + 2.14, this.root.position.z);
    this.updateMemeFx(sim, tw, tk);

    if (this.flashTimer > 0) {
      this.flashTimer -= frameDt;
      if (this.flashTimer <= 0) {
        this.flashTimer = 0;
        this.flashMesh.visible = false;
      } else {
        this.flashMesh.scale.setScalar(this.flashBase * (0.7 + this.flashTimer * 7));
        this.flashMesh.rotation.z = this.flashRot;
      }
    }

    if (slideW > 0.55) this.lastPose = "slide";
    else if (airW > 0.55) this.lastPose = "air";
    else if (aimW > 0.6) this.lastPose = "aim";
    else if (sprintW > 0.5 && speed > 0.6) this.lastPose = "sprint";
    else if (speed > 0.5) this.lastPose = "run";
    else if (cW > 0.55) this.lastPose = "crouch";
    else this.lastPose = "idle";
  }

  /**
   * Presentation pose for the loadout inspect stage: stands at the origin, rotated by yaw
   * (radians), facing +Z (toward a camera placed at +Z). pitch tilts the upper body subtly.
   * Feet stay grounded on y = 0.
   */
  updateInspect(yaw: number, pitch: number, time: number): void {
    this.nameplate.visible = false;
    this.hideMemeFx();
    const t = time;
    const breath = Math.sin(t * 1.5) * 0.004 + Math.sin(t * 0.7 + 1.2) * 0.002;
    const lean = -0.03 - pitch * 0.35 + Math.sin(t * 0.6) * 0.006;
    const twist = -0.2;
    const roll = 0.015 * Math.sin(t * 0.7 + 0.4);
    const hipY = HIP_Y;
    this.lastCrouchW = 0;
    this.lastPose = "inspect";
    this.hips.position.set(0.004 * Math.sin(t * 0.6), hipY, 0);
    this.hips.rotation.set(0, 0, 0);
    this.legL.position.set(-LEG_X, hipY, 0);
    this.legR.position.set(LEG_X, hipY, 0);
    this.legL.rotation.set(0.05, 0, -0.055);
    this.legR.rotation.set(-0.07, 0, 0.05);
    this.kneeL.rotation.x = -0.1;
    this.kneeR.rotation.x = -0.06;
    this.footL.rotation.set(0.05, 0, 0.047);
    this.footR.rotation.set(0.13, 0, -0.045);
    this.upper.position.set(0, hipY + breath, 0);
    this.upper.rotation.set(lean, twist, roll);
    this.shoulderL.set(-0.212, 0.494, -0.045);
    this.shoulderR.set(0.212, 0.494, 0.04);
    this.head.position.set(0, HEAD_PIVOT_Y, 0);
    this.head.rotation.set(0.02 - lean * 0.4, 0.16 + Math.sin(t * 0.45) * 0.03, -roll * 0.6);
    this.tie.rotation.set(
      TIE_BASE_PITCH - lean * 0.5 + Math.sin(t * 1.3) * 0.02,
      0,
      -roll * 0.5 + Math.sin(t * 0.8) * 0.02,
    );

    const model = this.weaponModels[0];
    this.weaponModels[0].group.visible = true;
    this.weaponModels[1].group.visible = false;
    this.lastShownSlot = 0;
    model.mag.position.copy(model.magPos);
    model.mag.rotation.set(model.magRotX, 0, 0);
    model.mag.visible = true;
    model.spareMag.visible = false;
    this.flashMesh.visible = false;
    const aimW = 0.28;
    const wx = lerp(0.125, 0.1, aimW) + Math.sin(t * 0.5) * 0.003;
    const wy = lerp(0.405, 0.53, aimW) + breath + Math.sin(t * 0.7) * 0.004;
    const wz = lerp(-0.12, -0.15, aimW);
    const wPitch = lerp(0.24, 0.02, aimW) - 0.04 + Math.sin(t * 0.9) * 0.008;
    const worldYaw = lerp(-0.1, -0.18, aimW) - 0.08;
    const wRoll = lerp(-0.12, 0, aimW);
    this.weaponRig.position.set(wx, wy, wz);
    this.weaponRig.rotation.set(wPitch, worldYaw - twist, wRoll);
    const wq = this.weaponRig.quaternion;
    this.gripRTarget.copy(model.gripR).applyQuaternion(wq).add(this.weaponRig.position);
    this.gripLTarget.copy(model.gripL).applyQuaternion(wq).add(this.weaponRig.position);
    this.reachError = 0;
    this.solveArm(this.upperArmR, this.foreArmR, this.shoulderR, this.gripRTarget, this.poleR);
    this.solveArm(this.upperArmL, this.foreArmL, this.shoulderL, this.gripLTarget, this.poleL);
    this.lastReachError = this.reachError;

    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, Math.PI + yaw, 0);
    this.root.updateMatrixWorld(true);
    let lowest = Infinity;
    for (const marker of this.soleMarkers) {
      marker.getWorldPosition(this.groundVec);
      if (this.groundVec.y < lowest) lowest = this.groundVec.y;
    }
    if (Number.isFinite(lowest)) this.root.position.y = -lowest;
  }

  flashMuzzle(weapon: WeaponId): void {
    const model = this.weaponModels[weapon === "rifle" ? 0 : 1];
    this.flashMesh.position.copy(model.flashPos);
    this.flashTimer = 0.06;
    this.flashBase = 0.86 + Math.random() * 0.34;
    this.flashRot = Math.random() * Math.PI * 2;
    this.flashMesh.visible = true;
    this.flashMesh.rotation.z = this.flashRot;
    this.flashMesh.scale.setScalar(this.flashBase * 1.1);
  }

  getDebug(camera: THREE.PerspectiveCamera): CharacterDebugStats {
    const flashVisible = this.flashMesh.visible;
    this.flashMesh.visible = false;
    // Meme FX (speed lines, mic prop, FX sprites, laser halo) never count toward the measured body box.
    const fxAttached = this.fx.parent === this.root;
    if (fxAttached) this.root.remove(this.fx);
    const laserParent = this.laserEyes.parent;
    if (laserParent) laserParent.remove(this.laserEyes);
    this.root.updateMatrixWorld(true);
    const box = this.boxScratch.setFromObject(this.root);
    if (fxAttached) this.root.add(this.fx);
    if (laserParent) laserParent.add(this.laserEyes);
    this.flashMesh.visible = flashVisible;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < 8; i++) {
      this.projVec
        .set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
        .project(camera);
      if (this.projVec.x < minX) minX = this.projVec.x;
      if (this.projVec.x > maxX) maxX = this.projVec.x;
      if (this.projVec.y < minY) minY = this.projVec.y;
      if (this.projVec.y > maxY) maxY = this.projVec.y;
    }

    let soleLow = Infinity;
    for (const marker of this.soleMarkers) {
      marker.getWorldPosition(this.groundVec);
      if (this.groundVec.y < soleLow) soleLow = this.groundVec.y;
    }

    return {
      pose: this.lastPose,
      height: round(box.max.y - box.min.y, 2),
      topY: round(box.max.y, 2),
      feetMinY: round(soleLow, 3),
      groundDelta: round(soleLow - this.lastPlayerY, 3),
      heightFraction: round((maxY - minY) / 2, 3),
      widthFraction: round((maxX - minX) / 2, 3),
      centerXFraction: round((minX + maxX) / 4 + 0.5, 3),
      centerYFraction: round(0.5 - (minY + maxY) / 4, 3),
      bodyYaw: round(this.bodyYaw, 3),
      weaponSlot: this.lastShownSlot,
      activeWeapon: this.weaponModels[this.lastShownSlot].id,
      reloadDip: round(this.lastReloadDip, 3),
      swapDip: round(this.lastSwapDip, 3),
      aimBlend: round(this.aimW, 2),
      sprintBlend: round(this.sprintW, 2),
      crouchBlend: round(this.lastCrouchW, 2),
      slideBlend: round(this.slideW, 2),
      airBlend: round(this.airW, 2),
      armReachError: round(this.lastReachError, 3),
      suitHex: hex(SUIT_HEX),
      tieHex: hex(this.identity.tie),
      armbandHex: hex(this.teamHex),
      hairStyle: this.identity.hairStyle,
      skinHex: hex(this.identity.skin),
      hairHex: hex(this.identity.hair),
      taunt: this.lastTaunt,
      redacted: this.lastRedacted,
      alterEgo: this.lastAlterEgo,
    };
  }

  dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    for (const root of [this.root, this.nameplate]) {
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) geometries.add(mesh.geometry);
        const mat = mesh.material;
        if (Array.isArray(mat)) mat.forEach((m) => materials.add(m));
        else if (mat) materials.add(mat);
      });
    }
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    this.nameplateTex.dispose();
    this.redactedTex.dispose();
    this.speechTex.dispose();
    this.micBurstTex.dispose();
  }
}
