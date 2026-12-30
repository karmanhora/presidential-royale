import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Politician, Team } from "../../data/roster";
import type { WeaponSkinDef } from "../cosmetics/cosmetics";
import { skinGunRig } from "../cosmetics/apply";
import { clamp } from "../math";
import { slotWeaponId } from "../simulation";
import { FEEL } from "../feel";
import type { SimulationState } from "../types";
import {
  MELEE,
  weaponById,
  type GunModelId,
  type MeleeSkinId,
  type WeaponId,
} from "../weapons";
import {
  GUN_IDS,
  MELEE_IDS,
  buildGunRigFromTemplate,
  buildMeleeRigFromTemplate,
  loadGunTemplate,
  loadMeleeTemplate,
  type GunRig,
  type MeleeRig,
} from "./weaponModels";
import {
  MIC_FLASH_TIME,
  approach,
  buildMicGeometries,
  createConfettiPuffMesh,
  createMicMaterials,
  createStarburstSprite,
  createStarburstTexture,
  easeOutCubic,
  smoothstep,
} from "./operativeFx";

/**
 * First-person viewmodel: the current weapon GLB (v3 guns, every one with a Sight node) held by
 * two procedural suit-sleeve arms, rendered in its own scene and camera on top of the world
 * pass. Every motion is read from simulation state and the same fire event that drives the
 * third-person operative, so gameplay values never change with the camera.
 */

const TEAM_HEX: Record<Team, number> = { red: 0xb3232a, blue: 0x1d4e9e };
const SUIT_HEX = 0x262b3b;
const SHIRT_HEX = 0xf1ece0;
const SKIN_HEX: Record<string, number> = {
  "ronald-grump": 0xecb489,
  "george-shrub": 0xe1b093,
  "joel-byden": 0xe8bea1,
  "barry-obama": 0x8a5a3d,
};

/** Viewmodel camera: fixed 55° vertical so the gun does not stretch at the wide world FOV. */
export const VIEW_FOV = 55;

/** Viewmodel camera near plane (v3 REPORT.md: 0.01 or less so close sights never clip). */
export const VIEW_NEAR = 0.01;

/** ADS blend rate: 95 % of the move in ~176 ms, 99 % in ~270 ms. */
const ADS_BLEND_RATE = 17;

const FLASH_SCALES: Record<GunModelId, number> = {
  "talking-point": 0.62,
  "filibuster-smg": 0.82,
  "exit-poll": 1.15,
  "red-tape": 1.1,
  "pork-barrel": 1.55,
  "wave-scattergun": 1.04,
};

type Vec3 = readonly [number, number, number];

/** One procedural arm pose, all vectors in the item's local space (gun- or melee-local). */
interface ArmSpec {
  /** Forearm direction, wrist to elbow. */
  dir: Vec3;
  /** Hint for the palm normal: the fingers curl toward this side. */
  palm: Vec3;
  /** Upper-arm direction, elbow to shoulder (runs off-screen). */
  upper: Vec3;
}

interface GunViewSpec {
  hipPos: Vec3;
  hipRot: Vec3;
  scale: number;
  /** Distance from the eye to the gun's Sight node at full ADS (v3 REPORT.md table, metres). */
  adsDist: number;
  /** Right (trigger) hand hold centre on the grip, gun-local. */
  grip: Vec3;
  /** Left (support) hand hold centre under the handguard or pump, gun-local. */
  fore: Vec3;
  /** Offset from the live Magazine node to the support-hand hold centre, gun-local. */
  magHold: Vec3;
  /** Trigger arm pose: elbow tucked down and back, palm wraps the grip from the right. */
  right: ArmSpec;
  /** Support arm pose: palm up under the fore-end, elbow tucked to the left. */
  left: ArmSpec;
  /** Support arm pose while the hand carries the magazine. */
  leftReload: ArmSpec;
  /** Sprint carry: added to the hip pivot (metres) and rotation (radians) while sprinting. */
  sprintPos: Vec3;
  sprintRot: Vec3;
  /** Exit Poll scope: the gun hides behind the reticle overlay at full ADS. */
  adsHide?: boolean;
}

// Gun-local frame: -Z is the muzzle, +Y is up, +X is right (matches the v3 GLB axes).
// Trigger arm: palm faces left (-X) and the forearm runs down, right and back to a tucked elbow.
const RIGHT_ARM: ArmSpec = {
  dir: [0.34, -0.46, 0.82],
  palm: [-0.97, 0.06, 0.22],
  upper: [-0.24, -0.52, 0.82],
};
// Support arm: palm faces up under the fore-end, forearm runs down, left and back.
const LEFT_ARM: ArmSpec = {
  dir: [-0.62, -0.42, 0.66],
  palm: [0.06, 0.96, 0.26],
  upper: [0.3, -0.5, 0.8],
};
// Support arm on the magazine: palm faces the right side of the magazine, elbow tucked left.
const LEFT_RELOAD_ARM: ArmSpec = {
  dir: [-0.44, -0.5, 0.75],
  palm: [0.86, 0.42, 0.28],
  upper: [0.3, -0.52, 0.8],
};
const MELEE_ARM: ArmSpec = {
  dir: [0.4, -0.56, 0.62],
  palm: [-0.75, 0.15, 0.55],
  upper: [0.3, -0.92, 0.22],
};

