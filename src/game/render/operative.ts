import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Politician, Team } from "../../data/roster";
import { clamp, lerp } from "../math";
import type { SimulationState } from "../types";
import { WEAPONS, type WeaponId } from "../weapons";

/**
 * M0 campaign operative: a stylized low-poly figure built entirely from primitives.
 * No external models or textures. Render-side only; all state is read from SimulationState.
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
    skin: 0xe9b58c,
    hair: 0xe7c35a,
    hairStyle: "sweep",
    tie: 0xb3232a,
    tieLength: "long",
    shades: false,
  },
  "george-shrub": {
    skin: 0xe3b596,
    hair: 0xb9b6b0,
    hairStyle: "crop",
    tie: 0xb3232a,
    tieLength: "short",
    shades: false,
  },
  "joel-byden": {
    skin: 0xeac0a4,
    hair: 0xf2efe6,
    hairStyle: "white",
    tie: 0x1d4e9e,
    tieLength: "short",
    shades: true,
  },
  "barry-obama": {
    skin: 0x8b5a3c,
    hair: 0x1b1724,
    hairStyle: "neat",
    tie: 0x1d4e9e,
    tieLength: "short",
    shades: false,
  },
};

const TEAM_HEX: Record<Team, number> = { red: 0xb3232a, blue: 0x1d4e9e };
const SUIT_HEX = 0x23202e;

const WALK_SPEED = 5.1;
const HIP_Y = 0.92;
const THIGH = 0.44;
const SHIN = 0.36;
const SHOE_H = 0.12;
const LEG_X = 0.145;
const SHOULDER_X = 0.3;
const SHOULDER_Y = 0.47;
const UPPER_ARM = 0.32;
const FOREARM = 0.35;
const HEAD_Y = 0.69;
const TIE_BASE_PITCH = -0.095;
const UP = new THREE.Vector3(0, 1, 0);

function identityFor(politician: Politician): OperativeIdentity {
  const found = IDENTITIES[politician.id];
  if (found) return found;
  const tie = TEAM_HEX[politician.team];
  return {
    skin: 0xe4b696,
    hair: 0x3a2a24,
    hairStyle: "crop",
    tie,
    tieLength: "short",
    shades: false,
  };
}

function box(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function cylY(
  rTop: number,
  rBottom: number,
  height: number,
  segments: number,
  x: number,
  y: number,
  z: number,
  scaleZ = 1,
  rotY = 0,
): THREE.CylinderGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBottom, height, segments);
  if (scaleZ !== 1) g.scale(1, 1, scaleZ);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

function cylZ(
  rTop: number,
  rBottom: number,
  length: number,
  segments: number,
  x: number,
  y: number,
  z: number,
): THREE.CylinderGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBottom, length, segments);
  g.rotateX(Math.PI / 2);
  g.rotateY(Math.PI / segments);
  g.translate(x, y, z);
  return g;
}

function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!g) throw new Error("Could not merge operative geometry.");
  return g;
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

function hex(n: number): string {
  return `#${n.toString(16).padStart(6, "0")}`;
}

function round(n: number, digits = 3): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

interface WeaponModel {
  id: WeaponId;
  group: THREE.Group;
  flashPos: THREE.Vector3;
  gripR: THREE.Vector3;
  gripL: THREE.Vector3;
  magPos: THREE.Vector3;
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
}

export class OperativeRig {
  readonly root = new THREE.Group();

  private readonly identity: OperativeIdentity;
  private readonly teamHex: number;

  private readonly suitMat: THREE.MeshLambertMaterial;
  private readonly lapelMat: THREE.MeshLambertMaterial;
  private readonly creamMat: THREE.MeshLambertMaterial;
  private readonly shirtMat: THREE.MeshLambertMaterial;
  private readonly inkMat: THREE.MeshLambertMaterial;
  private readonly soleMat: THREE.MeshLambertMaterial;
  private readonly skinMat: THREE.MeshLambertMaterial;
  private readonly hairMat: THREE.MeshLambertMaterial;
  private readonly teamMat: THREE.MeshLambertMaterial;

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

  private readonly shoulderL = new THREE.Vector3(-SHOULDER_X, SHOULDER_Y, 0);
  private readonly shoulderR = new THREE.Vector3(SHOULDER_X, SHOULDER_Y, 0);
  private readonly poleL = new THREE.Vector3(-0.85, -0.65, 0.42).normalize();
  private readonly poleR = new THREE.Vector3(0.85, -0.65, 0.42).normalize();

  // Scratch vectors for IK, grip targets and debug only.
  private readonly ikDir = new THREE.Vector3();
  private readonly ikPerp = new THREE.Vector3();
  private readonly ikElbow = new THREE.Vector3();
  private readonly ikHand = new THREE.Vector3();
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

  private flashTimer = 0;
  private flashBase = 1;
  private flashRot = 0;
  private reachError = 0;

  constructor(politician: Politician) {
    this.identity = identityFor(politician);
    this.teamHex = TEAM_HEX[politician.team];

    this.suitMat = new THREE.MeshLambertMaterial({
      color: SUIT_HEX,
      emissive: 0x0e0c16,
      emissiveIntensity: 0.55,
      flatShading: true,
    });
    this.lapelMat = new THREE.MeshLambertMaterial({
      color: 0x322c43,
      emissive: 0x0e0c16,
      emissiveIntensity: 0.45,
      flatShading: true,
    });
    this.creamMat = new THREE.MeshLambertMaterial({ color: 0xf6eee0, flatShading: true });
    this.shirtMat = new THREE.MeshLambertMaterial({
      color: 0xfbf5e8,
      emissive: 0x2a2418,
      emissiveIntensity: 0.25,
      flatShading: true,
      side: THREE.DoubleSide,
    });
    this.inkMat = new THREE.MeshLambertMaterial({
      color: 0x1b1420,
      emissive: 0x090610,
      emissiveIntensity: 0.4,
      flatShading: true,
    });
    this.soleMat = new THREE.MeshLambertMaterial({ color: 0xe8dfcd, flatShading: true });
    this.skinMat = new THREE.MeshLambertMaterial({
      color: this.identity.skin,
      emissive: this.identity.skin,
      emissiveIntensity: 0.08,
      flatShading: true,
    });
    this.hairMat = new THREE.MeshLambertMaterial({
      color: this.identity.hair,
      flatShading: true,
    });
    this.teamMat = new THREE.MeshLambertMaterial({
      color: this.teamHex,
      emissive: this.teamHex,
      emissiveIntensity: 0.2,
      flatShading: true,
    });

    this.weaponRig.rotation.order = "YXZ";
    this.upper.add(this.head, this.tie, this.weaponRig);
    this.root.add(this.upper);

    this.buildLegs();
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
  }

  private makeMesh(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildLegs(): void {
    const thighGeo = merged([
      (() => {
        const g = new THREE.CylinderGeometry(0.098, 0.08, THIGH + 0.03, 6);
        g.scale(1, 1, 0.95);
        g.translate(0, -(THIGH + 0.03) / 2 + 0.02, 0);
        return g;
      })(),
    ]);
    const shinGeo = merged([
      (() => {
        const g = new THREE.CylinderGeometry(0.08, 0.062, SHIN + 0.02, 6);
        g.scale(1, 1, 0.95);
        g.translate(0, -(SHIN + 0.02) / 2, 0);
        return g;
      })(),
    ]);
    const shoeGeo = merged([
      box(0.175, 0.115, 0.32, 0, -0.0575, -0.06),
      box(0.15, 0.085, 0.11, 0, -0.0, 0.055),
    ]);
    const soleGeo = merged([box(0.182, 0.03, 0.33, 0, -0.105, -0.06)]);

    for (const side of [-1, 1] as const) {
      const leg = side < 0 ? this.legL : this.legR;
      const knee = side < 0 ? this.kneeL : this.kneeR;
      const foot = side < 0 ? this.footL : this.footR;

      leg.add(this.makeMesh(thighGeo.clone(), this.suitMat));
      knee.position.y = -THIGH;
      knee.add(this.makeMesh(shinGeo.clone(), this.suitMat));
      foot.position.y = -SHIN;
      foot.add(this.makeMesh(shoeGeo.clone(), this.inkMat));
      foot.add(this.makeMesh(soleGeo.clone(), this.soleMat));
      knee.add(foot);
      leg.add(knee);
      leg.position.set(side * LEG_X, HIP_Y, 0);
      this.root.add(leg);

      for (const x of [-0.088, 0.088]) {
        for (const z of [-0.222, 0.102]) {
          const marker = new THREE.Object3D();
          marker.position.set(x, -SHOE_H, z);
          foot.add(marker);
          this.soleMarkers.push(marker);
        }
      }
    }
    thighGeo.dispose();
    shinGeo.dispose();
    shoeGeo.dispose();
    soleGeo.dispose();
  }

  private buildTorso(): void {
    const jacket = new THREE.CylinderGeometry(0.31, 0.235, 0.5, 8);
    jacket.rotateY(Math.PI / 8);
    jacket.scale(1, 1, 0.68);
    jacket.translate(0, 0.25, 0);
    const hips = box(0.4, 0.15, 0.235, 0, 0, 0);
    const torsoGeo = merged([jacket, hips]);
    this.upper.add(this.makeMesh(torsoGeo, this.suitMat));

    const lapelGeo = merged([
      box(0.052, 0.25, 0.03, -0.078, 0.398, -0.2, TIE_BASE_PITCH, 0, 0.21),
      box(0.052, 0.25, 0.03, 0.078, 0.398, -0.2, TIE_BASE_PITCH, 0, -0.21),
    ]);
    this.upper.add(this.makeMesh(lapelGeo, this.lapelMat));

    const shirtShape = new THREE.Shape();
    shirtShape.moveTo(-0.105, 0);
    shirtShape.lineTo(0.105, 0);
    shirtShape.lineTo(0.062, -0.15);
    shirtShape.lineTo(0, -0.255);
    shirtShape.lineTo(-0.062, -0.15);
    shirtShape.closePath();
    const shirtGeo = new THREE.ShapeGeometry(shirtShape);
    shirtGeo.rotateY(Math.PI);
    shirtGeo.rotateX(TIE_BASE_PITCH);
    shirtGeo.translate(0, 0.5, -0.198);
    this.upper.add(this.makeMesh(shirtGeo, this.shirtMat));

    const collarGeo = merged([cylY(0.132, 0.148, 0.065, 8, 0, 0.512, 0, 0.84, Math.PI / 8)]);
    this.upper.add(this.makeMesh(collarGeo, this.creamMat));

    // Tie: knot, blade, pointed tip. Pivot sits at the collar.
    this.tie.position.set(0, 0.486, -0.212);
    const tieLen = this.identity.tieLength === "long" ? 0.34 : 0.24;
    const tip = new THREE.ConeGeometry(0.06, 0.11, 4);
    tip.scale(1, 1, 0.34);
    tip.rotateX(Math.PI);
    tip.translate(0, -0.07 - tieLen - 0.01, 0);
    const tieGeo = merged([
      box(0.088, 0.07, 0.042, 0, -0.035, 0),
      box(0.078, tieLen, 0.032, 0, -0.07 - tieLen / 2, 0),
      tip,
    ]);
    this.tie.add(this.makeMesh(tieGeo, this.teamMat));
    this.upper.add(this.tie);
  }

  private buildHead(): void {
    this.head.position.y = HEAD_Y;

    const headSphere = new THREE.SphereGeometry(0.17, 8, 6);
    headSphere.scale(0.94, 1, 0.94);
    const nose = new THREE.ConeGeometry(0.042, 0.085, 4);
    nose.rotateX(-Math.PI / 2);
    nose.translate(0, -0.02, -0.185);
    const neck = new THREE.CylinderGeometry(0.068, 0.082, 0.13, 8);
    neck.translate(0, -0.15, 0.005);
    const skinGeo = merged([
      headSphere,
      box(0.045, 0.075, 0.06, -0.162, -0.005, 0.015),
      box(0.045, 0.075, 0.06, 0.162, -0.005, 0.015),
      nose,
      neck,
    ]);
    this.head.add(this.makeMesh(skinGeo, this.skinMat));

    const faceParts: THREE.BufferGeometry[] = [
      box(0.058, 0.017, 0.02, -0.062, 0.084, -0.142, 0, 0, 0.1),
      box(0.058, 0.017, 0.02, 0.062, 0.084, -0.142, 0, 0, -0.1),
      box(0.064, 0.02, 0.02, 0, -0.083, -0.146),
      box(0.036, 0.017, 0.018, -0.048, -0.074, -0.144, 0, 0, -0.55),
      box(0.036, 0.017, 0.018, 0.048, -0.074, -0.144, 0, 0, 0.55),
    ];
    if (this.identity.shades) {
      faceParts.push(
        box(0.086, 0.05, 0.03, -0.066, 0.028, -0.153),
        box(0.086, 0.05, 0.03, 0.066, 0.028, -0.153),
        box(0.05, 0.016, 0.026, 0, 0.036, -0.158),
        box(0.016, 0.022, 0.14, -0.152, 0.03, -0.075),
        box(0.016, 0.022, 0.14, 0.152, 0.03, -0.075),
      );
    } else {
      faceParts.push(
        box(0.032, 0.05, 0.022, -0.06, 0.025, -0.151),
        box(0.032, 0.05, 0.022, 0.06, 0.025, -0.151),
      );
    }
    this.head.add(this.makeMesh(merged(faceParts), this.inkMat));

    // Hair: a closed low-poly cap plus style blocks, so every style reads from behind.
    const hairParts: THREE.BufferGeometry[] = [];
    const cap = new THREE.SphereGeometry(0.18, 8, 5);
    cap.scale(0.96, 0.66, 0.94);
    cap.translate(0, 0.082, 0.02);
    hairParts.push(cap);
    const style = this.identity.hairStyle;
    if (style === "sweep") {
      hairParts.push(
        box(0.29, 0.085, 0.16, 0.03, 0.178, -0.075, 0.12, 0, -0.24),
        box(0.17, 0.06, 0.13, -0.055, 0.198, -0.05, 0.06, 0.15, -0.42),
        box(0.028, 0.085, 0.055, -0.148, 0.015, -0.02),
        box(0.028, 0.085, 0.055, 0.148, 0.015, -0.02),
      );
    } else if (style === "crop") {
      hairParts.push(
        box(0.275, 0.075, 0.25, 0, 0.178, 0.012),
        box(0.235, 0.05, 0.05, 0, 0.152, -0.112),
        box(0.028, 0.075, 0.05, -0.15, 0.02, -0.02),
        box(0.028, 0.075, 0.05, 0.15, 0.02, -0.02),
      );
    } else if (style === "white") {
      hairParts.push(
        box(0.29, 0.135, 0.115, 0, 0.106, 0.105, 0.1, 0, 0),
        box(0.255, 0.065, 0.17, 0.015, 0.196, -0.02, 0.08, 0, 0.08),
        box(0.055, 0.115, 0.16, -0.14, 0.076, 0.035),
        box(0.055, 0.115, 0.16, 0.14, 0.076, 0.035),
        box(0.026, 0.08, 0.05, -0.15, 0.0, -0.02),
        box(0.026, 0.08, 0.05, 0.15, 0.0, -0.02),
      );
    } else {
      hairParts.push(
        box(0.25, 0.065, 0.235, 0, 0.178, 0.0, -0.04, 0, 0),
        box(0.215, 0.05, 0.05, 0, 0.162, -0.105, -0.04, 0, 0),
        box(0.026, 0.075, 0.05, -0.15, 0.018, -0.02),
        box(0.026, 0.075, 0.05, 0.15, 0.018, -0.02),
      );
    }
    this.head.add(this.makeMesh(merged(hairParts), this.hairMat));
    this.upper.add(this.head);
  }

  private buildArms(): void {
    const sleeveGeo = merged([
      (() => {
        const g = new THREE.CylinderGeometry(0.056, 0.074, UPPER_ARM, 6);
        g.scale(1, 1, 0.95);
        g.translate(0, UPPER_ARM / 2, 0);
        return g;
      })(),
      (() => {
        const g = new THREE.SphereGeometry(0.078, 6, 4);
        g.translate(0, 0.01, 0);
        return g;
      })(),
    ]);
    const foreSleeveGeo = merged([
      (() => {
        const g = new THREE.CylinderGeometry(0.05, 0.058, FOREARM, 6);
        g.translate(0, FOREARM / 2, 0);
        return g;
      })(),
    ]);
    const cuffGeo = merged([cylY(0.064, 0.064, 0.05, 6, 0, FOREARM - 0.022, 0)]);
    const handGeo = merged([
      (() => {
        const g = new THREE.SphereGeometry(0.058, 6, 4);
        g.scale(0.92, 1.0, 1.12);
        g.translate(0, FOREARM + 0.018, 0);
        return g;
      })(),
    ]);
    const armbandGeo = merged([cylY(0.073, 0.073, 0.085, 6, 0, 0.15, 0)]);

    for (const side of [-1, 1] as const) {
      const upperArm = side < 0 ? this.upperArmL : this.upperArmR;
      const foreArm = side < 0 ? this.foreArmL : this.foreArmR;
      upperArm.add(this.makeMesh(sleeveGeo.clone(), this.suitMat));
      if (side > 0) upperArm.add(this.makeMesh(armbandGeo.clone(), this.teamMat));
      foreArm.add(this.makeMesh(foreSleeveGeo.clone(), this.suitMat));
      foreArm.add(this.makeMesh(cuffGeo.clone(), this.creamMat));
      foreArm.add(this.makeMesh(handGeo.clone(), this.skinMat));
      this.upper.add(upperArm, foreArm);
    }
    sleeveGeo.dispose();
    foreSleeveGeo.dispose();
    cuffGeo.dispose();
    handGeo.dispose();
    armbandGeo.dispose();
  }

  private buildWeapon(slot: 0 | 1): WeaponModel {
    const cream: THREE.BufferGeometry[] = [];
    const ink: THREE.BufferGeometry[] = [];
    const team: THREE.BufferGeometry[] = [];

    if (slot === 0) {
      // Talking Point Rifle: cream carbine with a team-color magazine and accents.
      cream.push(
        box(0.086, 0.13, 0.3, 0, 0.035, -0.055),
        box(0.076, 0.086, 0.25, 0, 0.036, -0.33),
        box(0.068, 0.105, 0.17, 0, 0.015, 0.175),
        box(0.062, 0.064, 0.115, 0, 0.155, -0.035),
        box(0.066, 0.028, 0.105, 0, -0.168, -0.092, 0.2, 0, 0),
        cylZ(0.044, 0.038, 0.1, 8, 0, 0.04, -0.655),
      );
      ink.push(
        box(0.05, 0.03, 0.24, 0, 0.093, -0.33),
        box(0.046, 0.026, 0.27, 0, 0.112, -0.04),
        box(0.048, 0.042, 0.02, 0, 0.158, -0.094),
        box(0.05, 0.04, 0.018, 0, 0.158, 0.024),
        box(0.076, 0.145, 0.032, 0, 0.005, 0.268),
        box(0.074, 0.048, 0.145, 0, 0.083, 0.175),
        box(0.052, 0.115, 0.065, 0, -0.075, 0.055, -0.22, 0, 0),
        box(0.05, 0.085, 0.055, 0, -0.02, -0.34, -0.1, 0, 0),
        box(0.018, 0.022, 0.07, 0, -0.038, 0.0),
        cylZ(0.024, 0.026, 0.21, 8, 0, 0.04, -0.55),
        cylZ(0.024, 0.024, 0.03, 8, 0, 0.04, -0.706),
      );
      team.push(
        cylZ(0.046, 0.046, 0.032, 8, 0, 0.04, -0.588),
        box(0.073, 0.032, 0.06, 0, 0.015, 0.215),
        box(0.092, 0.034, 0.075, 0, 0.04, -0.17),
        box(0.082, 0.03, 0.16, 0, 0.065, -0.34),
        box(0.058, 0.165, 0.095, 0, -0.085, -0.075, 0.2, 0, 0),
      );
    } else {
      // Wave Scattergun: short, chunky pump blaster with a wide choke.
      cream.push(
        box(0.105, 0.135, 0.22, 0, 0.03, 0.0),
        box(0.11, 0.115, 0.36, 0, 0.045, -0.29),
        box(0.085, 0.12, 0.18, 0, 0.005, 0.19),
        box(0.13, 0.128, 0.035, 0, 0.045, -0.478),
        box(0.1, 0.1, 0.014, 0, 0.045, -0.5),
        box(0.088, 0.045, 0.13, 0, 0.075, 0.19),
        box(0.026, 0.03, 0.03, 0, 0.118, -0.43),
      );
      ink.push(
        box(0.14, 0.14, 0.075, 0, 0.045, -0.488),
        box(0.07, 0.07, 0.02, 0, 0.045, -0.532),
        box(0.09, 0.15, 0.035, 0, 0.0, 0.288),
        box(0.055, 0.12, 0.07, 0, -0.075, 0.06, -0.22, 0, 0),
        box(0.04, 0.03, 0.07, 0, 0.115, -0.09),
        box(0.02, 0.04, 0.08, 0.053, 0.04, 0.0),
      );
      team.push(
        box(0.118, 0.125, 0.075, 0, 0.045, -0.34),
        box(0.098, 0.07, 0.15, 0, -0.035, -0.3),
        box(0.104, 0.076, 0.02, 0, -0.035, -0.245),
        box(0.104, 0.076, 0.02, 0, -0.035, -0.3),
        box(0.104, 0.076, 0.02, 0, -0.035, -0.355),
        box(0.112, 0.055, 0.13, 0, 0.045, 0.0),
        box(0.03, 0.03, 0.03, 0, 0.14, -0.09),
      );
    }

    // Slightly oversized so both blasters read at over-the-shoulder distance.
    const scale = 1.1;
    const visual = new THREE.Group();
    visual.scale.setScalar(scale);
    visual.add(this.makeMesh(merged(cream), this.creamMat));
    visual.add(this.makeMesh(merged(ink), this.inkMat));
    visual.add(this.makeMesh(merged(team), this.teamMat));
    const group = new THREE.Group();
    group.add(visual);

    if (slot === 0) {
      return {
        id: "rifle",
        group,
        flashPos: new THREE.Vector3(0, 0.044, -0.836),
        gripR: new THREE.Vector3(0, -0.022, 0.0605),
        gripL: new THREE.Vector3(0, -0.055, -0.374),
        magPos: new THREE.Vector3(0, -0.143, -0.077),
      };
    }
    return {
      id: "scattergun",
      group,
      flashPos: new THREE.Vector3(0, 0.0495, -0.627),
      gripR: new THREE.Vector3(0, -0.022, 0.0605),
      gripL: new THREE.Vector3(0, -0.055, -0.33),
      magPos: new THREE.Vector3(0, -0.044, 0.0),
    };
  }

  private makeFlash(): THREE.Mesh {
    const long = new THREE.ConeGeometry(0.17, 0.64, 5);
    long.rotateX(-Math.PI / 2);
    long.translate(0, 0, -0.16);
    const sideA = new THREE.ConeGeometry(0.06, 0.24, 4);
    sideA.rotateZ(-Math.PI / 2);
    sideA.translate(0.08, 0, -0.08);
    const sideB = new THREE.ConeGeometry(0.06, 0.24, 4);
    sideB.rotateZ(Math.PI / 2);
    sideB.translate(-0.08, 0, -0.08);
    const geo = merged([long, sideA, sideB]);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffe3ad,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = 4;
    return mesh;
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

  private solveArm(
    upperArm: THREE.Group,
    foreArm: THREE.Group,
    shoulder: THREE.Vector3,
    target: THREE.Vector3,
    pole: THREE.Vector3,
  ): void {
    const dir = this.ikDir.subVectors(target, shoulder);
    let dist = dir.length();
    if (dist < 1e-4) {
      dir.set(0, -1, 0);
      dist = 1e-4;
    } else {
      dir.multiplyScalar(1 / dist);
    }
    const maxReach = UPPER_ARM + FOREARM - 0.006;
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
    if (perp.lengthSq() < 1e-6) {
      perp.set(0, -1, 0).addScaledVector(dir, dir.y);
    }
    perp.normalize();
    const elbow = this.ikElbow
      .copy(shoulder)
      .addScaledVector(dir, UPPER_ARM * cosA)
      .addScaledVector(perp, UPPER_ARM * sinA);
    const hand = this.ikHand.copy(shoulder).addScaledVector(dir, dist);

    upperArm.position.copy(shoulder);
    this.ikBone.subVectors(elbow, shoulder).normalize();
    upperArm.quaternion.setFromUnitVectors(UP, this.ikBone);

    foreArm.position.copy(elbow);
    this.ikBone.subVectors(hand, elbow).normalize();
    foreArm.quaternion.setFromUnitVectors(UP, this.ikBone);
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
      if (speed > 0.25) {
        this.phase += (4.4 + speed * 2.5) * frameDt;
        if (this.phase > Math.PI * 2) this.phase -= Math.PI * 2;
      }
    }

    const aimW = this.aimW;
    const sprintW = this.sprintW;
    const slideW = this.slideW;
    const airW = this.airW;
    const cW = clamp(clamp(p.crouchBlend, 0, 1) - slideW, 0, 1);
    this.lastCrouchW = cW;

    const cy = Math.cos(this.bodyYaw);
    const sy = Math.sin(this.bodyYaw);
    const localFwd = p.vx * -sy + p.vz * -cy;
    const localRight = p.vx * cy + p.vz * -sy;
    const speedNorm = clamp(speed / WALK_SPEED, 0, 1.5);
    const mobility = (1 - slideW) * (1 - cW) * (1 - airW);
    const runMag = speedNorm * mobility;
    const strafeAim = aimW > 0.5;
    const strideDir = strafeAim && localFwd < -0.2 ? -1 : 1;
    const strideAmp = (sprintW > 0.5 ? 0.86 : 0.62) * runMag;
    const kneeAmp = (sprintW > 0.5 ? 1.18 : 0.92) * runMag;
    const phL = this.phase;
    const phR = this.phase + Math.PI;
    let hxL = strideDir * strideAmp * Math.sin(phL);
    let hxR = strideDir * strideAmp * Math.sin(phR);
    const swingL = Math.max(0, Math.cos(phL) * strideDir);
    const swingR = Math.max(0, Math.cos(phR) * strideDir);
    let kL = -(0.14 * runMag + kneeAmp * (0.35 + 0.65 * swingL));
    let kR = -(0.14 * runMag + kneeAmp * (0.35 + 0.65 * swingR));
    const strafeAmt = clamp(localRight / WALK_SPEED, -1.3, 1.3) * (strafeAim ? 1 : 0.2) * mobility;
    let hzL = 0.2 * strafeAmt * Math.sin(phL) - 0.04 * strafeAmt;
    let hzR = 0.2 * strafeAmt * Math.sin(phR) + 0.04 * strafeAmt;

    // Crouch squash.
    hxL = lerp(hxL, 1.05, cW);
    hxR = lerp(hxR, 1.05, cW);
    kL = lerp(kL, -2.12, cW);
    kR = lerp(kR, -2.12, cW);
    hzL = lerp(hzL, -0.1, cW);
    hzR = lerp(hzR, 0.1, cW);

    // Slide: front leg long, back leg tucked.
    hxL = lerp(hxL, 1.36, slideW);
    hxR = lerp(hxR, -0.58, slideW);
    kL = lerp(kL, -0.24, slideW);
    kR = lerp(kR, -1.55, slideW);
    hzL = lerp(hzL, -0.04, slideW);
    hzR = lerp(hzR, 0.17, slideW);

    // Airborne tuck.
    const tuck = airW * 0.85;
    hxL = lerp(hxL, 0.42, tuck);
    hxR = lerp(hxR, 0.08, tuck);
    kL = lerp(kL, -0.92, tuck);
    kR = lerp(kR, -0.52, tuck);

    const hipDrop = (0.42 * cW + 0.52 * slideW) * (1 - airW * 0.55);
    const hipY = HIP_Y - hipDrop;
    this.legL.position.set(-LEG_X, hipY, 0);
    this.legR.position.set(LEG_X, hipY, 0);
    this.legL.rotation.set(hxL, 0, hzL);
    this.legR.rotation.set(hxR, 0, hzR);
    this.kneeL.rotation.x = kL;
    this.kneeR.rotation.x = kR;
    this.footL.rotation.set(-(hxL + kL), 0, -hzL);
    this.footR.rotation.set(-(hxR + kR), 0, -hzR);

    // Torso, breathing, head and tie.
    const kick = clamp(p.muzzleKick, 0, 1);
    const idleW = clamp(1 - speed / 1.4, 0, 1) * (1 - slideW) * (1 - airW) * (1 - cW * 0.5);
    const locoLean = -(0.055 + 0.15 * sprintW) * clamp(speed / WALK_SPEED, 0, 1.3) - 0.03 * aimW;
    let lean = locoLean;
    lean = lerp(lean, -0.24, cW);
    lean = lerp(lean, 0.26, slideW);
    lean = lerp(lean, -0.05, airW * 0.8);
    lean += kick * 0.028;
    const bodyRoll =
      -0.075 * clamp(localRight / WALK_SPEED, -1, 1) * aimW + 0.05 * slideW;
    const breath =
      (Math.sin(sim.time * 2.0) * 0.008 + Math.sin(sim.time * 1.07) * 0.003) * idleW +
      Math.sin(sim.time * 1.4) * 0.002;
    // Right-handed stance: the chest is bladed slightly right so the blaster sits on the
    // right side (hip carry) and comes up over the right shoulder (aim), where the
    // over-the-shoulder camera can read it.
    const twist = -(0.24 + 0.08 * aimW);
    this.shoulderL.set(-0.285, SHOULDER_Y, -0.14 + 0.02 * aimW);
    this.shoulderR.set(0.285, SHOULDER_Y, 0.06);
    this.upper.position.set(0, hipY + breath, 0);
    this.upper.rotation.set(lean, twist, bodyRoll);
    this.head.position.y = HEAD_Y;
    this.head.rotation.set(
      -lean * 0.55 + 0.05 * cW + Math.sin(sim.time * 1.9 + 0.4) * 0.012 * idleW,
      -twist * 0.75,
      -bodyRoll * 0.6,
    );

    const tieSway =
      Math.sin(this.phase * 2) * 0.06 * clamp(runMag, 0, 1) + Math.sin(sim.time * 2.4) * 0.025 * idleW;
    this.tie.rotation.set(
      TIE_BASE_PITCH - lean * 0.8 + tieSway - kick * 0.05,
      0,
      Math.sin(this.phase) * 0.05 * runMag - bodyRoll * 0.6,
    );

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

    let reloadDip = 0;
    let magBlend = 0;
    if (p.reloading) {
      const total = WEAPONS[p.weaponSlot].reloadTime;
      const progress = clamp(1 - p.reloadTimer / total, 0, 1);
      reloadDip = Math.pow(Math.sin(Math.PI * progress), 0.85);
      magBlend = smoothstep(0.08, 0.22, progress) * (1 - smoothstep(0.72, 0.88, progress));
    }

    // Blaster anchor in upper-body space. The weapon counter-rotates the chest twist so
    // the muzzle stays near the aim line: low-ready at the right side, shouldered when aiming.
    let wx = lerp(0.24, 0.18, aimW);
    let wy = lerp(0.37, 0.56, aimW);
    let wz = lerp(-0.1, -0.11, aimW);
    let wPitch = lerp(0.18, 0.03, aimW);
    // Aimed shots angle the blaster a little outward so its profile reads from behind.
    let worldYaw = lerp(-0.3, -0.42, aimW);
    let wRoll = lerp(-0.15, 0.0, aimW);

    wy -= 0.005 * sprintW;
    wz += 0.01 * sprintW;
    wPitch += 0.03 * sprintW;
    worldYaw += 0.02 * sprintW;

    wy += 0.015 * cW;
    wy += 0.05 * slideW;
    wz += 0.02 * slideW;
    worldYaw = lerp(worldYaw, -0.2, slideW);
    wPitch += 0.03 * slideW;
    wy += 0.012 * airW;

    const swayW = speedNorm * (1 - slideW) * (1 - cW) * (1 - airW);
    wy += (Math.abs(Math.sin(this.phase)) * 0.02 - 0.006) * swayW * (1 - aimW * 0.55);
    wx += Math.sin(this.phase) * 0.014 * swayW * (1 - aimW * 0.7);
    wRoll += Math.sin(this.phase) * 0.05 * swayW;
    wPitch += Math.sin(this.phase * 2) * 0.02 * swayW;

    wPitch += clamp(p.pitch * 0.55, -0.5, 0.32) * (0.35 + 0.65 * aimW);

    wz += kick * 0.05;
    wy += kick * 0.008;
    wPitch += kick * 0.09;
    wRoll += kick * 0.02;

    // Reload: swing the stock out to the right and the muzzle up-left so the motion
    // reads from behind while the support hand drops to the magazine well.
    wy -= reloadDip * 0.06;
    wz += reloadDip * 0.07;
    wx += reloadDip * 0.02;
    wPitch += reloadDip * 0.28;
    wRoll -= reloadDip * 0.35;
    worldYaw += reloadDip * 0.6;

    // Swap: the same cross-body swing with a deeper dip; the model flips at mid-swing.
    wy -= swapDip * 0.08;
    wz += swapDip * 0.06;
    wx += swapDip * 0.02;
    worldYaw += swapDip * 0.62;
    wPitch += swapDip * 0.2;
    wRoll -= swapDip * 0.32;

    const wYaw = worldYaw - twist;
    this.weaponRig.position.set(wx, wy, wz);
    this.weaponRig.rotation.set(wPitch, wYaw, wRoll);

    this.head.rotation.x -= reloadDip * 0.16 + swapDip * 0.1;

    // Both hands stay on the blaster. During reload the support hand drops to the mag well.
    const wq = this.weaponRig.quaternion;
    this.gripRTarget.copy(model.gripR).applyQuaternion(wq).add(this.weaponRig.position);
    this.gripLTarget.copy(model.gripL).applyQuaternion(wq).add(this.weaponRig.position);
    if (magBlend > 0.001) {
      this.magTarget.copy(model.magPos).applyQuaternion(wq).add(this.weaponRig.position);
      this.gripLTarget.lerp(this.magTarget, magBlend);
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

  getDebug(camera: THREE.PerspectiveCamera): CharacterDebugStats {
    const flashVisible = this.flashMesh.visible;
    this.flashMesh.visible = false;
    this.root.updateMatrixWorld(true);
    const box = this.boxScratch.setFromObject(this.root);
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
    };
  }
}
