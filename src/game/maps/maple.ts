import {
  CAMERA_OCCLUDERS,
  PLAY_BOUNDS,
  SOLIDS,
  SPAWNS,
  ZONES,
  locationAt,
  rampHeightAt,
  surfaceAt,
  supportHeightAt,
} from "../map";
import { PAD_SPOTS } from "../meme";
import { MAPLE_PICKUP_DECOR } from "./mapleDecor";
import { SUN_DIR, SUN_LIGHT_POS } from "../render/sun";
import { POWER_PAD } from "../weapons";
import type { GameMap, ImpactSurface, MapLighting, NavGraph, NavWaypoint } from "./types";
import { FEEL } from "../feel";

/* Maple Heights waypoint graph (moved unchanged from bot.ts). */

const WAYPOINTS: readonly NavWaypoint[] = [
  { x: -37, y: 0, z: 0 },
  { x: -31, y: 0, z: 0 },
  { x: -30.6, y: 0, z: 3.6 },
  { x: -24.5, y: 0, z: 3.6 },
  { x: -20, y: 0, z: 0 },
  { x: -13.5, y: 0, z: 0 },
  { x: -12.5, y: 0, z: 6.8 },
  // Run 2.11: moved north from z 8.2 so the lane edge from the Library corner clears the debate table.
  { x: 0, y: 0, z: 9.6 },
  { x: 12.5, y: 0, z: 6.8 },
  { x: 12.5, y: 0, z: 0 },
  { x: 20, y: 0, z: 0 },
  { x: 24.5, y: 0, z: 3.6 },
  { x: 30.6, y: 0, z: 3.6 },
  { x: 31, y: 0, z: 0 },
  { x: 37, y: 0, z: 0 },
  { x: -30, y: 0, z: 16.5 },
  { x: -22, y: 0, z: 16.5 },
  { x: -12.5, y: 0, z: 16.5 },
  { x: 0, y: 0, z: 16.5 },
  { x: 12.5, y: 0, z: 16.5 },
  { x: 22, y: 0, z: 16.5 },
  { x: 30, y: 0, z: 16.5 },
  { x: -30, y: 0, z: -16.5 },
  { x: -20, y: 0, z: -16.5 },
  { x: 0, y: 0, z: -16.5 },
  { x: 20, y: 0, z: -16.5 },
  { x: 30, y: 0, z: -16.5 },
  { x: -26, y: 0, z: -10 },
  { x: -20, y: 2.25, z: -10 },
  { x: -16.6, y: 4.1625, z: -10 },
  { x: -12, y: 4.5, z: -8.5 },
  { x: 0, y: 4.5, z: -8.5 },
  { x: 12, y: 4.5, z: -8.5 },
  { x: 16.6, y: 4.1625, z: -10 },
  { x: 20, y: 2.25, z: -10 },
  { x: 26, y: 0, z: -10 },
  // Run 2.11: bypass nodes (36-41) so every graph edge is a walkable line around the Run 2.8
  // props: the parked car and van by the Library, the car by the Diner, the hydrant and the
  // two mailboxes on Maple Avenue.
  { x: -7.4, y: 0, z: 9.6 }, // 36 westParkEntry
  { x: -7.4, y: 0, z: 17.8 }, // 37 westParkAvenue
  { x: 9.31, y: 0, z: 9.6 }, // 38 eastParkEntry
  { x: 9.31, y: 0, z: 17.8 }, // 39 eastParkAvenue
  { x: -8.4, y: 0, z: 18.0 }, // 40 southAvenueWest
  { x: 8.4, y: 0, z: 18.0 }, // 41 southAvenueEast
  // 42: the lane from northWestFar to the west ramp foot grazed the hydrant; this turns the
  // corner early so the walked line stays clear of it.
  { x: -29.6, y: 0, z: -13.2 }, // 42 westLaneTurn
];

/** Named node indices, in the order of WAYPOINTS. */
const N = {
  blueHq: 0,
  westHqGap: 1,
  westBypass: 2,
  westBypassIn: 3,
  greenWest: 4,
  greenWestInner: 5,
  greenSouthWest: 6,
  greenSouth: 7,
  greenSouthEast: 8,
  greenEastInner: 9,
  greenEast: 10,
  eastBypassIn: 11,
  eastBypass: 12,
  eastHqGap: 13,
  redHq: 14,
  southWestFar: 15,
  southWest: 16,
  southMidWest: 17,
  southCentre: 18,
  southMidEast: 19,
  southEast: 20,
  southEastFar: 21,
  northWestFar: 22,
  northWest: 23,
  northCentre: 24,
  northEast: 25,
  northEastFar: 26,
  roofFootW: 27,
  roofRampW: 28,
  roofTopW: 29,
  roofWest: 30,
  roofCentre: 31,
  roofEast: 32,
  roofTopE: 33,
  roofRampE: 34,
  roofFootE: 35,
  westParkEntry: 36,
  westParkAvenue: 37,
  eastParkEntry: 38,
  eastParkAvenue: 39,
  southAvenueWest: 40,
  southAvenueEast: 41,
  westLaneTurn: 42,
} as const;