// The v3 GLBs put the origin at the grip. `grip` / `fore` / `magHold` are hold centres for the
// procedural hands (the fingers wrap around the hold point); `adsDist` comes from the v3
// REPORT.md table and place the Sight node exactly on the viewmodel camera axis at full ADS.
const GRIP: Vec3 = [0, -0.024, 0.012];
const GUN_VIEW: Record<WeaponId, GunViewSpec> = {
  rifle: {
    hipPos: [0.17, -0.165, -0.45],
    hipRot: [0.02, 0.08, 0.03],
    scale: 0.68,
    adsDist: 0.36,
    grip: GRIP,
    fore: [0, 0.05, -0.185],
    magHold: [0, -0.034, -0.004],
    right: RIGHT_ARM,
    left: { ...LEFT_ARM, dir: [-0.56, -0.46, 0.69] },
    leftReload: LEFT_RELOAD_ARM,
    sprintPos: [-0.02, 0.005, 0.02],
    sprintRot: [-0.14, 0.52, 0.1],
  },
  smg: {
    hipPos: [0.18, -0.155, -0.48],
    hipRot: [0.02, 0.08, 0.03],
    scale: 0.84,
    adsDist: 0.14,
    grip: GRIP,
    fore: [0, 0.036, -0.235],
    magHold: [0, -0.1, -0.025],
    right: RIGHT_ARM,
    left: { ...LEFT_ARM, dir: [-0.54, -0.48, 0.69] },
    leftReload: { ...LEFT_RELOAD_ARM, dir: [-0.4, -0.54, 0.74] },
    sprintPos: [-0.02, 0.005, 0.02],
    sprintRot: [-0.14, 0.52, 0.1],
  },
  marksman: {
    hipPos: [0.18, -0.155, -0.5],
    hipRot: [0.02, 0.09, 0.03],
    scale: 0.8,
    adsDist: 0.07,
    grip: GRIP,
    fore: [0, 0.042, -0.3],
    magHold: [0, -0.055, 0],
    right: RIGHT_ARM,
    left: { ...LEFT_ARM, dir: [-0.62, -0.38, 0.69] },
    leftReload: LEFT_RELOAD_ARM,
    sprintPos: [-0.02, 0.005, 0.02],
    sprintRot: [-0.14, 0.52, 0.1],
    adsHide: true,
  },
  redtape: {
    hipPos: [0.235, -0.2, -0.5],
    hipRot: [0.02, 0.12, -0.2],
    scale: 0.7,
    adsDist: 0.25,
    grip: GRIP,
    fore: [0, 0.04, -0.215],
    magHold: [0, -0.01, 0.0],
    right: RIGHT_ARM,
    left: { ...LEFT_ARM, dir: [-0.58, -0.44, 0.68] },
    leftReload: LEFT_RELOAD_ARM,
    sprintPos: [0.04, -0.03, 0.02],
    sprintRot: [-0.1, 0.22, -0.12],
  },
  porkbarrel: {
    hipPos: [0.21, -0.16, -0.86],
    hipRot: [0.02, 0.1, 0.03],
    scale: 0.62,
    adsDist: 0.3,
    grip: GRIP,
    fore: [0, 0.04, -0.21],
    magHold: [0, -0.031, -0.018],
    right: RIGHT_ARM,
    left: { ...LEFT_ARM, dir: [-0.55, -0.46, 0.7] },
    leftReload: LEFT_RELOAD_ARM,
    sprintPos: [-0.02, 0.005, 0.02],
    sprintRot: [-0.14, 0.52, 0.1],
  },
  scattergun: {
    hipPos: [0.17, -0.15, -0.48],
    hipRot: [0.02, 0.08, 0.03],
    scale: 0.86,
    adsDist: 0.55,
    grip: GRIP,
    fore: [0, 0.04, -0.205],
    magHold: [0, -0.02, 0.0],
    right: RIGHT_ARM,
    left: { ...LEFT_ARM, dir: [-0.55, -0.47, 0.69] },
    leftReload: { ...LEFT_RELOAD_ARM, palm: [0.5, 0.75, 0.3] },
    sprintPos: [-0.02, 0.005, 0.02],
    sprintRot: [-0.14, 0.52, 0.1],
  },
};

interface AdsPose {
  pos: Vec3;
  rot: Vec3;
}

/**
 * ADS pose straight from the v3 Sight node: the gun keeps its upright, level frame (rotation
 * zero) and the pivot moves so the Sight lands on the camera axis at exactly `adsDist` metres
 * in front of the eye. The camera then sits directly behind the Sight (REPORT.md table).
 */
function adsPose(sight: Vec3, adsDist: number, scale: number): AdsPose {
  return {
    pos: [-sight[0] * scale, -sight[1] * scale, -adsDist - sight[2] * scale],
    rot: [0, 0, 0],
  };
}

interface VmGun {
  readonly id: GunModelId;
  /** Camera-space gun frame: identity rotation, origin at the grip area, -Z forward. */
  readonly root: THREE.Group;
  readonly muzzle: THREE.Object3D;
  readonly magazine: THREE.Object3D | null;
  readonly magRest: THREE.Vector3;
  readonly magRestRot: THREE.Euler;
  readonly magStyle: "drop" | "pull";
  readonly pump: THREE.Object3D | null;
  readonly pumpRestZ: number;
  readonly tapeRoll: THREE.Object3D | null;
  readonly tapeRestRotX: number;
  readonly barrelLoad: THREE.Object3D | null;
  /** ADS pose derived from the GLB Sight node position. */
  readonly ads: AdsPose;
}

interface MeleeViewSpec {
  pos: Vec3;
  rot: Vec3;
  scale: number;
  /** Hold centre on the prop, prop-local. */
  grip: Vec3;
}

const MELEE_VIEW: Record<MeleeSkinId, MeleeViewSpec> = {
  "letter-opener": {
    pos: [0.19, -0.17, -0.42],
    rot: [0.12, 0.38, 0.6],
    scale: 1.25,
    grip: [0.0, -0.02, 0.03],
  },
  "golden-scissors": {
    pos: [0.2, -0.17, -0.42],
    rot: [0.1, 0.42, 0.58],
    scale: 1.35,
    grip: [0.0, -0.02, 0.03],
  },
  "executive-pen": {
    pos: [0.22, -0.19, -0.48],
    rot: [0.14, 0.36, 0.64],
    scale: 1.25,
    grip: [-0.01, -0.052, 0.05],
  },
};

const Z_AXIS = new THREE.Vector3(0, 0, 1);

/* ----------------------------- procedural arms ----------------------------- */

/**
 * Arm geometry in the hand's local frame: origin at the wrist, +X is the palm normal (the
 * palm surface is at +X, the fingers curl toward +X), -Z is the finger direction and +Z runs
 * to the elbow. The right hand has its thumb on the -Y side, the left hand on the +Y side.
 * The wrapped fingers close around a held part at the arm's `hold` point (centre of the part),
 * so a hand is placed by putting that hold point on the grip, fore-end or magazine.
 */
const PALM_X = 0.02;
const HOLD_Z = -0.087;
const CUFF_END_Z = 0.068;
const FOREARM_LEN = 0.27;
const ELBOW_Z = CUFF_END_Z + FOREARM_LEN;
const UPPER_ARM_LEN = 0.34;

/** Wrap radius around the held part: pistol grip (right) and fore-end / magazine (left). */
const GRIP_RADIUS = 0.018;
const FORE_RADIUS = 0.025;
const FINGER_RADIUS = 0.0095;
const HOLD_RIGHT: Vec3 = [PALM_X + GRIP_RADIUS, 0, HOLD_Z];
const HOLD_LEFT: Vec3 = [PALM_X + FORE_RADIUS, 0, HOLD_Z];

interface ArmRig {
  readonly group: THREE.Group;
  /** Hand, wrist, cuff, forearm sleeve, armband and elbow: placed at the wrist and oriented by the hand basis. */
  readonly lower: THREE.Group;
  /** Upper-arm sleeve: placed at the elbow and oriented along the upper-arm direction. */
  readonly upper: THREE.Group;
  /** Hold point (centre of the wrapped part) in the hand's local frame. */
  readonly hold: Vec3;
  readonly materials: THREE.Material[];
}

