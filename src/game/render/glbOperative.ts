import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Politician, Team } from "../../data/roster";
import { clamp } from "../math";
import { READING_TAUNT_LINE } from "../meme";
import type { PlayerState, SimulationState } from "../types";
import { WEAPONS, type WeaponId } from "../weapons";
import type { NameplateHandle } from "./nameplate";
import { instantiateOperative, type OperativeTemplate } from "./glbLoader";
import type { BaseCharacterDebugStats, HairStyle } from "./operativeTypes";

/**
 * GLB campaign operative: the delivered president models (meshopt-compressed public GLBs,
 * 34-bone rig, 14 clips at 30 fps, vertex colours only). Render-side only; every state is
 * read from SimulationState, and nothing here changes gameplay.
 *
 * Animation layout
 * - Base layer: a full-body pose ("idle", "run", "sprint", "aim_idle", "aim_walk", "crouch",
 *   "slide", "jump", "land", "taunt_wave", "taunt_dance", "knockout"). Each base clip is split
 *   into a lower-body half (Hips + legs + feet) and an upper-body half (Spine upward, arms,
 *   weapon bones). With no overlay the two halves play at equal weight, which is exactly the
 *   full clip; when an overlay plays, the upper half fades out so the overlay owns the torso.
 * - Overlay layer: masked upper-body clips ("fire", "reload", "aim") that run on top of the
 *   locomotion legs. That is how firing works while moving, how reloading keeps the run cycle,
 *   and how aiming at full aim speed keeps planted run feet under the aim pose.
 *
 * Only forward locomotion exists in the clips, so the character turns to face the aim direction
 * while aiming (the existing yaw rule) and strafing / backpedalling reuse the run or aim_walk
 * cycle; see README for the documented compromises.
 */

type PoseName =
  | "idle"
  | "run"
  | "sprint"
  | "aim_idle"
  | "aim_walk"
  | "crouch"
  | "slide"
  | "jump"
  | "land"
  | "taunt_wave"
  | "taunt_dance"
  | "knockout";

type OverlayName = "fire" | "reload" | "aim";

interface BaseActions {
  lower: THREE.AnimationAction;
  upper: THREE.AnimationAction;
}

const POSE_NAMES: readonly PoseName[] = [
  "idle",
  "run",
  "sprint",
  "aim_idle",
  "aim_walk",
  "crouch",
  "slide",
  "jump",
  "land",
  "taunt_wave",
  "taunt_dance",
  "knockout",
];

const LOOP_POSES = new Set<PoseName>([
  "idle",
  "run",
  "sprint",
  "aim_idle",
  "aim_walk",
  "crouch",
  "taunt_wave",
  "taunt_dance",
]);


/** Bones that make up the masked clips. Confetti bones stay out of both masks: they only move in knockout. */
const UPPER_BONES: ReadonlySet<string> = new Set([
  "Spine",
  "Chest",
  "Neck",
  "Head",
  "LeftShoulder",
  "LeftUpperArm",
  "LeftLowerArm",
  "LeftHand",
  "RightShoulder",
  "RightUpperArm",
  "RightLowerArm",
  "RightHand",
  "WeaponSocket",
  "BlasterMag",
  "LeftHandIK_Target",
]);

const LOWER_BONES: ReadonlySet<string> = new Set([
  "Hips",
  "LeftUpperLeg",
  "LeftLowerLeg",
  "LeftFoot",
  "RightUpperLeg",
  "RightLowerLeg",
  "RightFoot",
]);

const TEAM_HEX: Record<Team, number> = { red: 0xb3232a, blue: 0x1d4e9e };
const TIE_HEX: Record<string, number> = {
  "ronald-grump": 0xb3232a,
  "george-shrub": 0xb3232a,
  "joel-byden": 0x1d4e9e,
  "barry-obama": 0x1d4e9e,
};
const SKIN_HEX: Record<string, number> = {
  "ronald-grump": 0xecb489,
  "george-shrub": 0xe1b093,
  "joel-byden": 0xe8bea1,
  "barry-obama": 0x8a5a3d,
};
const HAIR_HEX: Record<string, number> = {
  "ronald-grump": 0xe8c258,
  "george-shrub": 0xbdb9b1,
  "joel-byden": 0xf2efe7,
  "barry-obama": 0x1c1826,
};
const HAIR_STYLE: Record<string, HairStyle> = {
  "ronald-grump": "sweep",
  "george-shrub": "crop",
  "joel-byden": "white",
  "barry-obama": "neat",
};

// Clip speeds from the delivery report (metres per second at timeScale 1, in place).
const RUN_CLIP_SPEED = 3.23;
const SPRINT_CLIP_SPEED = 4.54;
const AIM_WALK_CLIP_SPEED = 0.81;
// Gameplay constants mirrored for presentation timing only (simulation.ts owns the real values).
const SLIDE_TIME = 0.78;
const AIM_WALK_MAX_SPEED = 1.6; // faster aim movement keeps the run cycle and masks the aim pose on top
const SPRINT_CLIP_MIN = 6.0;
const LAND_MIN_TIME = 0.5;

// FX presentation constants (same gags as the primitive rig).
const MIC_FLASH_TIME = 0.7;
const BOOK_POS = new THREE.Vector3(0.0, 1.34, -0.36);
const BOOK_PITCH = -0.95;
const BOOK_YAW = 0.2;
const NAMEPLATE_Y = 2.1;
const REDACTED_PLATE_Y = 2.05;
const BUBBLE_Y = 2.74;
const FLASH_TIME = 0.06;
const RELOAD_TWIST = 0.62;

// Measured from the delivered blaster in WeaponSocket-local space (all four GLBs share it):
// the barrel runs along +Y of WeaponSocket, the tip sits at the end of the orange muzzle ring.
const RIFLE_TIP = new THREE.Vector3(-0.047, 0.352, 0.056);
const SCATTER_SCALE = 0.5;
const SCATTER_POS = new THREE.Vector3(-0.015, 0.02, 0.0);
const SCATTER_TIP = new THREE.Vector3(0, 0.06, -0.752); // Wave Scattergun barrel tip, gun-local
const FLASH_SCALE_RIFLE = 0.62;
const FLASH_SCALE_SCATTER = 1.04;

/** Arm-letter/speed streaks in root space, behind and beside the operative. */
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

const FORWARD = new THREE.Vector3(0, 0, -1);
const BORE_AXIS = new THREE.Vector3(0, 1, 0);
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

/* ------------------------------------------------------------------ */
/* Small geometry helpers (same shapes the primitive rig used for FX) */
/* ------------------------------------------------------------------ */

