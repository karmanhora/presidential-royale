import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { Team } from "../../data/roster";
import type { DistrictZone, Solid } from "../map";
import type { MemeItemId, PadId } from "../meme";
import { buildGridNav } from "./nav";
import type { GameMap, MapLighting, MapPadSpot, MapPowerPad, Slope, SpawnPoint } from "./types";

/**
 * Arena 2: Capitol Hill Plaza, built from the attached package.
 * - `arena-capitol.glb` is the visual scene (49,984 tris, 7 materials); its empties
 *   (District_*, Spawn_*, Pickup_*) drive zones, spawns and meme pads.
 * - `arena-capitol-collision.glb` is the collision set (COL_Ground, COL_Ramp_*, COL_Floor_*,
 *   COL_Wall_*, ...). Boxes become solids, ramps become slopes, and stacked-box tops that the
 *   ramps lead onto (floors, bus roofs) become walkable platforms.
 * Axes: -X Red, +X Blue, -Z Pool, +Z Garden. Steps district at (0, 1.5, 1).
 */

const COLLISION_FILE = "arena-capitol-collision.glb";
const VISUAL_FILE = "arena-capitol.glb";

const CAPSULE_RADIUS = 0.38;
const STEP_UP = 0.55;
/** Capsule diameter is 0.76 m. Gaps narrower than this are closed so nothing can wedge. */
const GAP_BLOCK = 0.8;

/** COL_Ramp_* prisms (verified against the collision GLB bounds in the Run 2.2 probes). */
export const CAPITOL_SLOPES: readonly Slope[] = [
  { minX: -10, maxX: 10, minZ: 4, maxZ: 9.417, axis: "z", low: 9.417, high: 4.417, yLow: 0, yHigh: 1.5, tag: "steps-south" },
  { minX: -10, maxX: 10, minZ: -6, maxZ: -1.667, axis: "z", low: -1.667, high: -5.667, yLow: 1.5, yHigh: 3.0, tag: "steps-terrace" },
  { minX: -17.5, maxX: -10, minZ: -1, maxZ: 3, axis: "x", low: -17.5, high: -10, yLow: 0, yHigh: 1.5, tag: "steps-west" },
  { minX: 10, maxX: 17.5, minZ: -1, maxZ: 3, axis: "x", low: 17.5, high: 10, yLow: 0, yHigh: 1.5, tag: "steps-east" },
  { minX: -11.5, maxX: -7, minZ: -29.8, maxZ: -27.2, axis: "x", low: -11.5, high: -7, yLow: 0, yHigh: 1.2, tag: "overlook-nw" },
  { minX: 7, maxX: 11.5, minZ: -29.8, maxZ: -27.2, axis: "x", low: 11.5, high: 7, yLow: 0, yHigh: 1.2, tag: "overlook-ne" },
  { minX: -11.5, maxX: -7, minZ: 27.2, maxZ: 29.8, axis: "x", low: -11.5, high: -7, yLow: 0, yHigh: 1.2, tag: "overlook-sw" },
  { minX: 7, maxX: 11.5, minZ: 27.2, maxZ: 29.8, axis: "x", low: 11.5, high: 7, yLow: 0, yHigh: 1.2, tag: "overlook-se" },
  { minX: -33, maxX: -26, minZ: -17.2, maxZ: -14.8, axis: "x", low: -26, high: -33, yLow: 0, yHigh: 3.0, tag: "bus-red-nw" },
  { minX: -33, maxX: -26, minZ: 14.8, maxZ: 17.2, axis: "x", low: -26, high: -33, yLow: 0, yHigh: 3.0, tag: "bus-red-sw" },
  { minX: 26, maxX: 33, minZ: -17.2, maxZ: -14.8, axis: "x", low: 26, high: 33, yLow: 0, yHigh: 3.0, tag: "bus-blue-ne" },
  { minX: 26, maxX: 33, minZ: 14.8, maxZ: 17.2, axis: "x", low: 26, high: 33, yLow: 0, yHigh: 3.0, tag: "bus-blue-se" },
];

