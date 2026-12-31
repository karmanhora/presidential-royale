import * as THREE from "three";
import type { MapId } from "../maps/types";
import type { ArenaTextureKey } from "./arenaTextures";
import { PACK_TILE_METRES, packMaterial, type PackMaterial, type PackSet, type PackSurface } from "./packTextures";

/**
 * Where the Fab texture pack goes (asphalt, concrete, red_brick, sand).
 *
 * Maple Heights paints its arena from colour buckets with world-space UVs: a bucket that takes
 * a pack material keeps its painted brightness (each paint keeps its relative luminance) but
 * gets a warm tint, and the pack basecolor, normal, roughness and AO maps supply the detail.
 * The GLB arenas (Capitol Hill Plaza, Redacted Island) ship without UVs: the target primitives
 * get a world-space box projection in metres and the same "old colour / pack mean" tint, so the
 * map keeps its palette and only gains texture detail.
 */

/** Measured mean colour of each pack basecolor in linear light (1024 px WebP, public/textures/). */
const PACK_MEAN_LINEAR: Record<PackMaterial, [number, number, number]> = {
  asphalt: [0.131, 0.125, 0.112],
  concrete: [0.36, 0.325, 0.273],
  red_brick: [0.288, 0.102, 0.062],
  sand: [0.283, 0.153, 0.052],
};

/** Warm bias over the old surface colour: the pack reads warm, never colder than the canvas look. */
const PACK_WARM: Record<PackMaterial, [number, number, number]> = {
  asphalt: [1.1, 1.0, 0.84],
  concrete: [1.06, 1.0, 0.88],
  red_brick: [1.05, 1.0, 0.9],
  sand: [1.04, 1.0, 0.9],
};

interface MaplePackBucket {
  pack: PackMaterial;
  /** Vertex-colour tint (linear RGB) that replaces the paint colour: paint × old tile mean / pack mean × warm bias. */
  tint: [number, number, number];
  /** Linear luminance of the bucket's reference paint colour; other paints keep their relative brightness. */
  refLuma: number;
}

/** Maple Heights buckets that take a pack material (the rest keep their canvas tiles). */
export const MAPLE_PACK_BUCKETS: Readonly<Partial<Record<ArenaTextureKey, MaplePackBucket>>> = {
  asphalt: { pack: "asphalt", tint: [0.344, 0.322, 0.375], refLuma: 0.156 },
  concrete: { pack: "concrete", tint: [0.757, 0.637, 0.464], refLuma: 0.501 },
  brick: { pack: "red_brick", tint: [0.466, 0.361, 0.327], refLuma: 0.167 },
};

interface GltfPackTarget {
  /** Mesh name GLTFLoader gives the primitive: the node name, or `Node_i` for a multi-primitive node. */
  mesh: string;
  /** Source GLB material name, checked before the primitive is touched. */
  material: string;
  pack: PackMaterial;
  /** Tint for primitives without vertex colours (linear RGB). Vertex-coloured primitives derive theirs from the old colours. */
  tint?: [number, number, number];
}

/** Pack-textured primitives in the GLB arenas. */
const GLTF_PACK_TARGETS: Partial<Record<MapId, readonly GltfPackTarget[]>> = {
  "capitol-hill": [{ mesh: "Arena_Ground", material: "M_matte", pack: "concrete" }],
  "redacted-island": [
    { mesh: "Arena_1", material: "M_Sand", pack: "sand", tint: [1.7, 1.5, 1.25] },
    { mesh: "Backdrop_2", material: "M_Sand", pack: "sand", tint: [1.7, 1.5, 1.25] },
    // Stone terraces and paths: concrete, tinted to their old stone colour (old / pack mean × warm bias).
    { mesh: "Arena_2", material: "M_Stone", pack: "concrete" },
  ],
};

/** World-space box projection: one UV unit covers `tile` metres, so the texture repeat never changes. */
function boxProject(geo: THREE.BufferGeometry, tile: number): void {
  if (!geo.getAttribute("normal")) geo.computeVertexNormals();
  const pos = geo.getAttribute("position");
  const nor = geo.getAttribute("normal");
  const inv = 1 / tile;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    const nz = Math.abs(nor.getZ(i));
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    let u: number;
    let v: number;
    if (ny >= nx && ny >= nz) {
      u = x;
      v = z;
    } else if (nx >= nz) {
      u = z;
      v = y;
    } else {
      u = x;
      v = y;
    }
    uvs[i * 2] = u * inv;
    uvs[i * 2 + 1] = v * inv;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
}

function texturePrimitive(mesh: THREE.Mesh, surface: PackSurface, old: THREE.MeshStandardMaterial, tintRgb?: [number, number, number]): void {
  const geo = mesh.geometry as THREE.BufferGeometry;
  boxProject(geo, PACK_TILE_METRES[surface.material]);
  const mean = PACK_MEAN_LINEAR[surface.material];
  const warm = PACK_WARM[surface.material];
  const col = geo.getAttribute("color");
  const vertexColors = !!old.vertexColors && !!col;
  const color = new THREE.Color();
  if (vertexColors && col) {
    // Keep each region's old average colour: new tint = old colour / pack mean × warm bias.
    const arr = col.array as Float32Array;
    const size = col.itemSize;
    for (let i = 0; i < col.count; i++) {
      arr[i * size] = Math.min(1, (arr[i * size] / mean[0]) * warm[0]);
      arr[i * size + 1] = Math.min(1, (arr[i * size + 1] / mean[1]) * warm[1]);
      arr[i * size + 2] = Math.min(1, (arr[i * size + 2] / mean[2]) * warm[2]);
    }
    col.needsUpdate = true;
  } else if (tintRgb) {
    color.setRGB(tintRgb[0], tintRgb[1], tintRgb[2]);
  } else {
    color.setRGB((old.color.r / mean[0]) * warm[0], (old.color.g / mean[1]) * warm[1], (old.color.b / mean[2]) * warm[2]);
  }
  const material = packMaterial(surface, { vertexColors, color: vertexColors ? 0xffffff : color });
  material.name = `Pack_${surface.material}_${old.name}`;
  material.envMap = old.envMap;
  material.envMapIntensity = old.envMapIntensity;
  mesh.material = material;
  // The old material stays alive: other primitives of the same GLB share it.
}

/** Apply the loaded pack materials to a GLB arena scene (called once, before the scene is shared by intro and match). */
export function applyGltfPack(mapId: MapId, scene: THREE.Object3D, pack: PackSet): void {
  const targets = GLTF_PACK_TARGETS[mapId];
  if (!targets) return;
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const target = targets.find((t) => t.mesh === mesh.name);
    if (!target) return;
    const old = mesh.material as THREE.MeshStandardMaterial;
    if (Array.isArray(old) || !old.isMeshStandardMaterial || old.name !== target.material) return;
    const surface = pack[target.pack];
    if (surface) texturePrimitive(mesh, surface, old, target.tint);
  });
}
