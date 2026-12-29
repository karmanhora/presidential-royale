import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { MapPickupKind } from "../maps/types";
import type { MemeItemId } from "../meme";

/**
 * Run 2.9 pickup and power-up GLBs (delivered in the pickups.zip and pickups_powerups.zip packs,
 * copied to public/models/). Every GLB has two top-level nodes: the prop (origin at its bounding
 * box centre) and PickupRing (a flat emissive ring below it). `PickupModel` clones one GLB into a
 * stage group: the ring stays on the ground and pulses, the prop sits in a pivot that spins and
 * bobs, and a soft additive halo ring under both gives the glow pulse on every quality preset
 * (bloom is off on Low). Materials are cloned per instance so one pad's pulse never touches
 * another. M_Bubble (Fact-Check Shield) gets depthWrite = false as the pack report asks.
 */

export type PickupModelName =
  | "health"
  | "shield"
  | "ammo"
  | "cash"
  | "flag_red"
  | "flag_blue"
  | "debate_mic"
  | "redacted"
  | "sleepy"
  | "factcheck"
  | "filibuster"
  | "laser_eyes";

export const PICKUP_MODEL_FILES: Record<PickupModelName, string> = {
  health: "pickup_health.glb",
  shield: "pickup_shield.glb",
  ammo: "pickup_ammo.glb",
  cash: "pickup_cash.glb",
  flag_red: "pickup_flag_red.glb",
  flag_blue: "pickup_flag_blue.glb",
  debate_mic: "pickup_debate_mic.glb",
  redacted: "pickup_redacted.glb",
  sleepy: "pickup_sleepy.glb",
  factcheck: "pickup_factcheck.glb",
  filibuster: "pickup_filibuster.glb",
  laser_eyes: "pickup_laser_eyes.glb",
};

/** Map pickup kinds (health / shield / ammo / cash) name their GLB directly. */
export const MAP_PICKUP_MODELS: readonly PickupModelName[] = ["health", "shield", "ammo", "cash"];
export const FLAG_PICKUP_MODELS: readonly PickupModelName[] = ["flag_red", "flag_blue"];

/** Meme pad item → power-up GLB. */
export const MEME_PICKUP_MODEL: Record<MemeItemId, PickupModelName> = {
  "debate-mic": "debate_mic",
  "redacted-files": "redacted",
  "sleepy-grenade": "sleepy",
  "fact-check-shield": "factcheck",
  "filibuster-beam": "filibuster",
  "laser-eyes": "laser_eyes",
};
export const MEME_PICKUP_MODELS: readonly PickupModelName[] = [
  "debate_mic",
  "redacted",
  "sleepy",
  "factcheck",
  "filibuster",
  "laser_eyes",
];

export const ALL_PICKUP_MODELS: readonly PickupModelName[] = [
  ...MAP_PICKUP_MODELS,
  ...FLAG_PICKUP_MODELS,
  ...MEME_PICKUP_MODELS,
];

/** Pack report: the flag pole sits at prop-local x = -0.27, so +0.27 puts the pole on the pivot axis. */
const FLAG_POLE_OFFSET = 0.27;
/** World Y of the ring / glow marker above the visual's root anchor (m). */
export const PICKUP_RING_LIFT = 0.045;

/** Pickup GLB props are ~0.4 m; 2.4× makes the medkit ~1 m and its ring (~1.4 m across) matches the 1.35 m pickup radius. The slim shield, flat ammo box and cash stack get a little more size to read from range. */
export const MAP_PICKUP_SCALES: Record<MapPickupKind, number> = {
  health: 2.4,
  shield: 2.7,
  ammo: 3.0,
  cash: 3.0,
};
export const MEME_PAD_SCALE: Record<MemeItemId, number> = {
  "debate-mic": 2.0,
  "redacted-files": 2.6,
  "sleepy-grenade": 2.5,
  "fact-check-shield": 2.5,
  "filibuster-beam": 2.5,
  "laser-eyes": 2.4,
};
/** CTF flags: 1.13 m prop × 1.85 = 2.09 m pole-and-banner. */
export const FLAG_PICKUP_SCALE = 1.85;

