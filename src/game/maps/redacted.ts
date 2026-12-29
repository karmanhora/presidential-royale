import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { Team } from "../../data/roster";
import type { DistrictZone, Solid } from "../map";
import type { MemeItemId, PadId } from "../meme";
import { blockSmallGaps, rampCameraSlices } from "./colliders";
import { buildGridNav } from "./nav";
import type { GameMap, ImpactSurface, MapLighting, MapPadSpot, MapPowerPad, Slope, SpawnPoint } from "./types";

/**
 * Arena 3: Redacted Island, built from the attached package.
 * - `arena-redacted.glb` is the visual scene (16,181 tris, 12 materials): one Arena mesh, flat
 *   text decals, the yacht and the sea backdrop, plus 24 empties (District_*, Spawn_*, Pickup_*)
 *   that drive zones, spawns and meme pads.
 * - `arena-redacted-collision.glb` is a single triangle mesh (1,684 tris) with no named nodes.
 *   At load time its axis-aligned faces are rebuilt into boxes and its slanted faces into ten
 *   walkable ramps (decks, villa terraces, vault) and four crag blocks.
 * Axes: -X Red, +X Blue, -Z Pool (north), +Z Dock (south). Bounds 90 x 56 m. Helipad 3.6 m up.
 */

const COLLISION_FILE = "arena-redacted-collision.glb";
const VISUAL_FILE = "arena-redacted.glb";

const CAPSULE_RADIUS = 0.38;
const STEP_UP = 0.55;
const GROUND_TOP = 0;
/** Playable ground (X -45..45, Z -28..28) minus the capsule radius. */
const BOUNDS = {
  minX: -45 + CAPSULE_RADIUS,
  maxX: 45 - CAPSULE_RADIUS,
  minZ: -28 + CAPSULE_RADIUS,
  maxZ: 28 - CAPSULE_RADIUS,
};

/**
 * Walkable raised surfaces (tops of solid boxes) and the only places the line-of-sight ceiling
 * in nav needs: pool deck (north) and dock deck (south) at 1.2 m, the two villa terraces at
 * 1.6 m and the vault core / helipad at 3.6 m. Every other top is cover and stays blocked.
 */
const PLATFORM_SPECS: readonly Solid[] = [
  { minX: -9, maxX: 9, minY: 0, maxY: 1.2, minZ: -28, maxZ: -21, tag: "deck-pool" },
  { minX: -9, maxX: 9, minY: 0, maxY: 1.2, minZ: 21, maxZ: 28, tag: "deck-dock" },
  { minX: -27, maxX: -19, minY: 0, maxY: 1.6, minZ: -6, maxZ: 6, tag: "terrace-villa-west" },
  { minX: 19, maxX: 27, minY: 0, maxY: 1.6, minZ: -6, maxZ: 6, tag: "terrace-villa-east" },
  { minX: -4, maxX: 4, minY: 0, maxY: 3.6, minZ: -4, maxZ: 4, tag: "vault-helipad" },
];

const SUN_ELEVATION = (14 * Math.PI) / 180;
/** Sunset sun low in the south-west over the sea: -X, low +Y, +Z. */
const SUN_DIR: readonly [number, number, number] = (() => {
  const c = Math.cos(SUN_ELEVATION);
  const x = -0.64 * c;
  const y = Math.sin(SUN_ELEVATION);
  const z = 0.77 * c;
  const len = Math.hypot(x, y, z);
  return [x / len, y / len, z / len] as const;
})();