const scratchV = new THREE.Vector3();
const scratchQ = new THREE.Quaternion();
const scratchBox = new THREE.Box3();
const armX = new THREE.Vector3();
const armY = new THREE.Vector3();
const armZ = new THREE.Vector3();
const armU = new THREE.Vector3();
const armBasis = new THREE.Matrix4();
const magMatrix = new THREE.Matrix4();
const magPoint = new THREE.Vector3();

/** One rounded-box bone from a point along a direction (local-space segment helper). */
function addBone(
  parent: THREE.Object3D,
  material: THREE.Material,
  start: Vec3,
  dir: Vec3,
  len: number,
  thick: number,
  width: number,
  radius: number,
): THREE.Mesh {
  const geometry = new RoundedBoxGeometry(thick, width, len, 2, radius);
  const mesh = new THREE.Mesh(geometry, material);
  scratchV.set(dir[0], dir[1], dir[2]).normalize();
  scratchQ.setFromUnitVectors(Z_AXIS, scratchV);
  mesh.quaternion.copy(scratchQ);
  mesh.position.set(
    start[0] + scratchV.x * len * 0.5,
    start[1] + scratchV.y * len * 0.5,
    start[2] + scratchV.z * len * 0.5,
  );
  parent.add(mesh);
  return mesh;
}

/** Finger segment bent in the hand's XZ plane around the hold point. */
function wrappedFinger(
  parent: THREE.Object3D,
  material: THREE.Material,
  y: number,
  radius: number,
  thick: number,
): void {
  const reach = radius + FINGER_RADIUS;
  const cx = PALM_X + radius;
  const cz = HOLD_Z;
  // Index-style knuckle on the palm side, bending around the front of the part to its far side.
  const k: Vec3 = [cx - reach, y, cz + 0.012];
  const m: Vec3 = [cx - 0.002, y, cz - reach];
  const t: Vec3 = [cx + reach - 0.002, y, cz - 0.006];
  const d1: Vec3 = [m[0] - k[0], 0, m[2] - k[2]];
  const len1 = Math.hypot(d1[0], d1[2]);
  addBone(parent, material, k, d1, len1, thick, thick * 1.08, thick * 0.42);
  const d2: Vec3 = [t[0] - m[0], 0, t[2] - m[2]];
  const len2 = Math.hypot(d2[0], d2[2]);
  addBone(parent, material, m, d2, len2, thick * 0.96, thick * 1.04, thick * 0.4);
}

function buildHand(parent: THREE.Group, skinMat: THREE.Material, left: boolean, trigger: boolean): void {
  // Wrist bridge: a short skin cylinder from the palm back into the cuff.
  const wristGeo = new THREE.CylinderGeometry(0.032, 0.028, 0.07, 14);
  wristGeo.rotateX(Math.PI / 2);
  const wrist = new THREE.Mesh(wristGeo, skinMat);
  wrist.position.set(0, 0, 0.004);
  parent.add(wrist);

  // Palm slab: thin along X (palm normal), wide across Y, long along Z. The palm surface sits
  // at +PALM_X and the knuckle line at HOLD_Z + 0.012.
  const palm = new THREE.Mesh(new RoundedBoxGeometry(0.04, 0.086, 0.094, 4, 0.015), skinMat);
  palm.position.set(PALM_X - 0.019, 0, -0.029);
  parent.add(palm);
  // Back-of-hand / thumb pad, fills the web between thumb and palm.
  const pad = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.05, 0.05, 3, 0.012), skinMat);
  pad.position.set(PALM_X - 0.03, left ? 0.026 : -0.026, -0.03);
  parent.add(pad);

  const ty = left ? 1 : -1; // thumb side
  const radius = left ? FORE_RADIUS : GRIP_RADIUS;

  if (trigger) {
    // Trigger hand: middle, ring and little fingers wrap the grip; the index finger lies along
    // the frame inside the trigger guard with its tip at the trigger blade.
    const ys = [-0.009, 0.012, 0.033];
    for (let i = 0; i < ys.length; i++) wrappedFinger(parent, skinMat, ys[i], radius, 0.0185 - i * 0.0008);
    const k: Vec3 = [0.015, -0.031, -0.078];
    addBone(parent, skinMat, k, [0.12, 0, -0.99], 0.04, 0.016, 0.018, 0.007);
    const mid: Vec3 = [k[0] + 0.12 * 0.04, -0.031, k[2] - 0.99 * 0.04];
    addBone(parent, skinMat, mid, [0.42, 0, -0.91], 0.034, 0.0155, 0.0175, 0.0068);
  } else {
    // Support hand: four fingers wrap the fore-end (or the magazine) from below.
    for (let i = 0; i < 4; i++) {
      const y = ty * (0.033 - i * 0.022);
      wrappedFinger(parent, skinMat, y, radius, 0.018 - i * 0.0008);
    }
  }

  // Thumb: lies along the near side of the held part, hugging its flank instead of rising over it.
  if (left) {
    const base: Vec3 = [0.007, 0.041, -0.036];
    addBone(parent, skinMat, base, [0.1, 0, -0.995], 0.042, 0.021, 0.022, 0.009);
    const mid: Vec3 = [base[0] + 0.1 * 0.042, 0.041, base[2] - 0.995 * 0.042];
    addBone(parent, skinMat, mid, [0.2, -0.02, -0.98], 0.032, 0.019, 0.02, 0.008);
  } else {
    const base: Vec3 = [0.005, -0.041, -0.024];
    addBone(parent, skinMat, base, [0.06, 0.02, -0.998], 0.048, 0.021, 0.022, 0.009);
    const mid: Vec3 = [base[0] + 0.06 * 0.048, -0.041 + 0.02 * 0.048, base[2] - 0.998 * 0.048];
    addBone(parent, skinMat, mid, [0.2, 0.02, -0.98], 0.034, 0.019, 0.02, 0.008);
  }
}