export interface PickupLoadRecord {
  name: PickupModelName;
  url: string;
  ms: number;
  ok: boolean;
  bytes?: number;
}

/** Every pickup GLB fetch attempt, newest last (also surfaced in the engine debug stats). */
export const pickupLoadLog: PickupLoadRecord[] = [];

interface PickupTemplate {
  name: PickupModelName;
  scene: THREE.Object3D;
  ringY: number;
  ringRadius: number;
  halfHeight: number;
  halfWidth: number;
  hasRing: boolean;
  glowColor: THREE.Color;
}

const templateCache = new Map<PickupModelName, Promise<PickupTemplate>>();
let loader: GLTFLoader | null = null;
let glowTexture: THREE.CanvasTexture | null = null;

function getLoader(): GLTFLoader {
  if (!loader) loader = new GLTFLoader();
  return loader;
}

function modelUrl(file: string): string {
  const base = (import.meta.env.BASE_URL || "/") as string;
  return `${base.endsWith("/") ? base : `${base}/`}models/${file}`;
}

function getGlowTexture(): THREE.CanvasTexture {
  if (glowTexture) return glowTexture;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const g = canvas.getContext("2d");
  if (g) {
    // Soft halo ring: dark centre, bright band around 0.76 of the half-size, fading rim.
    const grad = g.createRadialGradient(64, 64, 8, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(0.42, "rgba(255,255,255,0)");
    grad.addColorStop(0.62, "rgba(255,255,255,0.4)");
    grad.addColorStop(0.76, "rgba(255,255,255,0.95)");
    grad.addColorStop(0.88, "rgba(255,255,255,0.3)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  glowTexture = new THREE.CanvasTexture(canvas);
  glowTexture.colorSpace = THREE.SRGBColorSpace;
  return glowTexture;
}

async function fetchTemplate(name: PickupModelName): Promise<PickupTemplate> {
  const url = modelUrl(PICKUP_MODEL_FILES[name]);
  const started = performance.now();
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Failed to load ${url}: HTTP ${response.status}`);
    const buffer = await response.arrayBuffer();
    const gltf = await getLoader().parseAsync(buffer, "");
    const scene = gltf.scene;
    scene.updateMatrixWorld(true);
    const ring = scene.getObjectByName("PickupRing") ?? null;
    const props = scene.children.filter((child) => child !== ring);
    const propBox = new THREE.Box3();
    for (const prop of props) propBox.expandByObject(prop);
    const propSize = propBox.getSize(new THREE.Vector3());
    let ringY = -0.3;
    let ringRadius = 0.3;
    if (ring) {
      const ringBox = new THREE.Box3().setFromObject(ring);
      const ringSize = ringBox.getSize(new THREE.Vector3());
      ringY = ringBox.getCenter(new THREE.Vector3()).y;
      ringRadius = Math.max(ringSize.x, ringSize.z) / 2;
    }
    // Glow colour comes from the pack's emissive M_Ring material so the halo matches each item.
    const glowColor = new THREE.Color(0xffffff);
    if (ring) {
      ring.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
        if (mat && mat.emissive && (mat.name === "M_Ring" || mat.name.startsWith("M_Ring"))) {
          glowColor.copy(mat.emissive);
        }
      });
    }
    pickupLoadLog.push({ name, url, ms: Math.round(performance.now() - started), ok: true, bytes: buffer.byteLength });
    return {
      name,
      scene,
      ringY,
      ringRadius,
      halfHeight: propSize.y / 2,
      halfWidth: propSize.x / 2,
      hasRing: !!ring,
      glowColor,
    };
  } catch (error) {
    pickupLoadLog.push({ name, url, ms: Math.round(performance.now() - started), ok: false });
    throw error;
  }
}

/** Load or reuse one pickup GLB template. Rejects if the asset cannot be fetched or parsed. */
export function loadPickupTemplate(name: PickupModelName): Promise<PickupTemplate> {
  let pending = templateCache.get(name);
  if (!pending) {
    pending = fetchTemplate(name);
    templateCache.set(name, pending);
    pending.catch(() => {
      if (templateCache.get(name) === pending) templateCache.delete(name);
    });
  }
  return pending;
}

/** Start fetching the given GLBs in parallel (each caller still waits on loadPickupTemplate). */
export function preloadPickupModels(names: readonly PickupModelName[] = ALL_PICKUP_MODELS): void {
  for (const name of names) void loadPickupTemplate(name).catch(() => undefined);
}

export interface PickupModelOptions {
  scale: number;
  /** Flags: put the prop at +0.27 inside the pivot so the pivot axis runs through the pole. */
  poleSpin?: boolean;
  /** Keep the GLB PickupRing (default true). CTF flags use their own HQ glow instead. */
  withRing?: boolean;
  ringLift?: number;
}

export interface PickupModelUpdate {
  /** Spin speed around Y in rad/s (ignored when `sway` is set). */
  spin?: number;
  /** Flag sway: half-angle in rad around `yaw` (replaces the continuous spin). */
  sway?: number;
  swayRate?: number;
  yaw?: number;
  /** Bob amplitude in model units (world metres = bob × scale) and rate in rad/s. */
  bob?: number;
  bobRate?: number;
  /** Glow-ring pulse strength: 1 = normal pulse, 0.1 = dim restock/off state. */
  pulse?: number;
}

export interface PickupModelDebug {
  ready: boolean;
  rotY: number;
  propY: number;
  bobY: number;
  ringEmissive: number;
  glowOpacity: number;
  glowVisible: boolean;
  propVisible: boolean;
}

/**
 * One instance of a pickup GLB: pack ring on the ground, prop in a spin/bob pivot, and an
 * additive halo ring that pulses. The root anchor is the pad's ground point.
 */
export class PickupModel {
  readonly root = new THREE.Group();
  readonly name: PickupModelName;
  readonly scale: number;
  readonly glowRadius: number;
  readonly hasRing: boolean;
  private readonly pivot: THREE.Group;
  private readonly emissives: Array<{ mat: THREE.MeshStandardMaterial; base: number }> = [];
  private readonly glow: THREE.Mesh | null = null;
  private readonly glowMat: THREE.MeshBasicMaterial | null = null;
  private readonly glowBaseScale: number;

  constructor(tpl: PickupTemplate, opts: PickupModelOptions) {
    const s = opts.scale;
    this.name = tpl.name;
    this.scale = s;
    const ringLift = opts.ringLift ?? PICKUP_RING_LIFT;
    const stage = tpl.scene.clone(true);
    stage.updateMatrixWorld(true);

    const ring = stage.getObjectByName("PickupRing") ?? null;
    const prop = stage.children.find((child) => child !== ring) ?? null;

    // Clone every material so the pulse is per instance; configure M_Bubble as the pack report asks.
    stage.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const source = mesh.material;
      const cloneOne = (mat: THREE.Material): THREE.Material => {
        const copy = mat.clone() as THREE.MeshStandardMaterial;
        if (copy.name === "M_Bubble") {
          copy.transparent = true;
          copy.depthWrite = false;
          copy.opacity = 0.24;
          copy.side = THREE.DoubleSide;
        }
        if (copy.name === "M_Glow") copy.emissiveIntensity = 1.25;
        if (mesh !== ring && copy.name === "M_Pickup") mesh.castShadow = true;
        return copy;
      };
      if (Array.isArray(source)) mesh.material = source.map(cloneOne);
      else if (source) mesh.material = cloneOne(source);
      mesh.receiveShadow = false;
    });

    // The pack ring stays on the ground; only the prop spins and bobs.
    const keptRing = opts.withRing === false ? null : ring;
    if (ring && !keptRing && ring.parent) ring.parent.remove(ring);

    const pivot = new THREE.Group();
    stage.add(pivot);
    if (prop) {
      prop.position.set(opts.poleSpin ? FLAG_POLE_OFFSET : 0, 0, 0);
      pivot.add(prop);
    }
    this.pivot = pivot;
    this.hasRing = !!keptRing;

    stage.scale.setScalar(s);
    if (keptRing) {
      // Ring node sits at local y = tpl.ringY; lift the stage so the ring ends at ringLift.
      stage.position.y = ringLift - tpl.ringY * s;
    } else {
      // No pack ring (CTF flags): rest the prop's bounds on the root anchor.
      stage.position.y = ringLift + tpl.halfHeight * s;
    }
    this.root.add(stage);

    if (keptRing) {
      keptRing.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          const std = mat as THREE.MeshStandardMaterial;
          if (std.name && std.name.startsWith("M_Ring")) {
            this.emissives.push({ mat: std, base: std.emissiveIntensity || 1 });
          }
        }
      });
    }

    // Soft additive halo under the ring: visible on every preset (bloom is off on Low).
    this.glowRadius = tpl.ringRadius * s;
    this.glowBaseScale = this.glowRadius * 3.4;
    const glowMat = new THREE.MeshBasicMaterial({
      map: getGlowTexture(),
      color: tpl.glowColor.clone(),
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
      fog: false,
      name: "PickupGlow",
    });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMat);
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = ringLift + 0.006;
    glow.scale.set(this.glowBaseScale, this.glowBaseScale, 1);
    glow.renderOrder = 2;
    glow.visible = opts.withRing !== false;
    this.root.add(glow);
    this.glowMat = glowMat;
    this.glow = glow;
  }

  /** Show or hide the prop (hidden while a meme pad restocks). */
  setPropVisible(visible: boolean): void {
    this.pivot.visible = visible;
  }

  /** Show or hide the ground halo (CTF flags hide it while carried or dropped). */
  setGlowVisible(visible: boolean): void {
    if (this.glow) this.glow.visible = visible;
  }

  update(time: number, phase: number, o: PickupModelUpdate = {}): void {
    const bob = o.bob ?? 0;
    const bobRate = o.bobRate ?? 2.1;
    this.pivot.position.y = bob === 0 ? 0 : Math.sin(time * bobRate + phase) * bob;
    if (o.sway !== undefined) {
      this.pivot.rotation.y = (o.yaw ?? 0) + Math.sin(time * (o.swayRate ?? 1.7) + phase) * o.sway;
    } else {
      this.pivot.rotation.y = (o.yaw ?? 0) + time * (o.spin ?? 1.2) + phase;
    }
    const pulse = o.pulse ?? 1;
    const wave = 0.5 + 0.5 * Math.sin(time * 2.6 + phase);
    for (const entry of this.emissives) {
      entry.mat.emissiveIntensity = entry.base * (0.9 + 0.9 * wave * pulse);
    }
    if (this.glow && this.glowMat) {
      const visible = this.glow.visible;
      if (visible) {
        this.glowMat.opacity = (0.16 + 0.28 * wave) * pulse;
        const sc = this.glowBaseScale * (1 + 0.06 * Math.sin(time * 2.6 + phase));
        this.glow.scale.set(sc, sc, 1);
      }
    }
  }

  getDebug(): PickupModelDebug {
    return {
      ready: true,
      rotY: Number(this.pivot.rotation.y.toFixed(3)),
      propY: Number(this.pivot.position.y.toFixed(4)),
      bobY: Number((this.pivot.position.y * this.scale).toFixed(4)),
      ringEmissive: Number((this.emissives[0]?.mat.emissiveIntensity ?? 0).toFixed(3)),
      glowOpacity: Number((this.glowMat?.opacity ?? 0).toFixed(3)),
      glowVisible: this.glow?.visible ?? false,
      propVisible: this.pivot.visible,
    };
  }
}
