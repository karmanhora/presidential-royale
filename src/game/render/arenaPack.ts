import * as THREE from "three";
import type { GameMap, MapId } from "../maps/types";
import type { ArenaTextureKey } from "./arenaTextures";
import { PACK_TILE_METRES, loadPackFor, packMaterial, type PackMaterial, type PackSet, type PackSurface } from "./packTextures";

/**
 * Where the Fab texture pack goes (asphalt, concrete, red_brick, sand). This file is the one
 * owner of the per-map pack tables: the loader asks it which materials a map uses, and the
 * surfaces below say which buckets and GLB primitives take them.
 *
 * Maple Heights paints its arena from colour buckets with world-space UVs: a bucket that takes
 * a pack material keeps its painted brightness (each paint keeps its relative luminance) but
 * gets a warm tint, and the pack basecolor, normal, roughness and AO maps supply the detail.
 * The GLB arenas (Capitol Hill Plaza, Redacted Island) ship without UVs: the target primitives
 * get a world-space box projection in metres and the same "old colour / pack mean" tint, so the
 * map keeps its palette and only gains texture detail.
 *
 * Capitol Hill's buildings are one primitive per material with every part in vertex colours
 * (walls, trim, roofs, hedges). A brick target there names the vertex colour of one wall
 * (`wallColour`): only the triangles that carry that colour are split off into a brick mesh,
 * so the rest of the building keeps its flat look. Each wall was tried on its own and kept or
 * reverted on stills (see README Run 2.18).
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

/** Linear RGB tint that keeps an old surface colour: old colour / pack mean × warm bias. */
export function packTintFor(surface: PackMaterial, old: readonly [number, number, number]): [number, number, number] {
  const mean = PACK_MEAN_LINEAR[surface];
  const warm = PACK_WARM[surface];
  return [(old[0] / mean[0]) * warm[0], (old[1] / mean[1]) * warm[1], (old[2] / mean[2]) * warm[2]];
}

/**
 * Redacted Island sand tint (linear RGB). The old flat sand (0.815, 0.624, 0.342) is much lighter
 * than the pack's ochre mean (0.283, 0.153, 0.052); dividing by the mean would blow out the pale
 * pebbles, so the sand gets a fixed warm lift instead: mean colour becomes (0.48, 0.23, 0.065).
 */
const SAND_TINT: [number, number, number] = [1.7, 1.5, 1.25];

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
  /**
   * Vertex colour (linear RGB) of one wall inside a multi-colour primitive. Only sideways-facing
   * triangles (walls, not floors, carpets or roof tops) whose three vertices all carry this
   * colour take the pack; the rest of the primitive keeps its old material. Without it the whole
   * primitive takes the pack.
   */
  wallColour?: readonly [number, number, number];
}

/** Pack-textured primitives in the GLB arenas. */
const GLTF_PACK_TARGETS: Partial<Record<MapId, readonly GltfPackTarget[]>> = {
  "capitol-hill": [
    { mesh: "Arena_Ground", material: "M_matte", pack: "concrete" },
    // Brick building walls (Run 2.18): the two campaign HQ walls are plain team-coloured walls
    // with the star and letter painted on them. Each was tried on its own stills and kept: red
    // brick reads as the red HQ's own brick wall, the same brick tinted blue reads as navy-painted
    // brick and keeps the blue HQ identity. Reverted after stills: the cream stone walls and team
    // pavilions of the Pool and Garden wings and the Centre building, plus the Centre marble
    // (columns, pediment and front steps). There the brick turned classical columns, pediments
    // and steps into small blocks, and in shade the cream tint read grey-blue, not warm.
    { mesh: "Arena_RedHQ_1", material: "M_matte", pack: "red_brick", wallColour: [0.58, 0.03, 0.04] },
    { mesh: "Arena_BlueHQ_1", material: "M_matte", pack: "red_brick", wallColour: [0.03, 0.11, 0.55] },
  ],
  "redacted-island": [
    { mesh: "Arena_1", material: "M_Sand", pack: "sand", tint: SAND_TINT },
    { mesh: "Backdrop_2", material: "M_Sand", pack: "sand", tint: SAND_TINT },
    // Stone terraces and paths: concrete, tinted to their old stone colour (old / pack mean × warm bias).
    { mesh: "Arena_2", material: "M_Stone", pack: "concrete" },
  ],
};

