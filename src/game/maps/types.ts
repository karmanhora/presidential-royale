import type * as THREE from "three";
import type { Team } from "../../data/roster";
import type { PackSet } from "../render/packTextures";
import type { MemeItemId, PadId } from "../meme";
import type { DistrictZone, Solid } from "../map";

/** Surface material a round struck, for the impact sound layer (Run 2.7). */
export type ImpactSurface = "marble" | "sand" | "wood" | "metal" | "water" | "grass";

/** Selectable arenas. Maple Heights is the original; Capitol Hill Plaza is Arena 2; Redacted Island is Arena 3. */
export type MapId = "maple-heights" | "capitol-hill" | "redacted-island";

/** Map pickup kinds (Run 2.8): health +50, shield +50, ammo and Campaign Cash drops. */
export type MapPickupKind = "health" | "shield" | "ammo" | "cash";

export interface MapPickupSpot {
  kind: MapPickupKind;
  x: number;
  z: number;
  /** Pad height (world Y); pickups float a little above it in the renderer. */
  y?: number;
}

export interface SpawnPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/**
 * Walkable ramp prism. The top rises linearly from `low` (height yLow) to `high` (height yHigh)
 * along `axis` (Capitol Hill COL_Ramp_* boxes, Redacted Island ramp wedges).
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
  /** Run 2.13: multiplier on the quality level's fog density (1 = dusk baseline). */
  fogDensityScale?: number;
  /** Run 2.13: tone-mapping exposure override (default 1.0). */
  exposure?: number;
}

interface ProceduralWorld {
  kind: "procedural";
}

/** GLB arenas (Capitol Hill Plaza, Redacted Island): the visual scene as-is, plus spinning pickup meshes (may be empty). */
interface GltfWorld {
  kind: "gltf";
  scene: THREE.Group;
  spinners: readonly THREE.Object3D[];
}

type MapWorld = ProceduralWorld | GltfWorld;

/** Everything the simulation, bot, HUD and renderer need to run one arena. */
export interface GameMap {
  id: MapId;
  name: string;
  solids: readonly Solid[];
  /** Solids plus camera-only blockers (ramp slices and perimeter walls on the GLB arenas). */
  cameraBlockers: readonly Solid[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  spawns: Record<Team, SpawnPoint>;
  spawnSafeZones: Record<Team, DistrictZone>;
  zones: readonly DistrictZone[];
  pads: readonly MapPadSpot[];
  /** Health, shield, ammo and Campaign Cash pickup seeds (Run 2.8); since Run 2.10 they are pool candidates and the fallback layout. */
  pickups: readonly MapPickupSpot[];
  /** Visual-only set dressing (not solids) that random pickup spots keep clear of (Run 2.10). */
  pickupDecor?: readonly { x: number; z: number; r: number }[];
  powerPad: MapPowerPad;
  rampHeightAt(x: number, z: number): number | null;
  supportHeightAt(x: number, z: number, feetY: number): number;
  /**
   * True when solid tops are walkable for the player: low cover blocks, planters, crates and roof
   * parapets (Maple Heights). On the GLB arenas (Capitol Hill, Redacted Island) solids are walls,
   * cover and decorative collision; their walkable raised surfaces come from platforms and ramps.
   */
  standOnSolidTops: boolean;
  surfaceAt(x: number, y: number, z: number): "grass" | "hard";
  /**
   * Material a round struck at this world point (Run 2.7): picks the impact sound.
   * Optional so any future arena can fall back to marble.
   */
  impactSurfaceAt?(x: number, y: number, z: number): ImpactSurface;
  /**
   * Fab texture pack surfaces loaded for this map (asphalt, concrete, red_brick, sand; only the
   * materials this map uses). Absent when the files are missing, so every surface falls back.
   */
  pack?: PackSet;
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