const GROUND_TOP = 0;
/** Ground footprint (X -45..45, Z -30..30) minus the capsule radius. */
const BOUNDS = {
  minX: -45 + CAPSULE_RADIUS,
  maxX: 45 - CAPSULE_RADIUS,
  minZ: -30 + CAPSULE_RADIUS,
  maxZ: 30 - CAPSULE_RADIUS,
};

const SUN_ELEVATION = (25 * Math.PI) / 180;
const SUN_DIR: readonly [number, number, number] = [0, Math.sin(SUN_ELEVATION), Math.cos(SUN_ELEVATION)];

/** REPORT.md suggested starting light: warm sun from the south (+Z), lavender sky, rose horizon. */
export const CAPITOL_LIGHTING: MapLighting = {
  background: 0x6f5468,
  fogColor: 0xc9707a,
  hemiSky: 0x6a66a8,
  hemiGround: 0x6b4a3a,
  hemiIntensity: 0.8,
  sunColor: 0xffb070,
  sunIntensity: 2.5,
  sunDir: SUN_DIR,
  sunLightPos: [SUN_DIR[0] * 95, SUN_DIR[1] * 95, SUN_DIR[2] * 95],
  rimColor: 0x8fa9ff,
  rimIntensity: 0.45,
  rimPos: [0, 24, -58],
  shadow: { left: -52, right: 52, top: 36, bottom: -36, near: 5, far: 190 },
  sky: {
    horizon: "#c9707a",
    rose: "#b96c8c",
    top: "#2d3170",
    below: "#8a6578",
    sunTint: "#ffd3a6",
    skyLift: 1.04,
    stars: 170,
  },
};

function modelUrl(file: string): string {
  const base = (import.meta.env.BASE_URL || "/") as string;
  return `${base.endsWith("/") ? base : `${base}/`}models/${file}`;
}

async function loadGlb(loader: GLTFLoader, file: string): Promise<GLTF> {
  const response = await fetch(modelUrl(file));
  if (!response.ok) throw new Error(`Failed to load ${file}: HTTP ${response.status}`);
  return loader.parseAsync(await response.arrayBuffer(), "");
}

/* ------------------------------ collision parsing ------------------------------ */

function meshBounds(mesh: THREE.Mesh): Solid | null {
  const pos = mesh.geometry.getAttribute("position");
  if (!pos || pos.count === 0) return null;
  mesh.updateWorldMatrix(true, false);
  const v = new THREE.Vector3();
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.y > maxY) maxY = v.y;
    if (v.z < minZ) minZ = v.z;
    if (v.z > maxZ) maxZ = v.z;
  }
  return { minX, maxX, minY, maxY, minZ, maxZ, tag: "" };
}

interface CollisionData {
  solids: Solid[];
  floors: Solid[];
  vehicles: Solid[];
  rampBoxes: Map<string, Solid>;
}

function parseCollision(scene: THREE.Object3D): CollisionData {
  scene.updateMatrixWorld(true);
  const solids: Solid[] = [];
  const floors: Solid[] = [];
  const vehicles: Solid[] = [];
  const rampBoxes = new Map<string, Solid>();
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const parts = mesh.name.split("_");
    const kind = parts[1] ?? "";
    const box = meshBounds(mesh);
    if (!box) return;
    if (kind === "Ground" || kind === "Bounds") return;
    if (kind === "Ramp") {
      rampBoxes.set(mesh.name, box);
      return;
    }
    box.tag = kind.toLowerCase();
    if (kind === "Floor") floors.push(box);
    else if (kind === "Vehicle") vehicles.push(box);
    solids.push(box);
  });
  return { solids, floors, vehicles, rampBoxes };
}

/**
 * Closes every horizontal gap narrower than GAP_BLOCK between two colliders (capsule diameter
 * 0.76 m, so nothing can pass or wedge there). A gap between overlapping faces becomes a box
 * spanning the two faces; a diagonal corner gap becomes a box across the corner. Only the
 * vertical range where both colliders block is filled.
 */
