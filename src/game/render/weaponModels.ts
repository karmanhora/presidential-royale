import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Team } from "../../data/roster";
import type { GunModelId, MeleeModelId } from "../weapons";

/**
 * Weapon GLB loader (built by Claude in Blender, v3 detailed guns + melee props).
 *
 * Files live in public/models/ and are served from the site root. Every rig clones the cached
 * template and clones the materials so the team tint, the environment map and any per-rig state
 * (Redacted Files ghosting) stay local. Node handles (Muzzle, Magazine, Pump, TapeRoll,
 * BarrelLoad, Sight, Blade_A/B, Tip) are looked up by name from the scene graph; no position is
 * hard-coded from the v1 models.
 */

/** Attach rotation from WEAPONS_REPORT.md / CHANGES.md: gun-local axes to WeaponSocket space. */
export const GUN_QUAT: readonly [number, number, number, number] = [-0.6645, 0.2418, -0.2418, -0.6645];
/** Attach rotation for the melee props (WEAPONS_REPORT.md). */
export const MELEE_QUAT: readonly [number, number, number, number] = [-0.9397, 0, -0.342, 0];

const GUN_FILE: Record<GunModelId, string> = {
  "talking-point": "weapon-talking-point.glb",
  "filibuster-smg": "weapon-filibuster-smg.glb",
  "exit-poll": "weapon-exit-poll.glb",
  "red-tape": "weapon-red-tape.glb",
  "pork-barrel": "weapon-pork-barrel.glb",
  "wave-scattergun": "weapon-wave-scattergun.glb",
};

const MELEE_FILE: Record<MeleeModelId, string> = {
  "letter-opener": "melee-letter-opener.glb",
  "golden-scissors": "melee-golden-scissors.glb",
  "executive-pen": "melee-executive-pen.glb",
};

export const GUN_IDS: readonly GunModelId[] = [
  "talking-point",
  "filibuster-smg",
  "exit-poll",
  "red-tape",
  "pork-barrel",
  "wave-scattergun",
];

export const MELEE_IDS: readonly MeleeModelId[] = ["letter-opener", "golden-scissors", "executive-pen"];

/** Melee prop scale factors so each skin sits at a readable size in the hand. */
export const MELEE_SCALE: Record<MeleeModelId, number> = {
  "letter-opener": 1.0,
  "golden-scissors": 1.12,
  "executive-pen": 1.45,
};

export interface GunRig {
  readonly id: GunModelId;
  /** Socket-space wrapper: carries GUN_QUAT and the recoil kick. */
  readonly root: THREE.Group;
  readonly muzzle: THREE.Object3D | null;
  readonly magazine: THREE.Object3D | null;
  readonly magRest: THREE.Vector3;
  readonly pump: THREE.Object3D | null;
  readonly pumpRestZ: number;
  readonly tapeRoll: THREE.Object3D | null;
  readonly tapeRestRotX: number;
  readonly barrelLoad: THREE.Object3D | null;
  /** v3 sight node: the sighting point the ADS camera sits behind (REPORT.md table). */
  readonly sight: THREE.Object3D | null;
  readonly materials: THREE.Material[];
  /** Magazine removal style: drops along -Y or pulls out along +X (WEAPONS_REPORT.md). */
  readonly magStyle: "drop" | "pull";
}

export interface MeleeRig {
  readonly id: MeleeModelId;
  readonly root: THREE.Group;
  readonly bladeA: THREE.Object3D | null;
  readonly bladeB: THREE.Object3D | null;
  readonly bladeRestA: number;
  readonly bladeRestB: number;
  readonly tip: THREE.Object3D | null;
  readonly materials: THREE.Material[];
}

interface WeaponTemplate {
  readonly id: GunModelId | MeleeModelId;
  readonly root: THREE.Object3D;
}

const GUN_MAG_STYLE: Record<GunModelId, "drop" | "pull"> = {
  "talking-point": "drop",
  "filibuster-smg": "drop",
  "exit-poll": "drop",
  "red-tape": "drop",
  "pork-barrel": "pull",
  "wave-scattergun": "pull",
};

