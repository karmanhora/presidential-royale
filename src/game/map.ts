import type { Team } from "../data/roster";

export interface Solid {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  tag: string;
}

export interface Ramp {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** World X where the ramp starts at y = 0. */
  lowX: number;
  /** World X where the ramp reaches the deck. */
  highX: number;
  yHigh: number;
}

export interface DistrictZone {
  id: string;
  label: string;
  x: number;
  z: number;
  radius: number;
  team?: Team;
  /**
   * Optional height band for district capture: a body counts for the hold (or contests it) only
   * when its feet are between `minY` and `maxY`. Omit both for a ground-level district.
   */
  minY?: number;
  maxY?: number;
}

export const DECK = { minX: -16, maxX: 16, minZ: -13, maxZ: -7, y: 4.5 };
export const PLAY_BOUNDS = { minX: -47.4, maxX: 47.4, minZ: -27.4, maxZ: 27.4 };

export const RAMPS: readonly Ramp[] = [
  { minX: -24, maxX: -16, minZ: -12, maxZ: -8, lowX: -24, highX: -16, yHigh: DECK.y },
  { minX: 16, maxX: 24, minZ: -12, maxZ: -8, lowX: 24, highX: 16, yHigh: DECK.y },
];

export const SPAWNS = {
  blue: { x: -37, y: 0, z: 0, yaw: -Math.PI / 2 },
  red: { x: 37, y: 0, z: 0, yaw: Math.PI / 2 },
} as const;

export const ZONES: readonly DistrictZone[] = [
  { id: "blue-hq", label: "Blue HQ", x: -37, z: 0, radius: 4.8, team: "blue" },
  { id: "library", label: "Library", x: -20, z: 18.4, radius: 3.4 },
  { id: "town-hall", label: "Town Hall", x: 0, z: 0, radius: 10.6 },
  { id: "diner", label: "Diner", x: 20, z: 18.4, radius: 3.4 },
  { id: "red-hq", label: "Red HQ", x: 37, z: 0, radius: 4.8, team: "red" },
];

function solid(
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
  tag: string,
): Solid {
  return { minX, maxX, minY, maxY, minZ, maxZ, tag };
}

/** A symmetric mirror around x = 0. */
function mirrorX(parts: [number, number, number, number, number, number, string][]): Solid[] {
  return parts.flatMap(([minX, maxX, minY, maxY, minZ, maxZ, tag]) => [
    solid(minX, maxX, minY, maxY, minZ, maxZ, tag),
    solid(-maxX, -minX, minY, maxY, minZ, maxZ, tag),
  ]);
}

function buildSolids(): Solid[] {
  const solids: Solid[] = [];

  // Center civic block and the low annex that carries the rooftop lane.
  solids.push(solid(-7.5, 7.5, 0, 8.2, -5, 5, "town-hall"));
  solids.push(solid(-16, 16, 0, DECK.y, -13, -7, "rooftop-annex"));

  // Library (west) and Diner (east) sit as the two mid blocks.
  solids.push(solid(-26, -14, 0, 6.2, 8, 15, "library"));
  solids.push(solid(14, 26, 0, 5.4, 8, 15, "diner"));

  // HQ buildings behind strong-point plazas.
  solids.push(solid(-48.2, -42.6, 0, 8.4, -8.5, 8.5, "blue-hq"));
  solids.push(solid(42.6, 48.2, 0, 8.4, -8.5, 8.5, "red-hq"));

  // North residential row.
  solids.push(
    solid(-38, -32, 0, 4.8, -28, -23, "house-blue-n1"),
    solid(-28, -22, 0, 4.2, -27.5, -23.2, "house-blue-n2"),
    solid(-10, -4, 0, 4.6, -28, -23.5, "house-blue-n3"),
    solid(4, 10, 0, 4.6, -28, -23.5, "house-blue-n4"),
    solid(22, 28, 0, 4.2, -27.5, -23.2, "house-red-n2"),
    solid(32, 38, 0, 4.8, -28, -23, "house-red-n1"),
  );

  // South residential row.
  solids.push(
    solid(-38, -32, 0, 4.6, 22.5, 27.5, "house-blue-s1"),
    solid(-27, -22.5, 0, 4.0, 23, 27.5, "house-blue-s2"),
    solid(22.5, 27, 0, 4.0, 23, 27.5, "house-red-s2"),
    solid(32, 38, 0, 4.6, 22.5, 27.5, "house-red-s1"),
  );

  // Low cover blocks, all mirror-symmetric around x = 0.
  solids.push(
    ...mirrorX([
      [33.0, 35.2, 0, 1.05, 5.8, 7.0, "hq-planter-s"],
      [33.0, 35.2, 0, 1.05, -7.0, -5.8, "hq-planter-n"],
      [9.7, 11.3, 0, 1.05, -1.3, 1.3, "town-cover"],
      [26.4, 28.0, 0, 1.05, -1.5, 1.5, "lane-cover"],
      [18.2, 21.8, 0, 0.95, 5.6, 6.6, "civic-planter"],
      [8.6, 10.6, 0, 1.1, -20.0, -18.3, "north-cover"],
      [28.5, 30.7, 0, 1.35, -20.5, -18.5, "north-crates"],
      [9.8, 12.0, 0, 1.05, 18.4, 19.6, "south-cover"],
      [29.0, 31.0, 0, 1.25, 17.4, 19.4, "south-crates"],
    ]),
  );

  // Rooftop cover and parapets. Parapets have a center gap on both long edges.
  solids.push(
    solid(-16, -5, DECK.y, DECK.y + 0.85, -13.2, -12.95, "roof-parapet-n"),
    solid(5, 16, DECK.y, DECK.y + 0.85, -13.2, -12.95, "roof-parapet-n"),
    solid(-16, -5, DECK.y, DECK.y + 0.85, -7.05, -6.8, "roof-parapet-s"),
    solid(5, 16, DECK.y, DECK.y + 0.85, -7.05, -6.8, "roof-parapet-s"),
    solid(-9.6, -7.6, DECK.y, DECK.y + 0.65, -10.9, -9.5, "roof-ac"),
    solid(7.6, 9.6, DECK.y, DECK.y + 0.65, -10.9, -9.5, "roof-ac"),
  );

  return solids;
}