/** Materials one map loads (derived from the tables above, so a new target cannot drift from the preload). */
export function packMaterialsFor(mapId: MapId): PackMaterial[] {
  const list: PackMaterial[] = [];
  const add = (pack: PackMaterial): void => {
    if (!list.includes(pack)) list.push(pack);
  };
  if (mapId === "maple-heights") {
    for (const key of Object.keys(MAPLE_PACK_BUCKETS) as ArenaTextureKey[]) {
      const bucket = MAPLE_PACK_BUCKETS[key];
      if (bucket) add(bucket.pack);
    }
    return list;
  }
  for (const target of GLTF_PACK_TARGETS[mapId] ?? []) add(target.pack);
  return list;
}

/** World-space box projection: one UV unit covers `tile` metres, so the texture repeat never changes. */
export function boxProject(geo: THREE.BufferGeometry, tile: number): void {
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

/**
 * Re-tint a vertex colour attribute for a pack surface: new colour = old colour / pack mean ×
 * warm bias (clamped to 1, because it multiplies the basecolor). Reads through getX/getY/getZ
 * (which normalises normalised 8/16-bit colours) and writes a plain float attribute, so float
 * colours and normalised byte or short colours come out right.
 */
export function retintVertexColours(geo: THREE.BufferGeometry, surface: PackMaterial): THREE.BufferAttribute | null {
  const col = geo.getAttribute("color");
  if (!col) return null;
  const mean = PACK_MEAN_LINEAR[surface];
  const warm = PACK_WARM[surface];
  const count = col.count;
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    out[i * 3] = Math.min(1, ((col.getX(i) / mean[0]) * warm[0]));
    out[i * 3 + 1] = Math.min(1, ((col.getY(i) / mean[1]) * warm[1]));
    out[i * 3 + 2] = Math.min(1, ((col.getZ(i) / mean[2]) * warm[2]));
  }
  const attr = new THREE.BufferAttribute(out, 3);
  geo.setAttribute("color", attr);
  return attr;
}

/** Tolerance when a wall colour is matched against the float vertex colours of the GLB (linear RGB). */
const WALL_COLOUR_TOLERANCE = 0.03;
/** A wall triangle faces sideways: the average normal's Y stays below this (1 = flat floor or roof). */
const WALL_MAX_UP = 0.7;

function colourMatches(col: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, index: number, rgb: readonly [number, number, number]): boolean {
  return (
    Math.abs(col.getX(index) - rgb[0]) <= WALL_COLOUR_TOLERANCE &&
    Math.abs(col.getY(index) - rgb[1]) <= WALL_COLOUR_TOLERANCE &&
    Math.abs(col.getZ(index) - rgb[2]) <= WALL_COLOUR_TOLERANCE
  );
}

/**
 * Split the wall triangles of an indexed geometry into a new geometry: a wall triangle carries
 * `rgb` on all three vertices and faces sideways (floor and roof tops, such as a carpet in the
 * same team colour, face up and stay behind). The old geometry keeps every other triangle (same
 * attributes, new index); the new geometry shares those attributes, so only its index and the
 * world-space UVs differ. Returns null when no triangle matches.
 */
export function splitWallGeometry(geo: THREE.BufferGeometry, rgb: readonly [number, number, number]): THREE.BufferGeometry | null {
  const index = geo.getIndex();
  const col = geo.getAttribute("color");
  const nor = geo.getAttribute("normal");
  if (!index || !col || !nor) return null;
  const wall: number[] = [];
  const rest: number[] = [];
  for (let t = 0; t < index.count; t += 3) {
    const a = index.getX(t);
    const b = index.getX(t + 1);
    const c = index.getX(t + 2);
    const sideways = Math.abs(nor.getY(a) + nor.getY(b) + nor.getY(c)) / 3 < WALL_MAX_UP;
    const hit = sideways && colourMatches(col, a, rgb) && colourMatches(col, b, rgb) && colourMatches(col, c, rgb);
    if (hit) wall.push(a, b, c);
    else rest.push(a, b, c);
  }
  if (wall.length === 0) return null;
  geo.setIndex(rest);
  const sub = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(geo.attributes)) {
    if (name !== "uv") sub.setAttribute(name, attr);
  }
  sub.setIndex(wall);
  return sub;
}

/** Replace the material of a primitive (or a split-off wall) with a pack material. */
function dressMesh(mesh: THREE.Mesh, surface: PackSurface, old: THREE.MeshStandardMaterial, options: { vertexColors: boolean; color: THREE.Color }): void {
  const material = packMaterial(surface, options);
  material.name = `Pack_${surface.material}_${old.name}`;
  material.envMap = old.envMap;
  material.envMapIntensity = old.envMapIntensity;
  mesh.material = material;
  // The old material stays alive: other primitives (and the rest of a split primitive) share it.
}