function blockSmallGaps(solids: readonly Solid[]): Solid[] {
  const fillers: Solid[] = [];
  for (let i = 0; i < solids.length; i++) {
    const a = solids[i];
    for (let j = i + 1; j < solids.length; j++) {
      const b = solids[j];
      const minY = Math.max(a.minY, b.minY);
      const maxY = Math.min(a.maxY, b.maxY);
      if (maxY - minY < 0.3) continue;
      const gapX = Math.max(a.minX - b.maxX, b.minX - a.maxX);
      const gapZ = Math.max(a.minZ - b.maxZ, b.minZ - a.maxZ);
      if (gapX <= 0.001 && gapZ <= 0.001) continue;
      const dx = Math.max(gapX, 0);
      const dz = Math.max(gapZ, 0);
      if (Math.hypot(dx, dz) >= GAP_BLOCK) continue;
      let minX: number;
      let maxX: number;
      let minZ: number;
      let maxZ: number;
      if (dx > 0 && dz > 0) {
        // Diagonal corner gap: fill the rectangle between the two corners.
        minX = Math.min(a.maxX, b.maxX);
        maxX = Math.max(a.minX, b.minX);
        minZ = Math.min(a.maxZ, b.maxZ);
        maxZ = Math.max(a.minZ, b.minZ);
      } else if (dx > 0) {
        // Faces overlap along Z, gap along X.
        minX = Math.min(a.maxX, b.maxX);
        maxX = Math.max(a.minX, b.minX);
        minZ = Math.max(a.minZ, b.minZ);
        maxZ = Math.min(a.maxZ, b.maxZ);
      } else {
        // Faces overlap along X, gap along Z.
        minX = Math.max(a.minX, b.minX);
        maxX = Math.min(a.maxX, b.maxX);
        minZ = Math.min(a.maxZ, b.maxZ);
        maxZ = Math.max(a.minZ, b.minZ);
      }
      if (maxX - minX < 0.02 || maxZ - minZ < 0.02) continue;
      fillers.push({ minX, maxX, minY, maxY, minZ, maxZ, tag: "gap-fill" });
    }
  }
  return fillers;
}

/** Stair-sliced boxes for camera occlusion only: the prisms themselves stay walkable ramps. */
function rampCameraSlices(slopes: readonly Slope[]): Solid[] {
  const slices: Solid[] = [];
  const SLICES = 6;
  for (const s of slopes) {
    const lo = s.axis === "x" ? s.minX : s.minZ;
    const hi = s.axis === "x" ? s.maxX : s.maxZ;
    const heightAt = (c: number): number => {
      const t = Math.min(1, Math.max(0, (c - s.low) / (s.high - s.low)));
      return s.yLow + t * (s.yHigh - s.yLow);
    };
    for (let i = 0; i < SLICES; i++) {
      const a = lo + ((hi - lo) * i) / SLICES;
      const b = lo + ((hi - lo) * (i + 1)) / SLICES;
      const top = Math.max(heightAt(a), heightAt(b));
      if (top - s.yLow < 0.05) continue;
      slices.push({
        minX: s.axis === "x" ? a : s.minX,
        maxX: s.axis === "x" ? b : s.maxX,
        minZ: s.axis === "z" ? a : s.minZ,
        maxZ: s.axis === "z" ? b : s.maxZ,
        minY: s.yLow,
        maxY: top,
        tag: "ramp-cam",
      });
    }
  }
  return slices;
}

/**
 * Perimeter walls (COL_Bounds_001..004). Physics skips them because the play bounds clamp the
 * capsule instead, but the third-person camera needs them: at both spawns the camera backs up
 * against the wall, and without a blocker it slips outside the arena behind the wall mesh.
 */