const TEAM_RED = new THREE.Color(0xb3232a);
const TEAM_BLUE = new THREE.Color(0x1d4e9e);

let weaponEnv: THREE.Texture | null = null;
let loader: GLTFLoader | null = null;

/**
 * RoomEnvironment PMREM texture used only by weapon and melee materials. The arena materials
 * keep the toggleable look from the render pass; without an env map the v2 M_Steel (metalness
 * 0.62) renders dark and flat.
 */
export function setWeaponEnvironment(texture: THREE.Texture | null): void {
  weaponEnv = texture;
}

function getLoader(): GLTFLoader {
  if (!loader) loader = new GLTFLoader();
  return loader;
}

function modelUrl(file: string): string {
  const base = (import.meta.env.BASE_URL || "/") as string;
  return `${base.endsWith("/") ? base : `${base}/`}models/${file}`;
}

const templates = new Map<string, Promise<WeaponTemplate>>();

function loadTemplate(id: GunModelId | MeleeModelId, file: string): Promise<WeaponTemplate> {
  let pending = templates.get(id);
  if (!pending) {
    const url = modelUrl(file);
    pending = getLoader()
      .loadAsync(url)
      .then((gltf) => {
        // Each GLB scene has one child: the named root (FilibusterSMG, LetterOpener, ...).
        const root = gltf.scene.children.length === 1 ? gltf.scene.children[0] : gltf.scene;
        root.updateMatrixWorld(true);
        return { id, root } as WeaponTemplate;
      });
    templates.set(id, pending);
    pending.catch(() => {
      if (templates.get(id) === pending) templates.delete(id);
    });
  }
  return pending;
}

export function loadGunTemplate(id: GunModelId): Promise<WeaponTemplate> {
  return loadTemplate(id, GUN_FILE[id]);
}

export function loadMeleeTemplate(id: MeleeModelId): Promise<WeaponTemplate> {
  return loadTemplate(id, MELEE_FILE[id]);
}

/** Fetch all nine weapon GLBs once; rigs attach each model as soon as its template resolves. */
export function preloadWeaponModels(): Promise<void> {
  const jobs: Promise<unknown>[] = [];
  for (const id of GUN_IDS) jobs.push(loadGunTemplate(id).catch(() => undefined));
  for (const id of MELEE_IDS) jobs.push(loadMeleeTemplate(id).catch(() => undefined));
  return Promise.all(jobs).then(() => undefined);
}

function teamWordOf(team: Team): "Red" | "Blue" {
  return team === "red" ? "Red" : "Blue";
}

/**
 * Clone one weapon template material: applies the env map, tints the team-coloured materials
 * (Team_Red / Team_Blue) and flags it for recompile. Shared by the third-person and loadout
 * rigs (env 0.95) and the first-person viewmodel (env 0.95; 0.55 for the Talking Point Rifle).
 */
export function cloneWeaponMaterial(
  source: THREE.Material,
  env: THREE.Texture | null,
  envMapIntensity: number,
): THREE.Material {
  const mat = source.clone() as THREE.MeshStandardMaterial;
  if (mat.isMeshStandardMaterial) {
    if (env) {
      mat.envMap = env;
      mat.envMapIntensity = envMapIntensity;
    }
    const tint = mat.name === "Team_Red" ? TEAM_RED : mat.name === "Team_Blue" ? TEAM_BLUE : null;
    if (tint) {
      mat.color.copy(tint);
      mat.emissive.copy(tint).multiplyScalar(0.12);
    }
    mat.needsUpdate = true;
  }
  return mat;
}

/**
 * Clone the template scene, clone its materials, set the env map, tint the team materials and
 * hide the opposite team stripe. Returns the clone plus its cloned materials.
 */