const EDGES: readonly [number, number][] = [
  [N.blueHq, N.westHqGap],
  [N.westHqGap, N.westBypass],
  [N.westBypass, N.westBypassIn],
  [N.westBypassIn, N.greenWest],
  [N.westHqGap, N.southWestFar],
  [N.westHqGap, N.northWestFar],
  [N.greenWest, N.greenWestInner],
  [N.greenWest, N.roofFootW],
  // Run 2.11: turn early so the lane stays 1.9 m off the hydrant at (-28.2, -14.9).
  [N.northWestFar, N.westLaneTurn],
  [N.westLaneTurn, N.roofFootW],
  [N.roofFootW, N.roofRampW],
  [N.roofRampW, N.roofTopW],
  [N.roofTopW, N.roofWest],
  [N.roofWest, N.roofCentre],
  [N.roofCentre, N.roofEast],
  [N.roofEast, N.roofTopE],
  [N.roofTopE, N.roofRampE],
  [N.roofRampE, N.roofFootE],
  [N.roofFootE, N.eastHqGap],
  [N.roofFootE, N.northEastFar],
  [N.greenWestInner, N.greenSouthWest],
  [N.greenSouthWest, N.greenSouth],
  [N.greenSouth, N.greenSouthEast],
  [N.greenSouthEast, N.greenEastInner],
  // Run 2.11: the direct lane edges through the parked car and van (Library), the car (Diner) and
  // the hydrant are replaced by bypasses around them.
  [N.greenSouthWest, N.westParkEntry],
  [N.westParkEntry, N.westParkAvenue],
  [N.westParkAvenue, N.southMidWest],
  [N.greenSouthEast, N.eastParkEntry],
  [N.eastParkEntry, N.eastParkAvenue],
  [N.eastParkAvenue, N.southMidEast],
  [N.greenEastInner, N.greenEast],
  [N.greenEast, N.eastBypassIn],
  [N.eastBypassIn, N.eastBypass],
  [N.eastBypass, N.eastHqGap],
  [N.eastHqGap, N.redHq],
  [N.eastHqGap, N.southEastFar],
  [N.eastHqGap, N.northEastFar],
  [N.southWestFar, N.southWest],
  [N.southWest, N.southMidWest],
  // Run 2.11: Maple Avenue leg steps north around the two mailboxes.
  [N.southMidWest, N.southAvenueWest],
  [N.southAvenueWest, N.southCentre],
  [N.southCentre, N.southAvenueEast],
  [N.southAvenueEast, N.southMidEast],
  [N.southMidEast, N.southEast],
  [N.southEast, N.southEastFar],
  [N.northWestFar, N.northWest],
  [N.northWest, N.northCentre],
  [N.northCentre, N.northEast],
  [N.northEast, N.northEastFar],
];

const PATROL_ROUTE: readonly number[] = [
  N.greenSouth,
  N.southWest,
  N.greenWest,
  N.northWest,
  N.northCentre,
  N.northEast,
  N.greenEast,
  N.southEast,
  N.southCentre,
];

function buildNav(): NavGraph {
  const adj: number[][] = WAYPOINTS.map(() => []);
  for (const [a, b] of EDGES) {
    adj[a].push(b);
    adj[b].push(a);
  }
  return {
    waypoints: WAYPOINTS,
    adj,
    patrolRoute: PATROL_ROUTE,
    nodeReach: 0.95,
    startRadius: 7,
    coverRadius: Infinity,
  };
}

/** Maple Heights dusk lighting (unchanged from Run 2.1). */
export const MAPLE_LIGHTING: MapLighting = {
  background: 0x6b586d,
  fogColor: 0xa5708f,
  hemiSky: 0x9f97dc,
  hemiGround: 0x6b4a3f,
  hemiIntensity: 0.8,
  sunColor: 0xffb06a,
  sunIntensity: 3.2,
  sunDir: [SUN_DIR.x, SUN_DIR.y, SUN_DIR.z] as const,
  sunLightPos: [SUN_LIGHT_POS.x, SUN_LIGHT_POS.y, SUN_LIGHT_POS.z] as const,
  rimColor: 0x8fa9ff,
  rimIntensity: 0.7,
  rimPos: [34, 26, -42] as const,
  shadow: { left: -55, right: 55, top: 42, bottom: -42, near: 4, far: 150 },
  sky: {
    horizon: "#ffc188",
    rose: "#d98a9c",
    top: "#34366f",
    below: "#9a7686",
    sunTint: "#ffd6a0",
    skyLift: 1.12,
    stars: 190,
  },
};

/**
 * Run 2.13 daytime Maple Heights: warm high sun, blue sky, light haze and crisp shadows.
 * Same shadow frustum as dusk so the two presets only differ in light, sky and fog.
 */