function buildArm(skinHex: number, teamHex: number, left: boolean, trigger: boolean): ArmRig {
  const group = new THREE.Group();
  group.name = left ? "ViewModelArmLeft" : "ViewModelArmRight";
  const lower = new THREE.Group();
  lower.name = "ViewModelArmLower";
  const upper = new THREE.Group();
  upper.name = "ViewModelArmUpper";
  group.add(lower, upper);

  const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.62, metalness: 0 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: SUIT_HEX, roughness: 0.86, metalness: 0 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: SHIRT_HEX, roughness: 0.8, metalness: 0 });
  const bandMat = new THREE.MeshStandardMaterial({
    color: teamHex,
    roughness: 0.5,
    metalness: 0,
    emissive: teamHex,
    emissiveIntensity: 0.14,
  });
  const materials = [skinMat, sleeveMat, shirtMat, bandMat];

  buildHand(lower, skinMat, left, trigger);

  // Shirt cuff and suit sleeve run straight back along the forearm, so the wrist stays straight.
  const cuff = new THREE.Mesh(new RoundedBoxGeometry(0.094, 0.094, 0.048, 3, 0.017), shirtMat);
  cuff.position.set(0, 0, 0.046);
  lower.add(cuff);

  const sleeveGeo = new THREE.CylinderGeometry(0.058, 0.048, FOREARM_LEN, 16, 1, false);
  sleeveGeo.rotateX(Math.PI / 2);
  const sleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
  sleeve.position.set(0, 0, CUFF_END_Z + FOREARM_LEN / 2);
  lower.add(sleeve);

  // Team armband on the forearm sleeve (reads on the support arm in every pose).
  const bandGeo = new THREE.CylinderGeometry(0.0552, 0.0542, 0.042, 16, 1, true);
  bandGeo.rotateX(Math.PI / 2);
  const band = new THREE.Mesh(bandGeo, bandMat);
  band.position.set(0, 0, CUFF_END_Z + 0.085);
  lower.add(band);

  const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), sleeveMat);
  elbow.position.set(0, 0, ELBOW_Z);
  lower.add(elbow);

  const upperGeo = new THREE.CylinderGeometry(0.064, 0.056, UPPER_ARM_LEN, 16, 1, false);
  upperGeo.rotateX(Math.PI / 2);
  const upperMesh = new THREE.Mesh(upperGeo, sleeveMat);
  upperMesh.position.set(0, 0, UPPER_ARM_LEN / 2);
  upper.add(upperMesh);

  return {
    group,
    lower,
    upper,
    hold: left ? HOLD_LEFT : trigger ? HOLD_RIGHT : HOLD_RIGHT,
    materials,
  };
}

export class FirstPersonViewModel {
  /** Own scene and camera: rendered on top of the world pass with the depth buffer cleared. */
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;

  private readonly team: Team;
  private readonly teamHex: number;

  private readonly vmRoot = new THREE.Group();
  private readonly swayPivot = new THREE.Group();
  private readonly weaponPivot = new THREE.Group();
  private readonly meleePivot = new THREE.Group();
  private readonly meleeRoot = new THREE.Group();
  private readonly micGroup = new THREE.Group();

  private readonly weaponSkin: WeaponSkinDef | null;
  private readonly guns = new Map<GunModelId, VmGun>();
  private readonly meleeRigs = new Map<MeleeSkinId, MeleeRig>();
  private readonly armRight: ArmRig;
  private readonly armLeft: ArmRig;
  private readonly armMelee: ArmRig;
  private readonly flashMesh: THREE.Mesh;
  private activeFlashParent: THREE.Object3D | null = null;

  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedTextures: THREE.Texture[] = [];
  private readonly rigMaterials: THREE.Material[] = [];

  private micBurstMat: THREE.SpriteMaterial | null = null;
  private disposed = false;
  /** Extra Red Tape roll spin accumulated during a reload (Run 2.7). */
  private tapeSpin = 0;

  // Shown state.
  private activeGun: VmGun | null = null;
  private meleeOn = false;
  private scoped = false;
  private visible = false;

  // Motion state.
  private adsW = 0;
  private sprintW = 0;
  private swapDip = 0;
  private kick = 0;
  private kickYaw = 0;
  private flashTimer = 0;
  private flashBase = 1;
  private flashRot = 0;
  private bobPhase = 0;
  private swayYaw = 0;
  private swayPitch = 0;
  private lastYaw = 0;
  private lastPitch = 0;
  private yawReady = false;