function rb(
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

/** Merge parts into one non-indexed geometry with positions + normals (FX only; GC'd once owned). */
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
  if (!merged) throw new Error("Could not merge operative FX geometry.");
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

/** Keep only the tracks of the bones in `keep`. Track names are "<BoneName>.position|quaternion|scale". */
function maskClip(clip: THREE.AnimationClip, keep: ReadonlySet<string>): THREE.AnimationClip {
  const tracks = clip.tracks.filter((track) => {
    const dot = track.name.lastIndexOf(".");
    return keep.has(track.name.slice(0, dot));
  });
  return new THREE.AnimationClip(`${clip.name}#mask`, clip.duration, tracks);
}

/* ------------------------------------------------------------------ */
/* Procedural Wave Scattergun (slot 2), matching the primitive design */
/* ------------------------------------------------------------------ */

interface ScattergunRig {
  group: THREE.Group;
  mag: THREE.Group;
  magRestPos: THREE.Vector3;
  magRestQuat: THREE.Quaternion;
  materials: THREE.MeshStandardMaterial[];
  geometries: THREE.BufferGeometry[];
}

function buildScattergun(teamHex: number): ScattergunRig {
  const creamMat = new THREE.MeshStandardMaterial({
    color: 0xf3ead7,
    roughness: 0.46,
    metalness: 0,
    emissive: 0x2a2418,
    emissiveIntensity: 0.22,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2b2a34, roughness: 0.42, metalness: 0.18 });
  const teamMat = new THREE.MeshStandardMaterial({
    color: teamHex,
    roughness: 0.42,
    metalness: 0,
    emissive: teamHex,
    emissiveIntensity: 0.16,
  });
  const orangeMat = new THREE.MeshStandardMaterial({
    color: 0xff7a2e,
    roughness: 0.46,
    metalness: 0,
    emissive: 0xff5a12,
    emissiveIntensity: 0.22,
  });

  // Wave Scattergun: chunky cream pump blaster with a wide orange-tipped choke.
  const cream: THREE.BufferGeometry[] = [
    rb(0.082, 0.122, 0.26, 0.024, 0, 0.024, -0.04),
    rb(0.07, 0.076, 0.28, 0.022, 0, 0.06, -0.34),
    rb(0.082, 0.078, 0.16, 0.022, 0, 0.004, -0.3),
    rb(0.062, 0.116, 0.24, 0.024, 0, 0.0, 0.22, -0.1),
    rb(0.05, 0.034, 0.15, 0.014, 0, 0.07, 0.2),
  ];
  const dark: THREE.BufferGeometry[] = [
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
  ];
  const team: THREE.BufferGeometry[] = [
    rb(0.088, 0.042, 0.12, 0.01, 0, 0.04, -0.04),
    rb(0.088, 0.03, 0.05, 0.01, 0, 0.004, -0.24),
    rb(0.067, 0.026, 0.05, 0.009, 0, 0.03, 0.27),
    cylY(0.013, 0.013, 0.052, 10, -0.052, 0.036, 0.0),
    cylY(0.013, 0.013, 0.052, 10, -0.052, 0.036, 0.034),
    cylY(0.013, 0.013, 0.052, 10, -0.052, 0.036, 0.068),
  ];
  const orange: THREE.BufferGeometry[] = [
    cylZ(0.031, 0.031, 0.075, 14, 0, 0.06, -0.642),
    cylZ(0.036, 0.036, 0.018, 14, 0, 0.06, -0.684),
    ellipsoid(0.009, 0, 0.124, -0.5, 1, 1, 1, 0, 0, 0, 8, 6),
    cylY(0.014, 0.014, 0.012, 10, -0.052, 0.013, 0.0),
    cylY(0.014, 0.014, 0.012, 10, -0.052, 0.013, 0.034),
    cylY(0.014, 0.014, 0.012, 10, -0.052, 0.013, 0.068),
  ];
  const magCream = [rb(0.052, 0.15, 0.095, 0.014, 0, 0, 0)];
  const magTeam = [rb(0.055, 0.028, 0.098, 0.01, 0, 0.012, 0)];
  const magDark = [rb(0.057, 0.024, 0.1, 0.008, 0, -0.08, 0)];

  const group = new THREE.Group();
  group.name = "WaveScattergun";
  const geometries: THREE.BufferGeometry[] = [];
  const addPart = (parts: THREE.BufferGeometry[], material: THREE.Material, castShadow: boolean, parent: THREE.Object3D): void => {
    const geometry = mergeParts(parts);
    geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    parent.add(mesh);
  };
  addPart(cream, creamMat, true, group);
  addPart(dark, darkMat, true, group);
  addPart(team, teamMat, true, group);
  addPart(orange, orangeMat, true, group);

  const mag = new THREE.Group();
  mag.name = "WaveScattergunMag";
  addPart(magCream, creamMat, false, mag);
  addPart(magTeam, teamMat, false, mag);
  addPart(magDark, darkMat, false, mag);
  const magRestPos = new THREE.Vector3(0, -0.1, -0.065);
  const magRestQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.16, 0, 0));
  mag.position.copy(magRestPos);
  mag.quaternion.copy(magRestQuat);
  group.add(mag);

  return {
    group,
    mag,
    magRestPos,
    magRestQuat,
    materials: [creamMat, darkMat, teamMat, orangeMat],
    geometries,
  };
}

/* ------------------------------------------------------------------ */
/* GLB operative                                                       */
/* ------------------------------------------------------------------ */

export class GlbOperative {
  readonly root = new THREE.Group();

  private readonly politician: Politician;
  private readonly teamWord: "Red" | "Blue";
  private readonly teamHex: number;
  private readonly model: THREE.Object3D;
  private readonly nameplate: THREE.Sprite;
  private readonly mixer: THREE.AnimationMixer;

  private readonly bones: Record<string, THREE.Bone> = {};
  private readonly accentRed: THREE.Object3D;
  private readonly accentBlue: THREE.Object3D;
  private readonly weaponSocket: THREE.Bone;

  // Base layer.
  private readonly baseActions = {} as Record<PoseName, BaseActions>;
  private readonly state: { cur: PoseName | null; prev: PoseName | null; blend: number; blendDur: number } = {
    cur: null,
    prev: null,
    blend: 1,
    blendDur: 0.001,
  };
  private readonly overlay: { cur: OverlayName | null; w: number } = { cur: null, w: 0 };

  // Overlay actions.
  private readonly fireAction: THREE.AnimationAction;
  private readonly reloadAction: THREE.AnimationAction;
  private readonly aimAction: THREE.AnimationAction;
  private readonly overlayActions: Record<OverlayName, THREE.AnimationAction>;

