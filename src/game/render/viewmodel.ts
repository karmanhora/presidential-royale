import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Politician, Team } from "../../data/roster";
import { clamp } from "../math";
import { slotWeaponId } from "../simulation";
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
  disposeRigMaterials,
  loadGunTemplate,
  loadMeleeTemplate,
  type GunRig,
  type MeleeRig,
} from "./weaponModels";
import { loadOperativeTemplate } from "./glbLoader";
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
 * First-person viewmodel: the current weapon GLB (or the operative's built-in blaster for the
 * rifle) held by two procedural suit-sleeve arms, rendered in its own scene and camera on top
 * of the world pass. Every motion is read from simulation state and the same fire event that
 * drives the third-person operative, so gameplay values never change with the camera.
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
const TEAM_RED = new THREE.Color(0xb3232a);
const TEAM_BLUE = new THREE.Color(0x1d4e9e);

/** Viewmodel camera: fixed 55° vertical so the gun does not stretch at the wide world FOV. */
export const VIEW_FOV = 55;

const FLASH_SCALES: Record<GunModelId | "rifle", number> = {
  rifle: 0.62,
  "filibuster-smg": 0.82,
  "exit-poll": 1.15,
  "red-tape": 1.1,
  "pork-barrel": 1.55,
  "wave-scattergun": 1.04,
};

/** Barrel tip of the operative's built-in blaster in WeaponSocket-local space. */
const RIFLE_TIP = new THREE.Vector3(-0.047, 0.352, 0.056);

type Vec3 = readonly [number, number, number];

interface GunViewSpec {
  hipPos: Vec3;
  hipRot: Vec3;
  adsPos: Vec3;
  adsRot: Vec3;
  scale: number;
  /** Right (trigger) hand anchor in gun-local space (grip). */
  grip: Vec3;
  /** Left (support) hand anchor in gun-local space (fore-end). */
  fore: Vec3;
  /** Hand-to-elbow direction in gun-local space. */
  rightDir: Vec3;
  leftDir: Vec3;
  /** Exit Poll scope: the gun hides behind the reticle overlay at full ADS. */
  adsHide?: boolean;
}

// Gun-local frame: -Z is the muzzle, +Y is up, +X is right (matches the v2 GLB axes).
const RIGHT_ARM: Vec3 = [0.58, -0.34, 0.66];
const LEFT_ARM: Vec3 = [-0.62, -0.36, 0.66];

// The GLB origin sits at the grip; butt length behind it decides how far forward the pivot must
// sit so the stock never crosses the near plane, and adsPos.y puts the sight line at the crosshair.
const GUN_VIEW: Record<WeaponId, GunViewSpec> = {
  rifle: {
    hipPos: [0.23, -0.14, -0.56],
    hipRot: [0.02, 0.09, 0.02],
    adsPos: [0.02, -0.145, -0.55],
    adsRot: [0.02, 0.12, 0],
    scale: 0.68,
    grip: [0, -0.035, 0.0],
    fore: [0, -0.03, -0.2],
    rightDir: RIGHT_ARM,
    leftDir: LEFT_ARM,
  },
  smg: {
    hipPos: [0.22, -0.145, -0.5],
    hipRot: [0.02, 0.09, 0.02],
    adsPos: [0, -0.17, -0.44],
    adsRot: [0, 0, 0],
    scale: 0.84,
    grip: [0, -0.055, 0.03],
    fore: [0, -0.025, -0.16],
    rightDir: RIGHT_ARM,
    leftDir: LEFT_ARM,
  },
  marksman: {
    hipPos: [0.22, -0.145, -0.52],
    hipRot: [0.02, 0.1, 0.02],
    adsPos: [0, -0.184, -0.46],
    adsRot: [0, 0, 0],
    scale: 0.82,
    grip: [0, -0.055, 0.05],
    fore: [0, -0.015, -0.2],
    rightDir: RIGHT_ARM,
    leftDir: LEFT_ARM,
    adsHide: true,
  },
  redtape: {
    hipPos: [0.225, -0.15, -0.5],
    hipRot: [0.02, 0.09, 0.02],
    adsPos: [0.02, -0.32, -0.5],
    adsRot: [0, 0, 0],
    scale: 0.78,
    grip: [0, -0.055, 0.06],
    fore: [0, -0.015, -0.12],
    rightDir: RIGHT_ARM,
    leftDir: LEFT_ARM,
  },
  porkbarrel: {
    hipPos: [0.25, -0.15, -0.78],
    hipRot: [0.02, 0.11, 0.02],
    adsPos: [-0.117, -0.27, -0.82],
    adsRot: [0, 0, 0],
    scale: 0.66,
    grip: [0.02, -0.07, 0.03],
    fore: [0.06, -0.005, -0.18],
    rightDir: RIGHT_ARM,
    leftDir: LEFT_ARM,
  },
  scattergun: {
    hipPos: [0.21, -0.14, -0.5],
    hipRot: [0.02, 0.09, 0.02],
    adsPos: [0, -0.154, -0.46],
    adsRot: [0, 0, 0],
    scale: 0.86,
    grip: [0, -0.045, 0.05],
    fore: [0, -0.008, -0.2],
    rightDir: RIGHT_ARM,
    leftDir: LEFT_ARM,
  },
};