const BOUND_CAM_BLOCKERS: readonly Solid[] = [
  { minX: -45.6, maxX: -45, minY: 0, maxY: 6, minZ: -30.6, maxZ: 30.6, tag: "bound-cam" },
  { minX: 45, maxX: 45.6, minY: 0, maxY: 6, minZ: -30.6, maxZ: 30.6, tag: "bound-cam" },
  { minX: -45, maxX: 45, minY: 0, maxY: 6, minZ: -30.6, maxZ: -30, tag: "bound-cam" },
  { minX: -45, maxX: 45, minY: 0, maxY: 6, minZ: 30, maxZ: 30.6, tag: "bound-cam" },
];

/* ------------------------------ empty nodes ------------------------------ */

function requireNode(scene: THREE.Object3D, name: string): THREE.Object3D {
  const node = scene.getObjectByName(name);
  if (!node) throw new Error(`Capitol Hill visual GLB is missing the ${name} node`);
  return node;
}

function worldPos(node: THREE.Object3D): THREE.Vector3 {
  return node.getWorldPosition(new THREE.Vector3());
}

/** Yaw for a spawn empty: its local +Z points where the operative should face. */
function spawnYaw(node: THREE.Object3D): number {
  const q = node.getWorldQuaternion(new THREE.Quaternion());
  const fx = 2 * (q.x * q.z + q.w * q.y);
  const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
  return Math.atan2(-fx, -fz);
}

/* ------------------------------ map assembly ------------------------------ */