  // Weapons and muzzle.
  private readonly blasterParts: THREE.Object3D[] = [];
  private readonly stripeRed: THREE.Object3D;
  private readonly stripeBlue: THREE.Object3D;
  private readonly rifleMuzzle = new THREE.Group();
  private readonly scattergun: THREE.Group;
  private readonly scatterMuzzle = new THREE.Group();
  private readonly scatterMag: THREE.Group;
  private readonly scatterMats: THREE.MeshStandardMaterial[];
  private readonly scatterGeometries: THREE.BufferGeometry[];
  private readonly flashMesh: THREE.Mesh;
  private shownSlot: 0 | 1 = 0;
  private flashSlotScale = FLASH_SCALE_RIFLE;

  // Meme FX.
  private readonly fx = new THREE.Group();
  private readonly bodyMats: THREE.Material[] = [];
  private redactBars!: THREE.Mesh;
  private redactMat!: THREE.MeshBasicMaterial;
  private readonly laserEyes = new THREE.Group();
  private laserMat!: THREE.MeshBasicMaterial;
  private laserHaloMat!: THREE.MeshBasicMaterial;
  private speedLines!: THREE.Mesh;
  private speedMat!: THREE.MeshBasicMaterial;
  private readonly micProp = new THREE.Group();
  private micBurst!: THREE.Sprite;
  private micBurstTex!: THREE.CanvasTexture;
  private readonly book = new THREE.Group();
  private bookPageMat!: THREE.MeshStandardMaterial;
  private bookCoverMat!: THREE.MeshStandardMaterial;
  private speechBubble!: THREE.Sprite;
  private speechTex!: THREE.CanvasTexture;
  private nameplateRedacted!: THREE.Sprite;
  private redactedTex!: THREE.CanvasTexture;
  private readonly ownGeometries: THREE.BufferGeometry[] = [];
  private readonly ownMaterials: THREE.Material[] = [];
  private readonly ownTextures: THREE.Texture[] = [];

  private tauntW = 0;
  private tauntKind = 0;
  private lastTaunt = 0;
  private lastRedacted = false;
  private lastAlterEgo = false;

  // Presentation state.
  private bodyYaw = 0;
  private yawInit = false;
  private aimW = 0;
  private sprintW = 0;
  private slideW = 0;
  private airW = 0;
  private crouchW = 0;
  private wasAir = false;
  private landTimer = 0;
  private fireHold = 0;
  private knockout = false;
  private lastPose = "idle";
  private lastPlayerY = 0;
  private lastSimTime = -1;
  private lastReloadDip = 0;
  private lastSwapDip = 0;
  private lastClipLabel = "idle";
  private lastOverlayLabel = "";

  private flashTimer = 0;
  private flashBase = 1;
  private flashRot = 0;

  // Scratch.
  private readonly tmpQ1 = new THREE.Quaternion();
  private readonly tmpQ2 = new THREE.Quaternion();
  private readonly tmpQ3 = new THREE.Quaternion();
  private readonly tmpV = new THREE.Vector3();
  private readonly boxScratch = new THREE.Box3();
  private readonly boxPart = new THREE.Box3();
  private readonly projVec = new THREE.Vector3();