type VmGunId = GunModelId | "rifle";

interface VmGun {
  readonly id: VmGunId;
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
  readonly materials: THREE.Material[];
}

interface MeleeViewSpec {
  pos: Vec3;
  rot: Vec3;
  scale: number;
  grip: Vec3;
  dir: Vec3;
}

const MELEE_VIEW: Record<MeleeSkinId, MeleeViewSpec> = {
  "letter-opener": {
    pos: [0.19, -0.17, -0.42],
    rot: [0.12, 0.38, 0.6],
    scale: 1.25,
    grip: [0.0, -0.045, 0.02],
    dir: [0.4, -0.56, 0.62],
  },
  "golden-scissors": {
    pos: [0.2, -0.17, -0.42],
    rot: [0.1, 0.42, 0.58],
    scale: 1.35,
    grip: [0.0, -0.05, 0.03],
    dir: [0.4, -0.56, 0.62],
  },
  "executive-pen": {
    pos: [0.22, -0.19, -0.48],
    rot: [0.14, 0.36, 0.64],
    scale: 1.25,
    grip: [0.0, -0.035, 0.05],
    dir: [0.4, -0.56, 0.62],
  },
};

const Z_AXIS = new THREE.Vector3(0, 0, 1);

interface ArmRig {
  readonly group: THREE.Group;
  readonly materials: THREE.Material[];
}

function buildArm(skinHex: number, teamHex: number): ArmRig {
  const group = new THREE.Group();
  group.name = "ViewModelArm";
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

  // Hand: palm over the grip plus a row of wrapped fingers and a thumb.
  const palm = new THREE.Mesh(new RoundedBoxGeometry(0.082, 0.082, 0.11, 3, 0.026), skinMat);
  palm.position.set(0, 0, 0);
  group.add(palm);
  for (let i = 0; i < 4; i++) {
    const finger = new THREE.Mesh(new RoundedBoxGeometry(0.017, 0.07, 0.024, 2, 0.008), skinMat);
    finger.position.set(-0.033 + i * 0.022, -0.022, -0.058);
    finger.rotation.set(0.18, -0.22, 0.06 * (i - 1.5));
    group.add(finger);
  }
  const thumb = new THREE.Mesh(new RoundedBoxGeometry(0.024, 0.03, 0.07, 2, 0.011), skinMat);
  thumb.position.set(0.046, 0.012, -0.012);
  thumb.rotation.set(0.25, 0.4, 0.3);
  group.add(thumb);

  // Shirt cuff and suit sleeve running back toward the elbow.
  const cuff = new THREE.Mesh(new RoundedBoxGeometry(0.088, 0.086, 0.04, 2, 0.014), shirtMat);
  cuff.position.set(0, 0, 0.072);
  group.add(cuff);
  const sleeveGeo = new THREE.CylinderGeometry(0.062, 0.044, 0.4, 14, 1, true);
  sleeveGeo.rotateX(Math.PI / 2);
  const sleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
  sleeve.position.set(0, 0, 0.28);
  group.add(sleeve);
  const bandGeo = new THREE.CylinderGeometry(0.0505, 0.0495, 0.038, 14, 1, true);
  bandGeo.rotateX(Math.PI / 2);
  const band = new THREE.Mesh(bandGeo, bandMat);
  band.position.set(0, 0, 0.19);
  group.add(band);
  return { group, materials };
}

const scratchV = new THREE.Vector3();
const scratchQ = new THREE.Quaternion();
const scratchBox = new THREE.Box3();

export class FirstPersonViewModel {
  /** Own scene and camera: rendered on top of the world pass with the depth buffer cleared. */
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;

  private readonly team: Team;
  private readonly teamHex: number;
  private readonly env: THREE.Texture;

  private readonly vmRoot = new THREE.Group();
  private readonly swayPivot = new THREE.Group();
  private readonly weaponPivot = new THREE.Group();
  private readonly meleePivot = new THREE.Group();
  private readonly meleeRoot = new THREE.Group();
  private readonly micGroup = new THREE.Group();