/**
 * HQ canopy columns. They are real solids (movement and shots are blocked), and the
 * camera uses the same padded footprint so the near plane keeps a clear gap from the shaft.
 */
export const CANOPY_COLUMNS = [
  { x: -40.1, z: -3.5 },
  { x: -40.1, z: 3.5 },
  { x: 40.1, z: -3.5 },
  { x: 40.1, z: 3.5 },
] as const;
export const CANOPY_HEIGHT = 4.25;
// The visible column has a 0.2 m radius. The collision/camera footprint adds 0.12 m of padding.
const CANOPY_RADIUS = 0.32;

function canopyColumnSolids(): Solid[] {
  return CANOPY_COLUMNS.map((column) =>
    solid(
      column.x - CANOPY_RADIUS,
      column.x + CANOPY_RADIUS,
      0,
      CANOPY_HEIGHT,
      column.z - CANOPY_RADIUS,
      column.z + CANOPY_RADIUS,
      "hq-canopy-column",
    ),
  );
}

/**
 * Run 2.8 prop collision: every parked car, campaign bus, news van, bench, hydrant, trash bin,
 * mailbox, the debate table and the redacted crate are solid. Yard signs (thin lawn stakes) are
 * the only intentionally pass-through props; see README "Maple Heights prop collision".
 * Footprints come from the visual builders in src/game/render/buildArena.ts (buildProps).
 */
function maplePropSolids(): Solid[] {
  const out: Solid[] = [];
  // Axis-aligned footprint of a prop with half extents (hx, hz) around (x, z), from y0 to y1.
  const prop = (x: number, z: number, hx: number, hz: number, y1: number, tag: string, y0 = 0): void => {
    out.push(solid(x - hx, x + hx, y0, y1, z - hz, z + hz, tag));
  };
  // Vehicles: car body 4.2 x 1.78 m (wheels included +0.04), buses 7.2 x 2.26, van 4.8 x 2.0.
  // Yaw 0 / PI: long axis on X; yaw PI/2: long axis on Z.
  const car = (x: number, z: number, alongX: boolean, tag = "car", y1 = 1.52): void =>
    alongX ? prop(x, z, 2.12, 0.93, y1, tag) : prop(x, z, 0.93, 2.12, y1, tag);
  car(-46.6, 12.6, true);
  car(46.6, 12.6, true);
  car(-11.9, 13.5, false);
  car(10.9, 13.4, false);
  prop(-39.3, 12.4, 3.64, 1.15, 2.92, "bus");
  prop(39.3, 12.4, 3.64, 1.15, 2.92, "bus");
  prop(-9.4, 13.2, 1.02, 2.45, 2.62, "van");
  // Benches on the HQ plazas (1.62 m wide, 0.6 m deep, 0.86 m tall).
  prop(-33.0, 8.45, 0.84, 0.34, 0.88, "bench");
  prop(33.0, 8.45, 0.84, 0.34, 0.88, "bench");
  // Barrel planters by the library steps sit inside the library footprint (solid already).
  // Hydrants (0.36 m wide, 0.74 m tall).
  for (const [x, z] of [[12.9, 15.0], [-12.9, 15.0], [-28.2, -14.9], [28.2, 14.9]] as const) {
    prop(x, z, 0.2, 0.2, 0.74, "hydrant");
  }
  // Trash bins (0.6 m across, 0.96 m tall).
  prop(26.7, 8.7, 0.31, 0.31, 0.96, "bin");
  prop(-26.7, 8.7, 0.31, 0.31, 0.96, "bin");
  // Mailboxes (post and box, 0.5 x 0.5 m footprint, 1.36 m tall).
  for (const [x, z] of [[-34.6, 9.85], [34.6, 9.85], [-8.4, 16.4], [8.4, 16.4]] as const) {
    prop(x, z, 0.25, 0.25, 1.36, "mailbox");
  }
  // Debate table (1.84 x 0.74 m top, 0.82 m tall) and redacted crate (0.95 x 0.72 m, 0.81 m tall).
  prop(-5.1, 7.25, 0.95, 0.4, 0.82, "debate-table");
  prop(-18.3, 15.44, 0.55, 0.46, 0.82, "crate");
  return out;
}

