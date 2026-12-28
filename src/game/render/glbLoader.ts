import type * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { Politician } from "../../data/roster";

/**
 * GLB operative loader. Each president ships as a static asset in `public/models`
 * (meshopt-compressed, no textures). Only the selected president's GLB is fetched;
 * other candidates load lazily when the loadout selection changes. Templates stay
 * cached for the session so switching back does not fetch again.
 */

export type OperativeKey = "grump" | "shrub" | "byden" | "obama";

const KEY_BY_ID: Record<string, OperativeKey> = {
  "ronald-grump": "grump",
  "george-shrub": "shrub",
  "joel-byden": "byden",
  "barry-obama": "obama",
};

export function operativeKeyFor(politician: Politician): OperativeKey {
  return KEY_BY_ID[politician.id] ?? "grump";
}

export interface OperativeTemplate {
  readonly key: OperativeKey;
  readonly url: string;
  readonly bytes: number;
  readonly scene: THREE.Object3D;
  readonly animations: THREE.AnimationClip[];
}

export interface OperativeLoadRecord {
  key: OperativeKey;
  url: string;
  ms: number;
  ok: boolean;
  bytes?: number;
}

/** Every GLB fetch attempt, newest last. Used by the debug stats and QA scripts. */
export const operativeLoadLog: OperativeLoadRecord[] = [];

const cache = new Map<OperativeKey, Promise<OperativeTemplate>>();
let loader: GLTFLoader | null = null;

function gltfLoader(): GLTFLoader {
  if (!loader) {
    loader = new GLTFLoader();
    // The public GLBs use EXT_meshopt_compression + KHR_mesh_quantization.
    loader.setMeshoptDecoder(MeshoptDecoder);
  }
  return loader;
}

async function fetchTemplate(politician: Politician): Promise<OperativeTemplate> {
  const key = operativeKeyFor(politician);
  const url = `${import.meta.env.BASE_URL}models/operative-${key}.glb`;
  const started = performance.now();
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Failed to load ${url}: HTTP ${response.status}`);
    const buffer = await response.arrayBuffer();
    const gltf = await gltfLoader().parseAsync(buffer, "");
    const template: OperativeTemplate = {
      key,
      url,
      bytes: buffer.byteLength,
      scene: gltf.scene,
      animations: gltf.animations,
    };
    operativeLoadLog.push({
      key,
      url,
      ms: Math.round(performance.now() - started),
      ok: true,
      bytes: buffer.byteLength,
    });
    return template;
  } catch (error) {
    operativeLoadLog.push({ key, url, ms: Math.round(performance.now() - started), ok: false });
    throw error;
  }
}

/** Load (or reuse) the selected president's GLB. Rejects if the asset cannot be fetched or parsed. */
export function loadOperativeTemplate(politician: Politician): Promise<OperativeTemplate> {
  const key = operativeKeyFor(politician);
  let pending = cache.get(key);
  if (!pending) {
    pending = fetchTemplate(politician);
    cache.set(key, pending);
    pending.catch(() => {
      // Let a later attempt retry a failed fetch.
      if (cache.get(key) === pending) cache.delete(key);
    });
  }
  return pending;
}

export interface OperativeInstance {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

/**
 * Clone the cached template for one rig. SkeletonUtils.clone keeps skinned meshes bound to
 * the cloned bones; materials are cloned per instance so Redacted Files transparency on one
 * character can never leak into another. Geometries stay shared with the template.
 */
export function instantiateOperative(template: OperativeTemplate): OperativeInstance {
  const scene = cloneSkinned(template.scene);
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const material = mesh.material;
    if (Array.isArray(material)) mesh.material = material.map((entry) => entry.clone());
    else if (material) mesh.material = material.clone();
  });
  return { scene, animations: template.animations };
}