/** Sunset lighting from the arena-redacted render palette: orange horizon, rose band, indigo top. */
export const REDACTED_LIGHTING: MapLighting = {
  background: 0x5e3a52,
  fogColor: 0xd9785c,
  hemiSky: 0x7c6cba,
  hemiGround: 0x9a6644,
  hemiIntensity: 0.85,
  sunColor: 0xffa25a,
  sunIntensity: 2.8,
  sunDir: SUN_DIR,
  sunLightPos: [SUN_DIR[0] * 95, SUN_DIR[1] * 95, SUN_DIR[2] * 95],
  rimColor: 0x86a6ff,
  rimIntensity: 0.5,
  rimPos: [46, 26, -62],
  shadow: { left: -58, right: 58, top: 46, bottom: -46, near: 5, far: 210 },
  sky: {
    horizon: "#ff6f33",
    rose: "#c23d4a",
    top: "#241a4a",
    below: "#7a3a55",
    sunTint: "#ffd08a",
    skyLift: 1.06,
    stars: 130,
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

type TriKind = "x" | "y" | "z" | "slant";

interface Tri {
  a: number;
  b: number;
  c: number;
  wa: number;
  wb: number;
  wc: number;
  kind: TriKind;
}

interface Rect {
  kind: "x" | "y" | "z";
  plane: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

interface ParsedRedactedCollision {
  slopes: Slope[];
  platforms: Solid[];
  /** Platform blocks, cover boxes and crag blocks (before gap fill). */
  solids: Solid[];
  /** The four 5 m perimeter walls of the collision GLB, used for camera occlusion only. */
  boundsBoxes: Solid[];
}

/** Vertices closer than 0.5 mm are the same corner of the collision mesh. */
const WELD_Q = 2000;

function slopeTag(s: { minX: number; maxX: number; minZ: number; maxZ: number; yHigh: number }): string {
  if (s.yHigh > 3) return s.minZ < 0 ? "vault-north" : "vault-south";
  if (s.yHigh > 1.4) {
    if (s.maxX <= -14) return s.minX <= -20 ? "villa-west-inner" : "villa-west-outer";
    return s.maxX >= 20 ? "villa-east-inner" : "villa-east-outer";
  }
  const north = s.maxZ <= -20;
  const west = s.minX < 0;
  return `${north ? "pool" : "dock"}-deck-${west ? "west" : "east"}`;
}

function parseRedactedCollision(scene: THREE.Object3D): ParsedRedactedCollision {
  scene.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) meshes.push(mesh);
  });
  const collisionMesh = meshes[0];
  if (!collisionMesh) throw new Error("Redacted Island collision GLB has no mesh");

  const geo = collisionMesh.geometry;
  const pos = geo.getAttribute("position");
  const index = geo.getIndex();
  if (!pos || !index) throw new Error("Redacted Island collision GLB needs an indexed triangle mesh");

  // World-space vertex positions (the exporter writes identity transforms, but do not rely on it).
  const nVerts = pos.count;
  const px = new Float64Array(nVerts);
  const py = new Float64Array(nVerts);
  const pz = new Float64Array(nVerts);
  const v = new THREE.Vector3();
  for (let i = 0; i < nVerts; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(collisionMesh.matrixWorld);
    px[i] = v.x;
    py[i] = v.y;
    pz[i] = v.z;
  }

  // Weld corners so the two triangles of a quad compare equal on their shared diagonal.
  const weldMap = new Map<string, number>();
  const weld = new Int32Array(nVerts);
  const weldPos: number[] = [];
  for (let i = 0; i < nVerts; i++) {
    const key = `${Math.round(px[i] * WELD_Q)},${Math.round(py[i] * WELD_Q)},${Math.round(pz[i] * WELD_Q)}`;
    let id = weldMap.get(key);
    if (id === undefined) {
      id = weldMap.size;
      weldMap.set(key, id);
      weldPos.push(px[i], py[i], pz[i]);
    }
    weld[i] = id;
  }
  const coord = (vertex: number, axis: number): number => (axis === 0 ? px[vertex] : axis === 1 ? py[vertex] : pz[vertex]);
  const wcoord = (welded: number, axis: number): number => weldPos[welded * 3 + axis];

  // Classify every triangle by its face normal: +-X, +-Y, +-Z or slanted.
  const tris: Tri[] = [];
  const idx = index.array as ArrayLike<number>;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t];
    const b = idx[t + 1];
    const c = idx[t + 2];
    const ux = px[b] - px[a];
    const uy = py[b] - py[a];
    const uz = pz[b] - pz[a];
    const wx = px[c] - px[a];
    const wy = py[c] - py[a];
    const wz = pz[c] - pz[a];
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    if (Math.hypot(nx, ny, nz) < 1e-8) continue;
    const ax = Math.abs(nx);
    const ay = Math.abs(ny);
    const az = Math.abs(nz);
    const sorted = [ax, ay, az].sort((p, q) => q - p);
    let kind: TriKind = "slant";
    if (sorted[1] / sorted[0] < 0.002) kind = ax === sorted[0] ? "x" : ay === sorted[0] ? "y" : "z";
    tris.push({ a, b, c, wa: weld[a], wb: weld[b], wc: weld[c], kind });
  }

  // Slanted triangles form connected islands: a 4-corner wedge is a ramp, a block is a crag.
  const parent = new Int32Array(weldMap.size).fill(-1);
  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r];
    while (parent[x] !== r) {
      const next = parent[x];
      parent[x] = r;
      x = next;
    }
    return r;
  };
  for (const t of tris) {
    if (t.kind !== "slant") continue;
    parent[t.wa] = parent[t.wa] === -1 ? t.wa : parent[t.wa];
    parent[t.wb] = parent[t.wb] === -1 ? t.wb : parent[t.wb];
    parent[t.wc] = parent[t.wc] === -1 ? t.wc : parent[t.wc];
    const r = find(t.wa);
    parent[find(t.wb)] = r;
    parent[find(t.wc)] = r;
  }
  const clusters = new Map<number, Tri[]>();
  for (const t of tris) {
    if (t.kind !== "slant") continue;
    const r = find(t.wa);
    const list = clusters.get(r);
    if (list) list.push(t);
    else clusters.set(r, [t]);
  }

  const slopeMap = new Map<string, Slope>();
  const crags: Solid[] = [];
  for (const ts of clusters.values()) {
    const ids: number[] = [];
    const seen = new Set<number>();
    for (const t of ts) {
      for (const w of [t.wa, t.wb, t.wc]) {
        if (seen.has(w)) continue;
        seen.add(w);
        ids.push(w);
      }
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const w of ids) {
      const x = wcoord(w, 0);
      const y = wcoord(w, 1);
      const z = wcoord(w, 2);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    if (ids.length === 4 && maxY - minY > 0.05) {
      const low = ids.filter((w) => Math.abs(wcoord(w, 1) - minY) < 1e-3);
      const high = ids.filter((w) => Math.abs(wcoord(w, 1) - maxY) < 1e-3);
      if (low.length === 2 && high.length === 2) {
        const close = (a: number, b: number, axis: number): boolean => Math.abs(wcoord(a, axis) - wcoord(b, axis)) < 1e-3;
        const lowSameX = close(low[0], low[1], 0);
        const highSameX = close(high[0], high[1], 0);
        const lowSameZ = close(low[0], low[1], 2);
        const highSameZ = close(high[0], high[1], 2);
        let slope: Slope | null = null;
        if (lowSameX && highSameX && !lowSameZ && !highSameZ) {
          const lo = wcoord(low[0], 0);
          const hi = wcoord(high[0], 0);
          slope = {
            minX: Math.min(lo, hi),
            maxX: Math.max(lo, hi),
            minZ,
            maxZ,
            axis: "x",
            low: lo,
            high: hi,
            yLow: minY,
            yHigh: maxY,
            tag: "",
          };
        } else if (lowSameZ && highSameZ && !lowSameX && !highSameX) {
          const lo = wcoord(low[0], 2);
          const hi = wcoord(high[0], 2);
          slope = {
            minX,
            maxX,
            minZ: Math.min(lo, hi),
            maxZ: Math.max(lo, hi),
            axis: "z",
            low: lo,
            high: hi,
            yLow: minY,
            yHigh: maxY,
            tag: "",
          };
        }
        if (slope) {
          slope.tag = slopeTag(slope);
          const key = `${slope.axis}|${slope.minX.toFixed(2)},${slope.maxX.toFixed(2)},${slope.minZ.toFixed(2)},${slope.maxZ.toFixed(2)}|${slope.yLow.toFixed(2)}>${slope.yHigh.toFixed(2)}`;
          if (!slopeMap.has(key)) slopeMap.set(key, slope);
          continue;
        }
      }
    }
    crags.push({ minX, maxX, minY, maxY, minZ, maxZ, tag: "crag" });
  }
  const slopes = [...slopeMap.values()];

  const slopeHeight = (s: Slope, x: number, z: number): number => {
    const c = s.axis === "x" ? x : z;
    const t = Math.min(1, Math.max(0, (c - s.low) / (s.high - s.low)));
    return s.yLow + t * (s.yHigh - s.yLow);
  };
  // Vertical faces of a ramp wedge sit inside its footprint below the slope line.
  const isRampSide = (t: Tri): boolean => {
    if (t.kind === "y") return false;
    for (const s of slopes) {
      let inside = true;
      for (const w of [t.wa, t.wb, t.wc]) {
        const x = wcoord(w, 0);
        const y = wcoord(w, 1);
        const z = wcoord(w, 2);
        if (
          x < s.minX - 1e-3 ||
          x > s.maxX + 1e-3 ||
          z < s.minZ - 1e-3 ||
          z > s.maxZ + 1e-3 ||
          y > slopeHeight(s, x, z) + 0.01
        ) {
          inside = false;
          break;
        }
      }
      if (inside) return true;
    }
    return false;
  };

  // Pair the two triangles that share a diagonal into one rectangle per face.
  const rectGroups = new Map<string, { kind: "x" | "y" | "z"; tris: Tri[] }>();
  for (const t of tris) {
    if (t.kind === "slant" || isRampSide(t)) continue;
    const varying: readonly number[] = t.kind === "x" ? [1, 2] : t.kind === "y" ? [0, 2] : [0, 1];
    let diag: string | null = null;
    const edges: readonly (readonly [number, number])[] = [
      [t.a, t.b],
      [t.b, t.c],
      [t.c, t.a],
    ];
    for (const [p, q] of edges) {
      let diff = 0;
      let inPlane = true;
      for (let axis = 0; axis < 3; axis++) {
        if (Math.abs(coord(p, axis) - coord(q, axis)) <= 1e-4) continue;
        diff++;
        if (axis !== varying[0] && axis !== varying[1]) inPlane = false;
      }
      if (diff === 2 && inPlane) {
        const wp = weld[p];
        const wq = weld[q];
        diag = wp < wq ? `${wp}-${wq}` : `${wq}-${wp}`;
        break;
      }
    }
    if (diag === null) throw new Error("Redacted Island collision GLB has an unpaired axis-aligned triangle");
    const plane = coord(t.a, t.kind === "x" ? 0 : t.kind === "y" ? 1 : 2);
    const key = `${t.kind}|${plane.toFixed(2)}|${diag}`;
    const group = rectGroups.get(key);
    if (group) group.tris.push(t);
    else rectGroups.set(key, { kind: t.kind, tris: [t] });
  }

  const rects: Rect[] = [];
  for (const [key, group] of rectGroups) {
    if (group.tris.length !== 2) {
      throw new Error(`Redacted Island collision GLB: face ${key} has ${group.tris.length} triangles, expected 2`);
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const t of group.tris) {
      for (const w of [t.wa, t.wb, t.wc]) {
        const x = wcoord(w, 0);
        const y = wcoord(w, 1);
        const z = wcoord(w, 2);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
    }
    const first = group.tris[0];
    const plane = coord(first.a, group.kind === "x" ? 0 : group.kind === "y" ? 1 : 2);
    rects.push({ kind: group.kind, plane, minX, maxX, minY, maxY, minZ, maxZ });
  }

  // Every horizontal top face finds its height from the side faces that rise to it. Side
  // faces of one box are split into two rectangles each, so the matching height gets 2-4 votes.
  const sideX = new Map<string, Rect[]>();
  const sideZ = new Map<string, Rect[]>();
  for (const r of rects) {
    if (r.kind === "x") {
      const key = `${r.plane.toFixed(2)}|${r.minZ.toFixed(2)}|${r.maxZ.toFixed(2)}`;
      const list = sideX.get(key);
      if (list) list.push(r);
      else sideX.set(key, [r]);
    } else if (r.kind === "z") {
      const key = `${r.plane.toFixed(2)}|${r.minX.toFixed(2)}|${r.maxX.toFixed(2)}`;
      const list = sideZ.get(key);
      if (list) list.push(r);
      else sideZ.set(key, [r]);
    }
  }
  const boxes: Solid[] = [];
  for (const r of rects) {
    if (r.kind !== "y") continue;
    const top = r.plane;
    const votes = new Map<string, number>();
    const vote = (y0: number): void => {
      const k = y0.toFixed(2);
      votes.set(k, (votes.get(k) ?? 0) + 1);
    };
    for (const xx of [r.minX, r.maxX]) {
      for (const s of sideX.get(`${xx.toFixed(2)}|${r.minZ.toFixed(2)}|${r.maxZ.toFixed(2)}`) ?? []) {
        if (Math.abs(s.maxY - top) < 1e-3) vote(s.minY);
      }
    }
    for (const zz of [r.minZ, r.maxZ]) {
      for (const s of sideZ.get(`${zz.toFixed(2)}|${r.minX.toFixed(2)}|${r.maxX.toFixed(2)}`) ?? []) {
        if (Math.abs(s.maxY - top) < 1e-3) vote(s.minY);
      }
    }
    let best: string | null = null;
    let bestCount = 0;
    for (const [k, count] of votes) {
      if (count > bestCount || (count === bestCount && best !== null && Number(k) > Number(best))) {
        best = k;
        bestCount = count;
      }
    }
    if (best === null) {
      throw new Error(
        `Redacted Island collision GLB: top face at y=${top.toFixed(2)} x=${r.minX.toFixed(2)}..${r.maxX.toFixed(2)} has no side wall`,
      );
    }
    boxes.push({ minX: r.minX, maxX: r.maxX, minY: Number(best), maxY: top, minZ: r.minZ, maxZ: r.maxZ, tag: "" });
  }

  // Separate the ground slab, the four invisible perimeter walls and the unique solids.
  let groundSlabs = 0;
  const boundsBoxes: Solid[] = [];
  const unique = new Map<string, Solid>();
  for (const b of boxes) {
    if (b.maxY <= 0.01 && b.minX <= -47 && b.maxX >= 47 && b.minZ <= -30 && b.maxZ >= 30) {
      groundSlabs++;
      continue;
    }
    if (
      b.minY <= 0.01 &&
      b.maxY >= 4.9 &&
      (b.minX >= 44.9 || b.maxX <= -44.9 || b.minZ >= 27.9 || b.maxZ <= -27.9)
    ) {
      boundsBoxes.push({ ...b, tag: "bound-cam" });
      continue;
    }
    const key = `${b.minX.toFixed(2)},${b.maxX.toFixed(2)},${b.minY.toFixed(2)},${b.maxY.toFixed(2)},${b.minZ.toFixed(2)},${b.maxZ.toFixed(2)}`;
    if (!unique.has(key)) unique.set(key, b);
  }
  if (groundSlabs !== 1) throw new Error(`Redacted Island collision GLB has ${groundSlabs} ground slabs, expected 1`);
  if (boundsBoxes.length !== 4) throw new Error(`Redacted Island collision GLB has ${boundsBoxes.length} boundary walls, expected 4`);
  if (crags.length !== 4) throw new Error(`Redacted Island collision GLB has ${crags.length} crag blocks, expected 4`);
  if (slopes.length !== 10) throw new Error(`Redacted Island collision GLB has ${slopes.length} ramps, expected 10`);

  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 0.02;
  const platforms: Solid[] = [];
  for (const spec of PLATFORM_SPECS) {
    const matches: string[] = [];
    for (const [key, b] of unique) {
      if (
        near(b.minX, spec.minX) &&
        near(b.maxX, spec.maxX) &&
        near(b.minZ, spec.minZ) &&
        near(b.maxZ, spec.maxZ) &&
        near(b.maxY, spec.maxY) &&
        b.minY <= 0.05
      ) {
        matches.push(key);
      }
    }
    if (matches.length !== 1) {
      throw new Error(`Redacted Island collision GLB: expected one ${spec.tag} block, found ${matches.length}`);
    }
    const box = unique.get(matches[0]) as Solid;
    unique.delete(matches[0]);
    platforms.push({ ...box, tag: spec.tag });
  }
  const solids: Solid[] = [
    ...platforms,
    ...[...unique.values()].map((b): Solid => ({ ...b, tag: "solid" })),
    ...crags,
  ];
  return { slopes, platforms, solids, boundsBoxes };
}

/* ------------------------------ empty nodes ------------------------------ */

function requireNode(scene: THREE.Object3D, name: string): THREE.Object3D {
  const node = scene.getObjectByName(name);
  if (!node) throw new Error(`Redacted Island visual GLB is missing the ${name} node`);
  return node;
}

function worldPos(node: THREE.Object3D): THREE.Vector3 {
  return node.getWorldPosition(new THREE.Vector3());
}

/** District radius written on the empty as a custom property (glTF extras -> userData.radius). */
function nodeRadius(node: THREE.Object3D, fallback: number): number {
  const value = Number((node.userData as { radius?: unknown }).radius);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/* ------------------------------ map assembly ------------------------------ */

export async function loadRedactedMap(): Promise<GameMap> {
  const loader = new GLTFLoader();
  const [collision, visual] = await Promise.all([loadGlb(loader, COLLISION_FILE), loadGlb(loader, VISUAL_FILE)]);

  // --- Collision: rebuilt boxes and ramps, gap blockers, camera blockers.
  const parsed = parseRedactedCollision(collision.scene);
  const slopes = parsed.slopes;
  const platforms = parsed.platforms;
  const fillers = blockSmallGaps(parsed.solids);
  const solids: readonly Solid[] = [...parsed.solids, ...fillers];
  const cameraBlockers: readonly Solid[] = [...solids, ...rampCameraSlices(slopes), ...parsed.boundsBoxes];

  const rampHeightAt = (x: number, z: number): number | null => {
    for (const s of slopes) {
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

  const surfaceAt = (_x: number, y: number, _z: number): "grass" | "hard" => {
    // Decks, terraces, ramps and the helipad are hard; the sand is soft underfoot.
    return y > 0.25 ? "hard" : "grass";
  };

  // Impact materials (Run 2.7): timber decks, stone terraces and crags, steel helipad and ramps.
  const rampSurface = (tag: string): ImpactSurface => {
    if (tag.startsWith("vault")) return "metal";
    if (tag.startsWith("deck")) return "wood";
    return "marble"; // villa terrace ramps
  };
  const solidSurface = (tag: string): ImpactSurface => {
    if (tag.startsWith("deck")) return "wood";
    if (tag.startsWith("terrace") || tag === "crag" || tag === "gap-fill") return "marble";
    return "metal"; // vault helipad, cover blocks and barricades
  };
  const impactSurfaceAt = (x: number, y: number, z: number): ImpactSurface => {
    // The smallest solid box that contains the hit point decides the material.
    let bestTag: string | null = null;
    let bestArea = Infinity;
    for (const s of solids) {
      if (x < s.minX - 0.08 || x > s.maxX + 0.08 || z < s.minZ - 0.08 || z > s.maxZ + 0.08) continue;
      if (y < s.minY - 0.2 || y > s.maxY + 0.2) continue;
      const area = (s.maxX - s.minX) * (s.maxZ - s.minZ);
      if (area < bestArea) {
        bestArea = area;
        bestTag = s.tag;
      }
    }
    if (bestTag !== null) return solidSurface(bestTag);
    // Ramp wedges are walk surfaces, not bullet blockers, but map them for completeness.
    for (const s of slopes) {
      if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
      const c = s.axis === "x" ? x : z;
      const t = Math.min(1, Math.max(0, (c - s.low) / (s.high - s.low)));
      const top = s.yLow + t * (s.yHigh - s.yLow);
      if (Math.abs(y - top) < 0.4) return rampSurface(s.tag);
    }
    return "sand"; // island sand
  };

  // --- Visual scene: zones, radii, spawns and meme pads come from the empties.
  const scene = visual.scene;
  scene.updateMatrixWorld(true);

  const districtVillaWest = requireNode(scene, "District_VillaWest");
  const districtPool = requireNode(scene, "District_Pool");
  const districtVault = requireNode(scene, "District_Vault");
  const districtDock = requireNode(scene, "District_Dock");
  const districtVillaEast = requireNode(scene, "District_VillaEast");
  const pVillaWest = worldPos(districtVillaWest);
  const pPool = worldPos(districtPool);
  const pVault = worldPos(districtVault);
  const pDock = worldPos(districtDock);
  const pVillaEast = worldPos(districtVillaEast);

  const zones: readonly DistrictZone[] = [
    { id: "villa-west", label: "Villa West", x: pVillaWest.x, z: pVillaWest.z, radius: nodeRadius(districtVillaWest, 6), team: "red" },
    { id: "pool", label: "Pool", x: pPool.x, z: pPool.z, radius: nodeRadius(districtPool, 7) },
    // The Vault radius (10.5 m from the helipad empty) also covers the cliff foot and the ramp
    // bases, so the district only counts bodies in a band around the 3.6 m deck: the upper half
    // of the ramps and the helipad itself, never the ground below it.
    {
      id: "vault",
      label: "Vault",
      x: pVault.x,
      z: pVault.z,
      radius: nodeRadius(districtVault, 10.5),
      minY: pVault.y - 1.2,
      maxY: pVault.y + 2,
    },
    { id: "dock", label: "Dock", x: pDock.x, z: pDock.z, radius: nodeRadius(districtDock, 7) },
    { id: "villa-east", label: "Villa East", x: pVillaEast.x, z: pVillaEast.z, radius: nodeRadius(districtVillaEast, 6), team: "blue" },
  ];
  const spawnSafeZones: Record<Team, DistrictZone> = { red: zones[0], blue: zones[4] };

  // Spawns: the middle cabana bay (Spawn_*_3) opens straight onto the island through the only
  // gap in the spawn screen wall. The empties carry no rotation, so the yaw faces the Vault:
  // Red looks +X, Blue looks -X.
  const redSpawn = worldPos(requireNode(scene, "Spawn_Red_3"));
  const blueSpawn = worldPos(requireNode(scene, "Spawn_Blue_3"));
  const spawns: Record<Team, SpawnPoint> = {
    red: { x: redSpawn.x, y: redSpawn.y, z: redSpawn.z, yaw: -Math.PI / 2 },
    blue: { x: blueSpawn.x, y: blueSpawn.y, z: blueSpawn.z, yaw: Math.PI / 2 },
  };

  const padDefs: readonly { id: PadId; node: string; label: string; first: MemeItemId }[] = [
    { id: "pool", node: "Pickup_Pool", label: "Pool", first: "debate-mic" },
    { id: "vault", node: "Pickup_Vault", label: "Vault", first: "redacted-files" },
    { id: "dock", node: "Pickup_Dock", label: "Dock", first: "sleepy-grenade" },
  ];
  const pads: readonly MapPadSpot[] = padDefs.map((def) => {
    const p = worldPos(requireNode(scene, def.node));
    return { id: def.id, label: def.label, x: p.x, y: p.y, z: p.z, first: def.first };
  });

  // Power weapon: the north half of the Vault helipad, 2.6 m from the Vault pickup pad at the
  // helipad centre, so the two pad rings and labels do not sit on top of each other.
  const powerPad: MapPowerPad = {
    x: pVault.x,
    y: pVault.y,
    z: pVault.z - 2.6,
    radius: 1.5,
    respawn: 20,
  };

  const locationAt = (x: number, _y: number, z: number): string => {
    let nearest: DistrictZone = zones[0];
    let nearestDist = Infinity;
    for (const zone of zones) {
      const dist = Math.hypot(x - zone.x, z - zone.z);
      if (dist < nearestDist) {
        nearest = zone;
        nearestDist = dist;
      }
    }
    if (nearestDist <= nearest.radius + 2.2) return nearest.label;
    if (x <= -35.5) return "Red HQ";
    if (x >= 35.5) return "Blue HQ";
    if (z < -13) return "Pool Lane";
    if (z > 13) return "Dock Lane";
    return "Mid Island";
  };

  // --- Navigation: 0.9 m lattice generated from the collision set. Stops walk Red villa ->
  // Pool deck -> Vault helipad (3.6 m, up the centre ramps) -> Dock deck -> Blue villa.
  const nav = buildGridNav({
    solids,
    bounds: BOUNDS,
    slopes,
    supportHeightAt,
    rampHeightAt,
    maxWalkY: 4.0,
    stops: [
      { x: pVillaWest.x, y: pVillaWest.y, z: pVillaWest.z },
      { x: pPool.x, y: pPool.y, z: pPool.z },
      { x: pVault.x, y: pVault.y, z: pVault.z },
      { x: pDock.x, y: pDock.y, z: pDock.z },
      { x: pVillaEast.x, y: pVillaEast.y, z: pVillaEast.z },
    ],
  });

  return {
    id: "redacted-island",
    name: "Redacted Island",
    solids,
    cameraBlockers,
    bounds: BOUNDS,
    spawns,
    spawnSafeZones,
    zones,
    pads,
    // Run 2.8 pickups on open sand and lane ground (verified clear of colliders by the Run 2.8 probe).
    pickups: [
      { kind: "health", x: -13, z: 18 },
      { kind: "health", x: 13, z: -18 },
      { kind: "shield", x: -33, z: -8 },
      { kind: "shield", x: 33, z: 8 },
      { kind: "ammo", x: -13, z: -18 },
      { kind: "ammo", x: 13, z: 18 },
      { kind: "cash", x: -33, z: 16 },
      { kind: "cash", x: 33, z: -16 },
    ],
    powerPad,
    rampHeightAt,
    supportHeightAt,
    standOnSolidTops: false,
    surfaceAt,
    impactSurfaceAt,
    locationAt,
    nav,
    lighting: REDACTED_LIGHTING,
    world: { kind: "gltf", scene, spinners: [] },
  };
}
