import { nearestNavNode, straightWalkClear } from "./maps/nav";
import type { GameMap, MapPickupKind, MapPickupSpot } from "./maps/types";
import type { Solid } from "./map";
import { PICKUPS } from "./pickups";
import type { PickupState, SimulationState } from "./types";

/**
 * Run 2.10: random pickup spawns. The eight map pickups (health, shield, ammo and Campaign Cash)
 * do not sit on fixed spots: every match rolls a fresh layout from a pool of open ground
 * positions on the map, and every pickup that finishes its respawn timer moves to another free
 * spot. Meme power-up pads stay at the named districts (Library, Town Hall, Diner; Pool, Steps,
 * Garden; Pool, Vault, Dock).
 *
 * Run 2.11: every pool spot is also checked for bot reachability. A spot is kept only when a
 * bot can path to it through the nav graph and walk the last metres straight to the pickup
 * (see botCanCollectAt), so a rolled or relocated pickup is never somewhere bots cannot get to.
 */

/** The eight pickups of a match: two of each kind. */
export const PICKUP_SPAWN_KINDS: readonly MapPickupKind[] = [
  "health",
  "health",
  "shield",
  "shield",
  "ammo",
  "ammo",
  "cash",
  "cash",
];

/** Candidate grid step (m). */
const GRID_STEP = 1.5;
/** Prop + ring need about 1 m; a spot keeps at least this far from every solid footprint (m). */
const SOLID_CLEARANCE = 1.1;
/** The ground around a spot must also be open, so no spot sits in a narrow pocket or corner. */
const OPEN_RING = 2.2;
const OPEN_RING_CLEARANCE = 0.45;
/** Keep this far inside the map play bounds (m). */
const EDGE_MARGIN = 2.5;
/** Keep this far from both team spawns and their safe zones (flags and spawn pockets stay clear). */
const SPAWN_CLEARANCE = 8.5;
/** Keep this far from the meme pads and the power-weapon pad (m). */
const PAD_CLEARANCE = 3.2;
/** Two pickups never spawn closer than this at match start (relaxed in steps if a map needs it). */
const PAIR_DISTANCES = [8, 6.5, 5, 3, 0] as const;
/** A respawned pickup tries to appear at least this far from where it was collected (m). */
const RELOCATE_MIN_SHIFT = 5;
/** A respawned pickup never appears within this distance of the player or an active bot (m). */
const RELOCATE_ACTOR_CLEARANCE = 4;
/** Respawn spacing from the other pickups (tried in steps, like the pairs at match start). */
const RELOCATE_PAIR_DISTANCES = [6.5, 4, 3] as const;
/** Clear corridor (m) of the straight final walk from the nearest nav node to a spot: bot body + reach slack. */
const FINAL_LEG_RADIUS = 0.5;
/** Highest nav node a bot can walk from to a ground pickup (m); raised nodes are ledges, not walk-offs. */
const FINAL_NODE_MAX_Y = 0.5;

export interface PickupSpot {
  x: number;
  z: number;
  y: number;
}

const poolCache = new WeakMap<GameMap, PickupSpot[]>();

const distXZ = (ax: number, az: number, bx: number, bz: number): number => Math.hypot(ax - bx, az - bz);

/** 2D distance from (x, z) to a solid footprint; 0 when the point is inside it. */
function solidDistance(s: Solid, x: number, z: number): number {
  const dx = Math.max(s.minX - x, 0, x - s.maxX);
  const dz = Math.max(s.minZ - z, 0, z - s.maxZ);
  return Math.hypot(dx, dz);
}

/** Distance to the nearest solid that reaches into the prop height band (0.25–1.8 m). */
function clearanceAt(map: GameMap, x: number, z: number): number {
  let best = Infinity;
  for (const s of map.solids) {
    if (s.maxY <= 0.25 || s.minY >= 1.8) continue;
    const d = solidDistance(s, x, z);
    if (d < best) best = d;
  }
  return best;
}

/** Ground level only: flat ground under the spot, no ramp, deck, roof or solid top. */
function onGround(map: GameMap, x: number, z: number): boolean {
  if (map.rampHeightAt(x, z) !== null) return false;
  const h = map.supportHeightAt(x, z, 50);
  return Math.abs(h) <= 0.05;
}

const mainNavCache = new WeakMap<GameMap, Uint8Array>();

/**
 * Nav nodes of the component bots play on: the connected component that holds most of the team
 * spawns and patrol stops (all of them on every shipped map). Cached per map.
 */