export async function loadCapitolMap(): Promise<GameMap> {
  const loader = new GLTFLoader();
  const [collision, visual] = await Promise.all([loadGlb(loader, COLLISION_FILE), loadGlb(loader, VISUAL_FILE)]);

  // --- Collision: boxes, ramps, walkable platforms, gap blockers.
  const parsed = parseCollision(collision.scene);
  if (parsed.rampBoxes.size !== CAPITOL_SLOPES.length) {
    throw new Error(`Capitol Hill collision GLB has ${parsed.rampBoxes.size} ramps, expected ${CAPITOL_SLOPES.length}`);
  }
  const fillers = blockSmallGaps(parsed.solids);
  const solids: readonly Solid[] = [...parsed.solids, ...fillers];
  const cameraBlockers: readonly Solid[] = [
    ...solids,
    ...rampCameraSlices(CAPITOL_SLOPES),
    ...BOUND_CAM_BLOCKERS,
  ];
  const platforms: readonly Solid[] = [...parsed.floors, ...parsed.vehicles];

  const rampHeightAt = (x: number, z: number): number | null => {
    for (const s of CAPITOL_SLOPES) {
      if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
      const c = s.axis === "x" ? x : z;
      const t = Math.min(1, Math.max(0, (c - s.low) / (s.high - s.low)));
      return s.yLow + t * (s.yHigh - s.yLow);
    }
    return null;
  };

  const supportHeightAt = (x: number, z: number, feetY: number): number => {
    let height = GROUND_TOP;
    const ramp = rampHeightAt(x, z);
    if (ramp !== null) height = Math.max(height, ramp);
    for (const p of platforms) {
      if (feetY < p.maxY - STEP_UP) continue;
      if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ) height = Math.max(height, p.maxY);
    }
    return height;
  };

  const surfaceAt = (_x: number, y: number, z: number): "grass" | "hard" => {
    // Garden lawn is the only grass; the pool lane, plaza, Steps and HQ pads are paved.
    if (y > 0.25) return "hard";
    if (z > 12 && z < 29) return "grass";
    return "hard";
  };

  // --- Visual scene: zones, spawns and meme pads come from the empties.
  const scene = visual.scene;
  scene.updateMatrixWorld(true);

  const districtRed = worldPos(requireNode(scene, "District_RedHQ"));
  const districtPool = worldPos(requireNode(scene, "District_Pool"));
  const districtSteps = worldPos(requireNode(scene, "District_Steps"));
  const districtGarden = worldPos(requireNode(scene, "District_Garden"));
  const districtBlue = worldPos(requireNode(scene, "District_BlueHQ"));

  const zones: readonly DistrictZone[] = [
    { id: "red-hq", label: "Red HQ", x: districtRed.x, z: districtRed.z, radius: 4.8, team: "red" },
    { id: "pool", label: "Pool", x: districtPool.x, z: districtPool.z, radius: 4.0 },
    { id: "steps", label: "Steps", x: districtSteps.x, z: districtSteps.z, radius: 4.0 },
    { id: "garden", label: "Garden", x: districtGarden.x, z: districtGarden.z, radius: 4.0 },
    { id: "blue-hq", label: "Blue HQ", x: districtBlue.x, z: districtBlue.z, radius: 4.8, team: "blue" },
  ];
  const spawnSafeZones: Record<Team, DistrictZone> = { red: zones[0], blue: zones[4] };

  const readSpawn = (name: string): SpawnPoint => {
    const node = requireNode(scene, name);
    const p = worldPos(node);
    return { x: p.x, y: p.y, z: p.z, yaw: spawnYaw(node) };
  };
  const spawns: Record<Team, SpawnPoint> = { red: readSpawn("Spawn_Red"), blue: readSpawn("Spawn_Blue") };

  const padDefs: readonly { id: PadId; node: string; label: string; first: MemeItemId }[] = [
    { id: "pool", node: "Pickup_Pool", label: "Pool", first: "debate-mic" },
    { id: "steps", node: "Pickup_Steps", label: "Steps", first: "redacted-files" },
    { id: "garden", node: "Pickup_Garden", label: "Garden", first: "sleepy-grenade" },
  ];
  const pads: readonly MapPadSpot[] = padDefs.map((def) => {
    const p = worldPos(requireNode(scene, def.node));
    return { id: def.id, label: def.label, x: p.x, y: p.y, z: p.z, first: def.first };
  });

  // Power weapon: centred on the Steps mid-landing (the District_Steps empty), fair to both sides.
  const powerPad: MapPowerPad = {
    x: districtSteps.x,
    y: districtSteps.y,
    z: districtSteps.z,
    radius: 1.5,
    respawn: 20,
  };

  const spinners: THREE.Object3D[] = [
    requireNode(scene, "Spinner_Pool"),
    requireNode(scene, "Spinner_Steps"),
    requireNode(scene, "Spinner_Garden"),
  ];

  const locationAt = (x: number, y: number, z: number): string => {
    let nearest = zones[0];
    let nearestDist = Infinity;
    for (const zone of zones) {
      const dist = Math.hypot(x - zone.x, z - zone.z);
      if (dist < nearestDist) {
        nearest = zone;
        nearestDist = dist;
      }
    }
    if (nearestDist <= nearest.radius + 2.2) return nearest.label;
    if (y > 0.25 && y < 3.6 && x >= -17.5 && x <= 17.5 && z >= -11.4 && z <= 9.5) return "Steps";
    if (z < -12) return "Pool Lane";
    if (z > 12) return "Garden Lane";
    return "Capitol Plaza";
  };

  // --- Navigation: 0.9 m lattice generated from the collision set, patrolling all five districts.
  const nav = buildGridNav({
    solids,
    bounds: BOUNDS,
    slopes: CAPITOL_SLOPES,
    supportHeightAt,
    rampHeightAt,
    stops: [
      { x: districtRed.x, y: 0, z: districtRed.z },
      { x: districtPool.x, y: 0, z: districtPool.z },
      { x: districtSteps.x, y: districtSteps.y, z: districtSteps.z },
      { x: districtGarden.x, y: 0, z: districtGarden.z },
      { x: districtBlue.x, y: 0, z: districtBlue.z },
    ],
  });

  return {
    id: "capitol-hill",
    name: "Capitol Hill Plaza",
    solids,
    cameraBlockers,
    bounds: BOUNDS,
    spawns,
    spawnSafeZones,
    zones,
    pads,
    powerPad,
    rampHeightAt,
    supportHeightAt,
    standOnSolidTops: false,
    surfaceAt,
    locationAt,
    nav,
    lighting: CAPITOL_LIGHTING,
    world: { kind: "gltf", scene, spinners },
  };
}
