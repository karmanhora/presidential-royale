import type * as THREE from "three";
import type { Team } from "../../data/roster";
import type { MemeItemId, PadId } from "../meme";
import type { DistrictZone, Solid } from "../map";

/** Selectable arenas. Maple Heights is the original; Capitol Hill Plaza ships as Arena 2. */
export type MapId = "maple-heights" | "capitol-hill";

export interface SpawnPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/**
 * Walkable ramp prism (COL_Ramp_*). The top rises linearly from `low` (height yLow) to `high`
 * (height yHigh) along `axis`; the remaining stretch to the footprint edge is a flat lip.
 */
export interface Slope {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  axis: "x" | "z";
  low: number;
  high: number;
  yLow: number;
  yHigh: number;
  tag: string;
}

export interface MapPadSpot {
  id: PadId;
  label: string;
  x: number;
  y: number;
  z: number;
  first: MemeItemId;
}

export interface MapPowerPad {
  x: number;
  y: number;
  z: number;
  radius: number;
  respawn: number;
}

export interface NavWaypoint {
  x: number;
  y: number;
  z: number;
}

export interface NavGraph {
  waypoints: readonly NavWaypoint[];
  adj: readonly (readonly number[])[];
  /** Waypoint indices the bot walks between while it patrols (one per district). */
  patrolRoute: readonly number[];
  /** Distance at which an intermediate waypoint counts as reached. */
  nodeReach: number;
  /** Radius searched for the best first waypoint of a new route. */
  startRadius: number;
  /** Max distance to a cover waypoint (Infinity = no limit). */
  coverRadius: number;
}

export interface MapSky {
  horizon: string;
  rose: string;
  top: string;
  below: string;
  sunTint: string;
  skyLift: number;
  stars: number;
}

export interface MapLighting {
  background: number;
  fogColor: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  /** Direction toward the visible sun disc (unit vector). */
  sunDir: readonly [number, number, number];
  /** Key light position (shadow-casting directional light). */
  sunLightPos: readonly [number, number, number];
  rimColor: number;
  rimIntensity: number;
  rimPos: readonly [number, number, number];
  shadow: { left: number; right: number; top: number; bottom: number; near: number; far: number };
  sky: MapSky;
}

export interface ProceduralWorld {
  kind: "procedural";
}

/** Capitol Hill Plaza: the visual GLB scene rendered as-is, plus its spinning pickup meshes. */
export interface GltfWorld {
  kind: "gltf";
  scene: THREE.Group;
  spinners: readonly THREE.Object3D[];
}

export type MapWorld = ProceduralWorld | GltfWorld;

/** Everything the simulation, bot, HUD and renderer need to run one arena. */
export interface GameMap {
  id: MapId;
  name: string;
  solids: readonly Solid[];
  /** Solids plus camera-only blockers (ramp slices on Capitol Hill). */
  cameraBlockers: readonly Solid[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  spawns: Record<Team, SpawnPoint>;
  spawnSafeZones: Record<Team, DistrictZone>;
  zones: readonly DistrictZone[];
  pads: readonly MapPadSpot[];
  powerPad: MapPowerPad;
  rampHeightAt(x: number, z: number): number | null;
  supportHeightAt(x: number, z: number, feetY: number): number;
  /**
   * True when solid tops are walkable for the player: low cover blocks, planters, crates and roof
   * parapets (Maple Heights). Capitol Hill's solids are walls and decorative collision; its
   * walkable raised surfaces come from its platforms instead.
   */
  standOnSolidTops: boolean;
  surfaceAt(x: number, y: number, z: number): "grass" | "hard";
  locationAt(x: number, y: number, z: number): string;
  nav: NavGraph;
  lighting: MapLighting;
  world: MapWorld;
}

/** Static text for the loadout picker, pause card and deploy wipe (no GLB load needed). */
export interface MapOption {
  id: MapId;
  name: string;
  /** Shorter label for the compact 800×450 layout. */
  shortName: string;
  blurb: string;
  howtoIntro: string;
  padNames: string;
}