function mainNavNodes(map: GameMap): Uint8Array {
  const cached = mainNavCache.get(map);
  if (cached) return cached;
  const nav = map.nav;
  const n = nav.waypoints.length;
  const comp = new Int32Array(n).fill(-1);
  let count = 0;
  for (let i = 0; i < n; i++) {
    if (comp[i] !== -1) continue;
    const stack = [i];
    comp[i] = count;
    while (stack.length > 0) {
      const u = stack.pop() as number;
      for (const v of nav.adj[u]) {
        if (comp[v] === -1) {
          comp[v] = count;
          stack.push(v);
        }
      }
    }
    count += 1;
  }
  const sizes = new Array<number>(count).fill(0);
  for (let i = 0; i < n; i++) sizes[comp[i]] += 1;
  const votes = new Array<number>(count).fill(0);
  const seeds = [
    nearestNavNode(nav, map.spawns.red.x, map.spawns.red.y, map.spawns.red.z),
    nearestNavNode(nav, map.spawns.blue.x, map.spawns.blue.y, map.spawns.blue.z),
    ...nav.patrolRoute,
  ];
  for (const s of seeds) votes[comp[s]] += 1;
  let main = 0;
  for (let c = 1; c < count; c++) {
    if (votes[c] > votes[main] || (votes[c] === votes[main] && sizes[c] > sizes[main])) main = c;
  }
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) mask[i] = comp[i] === main ? 1 : 0;
  mainNavCache.set(map, mask);
  return mask;
}

/**
 * Run 2.11: can a bot reach and collect a pickup at this spot? A bot paths to the nav node
 * nearest the pickup (steerGoal picks nearestNavNode) and walks the last metres straight to it.
 * The spot needs that node in the main walkable component, on the ground, with a straight final
 * walk from the node to the spot clear for the bot body (no wall, parked car, fence, hedge solid,
 * ledge or ramp face in between). Spots that fail are dropped from the pool.
 */
function botCanCollectAt(map: GameMap, x: number, z: number): boolean {
  const nav = map.nav;
  const ni = nearestNavNode(nav, x, 0, z);
  if (mainNavNodes(map)[ni] !== 1) return false;
  const w = nav.waypoints[ni];
  if (Math.abs(w.y) > FINAL_NODE_MAX_Y) return false;
  return straightWalkClear(map, w.x, w.y, w.z, x, 0, z, FINAL_LEG_RADIUS);
}

/** Inside the play bounds, clear of both team spawns / safe zones, the meme pads and the power pad. */
function clearOfFixedSpots(map: GameMap, x: number, z: number, edgeMargin: number): boolean {
  const b = map.bounds;
  if (x < b.minX + edgeMargin || x > b.maxX - edgeMargin) return false;
  if (z < b.minZ + edgeMargin || z > b.maxZ - edgeMargin) return false;
  for (const team of ["red", "blue"] as const) {
    const s = map.spawns[team];
    const zone = map.spawnSafeZones[team];
    const keep = Math.max(SPAWN_CLEARANCE, zone.radius + 3.5);
    if (distXZ(x, z, s.x, s.z) < keep) return false;
    if (distXZ(x, z, zone.x, zone.z) < keep) return false;
  }
  for (const pad of map.pads) {
    if (distXZ(x, z, pad.x, pad.z) < PAD_CLEARANCE) return false;
  }
  if (distXZ(x, z, map.powerPad.x, map.powerPad.z) < PAD_CLEARANCE) return false;
  // Visual-only set dressing (Maple lamp posts, trees, bushes, yard signs, Town Hall hedges).
  for (const d of map.pickupDecor ?? []) {
    if (distXZ(x, z, d.x, d.z) < d.r) return false;
  }
  return true;
}

function isOpenSpot(map: GameMap, x: number, z: number, solidClear: number, ring: number, ringClear: number, edgeMargin: number): boolean {
  if (!clearOfFixedSpots(map, x, z, edgeMargin)) return false;
  if (clearanceAt(map, x, z) < solidClear) return false;
  if (!onGround(map, x, z)) return false;
  // Run 2.11: bots must be able to path to the spot and walk up to the pickup.
  if (!botCanCollectAt(map, x, z)) return false;
  // Open ground: the ring around the spot must be clear too, so bots and players can walk in.
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const px = x + Math.cos(a) * ring;
    const pz = z + Math.sin(a) * ring;
    if (clearanceAt(map, px, pz) < ringClear) return false;
    if (!onGround(map, px, pz)) return false;
  }
  return true;
}

/**
 * All open ground positions on one map (cached per map). The scan is deterministic and uses only
 * map geometry plus the map's visual-only decor list, so every match rolls from the same pool.
 * The Run 2.8 audited spots stay in the pool as known-good fallbacks.
 */