function cloneWithMaterials(
  template: WeaponTemplate,
  team: Team,
  envIntensity: number,
): { scene: THREE.Object3D; materials: THREE.Material[] } {
  const scene = template.root.clone(true);
  const mine = teamWordOf(team);
  const materials: THREE.Material[] = [];
  const cloned = new Map<THREE.Material, THREE.Material>();
  const cloneMat = (source: THREE.Material): THREE.Material => {
    const existing = cloned.get(source);
    if (existing) return existing;
    const mat = cloneWeaponMaterial(source, weaponEnv, envIntensity);
    cloned.set(source, mat);
    materials.push(mat);
    return mat;
  };
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    const material = mesh.material;
    if (Array.isArray(material)) {
      // Shared materials stay shared after cloning: each source clones only once.
      mesh.material = material.map((entry) => cloneMat(entry));
    } else if (material) {
      mesh.material = cloneMat(material);
    }
    // Hide the other team's stripe inside the weapon root.
    const upper = object.name.toLowerCase();
    if (upper.includes("stripe_red") || upper === "stripe_red") object.visible = mine === "Red";
    if (upper.includes("stripe_blue") || upper === "stripe_blue") object.visible = mine === "Blue";
  });
  // Root-level stripes (children of the root) follow the same rule, even if the name match above missed.
  const stripeRed = scene.getObjectByName("Stripe_Red");
  const stripeBlue = scene.getObjectByName("Stripe_Blue");
  if (stripeRed) stripeRed.visible = mine === "Red";
  if (stripeBlue) stripeBlue.visible = mine === "Blue";
  return { scene, materials };
}

/**
 * Build a gun rig from the cached template. `envIntensity` defaults to 0.95 (third-person and
 * loadout rigs); the first-person viewmodel passes 0.55 for the cream-white Talking Point so its
 * receiver keeps its shading when it sits 36 cm from the eye at full ADS.
 */
export function buildGunRigFromTemplate(template: WeaponTemplate, team: Team, envIntensity = 0.95): GunRig {
  const id = template.id as GunModelId;
  const { scene, materials } = cloneWithMaterials(template, team, envIntensity);
  const root = new THREE.Group();
  root.name = `GunRig:${id}`;
  root.quaternion.set(GUN_QUAT[0], GUN_QUAT[1], GUN_QUAT[2], GUN_QUAT[3]);
  root.add(scene);
  const muzzle = scene.getObjectByName("Muzzle") ?? null;
  const magazine = scene.getObjectByName("Magazine") ?? null;
  const pump = scene.getObjectByName("Pump") ?? null;
  const tapeRoll = scene.getObjectByName("TapeRoll") ?? null;
  const barrelLoad = scene.getObjectByName("BarrelLoad") ?? null;
  const sight = scene.getObjectByName("Sight") ?? null;
  return {
    id,
    root,
    muzzle,
    magazine,
    magRest: magazine ? magazine.position.clone() : new THREE.Vector3(),
    pump,
    pumpRestZ: pump ? pump.position.z : 0,
    tapeRoll,
    tapeRestRotX: tapeRoll ? tapeRoll.rotation.x : 0,
    barrelLoad,
    sight,
    materials,
    magStyle: GUN_MAG_STYLE[id] ?? "drop",
  };
}

export function buildMeleeRigFromTemplate(template: WeaponTemplate, team: Team): MeleeRig {
  const id = template.id as MeleeModelId;
  const { scene, materials } = cloneWithMaterials(template, team, 0.95);
  const root = new THREE.Group();
  root.name = `MeleeRig:${id}`;
  root.quaternion.set(MELEE_QUAT[0], MELEE_QUAT[1], MELEE_QUAT[2], MELEE_QUAT[3]);
  root.scale.setScalar(MELEE_SCALE[id] ?? 1);
  root.add(scene);
  const bladeA = scene.getObjectByName("Blade_A") ?? null;
  const bladeB = scene.getObjectByName("Blade_B") ?? null;
  const tip = scene.getObjectByName("Tip") ?? null;
  return {
    id,
    root,
    bladeA,
    bladeB,
    bladeRestA: bladeA ? bladeA.rotation.x : 0,
    bladeRestB: bladeB ? bladeB.rotation.x : 0,
    tip,
    materials,
  };
}

/** Dispose the materials cloned for one rig (geometries stay shared with the cached template). */
export function disposeRigMaterials(materials: THREE.Material[]): void {
  for (const material of materials) material.dispose();
}