  constructor(politician: Politician, template: OperativeTemplate, nameplate: NameplateHandle) {
    this.politician = politician;
    this.teamWord = politician.team === "red" ? "Red" : "Blue";
    this.teamHex = TEAM_HEX[politician.team];
    this.nameplate = nameplate.sprite;

    const { scene, animations } = instantiateOperative(template);
    this.model = scene;
    this.root.name = "GlbOperative";
    this.root.add(scene);

    // Poses leave the rest bounds, so every mesh skips frustum culling (delivery report).
    scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
    });
    // Rest-pose world matrices for the attachments below (relative to WeaponSocket).
    this.root.updateMatrixWorld(true);

    const accentRed = scene.getObjectByName("TeamAccent_Red");
    const accentBlue = scene.getObjectByName("TeamAccent_Blue");
    const blaster = scene.getObjectByName("Blaster");
    const blasterMag = scene.getObjectByName("Blaster_Magazine");
    const stripeRed = scene.getObjectByName("Blaster_Stripe_Red");
    const stripeBlue = scene.getObjectByName("Blaster_Stripe_Blue");
    const weaponSocket = scene.getObjectByName("WeaponSocket");
    if (
      !accentRed ||
      !accentBlue ||
      !blaster ||
      !blasterMag ||
      !stripeRed ||
      !stripeBlue ||
      !weaponSocket ||
      !(weaponSocket as THREE.Bone).isBone
    ) {
      throw new Error("Operative GLB is missing its team accents, blaster or WeaponSocket bone.");
    }
    this.accentRed = accentRed;
    this.accentBlue = accentBlue;
    this.stripeRed = stripeRed;
    this.stripeBlue = stripeBlue;
    this.weaponSocket = weaponSocket as THREE.Bone;

    for (const name of [
      "Hips",
      "Spine",
      "Chest",
      "Neck",
      "Head",
      "LeftShoulder",
      "LeftUpperArm",
      "LeftLowerArm",
      "LeftHand",
      "RightShoulder",
      "RightUpperArm",
      "RightLowerArm",
      "RightHand",
      "WeaponSocket",
      "BlasterMag",
      "LeftHandIK_Target",
      "LeftUpperLeg",
      "LeftLowerLeg",
      "LeftFoot",
      "RightUpperLeg",
      "RightLowerLeg",
      "RightFoot",
    ]) {
      const bone = scene.getObjectByName(name);
      if (bone && (bone as THREE.Bone).isBone) this.bones[name] = bone as THREE.Bone;
    }

    // Blaster meshes (rifle slot): the Blaster group holds Blaster_1/Blaster_2, plus the magazine and stripes.
    this.blasterParts.push(blaster, blasterMag);

    this.mixer = new THREE.AnimationMixer(scene);
    const fire = this.buildClipActions(animations);
    this.fireAction = fire.fire;
    this.reloadAction = fire.reload;
    this.aimAction = fire.aim;
    this.overlayActions = { fire: this.fireAction, reload: this.reloadAction, aim: this.aimAction };

    // Baked scattergun + muzzle anchors + confetti puff.
    const scatter = buildScattergun(this.teamHex);
    this.scattergun = scatter.group;
    this.scatterMats = scatter.materials;
    this.scatterGeometries = scatter.geometries;
    this.scattergun.position.copy(SCATTER_POS);
    this.scattergun.quaternion.setFromUnitVectors(FORWARD, BORE_AXIS);
    this.scattergun.scale.setScalar(SCATTER_SCALE);
    this.weaponSocket.add(this.scattergun);
    this.scatterMuzzle.position.copy(SCATTER_TIP);
    this.scattergun.add(this.scatterMuzzle);
    this.scatterMag = scatter.mag;

    // The scattergun magazine rides the BlasterMag bone, so the GLB reload clip still moves it with the left hand.
    const socketInverse = new THREE.Matrix4().copy(this.weaponSocket.matrixWorld).invert();
    const magBone = this.bones.BlasterMag;
    const boneRest = new THREE.Matrix4().multiplyMatrices(socketInverse, magBone.matrixWorld);
    const socketFromScatter = new THREE.Matrix4().compose(
      this.scattergun.position,
      this.scattergun.quaternion,
      this.scattergun.scale,
    );
    const scatterFromMag = new THREE.Matrix4().compose(scatter.magRestPos, scatter.magRestQuat, new THREE.Vector3(1, 1, 1));
    const magLocal = boneRest.clone().invert().multiply(socketFromScatter).multiply(scatterFromMag);
    magLocal.decompose(this.scatterMag.position, this.scatterMag.quaternion, this.scatterMag.scale);
    magBone.add(this.scatterMag);

    // Rifle muzzle rides WeaponSocket at the measured barrel tip; the bore runs along +Y there.
    this.rifleMuzzle.name = "RifleMuzzle";
    this.rifleMuzzle.position.copy(RIFLE_TIP);
    this.rifleMuzzle.quaternion.setFromUnitVectors(FORWARD, BORE_AXIS);
    this.weaponSocket.add(this.rifleMuzzle);
    this.flashMesh = this.makeFlash();
    this.ownGeometries.push(this.flashMesh.geometry);
    this.ownMaterials.push(this.flashMesh.material as THREE.Material);
    this.rifleMuzzle.add(this.flashMesh);
    this.flashMesh.visible = false;

    // Meme layer props, then team colour and weapon-slot visibility.
    this.buildMemeFx();
    this.applyTeamAndSlot(0);

    // Start on the idle pose so the first rendered frame is never a bind-pose frame.
    this.enterPose("idle", 0.001);
    this.applyWeights();
    this.mixer.update(0);
  }

  /* ---------------------------- setup ---------------------------- */

  private buildClipActions(animations: THREE.AnimationClip[]): { fire: THREE.AnimationAction; reload: THREE.AnimationAction; aim: THREE.AnimationAction } {
    const byName = new Map<string, THREE.AnimationClip>();
    for (const clip of animations) byName.set(clip.name, clip);

    for (const name of POSE_NAMES) {
      const clip = byName.get(name);
      if (!clip) throw new Error(`Operative GLB is missing the "${name}" clip.`);
      const lower = this.mixer.clipAction(maskClip(clip, LOWER_BONES));
      const upper = this.mixer.clipAction(maskClip(clip, UPPER_BONES));
      const loop = LOOP_POSES.has(name);
      for (const action of [lower, upper]) {
        action.setEffectiveWeight(0);
        action.enabled = true;
        if (loop) {
          action.setLoop(THREE.LoopRepeat, Infinity);
          action.clampWhenFinished = false;
          action.paused = false;
        } else {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
          // Slide is driven from the sim's slide timer; jump, land and knockout play on their own clock.
          action.paused = name === "slide";
        }
        action.play();
      }
      this.baseActions[name] = { lower, upper };
    }

    const masked = (name: string, loop: boolean, paused: boolean): THREE.AnimationAction => {
      const clip = byName.get(name);
      if (!clip) throw new Error(`Operative GLB is missing the "${name}" clip.`);
      const action = this.mixer.clipAction(maskClip(clip, UPPER_BONES));
      action.setEffectiveWeight(0);
      action.enabled = true;
      action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      action.clampWhenFinished = !loop;
      action.paused = paused;
      action.play();
      return action;
    };
    return {
      fire: masked("fire", false, false),
      reload: masked("reload", false, true),
      aim: masked("aim_idle", true, false),
    };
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

  private buildMemeFx(): void {
    this.fx.name = "OperativeFx";
    this.root.add(this.fx);

    // Every material on the GLB meshes (plus the scattergun) ghosts out for Redacted Files.
    const mats = new Set<THREE.Material>();
    this.model.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const material = mesh.material;
      if (Array.isArray(material)) material.forEach((entry) => mats.add(entry));
      else if (material) mats.add(material);
    });
    for (const material of this.scatterMats) mats.add(material);
    this.bodyMats.push(...mats);

    const track = <T extends THREE.BufferGeometry>(geometry: T): T => {
      this.ownGeometries.push(geometry);
      return geometry;
    };
    const trackMat = <T extends THREE.Material>(material: T): T => {
      this.ownMaterials.push(material);
      return material;
    };

    // --- Redacted Files: black bars over the eyes, riding on the Head bone. ---
    this.redactMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x08080b, toneMapped: false }));
    const bars = track(
      mergeParts([rb(0.092, 0.044, 0.02, 0.004, -0.052, 0, 0), rb(0.092, 0.044, 0.02, 0.004, 0.052, 0, 0)]),
    );
    this.redactBars = new THREE.Mesh(bars, this.redactMat);
    this.redactBars.castShadow = false;
    this.redactBars.receiveShadow = false;
    this.redactBars.position.set(0, 0.142, -0.196);
    this.redactBars.visible = false;
    this.redactBars.renderOrder = 2;
    this.bones.Head.add(this.redactBars);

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
    this.ownTextures.push(this.redactedTex);
    this.nameplateRedacted = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.redactedTex,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.ownMaterials.push(this.nameplateRedacted.material as THREE.Material);
    this.nameplateRedacted.scale.set(1.34, 0.335, 1);
    this.nameplateRedacted.position.set(0, REDACTED_PLATE_Y, 0);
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
    this.ownTextures.push(this.speechTex);
    this.speechBubble = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.speechTex,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        opacity: 0,
      }),
    );
    this.ownMaterials.push(this.speechBubble.material as THREE.Material);
    this.speechBubble.scale.set(2.3, 0.9, 1);
    this.speechBubble.position.set(0, BUBBLE_Y, 0);
    this.speechBubble.renderOrder = 6;
    this.speechBubble.visible = false;
    this.fx.add(this.speechBubble);

    // --- Alter-Ego Laser Eyes: additive eye glows, forward beams and a soft head halo. ---
    this.laserMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: this.teamHex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    );
    this.laserHaloMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: this.teamHex,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    );
    const eyeParts = [
      ellipsoid(0.034, -0.05, 0, 0, 1.15, 0.85, 0.4, 0, 0, 0, 10, 6),
      ellipsoid(0.034, 0.05, 0, 0, 1.15, 0.85, 0.4, 0, 0, 0, 10, 6),
      cylZ(0.023, 0.006, 0.55, 8, -0.05, 0, -0.33),
      cylZ(0.023, 0.006, 0.55, 8, 0.05, 0, -0.33),
    ];
    const eyesMesh = new THREE.Mesh(track(mergeParts(eyeParts)), this.laserMat);
    eyesMesh.castShadow = false;
    eyesMesh.receiveShadow = false;
    eyesMesh.renderOrder = 3;
    const halo = new THREE.Mesh(
      track(ellipsoid(0.2, 0, -0.027, 0.168, 0.9, 1.06, 0.95, 0, 0, 0, 14, 10)),
      this.laserHaloMat,
    );
    halo.castShadow = false;
    halo.receiveShadow = false;
    halo.renderOrder = 2;
    this.laserEyes.add(eyesMesh, halo);
    this.laserEyes.position.set(0, 0.146, -0.2);
    this.laserEyes.visible = false;
    this.bones.Head.add(this.laserEyes);

    // Speed lines: one merged additive mesh behind/beside the operative, sliding along Y.
    this.speedMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: this.teamHex,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    );
    const streaks: THREE.BufferGeometry[] = [];
    for (const [x, y, z, len, rz] of SPEED_STREAKS) {
      streaks.push(rb(0.03, len, 0.03, 0.01, x, y, z, 0, 0, rz));
    }
    this.speedLines = new THREE.Mesh(track(mergeParts(streaks)), this.speedMat);
    this.speedLines.castShadow = false;
    this.speedLines.receiveShadow = false;
    this.speedLines.visible = false;
    this.speedLines.renderOrder = 3;
    this.fx.add(this.speedLines);

    // --- Debate Mic: giant microphone prop with a starburst that pops in for 0.7 s. ---
    const micDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262430, roughness: 0.45, metalness: 0.25 }));
    const micMetalMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xa7adba, roughness: 0.28, metalness: 0.8 }));
    const micTeamMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: this.teamHex,
        roughness: 0.42,
        metalness: 0,
        emissive: this.teamHex,
        emissiveIntensity: 0.16,
      }),
    );
    const propMesh = (geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };
    this.micProp.add(
      propMesh(
        track(
          mergeParts([
            cylY(0.027, 0.034, 0.6, 12, 0, 0.3, 0),
            cylY(0.056, 0.044, 0.055, 12, 0, 0.615, 0),
            cylY(0.036, 0.036, 0.05, 12, 0, 0.02, 0),
          ]),
        ),
        micDarkMat,
      ),
      propMesh(track(cylY(0.04, 0.04, 0.1, 12, 0, 0.12, 0)), micTeamMat),
      propMesh(track(ellipsoid(0.145, 0, 0.79, 0, 1, 1.06, 1, 0, 0, 0, 16, 12)), micMetalMat),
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
    this.micProp.add(propMesh(track(mergeParts(ringParts)), micDarkMat));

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
    this.ownTextures.push(this.micBurstTex);
    this.micBurst = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.micBurstTex,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        opacity: 0.9,
      }),
    );
    this.ownMaterials.push(this.micBurst.material as THREE.Material);
    this.micBurst.scale.set(1, 1, 1);
    this.micBurst.position.set(-0.08, 0.62, 0.12);
    this.micProp.add(this.micBurst);
    this.micProp.visible = false;
    this.fx.add(this.micProp);

    // --- Deadpan reading: a tiny open book held in front of the operative. ---
    this.bookPageMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf3ead7,
        roughness: 0.82,
        metalness: 0,
        emissive: 0x241f16,
        emissiveIntensity: 0.25,
      }),
    );
    this.bookCoverMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7a1f2a, roughness: 0.55, metalness: 0.05 }));
    const bookMesh = (parts: THREE.BufferGeometry[], material: THREE.Material): THREE.Mesh => propMesh(track(mergeParts(parts)), material);
    this.book.add(
      bookMesh(
        [
          rb(0.112, 0.165, 0.02, 0.004, -0.057, 0, 0, 0, 0, -0.14),
          rb(0.112, 0.165, 0.02, 0.004, 0.057, 0, 0, 0, 0, 0.14),
        ],
        this.bookPageMat,
      ),
      bookMesh([rb(0.255, 0.19, 0.014, 0.005, 0, 0, 0.018), rb(0.022, 0.195, 0.036, 0.007, 0, 0, 0.006)], this.bookCoverMat),
    );
    this.book.visible = false;
    this.fx.add(this.book);
  }

  /* ----------------------------- weapons ----------------------------- */

  private applyTeamAndSlot(slot: 0 | 1): void {
    const mine = this.teamWord;
    this.accentRed.visible = mine === "Red";
    this.accentBlue.visible = mine === "Blue";
    for (const part of this.blasterParts) part.visible = slot === 0;
    this.stripeRed.visible = mine === "Red" && slot === 0;
    this.stripeBlue.visible = mine === "Blue" && slot === 0;
    this.scattergun.visible = slot === 1;

    const anchor = slot === 0 ? this.rifleMuzzle : this.scatterMuzzle;
    if (this.flashMesh.parent !== anchor) anchor.add(this.flashMesh);
    this.flashMesh.position.set(0, 0, 0);
    this.flashSlotScale = slot === 0 ? FLASH_SCALE_RIFLE : FLASH_SCALE_SCATTER;
  }

  /** Muzzle position of the weapon in hand, from the actual barrel tip (rifle or scattergun). */
  getMuzzleWorld(target: THREE.Vector3): THREE.Vector3 {
    const anchor = this.shownSlot === 0 ? this.rifleMuzzle : this.scatterMuzzle;
    return anchor.getWorldPosition(target);
  }

  /** Fires the upper-body fire pose (0.333 s, starts and ends on the aim pose) and the muzzle puff. */
  flashMuzzle(_weapon: WeaponId): void {
    this.fireHold = this.fireAction.getClip().duration;
    this.fireAction.reset();
    this.fireAction.paused = false;
    this.fireAction.play();

    this.flashTimer = FLASH_TIME;
    this.flashBase = 0.86 + Math.random() * 0.34;
    this.flashRot = Math.random() * Math.PI * 2;
    this.flashMesh.visible = true;
    this.flashMesh.rotation.set(0, 0, this.flashRot);
    this.flashMesh.scale.setScalar(this.flashBase * this.flashSlotScale * 1.1);
  }

  /* --------------------------- pose machine -------------------------- */

  private choosePose(p: PlayerState, speed: number, aiming: boolean): PoseName {
    if (p.sliding) return "slide";
    if (!p.grounded) return "jump";
    if (this.landTimer > 0 && speed < AIM_WALK_MAX_SPEED) return "land";
    if (p.taunt === 2 && speed < 2.5) return "taunt_wave";
    if (p.taunt === 3 && speed < 2.5) return "taunt_dance";
    if (p.crouchBlend > 0.55) return "crouch";
    if (aiming) {
      if (speed < 0.35) return "aim_idle";
      return speed > AIM_WALK_MAX_SPEED ? "run" : "aim_walk";
    }
    if (speed > 0.35) return p.sprinting && speed > SPRINT_CLIP_MIN ? "sprint" : "run";
    return "idle";
  }

  private fadeFor(next: PoseName, prev: PoseName | null): number {
    if (prev === null) return 0.001;
    if (next === "slide" || next === "jump" || next === "land" || next === "knockout") return 0.08;
    if (prev === "slide" || prev === "jump" || prev === "land" || prev === "knockout") return 0.12;
    if (next === "taunt_wave" || next === "taunt_dance" || prev === "taunt_wave" || prev === "taunt_dance") return 0.2;
    if ((next === "run" && prev === "sprint") || (next === "sprint" && prev === "run")) return 0.16;
    return 0.12;
  }

  private enterPose(name: PoseName, fade: number): void {
    const s = this.state;
    if (s.cur === name) return;
    s.prev = s.cur;
    s.cur = name;
    s.blend = s.prev === null ? 1 : 0;
    s.blendDur = Math.max(0.001, fade);
    if (name === "jump" || name === "land" || name === "knockout") {
      const acts = this.baseActions[name];
      for (const action of [acts.lower, acts.upper]) {
        action.reset();
        action.paused = false;
        action.play();
      }
    }
  }

  private rearmActions(): void {
    for (const name of POSE_NAMES) {
      const acts = this.baseActions[name];
      for (const action of [acts.lower, acts.upper]) {
        action.reset();
        action.setEffectiveWeight(0);
        action.paused = !LOOP_POSES.has(name) && name === "slide";
        action.play();
      }
    }
    for (const action of [this.fireAction, this.reloadAction, this.aimAction]) {
      action.reset();
      action.setEffectiveWeight(0);
      action.play();
    }
    this.reloadAction.paused = true;
  }

  /** QA/M1 hook: plays the knockout clip (once, hold) presentation-only. The arena has no player knockout. */
  playKnockout(): boolean {
    const acts = this.baseActions.knockout;
    this.knockout = true;
    this.state.prev = null;
    this.state.cur = "knockout";
    this.state.blend = 1;
    this.state.blendDur = 0.001;
    this.overlay.cur = null;
    this.overlay.w = 0;
    this.fireHold = 0;
    this.landTimer = 0;
    for (const action of [acts.lower, acts.upper]) {
      action.reset();
      action.paused = false;
      action.play();
    }
    this.applyWeights();
    this.mixer.update(0);
    return true;
  }

  /**
   * Clears the knockout hold the way a respawn should: the mixer is reset (not crossfaded) so the
   * held confetti bones and the fall pose never blend back through the body.
   */
  resetKnockout(): boolean {
    if (!this.knockout) return false;
    this.knockout = false;
    this.mixer.stopAllAction();
    this.rearmActions();
    this.state.cur = null;
    this.state.prev = null;
    this.state.blend = 1;
    this.enterPose("idle", 0.001);
    this.applyWeights();
    this.mixer.update(0);
    return true;
  }

  private applyWeights(): void {
    const s = this.state;
    const ov = this.overlay;
    const ow = ov.cur ? ov.w : 0;
    let wCur = 0;
    let wPrev = 0;
    if (s.cur) {
      if (s.prev) {
        const t = smoothstep(0, 1, clamp(s.blend, 0, 1));
        wCur = t;
        wPrev = 1 - t;
      } else {
        wCur = 1;
      }
    }
    for (const name of POSE_NAMES) {
      const acts = this.baseActions[name];
      const w = name === s.cur ? wCur : name === s.prev ? wPrev : 0;
      acts.lower.setEffectiveWeight(w);
      acts.upper.setEffectiveWeight(w * (1 - ow));
    }
    for (const name of ["fire", "reload", "aim"] as const) {
      this.overlayActions[name].setEffectiveWeight(name === ov.cur ? ow : 0);
    }
  }

  /** Root-space rotation applied on top of the current clip pose (used by the prop-only taunts). */
  private rotateBoneRoot(bone: THREE.Bone | undefined, axis: THREE.Vector3, angle: number): void {
    if (!bone || !bone.parent || Math.abs(angle) < 1e-5) return;
    bone.parent.getWorldQuaternion(this.tmpQ1);
    this.root.getWorldQuaternion(this.tmpQ2);
    this.tmpV.copy(axis).applyQuaternion(this.tmpQ2).applyQuaternion(this.tmpQ1.invert()).normalize();
    this.tmpQ3.setFromAxisAngle(this.tmpV, angle);
    bone.quaternion.premultiply(this.tmpQ3);
  }

  private applyTauntPose(sim: SimulationState, tw: number, tk: number): void {
    if (tw <= 0.001 || this.knockout) return;
    const t = sim.time;
    if (tk === 1) {
      // Point and laugh: chin up, shoulders bounce with the chuckle.
      const chuckle = Math.abs(Math.sin(t * 13.5));
      const spine = (0.05 + 0.025 * chuckle) * tw;
      const head = (0.2 + 0.05 * chuckle) * tw;
      this.rotateBoneRoot(this.bones.Spine, AXIS_X, spine);
      this.rotateBoneRoot(this.bones.Head, AXIS_X, head);
      this.rotateBoneRoot(this.bones.Head, AXIS_Z, 0.05 * Math.sin(t * 6.7) * tw);
      // Support arm leaves the blaster and points at the target, bouncing with the chuckle.
      this.rotateBoneRoot(this.bones.LeftUpperArm, AXIS_X, (0.82 + 0.06 * chuckle) * tw);
      this.rotateBoneRoot(this.bones.LeftUpperArm, AXIS_Y, 0.2 * tw);
      this.rotateBoneRoot(this.bones.LeftLowerArm, AXIS_X, 0.25 * tw);
    } else if (tk === 4) {
      // Read the bill: head down over the pages, left arm folded up to hold the book.
      this.rotateBoneRoot(this.bones.Head, AXIS_X, -0.4 * tw);
      this.rotateBoneRoot(this.bones.Head, AXIS_Z, 0.04 * tw);
      this.rotateBoneRoot(this.bones.Chest, AXIS_X, -0.06 * tw);
      this.rotateBoneRoot(this.bones.Spine, AXIS_X, -0.04 * tw);
      this.rotateBoneRoot(this.bones.LeftUpperArm, AXIS_X, 0.62 * tw);
      this.rotateBoneRoot(this.bones.LeftUpperArm, AXIS_Z, 0.34 * tw);
      this.rotateBoneRoot(this.bones.LeftLowerArm, AXIS_X, 1.3 * tw);
      this.rotateBoneRoot(this.bones.LeftLowerArm, AXIS_Y, -0.35 * tw);
    }
  }

  /* ------------------------------ update ----------------------------- */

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

    // Face the aim direction while aiming or sliding; otherwise face the movement direction.
    // (The clips only have forward locomotion, so strafing and backpedalling reuse run / aim_walk.)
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
      this.crouchW = approach(this.crouchW, clamp(p.crouchBlend, 0, 1), 14, frameDt);
      this.tauntW = approach(this.tauntW, p.taunt > 0 ? 1 : 0, 10, frameDt);
      if (p.taunt > 0) this.tauntKind = p.taunt;
      if (p.taunt === 0 && this.tauntW < 0.01) {
        this.tauntW = 0;
        this.tauntKind = 0;
      }

      // Jump / land edges.
      if (!p.grounded) this.wasAir = true;
      else if (this.wasAir) {
        this.wasAir = false;
        this.landTimer = LAND_MIN_TIME;
      }
      if (this.landTimer > 0) this.landTimer = Math.max(0, this.landTimer - frameDt);
      if (this.fireHold > 0) this.fireHold = Math.max(0, this.fireHold - frameDt);
    }

    // --- Base pose.
    if (!this.knockout) {
      const next = this.choosePose(p, speed, aiming);
      if (next !== this.state.cur) this.enterPose(next, this.fadeFor(next, this.state.cur));
    }

    // --- Upper-body overlay: reload beats fire, fire beats the aim mask; each clears through zero first.
    let targetOverlay: OverlayName | null = null;
    if (!this.knockout) {
      const base = this.state.cur;
      const aimMasked =
        aiming &&
        (base === "run" ||
          base === "sprint" ||
          base === "crouch" ||
          base === "jump" ||
          base === "land");
      if (p.reloading) targetOverlay = "reload";
      else if (this.fireHold > 0) targetOverlay = "fire";
      else if (aimMasked) targetOverlay = "aim";
    }
    const ov = this.overlay;
    if (advancing) {
      if (ov.cur === targetOverlay) {
        ov.w = approach(ov.w, targetOverlay === null ? 0 : 1, 24, frameDt);
      } else if (ov.cur !== null && targetOverlay !== null) {
        // Hand over directly between two upper-body overlays (aim <-> fire <-> reload).
        ov.cur = targetOverlay;
        ov.w = Math.max(ov.w, 0.5);
      } else {
        // Fade the old overlay out to zero before clearing it or entering the next one.
        ov.w = approach(ov.w, 0, 16, frameDt);
        if (ov.w < 0.02) {
          ov.cur = targetOverlay;
          ov.w = targetOverlay === null ? 0 : ov.w;
        }
      }
    }
    if (ov.cur === null) ov.w = 0;
    else ov.w = clamp(ov.w, 0, 1);

    // --- Blend timers.
    const s = this.state;
    if (advancing) {
      if (s.prev) {
        s.blend = Math.min(1, s.blend + frameDt / s.blendDur);
        if (s.blend >= 1) s.prev = null;
      }
      if (p.swapToSlot !== null) {
        const total = WEAPONS[p.swapToSlot].swapTime;
        const progress = clamp(1 - p.swapTimer / total, 0, 1);
        this.lastSwapDip = Math.sin(Math.PI * progress);
      } else {
        this.lastSwapDip = approach(this.lastSwapDip, 0, 12, frameDt);
      }
    }

    // --- Sync clip clocks.
    const baseActions = this.baseActions;
    if (s.cur === "slide") {
      const progress = clamp(1 - p.slideTimer / SLIDE_TIME, 0, 1);
      const acts = baseActions.slide;
      const t = progress * acts.lower.getClip().duration;
      acts.lower.time = t;
      acts.upper.time = t;
    }
    const runScale = clamp(speed / RUN_CLIP_SPEED, 0.6, 1.9);
    baseActions.run.lower.timeScale = runScale;
    baseActions.run.upper.timeScale = runScale;
    const sprintScale = clamp(speed / SPRINT_CLIP_SPEED, 0.75, 2.0);
    baseActions.sprint.lower.timeScale = sprintScale;
    baseActions.sprint.upper.timeScale = sprintScale;
    const aimWalkScale = clamp(speed / AIM_WALK_CLIP_SPEED, 0.5, 2.0);
    baseActions.aim_walk.lower.timeScale = aimWalkScale;
    baseActions.aim_walk.upper.timeScale = aimWalkScale;

    let reloadDip = 0;
    if (p.reloading) {
      const weapon = WEAPONS[p.weaponSlot];
      const progress = clamp(1 - p.reloadTimer / weapon.reloadTime, 0, 1);
      reloadDip = Math.sin(Math.PI * progress);
      if (ov.cur === "reload") {
        // The 1.8 s reload clip plays once across the weapon's sim reload time.
        this.reloadAction.time = progress * this.reloadAction.getClip().duration;
      }
    }
    this.lastReloadDip = reloadDip;

    // --- Weights, then evaluate the mixer.
    this.applyWeights();
    this.mixer.update(advancing ? frameDt : 0);

    // --- Weapon slot visibility (flips mid-swap, same as the primitive rig).
    let shownSlot: 0 | 1 = p.weaponSlot;
    if (p.swapToSlot !== null) {
      const total = WEAPONS[p.swapToSlot].swapTime;
      const progress = clamp(1 - p.swapTimer / total, 0, 1);
      if (progress >= 0.5) shownSlot = p.swapToSlot;
    }
    if (shownSlot !== this.shownSlot) {
      this.shownSlot = shownSlot;
      this.applyTeamAndSlot(shownSlot);
      this.flashMesh.visible = false;
      this.flashTimer = 0;
    }

    // --- Root placement before the root-space pose offsets read world transforms.
    // A small mid-reload body twist brings the left-hip magazine swap into view of the rear camera.
    const reloadTwist = p.reloading ? RELOAD_TWIST * reloadDip : 0;
    this.root.position.set(px, py, pz);
    this.root.rotation.set(0, this.bodyYaw + reloadTwist, 0);
    this.applyTauntPose(sim, this.tauntW, this.tauntW > 0.001 ? this.tauntKind : 0);
    this.root.updateMatrixWorld(true);

    // --- Muzzle puff timer.
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - frameDt);
      if (this.flashTimer <= 0) {
        this.flashTimer = 0;
        this.flashMesh.visible = false;
      } else {
        this.flashMesh.scale.setScalar(this.flashBase * this.flashSlotScale * (0.7 + this.flashTimer * 7));
        this.flashMesh.rotation.z = this.flashRot;
      }
    }

    this.nameplate.position.set(px, py + NAMEPLATE_Y, pz);
    this.updateMemeFx(sim, this.tauntW, this.tauntW > 0.001 ? this.tauntKind : 0);

    // --- Debug pose label.
    if (this.knockout) this.lastPose = "knockout";
    else if (s.cur === "slide" || this.slideW > 0.55) this.lastPose = "slide";
    else if (s.cur === "jump" || this.airW > 0.55) this.lastPose = "air";
    else if (s.cur === "aim_idle" || s.cur === "aim_walk" || (aiming && this.aimW > 0.6)) this.lastPose = "aim";
    else if (s.cur === "sprint" || (this.sprintW > 0.5 && speed > 0.6)) this.lastPose = "sprint";
    else if (s.cur === "run" || speed > 0.5) this.lastPose = "run";
    else if (s.cur === "taunt_wave") this.lastPose = "taunt-wave";
    else if (s.cur === "taunt_dance") this.lastPose = "taunt-dance";
    else if (s.cur === "crouch" || this.crouchW > 0.55) this.lastPose = "crouch";
    else if (s.cur === "land") this.lastPose = "land";
    else this.lastPose = "idle";
    this.lastClipLabel = s.cur ?? "none";
    this.lastOverlayLabel = ov.cur && ov.w > 0.02 ? ov.cur : "";
  }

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
      this.book.position.copy(BOOK_POS);
      this.book.scale.setScalar(1);
      this.book.rotation.set(BOOK_PITCH + Math.sin(time * 2.2) * 0.025, BOOK_YAW, 0.1);
    } else {
      this.book.scale.setScalar(0.00001);
    }
    this.speechBubble.visible = showRead;
    (this.speechBubble.material as THREE.SpriteMaterial).opacity = showRead ? smoothstep(0.06, 0.55, tw) : 0;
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
    this.flashMesh.visible = false;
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

  /* ----------------------------- inspect ----------------------------- */

  /**
   * Loadout inspect pose: idle clip on the turntable, facing +Z (toward the camera), turned by
   * yaw and tilted slightly by pitch. The clip is evaluated at `time` so reduced motion freezes it.
   */
  updateInspect(yaw: number, pitch: number, time: number): void {
    this.nameplate.visible = false;
    this.hideMemeFx();
    this.knockout = false;
    this.state.prev = null;
    this.state.cur = "idle";
    this.state.blend = 1;
    this.overlay.cur = null;
    this.overlay.w = 0;
    const acts = this.baseActions.idle;
    const dur = acts.lower.getClip().duration;
    const t = ((time % dur) + dur) % dur;
    acts.lower.time = t;
    acts.upper.time = t;
    this.applyWeights();
    this.mixer.update(0);
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(pitch * 0.3, Math.PI + yaw, 0);
    this.root.updateMatrixWorld(true);
    this.lastPose = "inspect";
    this.lastClipLabel = "idle";
    this.lastOverlayLabel = "";
  }

  /* ------------------------------ debug ------------------------------ */

  private measureBodyBox(): THREE.Box3 {
    const box = this.boxScratch.makeEmpty();
    const flashWasVisible = this.flashMesh.visible;
    this.flashMesh.visible = false;
    this.root.updateWorldMatrix(false, true);
    this.model.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !mesh.visible) return;
      if (mesh.name === "Confetti") return; // knockout confetti hides inside the torso and is not part of the silhouette
      let visible = true;
      let parent = mesh.parent;
      while (parent && parent !== this.model) {
        if (!parent.visible) visible = false;
        parent = parent.parent;
      }
      if (!visible) return;
      const skinned = mesh as THREE.SkinnedMesh;
      if (skinned.isSkinnedMesh) {
        skinned.computeBoundingBox();
        if (!skinned.boundingBox) return;
        this.boxPart.copy(skinned.boundingBox).applyMatrix4(mesh.matrixWorld);
      } else {
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        if (!mesh.geometry.boundingBox) return;
        this.boxPart.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
      }
      box.union(this.boxPart);
    });
    this.flashMesh.visible = flashWasVisible;
    return box;
  }

  getDebug(camera: THREE.PerspectiveCamera): BaseCharacterDebugStats {
    const box = this.measureBodyBox();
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
    const id = this.politician.id;
    const tie = TIE_HEX[id] ?? TEAM_HEX[this.politician.team];
    return {
      pose: this.lastPose,
      height: round(box.max.y - box.min.y, 2),
      topY: round(box.max.y, 2),
      feetMinY: round(box.min.y, 3),
      groundDelta: round(box.min.y - this.lastPlayerY, 3),
      heightFraction: round((maxY - minY) / 2, 3),
      widthFraction: round((maxX - minX) / 2, 3),
      centerXFraction: round((minX + maxX) / 4 + 0.5, 3),
      centerYFraction: round(0.5 - (minY + maxY) / 4, 3),
      bodyYaw: round(this.bodyYaw, 3),
      weaponSlot: this.shownSlot,
      activeWeapon: WEAPONS[this.shownSlot].id,
      reloadDip: round(this.lastReloadDip, 3),
      swapDip: round(this.lastSwapDip, 3),
      aimBlend: round(this.aimW, 2),
      sprintBlend: round(this.sprintW, 2),
      crouchBlend: round(this.crouchW, 2),
      slideBlend: round(this.slideW, 2),
      airBlend: round(this.airW, 2),
      armReachError: 0,
      suitHex: "#262b3b",
      tieHex: hex(tie),
      armbandHex: hex(this.teamHex),
      hairStyle: HAIR_STYLE[id] ?? "crop",
      skinHex: hex(SKIN_HEX[id] ?? 0xe4b696),
      hairHex: hex(HAIR_HEX[id] ?? 0x3a2a24),
      taunt: this.lastTaunt,
      redacted: this.lastRedacted,
      alterEgo: this.lastAlterEgo,
    };
  }

  get clipName(): string {
    return this.lastClipLabel;
  }

  get overlayName(): string {
    return this.lastOverlayLabel;
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    // Materials are cloned per rig; geometries and clips stay shared with the cached template.
    for (const material of this.bodyMats) material.dispose();
    for (const material of this.scatterMats) material.dispose();
    for (const geometry of this.scatterGeometries) geometry.dispose();
    for (const geometry of this.ownGeometries) geometry.dispose();
    for (const material of this.ownMaterials) material.dispose();
    for (const texture of this.ownTextures) texture.dispose();
  }
}