export function getPickupPool(map: GameMap): readonly PickupSpot[] {
  const cached = poolCache.get(map);
  if (cached) return cached;
  const spots: PickupSpot[] = [];
  const add = (x: number, z: number) => {
    if (spots.some((s) => distXZ(s.x, s.z, x, z) < GRID_STEP * 0.9)) return;
    spots.push({ x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, y: 0 });
  };
  for (const s of map.pickups) {
    if (isOpenSpot(map, s.x, s.z, 0.85, OPEN_RING * 0.8, 0.4, 1.8)) add(s.x, s.z);
  }
  const scan = (solidClear: number, ring: number, ringClear: number, edgeMargin: number) => {
    const b = map.bounds;
    for (let x = b.minX + edgeMargin; x <= b.maxX - edgeMargin + 1e-6; x += GRID_STEP) {
      for (let z = b.minZ + edgeMargin; z <= b.maxZ - edgeMargin + 1e-6; z += GRID_STEP) {
        if (isOpenSpot(map, x, z, solidClear, ring, ringClear, edgeMargin)) add(x, z);
      }
    }
  };
  scan(SOLID_CLEARANCE, OPEN_RING, OPEN_RING_CLEARANCE, EDGE_MARGIN);
  // Small maps could leave a thin pool; relax the margins once to add more open ground.
  if (spots.length < 24) scan(0.85, OPEN_RING * 0.8, 0.35, 1.8);
  poolCache.set(map, spots);
  return spots;
}

/** Fisher-Yates shuffle on a copy. */
function shuffled<T>(list: readonly T[], rng: () => number): T[] {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/** Add up to `count` spots from `bag` that keep `minDist` from each spot already chosen. */
function pickSpaced(bag: readonly PickupSpot[], count: number, chosen: PickupSpot[], minDist: number): boolean {
  let need = count;
  for (const c of bag) {
    if (need === 0) break;
    if (chosen.every((o) => distXZ(o.x, o.z, c.x, c.z) >= minDist)) {
      chosen.push(c);
      need -= 1;
    }
  }
  return need === 0;
}

/**
 * Roll the eight pickup spots for a new match: four on each half of the map (balanced for both
 * teams), spaced apart, with the eight kinds (two health, two shield, two ammo, two cash) in a
 * random order. Falls back to the map's fixed Run 2.8 layout only if the pool cannot seat eight.
 */
export function rollPickupSpawns(map: GameMap, rng: () => number = Math.random): MapPickupSpot[] {
  const pool = getPickupPool(map);
  const midX = (map.bounds.minX + map.bounds.maxX) / 2;
  const west = pool.filter((s) => s.x < midX);
  const east = pool.filter((s) => s.x >= midX);
  const half = PICKUP_SPAWN_KINDS.length / 2;
  let picked: PickupSpot[] | null = null;

  for (const minDist of PAIR_DISTANCES) {
    for (let attempt = 0; attempt < 24 && !picked; attempt++) {
      const chosen: PickupSpot[] = [];
      const okWest = pickSpaced(shuffled(west, rng), half, chosen, minDist);
      const okEast = okWest && pickSpaced(shuffled(east, rng), half, chosen, minDist);
      if (okEast) picked = chosen;
    }
    if (!picked) {
      for (let attempt = 0; attempt < 24 && !picked; attempt++) {
        const chosen: PickupSpot[] = [];
        if (pickSpaced(shuffled(pool, rng), PICKUP_SPAWN_KINDS.length, chosen, minDist)) picked = chosen;
      }
    }
    if (picked) break;
  }
  if (!picked) return map.pickups.map((s) => ({ ...s }));

  const kinds = shuffled(PICKUP_SPAWN_KINDS, rng);
  return picked.map((s, i) => ({ kind: kinds[i], x: s.x, y: 0, z: s.z }));
}

/**
 * Move a pickup that just finished its respawn timer to a new free spot. It keeps the old spot
 * when no candidate is free, so a respawn is never delayed. Returns true when it moved.
 */
export function relocatePickup(sim: SimulationState, pk: PickupState, rng: () => number = Math.random): boolean {
  const pool = getPickupPool(sim.map);
  const actors = [sim.player, ...sim.bots.filter((b) => b.active)];
  const others = sim.pickups.filter((o) => o !== pk);
  const tryPick = (minShift: number, minPair: number, actorClear: number): PickupSpot | null => {
    const valid: PickupSpot[] = [];
    for (const c of pool) {
      if (distXZ(c.x, c.z, pk.x, pk.z) < minShift) continue;
      if (others.some((o) => distXZ(c.x, c.z, o.x, o.z) < minPair)) continue;
      if (actors.some((a) => distXZ(c.x, c.z, a.x, a.z) < actorClear)) continue;
      valid.push(c);
    }
    if (valid.length === 0) return null;
    return valid[Math.floor(rng() * valid.length) % valid.length];
  };
  const spot =
    tryPick(RELOCATE_MIN_SHIFT, RELOCATE_PAIR_DISTANCES[0], RELOCATE_ACTOR_CLEARANCE) ??
    tryPick(RELOCATE_MIN_SHIFT, RELOCATE_PAIR_DISTANCES[1], RELOCATE_ACTOR_CLEARANCE) ??
    tryPick(RELOCATE_MIN_SHIFT, RELOCATE_PAIR_DISTANCES[2], RELOCATE_ACTOR_CLEARANCE) ??
    tryPick(2, 2.5, RELOCATE_ACTOR_CLEARANCE) ??
    tryPick(0, 0, PICKUPS.radius + 1);
  if (!spot) return false;
  pk.x = spot.x;
  pk.y = spot.y;
  pk.z = spot.z;
  return true;
}