  constructor(politician: Politician, weaponSkin: WeaponSkinDef | null = null) {
    this.team = politician.team;
    this.weaponSkin = weaponSkin;
    this.teamHex = TEAM_HEX[politician.team];
    this.camera = new THREE.PerspectiveCamera(VIEW_FOV, 16 / 9, VIEW_NEAR, 12);
    this.camera.position.set(0, 0, 0);

    // Viewmodel lighting: soft dusk fill, warm key from upper left, cool rim from the right,
    // tuned so the v3 steel and the navy sleeves read without the arena's scene lights.
    const hemi = new THREE.HemisphereLight(0xd4ccf2, 0x6e5a55, 0.9);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffe0bc, 1.65);
    key.position.set(-0.6, 1.2, 0.9);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9db8ff, 0.85);
    rim.position.set(1.2, 0.5, -0.8);
    this.scene.add(rim);

    this.vmRoot.name = "ViewModelRoot";
    this.vmRoot.add(this.swayPivot);
    this.swayPivot.add(this.weaponPivot);
    this.swayPivot.add(this.meleePivot);
    this.scene.add(this.vmRoot);
    this.scene.add(this.micGroup);

    const skinHex = SKIN_HEX[politician.id] ?? 0xe4b696;
    this.armRight = buildArm(skinHex, this.teamHex, false, true);
    this.armLeft = buildArm(skinHex, this.teamHex, true, false);
    this.armMelee = buildArm(skinHex, this.teamHex, false, false);
    this.weaponPivot.add(this.armRight.group, this.armLeft.group);
    this.meleeRoot.name = "ViewModelMeleeRoot";
    this.meleePivot.add(this.armMelee.group, this.meleeRoot);

    this.flashMesh = createConfettiPuffMesh(this.teamHex);
    this.flashMesh.visible = false;
    this.ownedGeometries.push(this.flashMesh.geometry);
    this.ownedMaterials.push(this.flashMesh.material as THREE.Material);

    this.buildMic();

    // Async gun rigs from the v3 GLBs (templates are already cached by the loadout prefetch).
    for (const id of GUN_IDS) {
      void loadGunTemplate(id)
        .then((template) => {
          if (this.disposed) return;
          const rig = buildGunRigFromTemplate(template, this.team, id === "talking-point" ? 0.55 : 0.95);
          if (id === "talking-point") {
            // The cream-white blaster sits 36 cm from the eye at full ADS; take its white down a
            // touch so the receiver keeps its panel shading instead of washing out under bloom.
            for (const mat of rig.materials) {
              const std = mat as THREE.MeshStandardMaterial;
              if (std.isMeshStandardMaterial && (mat.name === "M_Matte" || mat.name === "M_Gloss")) {
                std.color.multiplyScalar(0.84);
              }
            }
          }
          // Equipped weapon skin (item shop): recolours the same GLB, no new geometry.
          skinGunRig(rig, this.weaponSkin);
          const gun = this.wrapGunRig(rig);
          this.guns.set(id, gun);
          this.weaponPivot.add(gun.root);
          gun.root.visible = false;
        })
        .catch((error) => console.warn(`Viewmodel gun ${id} failed to load.`, error));
    }
    for (const id of MELEE_IDS) {
      void loadMeleeTemplate(id)
        .then((template) => {
          if (this.disposed) return;
          const rig = buildMeleeRigFromTemplate(template, this.team);
          rig.root.quaternion.identity();
          rig.root.scale.setScalar(1);
          rig.root.visible = false;
          this.meleeRigs.set(id, rig);
          this.meleeRoot.add(rig.root);
          this.rigMaterials.push(...rig.materials);
        })
        .catch((error) => console.warn(`Viewmodel melee ${id} failed to load.`, error));
    }
    this.scene.updateMatrixWorld(true);
  }

  /* ----------------------------- building ----------------------------- */

  /** Wrap an attached gun rig for camera space: identity rotation (-Z forward), no GUN_QUAT. */
  private wrapGunRig(rig: GunRig): VmGun {
    rig.root.quaternion.identity();
    rig.root.position.set(0, 0, 0);
    const root = new THREE.Group();
    root.name = `VmGun:${rig.id}`;
    root.add(rig.root);
    const muzzle = rig.muzzle ?? this.makeFallbackMuzzle(root, 0, 0.08, -0.5);
    const spec = viewSpecForGun(rig.id);
    // v3: the Sight node (gun-local, straight child of the GLB root) is the ADS anchor.
    const s = rig.sight ? rig.sight.position : new THREE.Vector3(0, 0.15, -0.2);
    this.rigMaterials.push(...rig.materials);
    return {
      id: rig.id,
      root,
      muzzle,
      magazine: rig.magazine,
      magRest: rig.magRest.clone(),
      magRestRot: new THREE.Euler(
        rig.magazine ? rig.magazine.rotation.x : 0,
        rig.magazine ? rig.magazine.rotation.y : 0,
        rig.magazine ? rig.magazine.rotation.z : 0,
      ),
      magStyle: rig.magStyle,
      pump: rig.pump,
      pumpRestZ: rig.pumpRestZ,
      tapeRoll: rig.tapeRoll,
      tapeRestRotX: rig.tapeRestRotX,
      barrelLoad: rig.barrelLoad,
      ads: adsPose([s.x, s.y, s.z], spec.adsDist, spec.scale),
    };
  }

  private makeFallbackMuzzle(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Object3D {
    const node = new THREE.Object3D();
    node.position.set(x, y, z);
    parent.add(node);
    return node;
  }

  private buildMic(): void {
    const geo = buildMicGeometries();
    const mats = createMicMaterials();
    const dark = mats.dark;
    const metal = mats.metal;
    const band = new THREE.MeshStandardMaterial({
      color: this.teamHex,
      roughness: 0.42,
      metalness: 0,
      emissive: this.teamHex,
      emissiveIntensity: 0.16,
    });
    this.ownedMaterials.push(dark, metal, band);
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material): void => {
      this.ownedGeometries.push(geometry);
      this.micGroup.add(new THREE.Mesh(geometry, material));
    };
    add(geo.dark, dark);
    add(geo.band, band);
    add(geo.head, metal);
    add(geo.rings, dark);
    const tex = createStarburstTexture();
    const burst = createStarburstSprite(tex);
    this.ownedTextures.push(tex);
    this.ownedMaterials.push(burst.material as THREE.Material);
    this.micBurstMat = burst.material as THREE.SpriteMaterial;
    this.micGroup.add(burst);
    this.micGroup.visible = false;
  }

  /* ------------------------------ public ------------------------------ */

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.scene.updateMatrixWorld(true);
  }

  isScoped(): boolean {
    return this.scoped;
  }

  isVisible(): boolean {
    return this.visible;
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Same cue as the third-person operative: recoil kick + muzzle confetti puff at the barrel tip. */
  flashMuzzle(weaponId: WeaponId): void {
    const def = weaponById(weaponId);
    // Run 2.12: sharper per-gun kick with fast exponential recovery; smaller, shorter muzzle puff.
    this.kick = FEEL.recoil[def.model].kick;
    this.kickYaw = Math.random() * 2 - 1;
    this.flashTimer = FEEL.effects.muzzle.time;
    this.flashBase = 0.86 + Math.random() * 0.34;
    this.flashRot = Math.random() * Math.PI * 2;
    this.flashMesh.visible = true;
    this.flashMesh.rotation.set(0, 0, this.flashRot);
    const scale = FLASH_SCALES[def.model] ?? 1;
    this.flashMesh.scale.setScalar(this.flashBase * scale * FEEL.effects.muzzle.scale);
  }

  /**
   * World-space start point for a tracer, taken from the visible viewmodel muzzle. The viewmodel
   * camera has a tighter FOV than the world camera, so the muzzle is converted through screen
   * space to the world camera's FOV; the tracer then leaves exactly where the flash appears.
   */
  getMuzzleWorld(target: THREE.Vector3, worldCamera: THREE.PerspectiveCamera): boolean {
    if (!this.visible || !this.activeGun || this.meleeOn) return false;
    this.activeGun.muzzle.getWorldPosition(target);
    if (target.z > -0.02) return false;
    const tanVm = Math.tan((this.camera.fov * Math.PI) / 360);
    const ndcX = target.x / -target.z / (tanVm * this.camera.aspect);
    const ndcY = target.y / -target.z / tanVm;
    const tanWorld = Math.tan((worldCamera.fov * Math.PI) / 360);
    scratchV.set(ndcX * tanWorld * worldCamera.aspect * -target.z, ndcY * tanWorld * -target.z, target.z);
    scratchV.applyQuaternion(worldCamera.quaternion).add(worldCamera.position);
    target.copy(scratchV);
    return true;
  }

  /**
   * Bounding box of the visible gun or melee prop in viewmodel-camera NDC (0..1 screen space,
   * unclamped: values outside 0..1 are off-screen) plus the model's size in camera-space metres.
   */
  getScreenBounds(): {
    left: number;
    right: number;
    top: number;
    bottom: number;
    width: number;
    height: number;
    size: [number, number, number];
    minZ: number;
  } | null {
    const object = this.meleeOn ? this.meleeRoot : this.activeGun ? this.activeGun.root : null;
    if (!object || !this.visible) return null;
    this.scene.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    scratchBox.setFromObject(object);
    if (scratchBox.isEmpty()) return null;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < 8; i++) {
      scratchV.set(
        i & 1 ? scratchBox.max.x : scratchBox.min.x,
        i & 2 ? scratchBox.max.y : scratchBox.min.y,
        i & 4 ? scratchBox.max.z : scratchBox.min.z,
      );
      scratchV.project(this.camera);
      minX = Math.min(minX, scratchV.x);
      maxX = Math.max(maxX, scratchV.x);
      minY = Math.min(minY, scratchV.y);
      maxY = Math.max(maxY, scratchV.y);
    }
    const round = (v: number): number => Math.round(v * 1000) / 1000;
    const left = (minX + 1) / 2;
    const right = (maxX + 1) / 2;
    const bottom = (minY + 1) / 2;
    const top = (maxY + 1) / 2;
    return {
      left: round(left),
      right: round(right),
      top: round(top),
      bottom: round(bottom),
      width: round(right - left),
      height: round(top - bottom),
      size: [
        round(scratchBox.max.x - scratchBox.min.x),
        round(scratchBox.max.y - scratchBox.min.y),
        round(scratchBox.max.z - scratchBox.min.z),
      ],
      minZ: round(scratchBox.min.z),
    };
  }

  /* ------------------------------ update ------------------------------ */

  update(sim: SimulationState, dt: number, reveal: number): void {
    const p = sim.player;
    const d = clamp(dt, 0.001, 0.05);
    const time = sim.time;

    // Which weapon is in hand (flips at the midpoint of a swap, like the operative rig).
    let shownSlot = p.weaponSlot;
    if (p.swapToSlot !== null) {
      const total = weaponById(slotWeaponId(p, p.swapToSlot)).swapTime;
      const progress = clamp(1 - p.swapTimer / total, 0, 1);
      if (progress >= 0.5) shownSlot = p.swapToSlot;
      this.swapDip = Math.sin(Math.PI * progress);
    } else {
      this.swapDip = approach(this.swapDip, 0, 12, d);
    }
    const weaponId = slotWeaponId(p, shownSlot);
    const def = weaponById(weaponId);
    const gunId: GunModelId = def.model;
    const meleeOn = p.meleeTimer > 0;
    const skin = p.meleeSkin;
    const gun = this.guns.get(gunId) ?? null;
    this.meleeOn = meleeOn;
    this.activeGun = gun;

    // ADS blend (~180 ms) and scope state. A reload takes the viewmodel out of ADS: the v3
    // sights sit 7-36 cm from the eye, so the rolling reload pose cannot be drawn on top of
    // them. The hip reload shows instead and the gun re-aims when the reload ends.
    const wantAds = p.aiming && !meleeOn && !p.reloading;
    this.adsW = approach(this.adsW, wantAds ? 1 : 0, ADS_BLEND_RATE, d);
    const ads = smoothstep(0, 1, this.adsW);
    this.scoped = !meleeOn && weaponId === "marksman" && this.adsW > 0.85;
    // The scoped Exit Poll hides gun and hands behind the reticle overlay at full ADS.
    const gunShown = !meleeOn && gun !== null && !(GUN_VIEW[weaponId].adsHide && this.adsW > 0.86);

    // Visibility.
    for (const [id, rig] of this.guns) rig.root.visible = gunShown && id === gunId;
    for (const [id, rig] of this.meleeRigs) rig.root.visible = meleeOn && id === skin;
    this.armRight.group.visible = gunShown;
    this.armLeft.group.visible = gunShown;
    this.armMelee.group.visible = meleeOn;
    this.meleeRoot.visible = meleeOn;

    // Fire kick decay (Run 2.12: fast recovery tuned per gun).
    this.kick *= Math.exp(-FEEL.recoil[gunId].recovery * d);
    if (this.kick < 0.001) this.kick = 0;

    // Mouse-look sway: the gun lags the view and settles back.
    if (!this.yawReady) {
      this.lastYaw = p.yaw;
      this.lastPitch = p.pitch;
      this.yawReady = true;
    }
    let dYaw = p.yaw - this.lastYaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    const dPitch = p.pitch - this.lastPitch;
    this.lastYaw = p.yaw;
    this.lastPitch = p.pitch;
    const yawRate = clamp(dYaw / d, -7, 7);
    const pitchRate = clamp(dPitch / d, -7, 7);
    const swayScale = 1 - 0.45 * ads;
    this.swayYaw = approach(this.swayYaw, clamp(-yawRate * 0.022, -0.09, 0.09) * swayScale, 10, d);
    this.swayPitch = approach(this.swayPitch, clamp(-pitchRate * 0.022, -0.075, 0.075) * swayScale, 10, d);

    // Movement bob: walk and sprint have different amplitude, cadence and roll.
    const sprinting = p.sprinting && p.speed > 4.2 && p.grounded;
    this.sprintW = approach(this.sprintW, sprinting && !p.aiming && !meleeOn ? 1 : 0, 10, d);
    if (p.grounded && p.speed > 0.3) {
      this.bobPhase += p.speed * d * (sprinting ? 1.3 : 1.8);
    }
    const moveAmt = p.grounded ? clamp(p.speed / 5.1, 0, 1.35) : 0;
    const bobMul = (1 - 0.72 * ads) * (sprinting ? 1.55 : 1);
    const bobX = Math.sin(this.bobPhase) * 0.016 * moveAmt * bobMul;
    const bobY = -Math.abs(Math.sin(this.bobPhase)) * 0.013 * moveAmt * bobMul;
    const bobRoll = sprinting ? Math.sin(this.bobPhase) * 0.03 * (1 - 0.7 * ads) * (1 - this.sprintW) : 0;
    // Breathing, sway and walk bob all fade out with ADS: the v3 sights sit 7-55 cm from the
    // eye, so the old Run 1.9 amounts (kept for 0.46-0.95 m sights) walked the Sight node up to
    // 15 px off the reticle while walking and 8 px on a turn. Recoil translation also fades
    // (18 mm at 14 cm would throw the dot 96 px); the recoil rotation keeps 20 % so a shot reads.
    const steady = 1 - ads;
    const kickRot = 1 - 0.8 * ads;
    const breatheY = Math.sin(time * 1.7) * 0.0022 * steady;
    const breathePitch = Math.sin(time * 1.1) * 0.0035 * steady;

    // Reveal during the 250 ms camera dolly: the gun rises into frame.
    const rise = (1 - smoothstep(0, 1, clamp(reveal, 0, 1))) * 0.42;
    this.vmRoot.position.set(0, -rise, 0);

    // Shared pivot offsets: sway, bob, recoil, swap dip.
    const recoilPitch = def.recoilPitch;
    const recoilYaw = def.recoilYaw;
    const k = this.kick;
    this.swayPivot.position.set(
      (this.swayYaw * 0.22 + bobX) * steady,
      (this.swayPitch * -0.18 + bobY) * steady + breatheY - 0.24 * this.swapDip,
      (0.012 + recoilPitch * 1.5) * k * steady + (sprinting ? -0.012 * moveAmt : 0),
    );
    this.swayPivot.rotation.set(
      (this.swayPitch + bobY * 0.6) * steady + recoilPitch * 5.6 * k * kickRot - 0.55 * this.swapDip + breathePitch,
      this.swayYaw * steady - recoilYaw * 2.6 * k * this.kickYaw * kickRot,
      bobRoll * steady - recoilYaw * 5.5 * k * this.kickYaw * kickRot,
    );

    // Gun pose: hip <-> ADS layout (Sight-centred), sprint carry, reload tilt, recoil position.
    if (gun) {
      const spec = GUN_VIEW[weaponId];
      const adsPoseNow = gun.ads;
      let reloadW = 0;
      let magE = 0;
      let handOnMag = 0;
      if (p.reloading) {
        const pr = clamp(1 - p.reloadTimer / def.reloadTime, 0, 1);
        reloadW = Math.sin(Math.PI * pr);
        // Reach (0..0.16), magazine out and back in (0.16..0.86), hand returns to the fore-end.
        magE = smoothstep(0.16, 0.34, pr) * (1 - smoothstep(0.64, 0.86, pr));
        handOnMag = smoothstep(0, 0.14, pr) * (1 - smoothstep(0.86, 1, pr));
      }
      const sw = this.sprintW;
      const px = lerp3(spec.hipPos[0], adsPoseNow.pos[0], ads) + spec.sprintPos[0] * sw;
      const py = lerp3(spec.hipPos[1], adsPoseNow.pos[1], ads) + spec.sprintPos[1] * sw;
      const pz = lerp3(spec.hipPos[2], adsPoseNow.pos[2], ads) + spec.sprintPos[2] * sw;
      // Reload: roll clockwise (the magazine swings up toward the centre), lift and push the gun
      // back a little so the magazine, the support hand and the well stay in view, clear of the
      // HUD panel, even when the magazine drops straight down (drop-style reloads).
      this.weaponPivot.position.set(
        px - 0.07 * reloadW + this.swayYaw * 0.05 * steady,
        py + 0.13 * reloadW,
        pz + 0.06 * this.swapDip - 0.12 * reloadW,
      );
      this.weaponPivot.rotation.set(
        lerp3(spec.hipRot[0], adsPoseNow.rot[0], ads) - 0.12 * reloadW + recoilPitch * 0.9 * k * kickRot + spec.sprintRot[0] * sw,
        lerp3(spec.hipRot[1], adsPoseNow.rot[1], ads) + 0.1 * reloadW + spec.sprintRot[1] * sw,
        lerp3(spec.hipRot[2], adsPoseNow.rot[2], ads) - 0.5 * reloadW + spec.sprintRot[2] * sw,
      );
      this.weaponPivot.scale.setScalar(spec.scale);

      // Part transforms, shared with the third-person rig rules.
      const kick = clamp(p.muzzleKick, 0, 1);
      // Reload (Run 2.7): the scattergun's pump node racks back from progress 0.16 and slams
      // forward at 0.84, the same window as the pumpBack / pumpForward reload cues. The support
      // hand follows the pump through the existing `gun.pump.position.z` offset below.
      let pumpReload = 0;
      if (p.reloading && gun.pump) {
        const prP = clamp(1 - p.reloadTimer / def.reloadTime, 0, 1);
        pumpReload = smoothstep(0.16, 0.46, prP) * (1 - smoothstep(0.68, 0.84, prP));
      }
      if (gun.pump) gun.pump.position.z = gun.pumpRestZ + 0.055 * kick + 0.085 * pumpReload;
      if (gun.magazine) {
        gun.magazine.position.copy(gun.magRest);
        gun.magazine.rotation.copy(gun.magRestRot);
        // Unlike the third-person clip, the first-person magazine stays visible: the support
        // hand carries it out and back for the whole reload, so it must never vanish mid-grip.
        gun.magazine.visible = true;
        // First-person travel is shorter than the third-person clip so the magazine and the
        // hand carrying it stay inside the frame at 55° FOV.
        if (gun.magStyle === "drop") {
          gun.magazine.position.y -= 0.24 * magE;
          gun.magazine.rotation.x += 0.3 * magE;
        } else {
          gun.magazine.position.x += 0.2 * magE;
        }
      }
      if (gun.barrelLoad) {
        const ammo = shownSlot === 0 ? p.ammo[0] : p.ammo[1];
        gun.barrelLoad.visible = ammo > 0 && p.muzzleKick < 0.04 && !p.reloading;
      }
      if (gun.tapeRoll) {
        // Red Tape reload: the roll spins up while the fresh roll unspools (0.16..0.84), the
        // same window as the tapeRoll / tapeSlap cues.
        if (p.reloading) {
          const prT = clamp(1 - p.reloadTimer / def.reloadTime, 0, 1);
          if (prT >= 0.16 && prT < 0.84) this.tapeSpin += d * 24;
        }
        gun.tapeRoll.rotation.x = gun.tapeRestRotX + time * 2.6 + this.tapeSpin;
      }

      // Flash follows the active weapon's muzzle node.
      this.attachFlash(gun.muzzle);
      this.flashMesh.position.set(0, 0, 0);

      // Hands: trigger hand on the grip; support hand under the fore-end (following the pump
      // when it racks), or locked to the live Magazine node for the whole magazine swap.
      this.placeArm(this.armRight, spec.grip, spec.right);
      let lx = spec.fore[0];
      let ly = spec.fore[1];
      let lz = spec.fore[2];
      if (gun.pump) lz += gun.pump.position.z - gun.pumpRestZ;
      let leftSpec: ArmSpec = spec.left;
      if (handOnMag > 0) {
        if (gun.magazine) {
          this.magazineHoldPoint(gun.magazine, magPoint);
          magPoint.x += spec.magHold[0];
          magPoint.y += spec.magHold[1];
          magPoint.z += spec.magHold[2];
          // Swing out around the left of the receiver instead of through it.
          const arc = Math.sin(Math.PI * handOnMag);
          magPoint.x -= 0.05 * arc;
          magPoint.y -= 0.04 * arc;
          lx += (magPoint.x - lx) * handOnMag;
          ly += (magPoint.y - ly) * handOnMag;
          lz += (magPoint.z - lz) * handOnMag;
        }
        leftSpec = lerpArmSpec(spec.left, spec.leftReload, handOnMag);
      }
      this.placeArm(this.armLeft, [lx, ly, lz], leftSpec);
    }

    // Melee pose: procedural wind-up and sweep, scissor blades open and snap shut at the hit frame.
    if (meleeOn) {
      const u = clamp(1 - p.meleeTimer / MELEE.duration, 0, 1);
      const wind = smoothstep(0, 0.3, u) * (1 - smoothstep(0.4, 0.62, u));
      const strike = smoothstep(0.28, 0.5, u) * (1 - smoothstep(0.64, 0.98, u));
      const open = smoothstep(0, 0.3, u) * (1 - smoothstep(0.32, 0.42, u));
      const spec = MELEE_VIEW[skin];
      this.meleePivot.position.set(
        spec.pos[0] + 0.07 * wind - 0.32 * strike + bobX * 0.5,
        spec.pos[1] + 0.08 * wind + 0.05 * strike - 0.02 * Math.abs(strike) + bobY * 0.5,
        spec.pos[2] + 0.06 * wind - 0.18 * strike,
      );
      this.meleePivot.rotation.set(
        spec.rot[0] + 0.38 * wind - 0.62 * strike,
        spec.rot[1] - 0.52 * wind + 1.0 * strike,
        spec.rot[2] - 0.42 * wind + 0.72 * strike,
      );
      this.meleePivot.scale.setScalar(1);
      this.meleeRoot.scale.setScalar(spec.scale);
      this.placeArm(
        this.armMelee,
        [spec.grip[0] * spec.scale, spec.grip[1] * spec.scale, spec.grip[2] * spec.scale],
        MELEE_ARM,
      );
      const scissors = this.meleeRigs.get("golden-scissors");
      if (scissors) {
        if (scissors.bladeA) scissors.bladeA.rotation.x = scissors.bladeRestA - 0.157 * open;
        if (scissors.bladeB) scissors.bladeB.rotation.x = scissors.bladeRestB + 0.157 * open;
      }
      this.flashMesh.visible = false;
      this.flashTimer = 0;
      if (this.flashMesh.parent) this.flashMesh.parent.remove(this.flashMesh);
      this.activeFlashParent = null;
    } else {
      const scissors = this.meleeRigs.get("golden-scissors");
      if (scissors) {
        if (scissors.bladeA) scissors.bladeA.rotation.x = scissors.bladeRestA;
        if (scissors.bladeB) scissors.bladeB.rotation.x = scissors.bladeRestB;
      }
    }

    // Muzzle puff timer.
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - d);
      if (this.flashTimer <= 0 || meleeOn) {
        this.flashTimer = 0;
        this.flashMesh.visible = false;
      } else {
        const scale = FLASH_SCALES[def.model] ?? 1;
        const life = this.flashTimer / FEEL.effects.muzzle.time;
        this.flashMesh.scale.setScalar(this.flashBase * scale * FEEL.effects.muzzle.scale * (0.7 + life * 0.5));
        this.flashMesh.rotation.z = this.flashRot;
      }
    }

    // Debate Mic: the same giant microphone prop pops up in front of the first-person camera.
    const micOn = p.micFlash > 0;
    this.micGroup.visible = micOn;
    if (micOn) {
      const micT = clamp(1 - p.micFlash / MIC_FLASH_TIME, 0, 1);
      const popIn = easeOutCubic(clamp(micT / 0.17, 0, 1));
      const popOut = 1 - smoothstep(0.72, 1, micT);
      this.micGroup.scale.setScalar(Math.max(0.001, 0.3 * (0.2 + 1.05 * popIn) * popOut));
      this.micGroup.position.set(0.1, -0.15 + 0.1 * easeOutCubic(micT), -0.62);
      this.micGroup.rotation.set(0.16, 0.28, -0.45 + 0.5 * micT);
      if (this.micBurstMat) this.micBurstMat.opacity = 0.9 * popOut;
    }

    this.scene.updateMatrixWorld(true);
  }

  /**
   * Place one arm so the wrapped fingers close on `hold` (gun-local space): the forearm runs
   * along spec.dir (wrist to elbow, straight wrist through the cuff and sleeve), the palm faces
   * spec.palm, and the upper arm runs from the elbow along spec.upper off-screen.
   */
  private placeArm(arm: ArmRig, hold: Vec3, spec: ArmSpec): void {
    const z = armZ.set(spec.dir[0], spec.dir[1], spec.dir[2]).normalize();
    const x = armX.set(spec.palm[0], spec.palm[1], spec.palm[2]);
    x.addScaledVector(z, -x.dot(z));
    if (x.lengthSq() < 1e-6) {
      x.set(1, 0, 0).addScaledVector(z, -z.x);
      if (x.lengthSq() < 1e-6) x.set(0, 1, 0).addScaledVector(z, -z.y);
    }
    x.normalize();
    const y = armY.crossVectors(z, x);
    const H = arm.hold;
    const wristX = hold[0] - x.x * H[0] - z.x * H[2];
    const wristY = hold[1] - x.y * H[0] - z.y * H[2];
    const wristZ = hold[2] - x.z * H[0] - z.z * H[2];
    arm.lower.position.set(wristX, wristY, wristZ);
    armBasis.makeBasis(x, y, z);
    arm.lower.quaternion.setFromRotationMatrix(armBasis);
    const u = armU.set(spec.upper[0], spec.upper[1], spec.upper[2]).normalize();
    arm.upper.position.set(
      wristX + z.x * ELBOW_Z + u.x * UPPER_ARM_LEN * 0.5,
      wristY + z.y * ELBOW_Z + u.y * UPPER_ARM_LEN * 0.5,
      wristZ + z.z * ELBOW_Z + u.z * UPPER_ARM_LEN * 0.5,
    );
    scratchQ.setFromUnitVectors(Z_AXIS, u);
    arm.upper.quaternion.copy(scratchQ);
  }

  /** Live position of a magazine node in weaponPivot (gun-local) space, following its parents. */
  private magazineHoldPoint(mag: THREE.Object3D, out: THREE.Vector3): void {
    magMatrix.identity();
    let node: THREE.Object3D | null = mag;
    while (node && node !== this.weaponPivot) {
      node.updateMatrix();
      magMatrix.premultiply(node.matrix);
      node = node.parent;
    }
    out.setFromMatrixPosition(magMatrix);
  }

  private attachFlash(parent: THREE.Object3D): void {
    if (this.activeFlashParent === parent) return;
    if (this.flashMesh.parent) this.flashMesh.parent.remove(this.flashMesh);
    parent.add(this.flashMesh);
    this.activeFlashParent = parent;
  }

  /**
   * Free viewmodel resources. Each item has exactly one owner: rigMaterials holds every cloned
   * weapon rig material (guns and melee props); the arm rigs own their materials and geometries;
   * owned* holds the flash mesh and mic parts. Nothing is disposed twice.
   */
  dispose(): void {
    this.disposed = true;
    for (const material of this.rigMaterials) material.dispose();
    for (const arm of [this.armRight, this.armLeft, this.armMelee]) {
      for (const material of arm.materials) material.dispose();
      arm.group.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh && mesh.geometry) mesh.geometry.dispose();
      });
    }
    for (const geometry of this.ownedGeometries) geometry.dispose();
    for (const material of this.ownedMaterials) material.dispose();
    for (const texture of this.ownedTextures) texture.dispose();
  }
}

function lerp3(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function lerpArmSpec(a: ArmSpec, b: ArmSpec, t: number): ArmSpec {
  if (t <= 0) return a;
  if (t >= 1) return b;
  return {
    dir: lerpVec3(a.dir, b.dir, t),
    palm: lerpVec3(a.palm, b.palm, t),
    upper: lerpVec3(a.upper, b.upper, t),
  };
}

/** View spec that belongs to a gun GLB id (every gun has exactly one WeaponId). */
function viewSpecForGun(id: GunModelId): GunViewSpec {
  switch (id) {
    case "talking-point":
      return GUN_VIEW.rifle;
    case "filibuster-smg":
      return GUN_VIEW.smg;
    case "exit-poll":
      return GUN_VIEW.marksman;
    case "red-tape":
      return GUN_VIEW.redtape;
    case "pork-barrel":
      return GUN_VIEW.porkbarrel;
    case "wave-scattergun":
      return GUN_VIEW.scattergun;
  }
}