export const MAPLE_DAY_LIGHTING: MapLighting = {
  background: 0x7fb9ee,
  fogColor: 0xc6def2,
  fogDensityScale: 0.5,
  exposure: 1.0,
  hemiSky: 0xcfe6ff,
  hemiGround: 0xb29b7f,
  hemiIntensity: 1.05,
  sunColor: 0xfff1d0,
  sunIntensity: 3.6,
  sunDir: [-0.38, 0.78, 0.5],
  sunLightPos: [-34, 62, 44],
  rimColor: 0xa9c9ff,
  rimIntensity: 0.4,
  rimPos: [34, 26, -42],
  shadow: { left: -55, right: 55, top: 42, bottom: -42, near: 4, far: 170 },
  sky: {
    horizon: "#c9e6ff",
    rose: "#86c5ff",
    top: "#1d6fd6",
    below: "#a9cfe9",
    sunTint: "#fff7e0",
    skyLift: 1.04,
    stars: 0,
  },
};

export type MapleLightingPreset = "day" | "dusk";

/** Config switch: FEEL.lighting.maplePreset, with ?lighting=day|dusk as a URL override for A/B. */
export function resolveMapleLightingPreset(): MapleLightingPreset {
  if (typeof window !== "undefined") {
    const q = new URLSearchParams(window.location.search).get("lighting");
    if (q === "day" || q === "dusk") return q;
  }
  return FEEL.lighting.maplePreset;
}

export function mapleLightingFor(preset: MapleLightingPreset): MapLighting {
  return preset === "dusk" ? MAPLE_LIGHTING : MAPLE_DAY_LIGHTING;
}

/**
 * Impact materials (Run 2.7): brick town hall, library, diner, houses and planters are
 * marble; the two crate stacks are timber; rooftop AC units, parapets and the HQ canopy
 * columns are metal; everything else falls back to the ground surface (grass or paving).
 */
function impactSurfaceAt(x: number, y: number, z: number): ImpactSurface {
  let bestTag: string | null = null;
  let bestArea = Infinity;
  for (const s of SOLIDS) {
    if (s.maxY <= 0.01) continue;
    if (x < s.minX - 0.08 || x > s.maxX + 0.08 || z < s.minZ - 0.08 || z > s.maxZ + 0.08) continue;
    if (y < s.minY - 0.2 || y > s.maxY + 0.2) continue;
    const area = (s.maxX - s.minX) * (s.maxZ - s.minZ);
    if (area < bestArea) {
      bestArea = area;
      bestTag = s.tag;
    }
  }
  if (bestTag !== null) {
    if (bestTag.includes("crates") || bestTag === "crate" || bestTag === "bench" || bestTag === "debate-table") return "wood";
    if (
      bestTag === "roof-ac" ||
      bestTag === "hq-canopy-column" ||
      bestTag.includes("parapet") ||
      bestTag === "car" ||
      bestTag === "bus" ||
      bestTag === "van" ||
      bestTag === "hydrant" ||
      bestTag === "bin" ||
      bestTag === "mailbox"
    ) {
      return "metal";
    }
    return "marble";
  }
  return surfaceAt(x, y, z) === "hard" ? "marble" : "grass";
}

export const MAPLE_MAP: GameMap = {
  id: "maple-heights",
  name: "Maple Heights",
  solids: SOLIDS,
  cameraBlockers: [...SOLIDS, ...CAMERA_OCCLUDERS],
  bounds: PLAY_BOUNDS,
  spawns: SPAWNS,
  spawnSafeZones: { blue: ZONES[0], red: ZONES[4] },
  zones: ZONES,
  pads: PAD_SPOTS.map((spot) => ({ ...spot, y: 0 })),
  // Run 2.10: visual-only lamps, trees, bushes, yard signs and hedges pickups keep clear of.
  pickupDecor: MAPLE_PICKUP_DECOR,
  // Run 2.8 pickups: two of each kind, all on open ground along the main lanes. Since Run 2.10
  // these are pool candidates and the last-resort fallback; every match rolls its own layout.
  pickups: [
    { kind: "health", x: -12.5, z: 6.8 },
    { kind: "health", x: 12.5, z: 6.8 },
    { kind: "shield", x: 0, z: 16.5 },
    { kind: "shield", x: 0, z: -16.5 },
    { kind: "ammo", x: -13.5, z: 0 },
    { kind: "ammo", x: 13.5, z: 0 },
    { kind: "cash", x: -30, z: -16.5 },
    { kind: "cash", x: 30, z: 16.5 },
  ],
  powerPad: { x: POWER_PAD.x, y: 0, z: POWER_PAD.z, radius: POWER_PAD.radius, respawn: POWER_PAD.respawn },
  rampHeightAt,
  supportHeightAt,
  standOnSolidTops: true,
  surfaceAt,
  impactSurfaceAt,
  locationAt,
  nav: buildNav(),
  lighting: MAPLE_LIGHTING,
  world: { kind: "procedural" },
};