  private readonly guns = new Map<VmGunId, VmGun>();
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

  // Shown state.
  private activeGun: VmGun | null = null;
  private meleeOn = false;
  private scoped = false;
  private visible = false;

  // Motion state.
  private adsW = 0;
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

  constructor(politician: Politician, env: THREE.Texture) {
    this.team = politician.team;
    this.teamHex = TEAM_HEX[politician.team];
    this.env = env;
    this.camera = new THREE.PerspectiveCamera(VIEW_FOV, 16 / 9, 0.01, 12);
    this.camera.position.set(0, 0, 0);

    // Viewmodel lighting: soft dusk fill, warm key from upper left, cool rim from the right,
    // tuned so the v2 steel and the navy sleeves read without the arena's scene lights.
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
    this.armRight = buildArm(skinHex, this.teamHex);
    this.armLeft = buildArm(skinHex, this.teamHex);
    this.armMelee = buildArm(skinHex, this.teamHex);
    this.weaponPivot.add(this.armRight.group, this.armLeft.group);
    this.meleePivot.add(this.armMelee.group, this.meleeRootHolder());

    this.flashMesh = createConfettiPuffMesh(this.teamHex);
    this.flashMesh.visible = false;
    this.ownedGeometries.push(this.flashMesh.geometry);
    this.ownedMaterials.push(this.flashMesh.material as THREE.Material);

    this.buildMic();

    // Async rigs (templates are already cached by the loadout prefetch in normal play).
    void loadOperativeTemplate(politician)
      .then((template) => {
        if (this.disposed) return;
        this.attachRifle(template.scene);
      })
      .catch((error) => console.warn("Viewmodel rifle could not load.", error));
    for (const id of GUN_IDS) {
      void loadGunTemplate(id)
        .then((template) => {
          if (this.disposed) return;
          const rig = buildGunRigFromTemplate(template, this.team);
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

  private meleeRootHolder(): THREE.Object3D {
    this.meleeRoot.name = "ViewModelMeleeRoot";
    return this.meleeRoot;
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
      materials: rig.materials,
    };
  }

  private makeFallbackMuzzle(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Object3D {
    const node = new THREE.Object3D();
    node.position.set(x, y, z);
    parent.add(node);
    return node;
  }

  /**
   * The Talking Point Rifle has no GLB of its own: clone the operative's built-in blaster nodes
   * (plain meshes under WeaponSocket, barrel along +Y there) and rotate the assembly so the
   * bore runs along -Z in camera space, matching the v2 gun axes.
   */
  private attachRifle(templateScene: THREE.Object3D): void {
    const blaster = templateScene.getObjectByName("Blaster");
    const magParent = templateScene.getObjectByName("BlasterMag");
    const stripeRed = templateScene.getObjectByName("Blaster_Stripe_Red");
    const stripeBlue = templateScene.getObjectByName("Blaster_Stripe_Blue");
    if (!blaster) return;
    const root = new THREE.Group();
    root.name = "VmGun:rifle";
    const content = new THREE.Group();
    content.rotation.x = -Math.PI / 2;
    root.add(content);

    const materials: THREE.Material[] = [];
    const matMap = new Map<THREE.Material, THREE.Material>();
    const cloneMat = (source: THREE.Material): THREE.Material => {
      const hit = matMap.get(source);
      if (hit) return hit;
      const mat = source.clone() as THREE.MeshStandardMaterial;
      matMap.set(source, mat);
      materials.push(mat);
      if (mat.isMeshStandardMaterial) {
        mat.envMap = this.env;
        mat.envMapIntensity = 0.55;
        if (mat.name === "Team_Red") {
          mat.color.copy(TEAM_RED);
          mat.emissive.copy(TEAM_RED).multiplyScalar(0.12);
        } else if (mat.name === "Team_Blue") {
          mat.color.copy(TEAM_BLUE);
          mat.emissive.copy(TEAM_BLUE).multiplyScalar(0.12);
        }
        mat.needsUpdate = true;
      }
      return mat;
    };
    const addClone = (source: THREE.Object3D | undefined, visible = true): THREE.Object3D | null => {
      if (!source) return null;
      const copy = source.clone(true);
      copy.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        const material = mesh.material;
        if (Array.isArray(material)) mesh.material = material.map((entry) => cloneMat(entry));
        else if (material) mesh.material = cloneMat(material);
        mesh.frustumCulled = false;
      });
      copy.visible = visible;
      content.add(copy);
      return copy;
    };

    addClone(blaster);
    const mag = addClone(magParent);
    addClone(stripeRed, this.team === "red");
    addClone(stripeBlue, this.team === "blue");
    const muzzle = this.makeFallbackMuzzle(content, RIFLE_TIP.x, RIFLE_TIP.y, RIFLE_TIP.z);

    const gun: VmGun = {
      id: "rifle",
      root,
      muzzle,
      magazine: mag,
      magRest: mag ? mag.position.clone() : new THREE.Vector3(),
      magRestRot: mag ? new THREE.Euler(mag.rotation.x, mag.rotation.y, mag.rotation.z) : new THREE.Euler(),
      magStyle: "drop",
      pump: null,
      pumpRestZ: 0,
      tapeRoll: null,
      tapeRestRotX: 0,
      barrelLoad: null,
      materials,
    };
    // Cloned rifle materials are owned by this viewmodel and freed in dispose().
    this.rigMaterials.push(...materials);
    this.guns.set("rifle", gun);
    this.weaponPivot.add(root);
    root.visible = false;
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
    this.kick = 1;
    this.kickYaw = Math.random() * 2 - 1;
    this.flashTimer = 0.06;
    this.flashBase = 0.86 + Math.random() * 0.34;
    this.flashRot = Math.random() * Math.PI * 2;
    this.flashMesh.visible = true;
    this.flashMesh.rotation.set(0, 0, this.flashRot);
    const scale = FLASH_SCALES[def.model as VmGunId] ?? 1;
    this.flashMesh.scale.setScalar(this.flashBase * scale * 1.1);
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
    const gunId: VmGunId = def.model === "rifle" ? "rifle" : def.model;
    const meleeOn = p.meleeTimer > 0;
    const skin = p.meleeSkin;
    const gun = this.guns.get(gunId) ?? null;
    this.meleeOn = meleeOn;
    this.activeGun = gun;

    // ADS blend and scope state.
    this.adsW = approach(this.adsW, p.aiming && !meleeOn ? 1 : 0, 11, d);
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

    // Fire kick decay.
    this.kick *= Math.exp(-9.5 * d);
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
    if (p.grounded && p.speed > 0.3) {
      this.bobPhase += p.speed * d * (sprinting ? 1.3 : 1.8);
    }
    const moveAmt = p.grounded ? clamp(p.speed / 5.1, 0, 1.35) : 0;
    const bobMul = (1 - 0.72 * ads) * (sprinting ? 1.65 : 1);
    const bobX = Math.sin(this.bobPhase) * 0.016 * moveAmt * bobMul;
    const bobY = -Math.abs(Math.sin(this.bobPhase)) * 0.013 * moveAmt * bobMul;
    const bobRoll = sprinting ? Math.sin(this.bobPhase) * 0.03 * (1 - 0.7 * ads) : 0;
    const breatheY = Math.sin(time * 1.7) * 0.0022 * (1 - 0.6 * ads);
    const breathePitch = Math.sin(time * 1.1) * 0.0035 * (1 - 0.6 * ads);

    // Reveal during the 250 ms camera dolly: the gun rises into frame.
    const rise = (1 - smoothstep(0, 1, clamp(reveal, 0, 1))) * 0.42;
    this.vmRoot.position.set(0, -rise, 0);

    // Shared pivot offsets: sway, bob, recoil, swap dip.
    const recoilPitch = def.recoilPitch;
    const recoilYaw = def.recoilYaw;
    const k = this.kick;
    this.swayPivot.position.set(
      this.swayYaw * 0.22 + bobX,
      this.swayPitch * -0.18 + bobY + breatheY - 0.24 * this.swapDip,
      (0.012 + recoilPitch * 1.5) * k + (sprinting ? -0.012 * moveAmt : 0),
    );
    this.swayPivot.rotation.set(
      this.swayPitch + bobY * 0.6 + recoilPitch * 5.6 * k - 0.55 * this.swapDip + breathePitch,
      this.swayYaw - recoilYaw * 2.6 * k * this.kickYaw,
      bobRoll - recoilYaw * 5.5 * k * this.kickYaw,
    );

    // Gun pose: hip <-> ADS layout, reload tilt, recoil position.
    if (gun) {
      const spec = GUN_VIEW[weaponId];
      let reloadW = 0;
      let reloadE = 0;
      if (p.reloading) {
        const pr = clamp(1 - p.reloadTimer / def.reloadTime, 0, 1);
        reloadW = Math.sin(Math.PI * pr);
        reloadE = smoothstep(0.08, 0.3, pr) * (1 - smoothstep(0.62, 0.9, pr));
      }
      const px = lerp3(spec.hipPos[0], spec.adsPos[0], ads);
      const py = lerp3(spec.hipPos[1], spec.adsPos[1], ads);
      const pz = lerp3(spec.hipPos[2], spec.adsPos[2], ads);
      this.weaponPivot.position.set(
        px - 0.015 * reloadW + this.swayYaw * 0.05,
        py - 0.04 * reloadW,
        pz + 0.06 * this.swapDip - 0.02 * reloadW,
      );
      this.weaponPivot.rotation.set(
        lerp3(spec.hipRot[0], spec.adsRot[0], ads) - 0.2 * reloadW + recoilPitch * 0.9 * k,
        lerp3(spec.hipRot[1], spec.adsRot[1], ads) - 0.14 * reloadW,
        lerp3(spec.hipRot[2], spec.adsRot[2], ads) + 0.36 * reloadW,
      );
      this.weaponPivot.scale.setScalar(spec.scale);

      // Part transforms, shared with the third-person rig rules.
      const kick = clamp(p.muzzleKick, 0, 1);
      if (gun.pump) gun.pump.position.z = gun.pumpRestZ + 0.055 * kick;
      if (gun.magazine) {
        gun.magazine.position.copy(gun.magRest);
        gun.magazine.rotation.copy(gun.magRestRot);
        if (gun.magStyle === "drop") {
          gun.magazine.position.y -= 0.32 * reloadE;
          gun.magazine.rotation.x += 0.35 * reloadE;
          gun.magazine.visible = reloadE < 0.6;
        } else {
          gun.magazine.position.x += 0.24 * reloadE;
          gun.magazine.visible = true;
        }
      }
      if (gun.barrelLoad) {
        const ammo = shownSlot === 0 ? p.ammo[0] : p.ammo[1];
        gun.barrelLoad.visible = ammo > 0 && p.muzzleKick < 0.04 && !p.reloading;
      }
      if (gun.tapeRoll) gun.tapeRoll.rotation.x = gun.tapeRestRotX + time * 2.6;

      // Flash follows the active weapon's muzzle node.
      this.attachFlash(gun.muzzle);
      this.flashMesh.position.set(0, 0, 0);

      // Hands: right on the grip, left on the fore-end (follows the magazine during a reload).
      const grip = spec.grip;
      const fore = spec.fore;
      const magFollow = gun.magStyle === "drop" ? -0.3 * reloadE : 0;
      const magFollowX = gun.magStyle === "pull" ? 0.22 * reloadE : 0;
      this.armRight.group.position.set(grip[0], grip[1], grip[2]);
      this.orientArm(this.armRight.group, spec.rightDir);
      this.armLeft.group.position.set(
        fore[0] + magFollowX + 0.02 * reloadW,
        fore[1] + magFollow + 0.035 * reloadW,
        fore[2] + 0.03 * reloadW,
      );
      this.orientArm(this.armLeft.group, spec.leftDir);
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
      this.armMelee.group.position.set(spec.grip[0] * spec.scale, spec.grip[1] * spec.scale, spec.grip[2] * spec.scale);
      this.orientArm(this.armMelee.group, spec.dir);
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
        const scale = FLASH_SCALES[def.model as VmGunId] ?? 1;
        this.flashMesh.scale.setScalar(this.flashBase * scale * (0.7 + this.flashTimer * 9));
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

  private orientArm(group: THREE.Group, dir: Vec3): void {
    scratchV.set(dir[0], dir[1], dir[2]).normalize();
    scratchQ.setFromUnitVectors(Z_AXIS, scratchV);
    group.quaternion.copy(scratchQ);
  }

  private attachFlash(parent: THREE.Object3D): void {
    if (this.activeFlashParent === parent) return;
    if (this.flashMesh.parent) this.flashMesh.parent.remove(this.flashMesh);
    parent.add(this.flashMesh);
    this.activeFlashParent = parent;
  }

  dispose(): void {
    this.disposed = true;
    for (const rig of this.meleeRigs.values()) disposeRigMaterials(rig.materials);
    for (const material of this.rigMaterials) material.dispose();
    for (const arm of [this.armRight, this.armLeft, this.armMelee]) {
      for (const material of arm.materials) material.dispose();
      arm.group.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh && mesh.geometry) mesh.geometry.dispose();
      });
    }
    // Disposing the scene's remaining meshes (mic group) covers their geometries.
    this.micGroup.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry) mesh.geometry.dispose();
    });
    for (const geometry of this.ownedGeometries) geometry.dispose();
    for (const material of this.ownedMaterials) material.dispose();
    for (const texture of this.ownedTextures) texture.dispose();
  }
}

function lerp3(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