/** Returns false when the target does not match this primitive (no such wall colour, not vertex-coloured). */
function texturePrimitive(mesh: THREE.Mesh, surface: PackSurface, old: THREE.MeshStandardMaterial, target: GltfPackTarget): boolean {
  const geo = mesh.geometry as THREE.BufferGeometry;
  const col = geo.getAttribute("color");
  const vertexColors = !!old.vertexColors && !!col;

  // One wall of a multi-colour building: split its triangles off and brick only those.
  if (target.wallColour) {
    if (!col || !vertexColors) return false;
    const sub = splitWallGeometry(geo, target.wallColour);
    if (!sub) return false;
    boxProject(sub, PACK_TILE_METRES[surface.material]);
    const tint = packTintFor(surface.material, target.wallColour);
    const wall = new THREE.Mesh(sub, old);
    wall.name = `${mesh.name}_${surface.material}`;
    wall.visible = mesh.visible;
    wall.castShadow = mesh.castShadow;
    wall.receiveShadow = mesh.receiveShadow;
    wall.renderOrder = mesh.renderOrder;
    wall.layers.mask = mesh.layers.mask;
    wall.position.copy(mesh.position);
    wall.quaternion.copy(mesh.quaternion);
    wall.scale.copy(mesh.scale);
    wall.matrixAutoUpdate = mesh.matrixAutoUpdate;
    dressMesh(wall, surface, old, { vertexColors: false, color: new THREE.Color().setRGB(tint[0], tint[1], tint[2]) });
    mesh.parent?.add(wall);
    return true;
  }

  boxProject(geo, PACK_TILE_METRES[surface.material]);
  const color = new THREE.Color();
  if (vertexColors) {
    retintVertexColours(geo, surface.material);
  } else if (target.tint) {
    color.setRGB(target.tint[0], target.tint[1], target.tint[2]);
  } else {
    const tint = packTintFor(surface.material, [old.color.r, old.color.g, old.color.b]);
    color.setRGB(tint[0], tint[1], tint[2]);
  }
  dressMesh(mesh, surface, old, { vertexColors, color: vertexColors ? new THREE.Color(1, 1, 1) : color });
  return true;
}

const targetKey = (target: GltfPackTarget): string => `${target.mesh}|${target.pack}|${target.wallColour?.join(",") ?? ""}`;

/** Apply the loaded pack materials to a GLB arena scene (called once, before the scene is shared by intro and match). */
export function applyGltfPack(mapId: MapId, scene: THREE.Object3D, pack: PackSet): void {
  const targets = GLTF_PACK_TARGETS[mapId];
  if (!targets) return;
  const done = new Set<string>();
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const matched = targets.filter((t) => t.mesh === mesh.name);
    if (matched.length === 0) return;
    const old = mesh.material as THREE.MeshStandardMaterial;
    if (Array.isArray(old) || !old.isMeshStandardMaterial) return;
    // Whole-primitive targets dress the mesh first. A wall target never shares a primitive with
    // them: once the mesh takes a pack material, its wall targets stay undone and warn below.
    let replaced = false;
    const dress = (sameMaterial: (target: GltfPackTarget) => boolean, wallsOnly: boolean): void => {
      for (const target of matched) {
        if (!!target.wallColour !== wallsOnly) continue;
        if (!sameMaterial(target)) continue;
        const surface = pack[target.pack];
        if (!surface) continue;
        if (texturePrimitive(mesh, surface, old, target)) done.add(targetKey(target));
      }
    };
    dress((target) => old.name === target.material, false);
    for (const target of matched) {
      if (done.has(targetKey(target))) replaced = true;
    }
    if (!replaced) dress((target) => old.name === target.material, true);
  });
  // A GLB re-export that renames or reorders primitives (or changes a wall colour) drops its
  // texture here; say so instead of silently shipping a flat surface.
  for (const target of targets) {
    if (pack[target.pack] && !done.has(targetKey(target))) {
      const wall = target.wallColour ? ` with wall colour ${target.wallColour.join("/")}` : "";
      console.warn(`[arenaPack] ${mapId}: primitive ${target.mesh} (${target.material})${wall} not found for ${target.pack}`);
    }
  }
}

/**
 * Load the map's pack materials (only those `packMaterialsFor` lists), apply the GLB decoration
 * and return the map with its `pack` set. Missing files leave the map as it was (canvas or flat).
 */
export async function loadMapPack(mapId: MapId, base: GameMap): Promise<GameMap> {
  const pack = await loadPackFor(packMaterialsFor(mapId));
  if (Object.keys(pack).length === 0) return base;
  if (base.world.kind === "gltf") applyGltfPack(mapId, base.world.scene, pack);
  return { ...base, pack };
}