export const SOLIDS: readonly Solid[] = [...buildSolids(), ...canopyColumnSolids(), ...maplePropSolids()];

/** Canopy columns are part of SOLIDS now; no extra camera-only blockers remain. */
export const CAMERA_OCCLUDERS: readonly Solid[] = [];

function insideDeck(x: number, z: number): boolean {
  return x >= DECK.minX && x <= DECK.maxX && z >= DECK.minZ && z <= DECK.maxZ;
}

export function rampHeightAt(x: number, z: number): number | null {
  for (const ramp of RAMPS) {
    if (x >= ramp.minX && x <= ramp.maxX && z >= ramp.minZ && z <= ramp.maxZ) {
      const t = Math.abs(x - ramp.lowX) / Math.abs(ramp.highX - ramp.lowX);
      return Math.min(ramp.yHigh, Math.max(0, t * ramp.yHigh));
    }
  }
  return null;
}

/** Height a player or dummy can stand on at this XZ, given their current feet height. */
export function supportHeightAt(x: number, z: number, feetY: number): number {
  let height = 0;
  const ramp = rampHeightAt(x, z);
  if (ramp !== null) height = Math.max(height, ramp);
  if (insideDeck(x, z) && feetY >= DECK.y - 0.55) height = Math.max(height, DECK.y);
  return height;
}

/** Step-up reach for standing on a solid top; equals STEP_UP in simulation.ts and nav.ts. */
const STAND_STEP_UP = 0.55;

/**
 * Ground height under a body: the map's own support (ground, ramps, raised decks and platforms),
 * plus on maps with `standOnSolidTops` (Maple Heights) the flat top of any solid the feet are
 * already close to, so a jump onto a cover block, planter, crate or roof parapet lands on it
 * instead of dropping inside it. Used by the player and by bots. Navigation keeps the map's
 * supportHeightAt; Capitol Hill and Redacted Island keep their own platforms only.
 */
export function supportWithSolidTops(
  surface: {
    supportHeightAt(x: number, z: number, feetY: number): number;
    standOnSolidTops: boolean;
    solids: readonly Solid[];
  },
  x: number,
  z: number,
  feetY: number,
): number {
  const height = surface.supportHeightAt(x, z, feetY);
  if (!surface.standOnSolidTops) return height;
  let top = height;
  for (const s of surface.solids) {
    if (s.maxY <= top + 0.001) continue;
    if (s.maxY > feetY + STAND_STEP_UP + 0.03) continue;
    // Stand while the body center is over the top; a small ledge overhang is allowed.
    if (x < s.minX - 0.12 || x > s.maxX + 0.12 || z < s.minZ - 0.12 || z > s.maxZ + 0.12) continue;
    top = s.maxY;
  }
  return top;
}

/** Footstep surface: paved roads, plazas and decks are hard; lawns are grass. */
export function surfaceAt(x: number, y: number, z: number): "grass" | "hard" {
  if (y > 0.25) return "hard";
  if (Math.abs(z) <= 4.6) return "hard";
  if (Math.abs(z) >= 15.2 && Math.abs(z) <= 21.2) return "hard";
  if (Math.abs(x) >= 31.0) return "hard";
  return "grass";
}

export function locationAt(x: number, y: number, z: number): string {
  if (insideDeck(x, z) && y > DECK.y - 0.6) return "Rooftop Lane";
  let nearest = ZONES[0];
  let nearestDist = Infinity;
  for (const zone of ZONES) {
    const dist = Math.hypot(x - zone.x, z - zone.z);
    if (dist < nearestDist) {
      nearest = zone;
      nearestDist = dist;
    }
  }
  if (nearestDist <= nearest.radius + 2.2) return nearest.label;
  if (z < -14.5) return "Residential Lane";
  if (z > 14.5) return "Maple Avenue";
  return "Maple Green";
}
