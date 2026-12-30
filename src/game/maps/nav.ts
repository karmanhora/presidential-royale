import { circleOverlapsBox } from "../math";
import type { Solid } from "../map";
import type { NavGraph, NavWaypoint, Slope } from "./types";

/* ------------------------------ shared path helpers ------------------------------ */

/** The nav node nearest to a point, with the bot brain's metric (ground distance + vertical penalty). */
export function nearestNavNode(nav: NavGraph, x: number, y: number, z: number): number {
  let best = 0;
  let bestD = Infinity;
  const nodes = nav.waypoints;
  for (let i = 0; i < nodes.length; i++) {
    const w = nodes[i];
    const d = Math.hypot(w.x - x, w.z - z) + Math.abs(w.y - y) * 1.5;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** Route cost of one leg: ground distance plus a vertical penalty (same weights as before). */
function edgeWeight(a: NavWaypoint, b: NavWaypoint): number {
  return Math.hypot(a.x - b.x, a.z - b.z) + Math.abs(a.y - b.y) * 2;
}

/** Breadth-first hop path from one waypoint to another, including both ends. */
export function findPath(nav: NavGraph, from: number, to: number): number[] {
  const n = nav.waypoints.length;
  if (from === to) return [from];
  const prev = new Int32Array(n).fill(-1);
  const queue: number[] = [from];
  prev[from] = from;
  for (let qi = 0; qi < queue.length; qi++) {
    const cur = queue[qi];
    if (cur === to) break;
    for (const nb of nav.adj[cur]) {
      if (prev[nb] !== -1) continue;
      prev[nb] = cur;
      queue.push(nb);
    }
  }
  if (prev[to] === -1) return [from];
  const path: number[] = [];
  let cur = to;
  while (cur !== from) {
    path.push(cur);
    cur = prev[cur];
  }
  path.push(from);
  path.reverse();
  return path;
}

/** Shortest-path cost from every waypoint to `from` (Dijkstra, binary heap). */
export function navDistances(nav: NavGraph, from: number): Float32Array {
  const n = nav.waypoints.length;
  const dist = new Float32Array(n).fill(Infinity);
  if (from < 0 || from >= n) return dist;
  const heapNode: number[] = [from];
  const heapCost: number[] = [0];
  dist[from] = 0;
  const push = (node: number, cost: number): void => {
    let i = heapNode.length;
    heapNode.push(node);
    heapCost.push(cost);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heapCost[parent] <= heapCost[i]) break;
      [heapNode[parent], heapNode[i]] = [heapNode[i], heapNode[parent]];
      [heapCost[parent], heapCost[i]] = [heapCost[i], heapCost[parent]];
      i = parent;
    }
  };
  const pop = (): [number, number] => {
    const node = heapNode[0];
    const cost = heapCost[0];
    const lastNode = heapNode.pop() as number;
    const lastCost = heapCost.pop() as number;
    if (heapNode.length > 0) {
      heapNode[0] = lastNode;
      heapCost[0] = lastCost;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < heapNode.length && heapCost[l] < heapCost[m]) m = l;
        if (r < heapNode.length && heapCost[r] < heapCost[m]) m = r;
        if (m === i) break;
        [heapNode[m], heapNode[i]] = [heapNode[i], heapNode[m]];
        [heapCost[m], heapCost[i]] = [heapCost[i], heapCost[m]];
        i = m;
      }
    }
    return [node, cost];
  };
  while (heapNode.length > 0) {
    const [cur, cost] = pop();
    if (cost > dist[cur] + 1e-4) continue;
    const a = nav.waypoints[cur];
    for (const nb of nav.adj[cur]) {
      const next = cost + edgeWeight(a, nav.waypoints[nb]);
      if (next < dist[nb] - 1e-4) {
        dist[nb] = next;
        push(nb, next);
      }
    }
  }
  return dist;
}

/* ------------------------------ collision-grid navigation ------------------------------ */

/** Capsule and step values shared with the simulation (kept local: maps never import the sim). */
const CAPSULE_RADIUS = 0.38;
const STEP_UP = 0.55;
const BODY_HEIGHT = 1.8;
/** Grid spacing: any passage at least 0.9 m wider than the clearance band gets a node. */
const GRID_SPACING = 0.9;
/** Extra clearance beyond the capsule for corner cutting while following a route. */
const NODE_MARGIN = 0.26;
const NODE_CLEARANCE = CAPSULE_RADIUS + NODE_MARGIN;
const SAMPLE_RADIUS = CAPSULE_RADIUS + 0.12;
/** Largest height change a walker takes in one sample step (ramp slope plus step-up). */
const STEP_LIMIT = 0.62;
/** Default ceiling for walkable surfaces: Capitol Hill's highest platform is its 3.0 m bus roof. */
const MAX_WALK_Y = 3.2;
const NODE_REACH = 0.3;
const START_RADIUS = 3.2;
const COVER_RADIUS = 18;
/**
 * A node must stand on ground that is level across the whole landing area (capsule centre plus
 * the reach radius). A node on a ramp lip or platform edge breaks the follower: the bot stops
 * 0.3 m short of it on the lower ground, the reach check accepts the height gap, and the bot then
 * walks beside the ramp instead of up it (Capitol Hill east stairs, seen at 11.2, 0, -1).
 */
const FOOTPRINT = NODE_REACH + 0.12;
const FOOTPRINT_SAMPLES: readonly (readonly [number, number])[] = [
  [FOOTPRINT, 0],
  [-FOOTPRINT, 0],
  [0, FOOTPRINT],
  [0, -FOOTPRINT],
];
const HASH_CELL = 3;

export interface GridNavInput {
  solids: readonly Solid[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  slopes: readonly Slope[];
  supportHeightAt(x: number, z: number, feetY: number): number;
  rampHeightAt(x: number, z: number): number | null;
  /** Patrol stops (district centres), in route order. */
  stops: readonly { x: number; y: number; z: number }[];
  /** Highest walkable surface in metres (default MAX_WALK_Y). Redacted Island's helipad is 3.6 m up. */
  maxWalkY?: number;
}

/**
 * Builds the waypoint graph for an arena from its collision boxes: a 0.9 m lattice of cells
 * that keep the capsule clear of every solid, joined by edges whose walked line stays clear
 * (sampled with the same rules the simulation uses: step-up, support snap and solid overlap).
 * Ramps are walked through their continuous height; drops and cliffs reject the edge.
 */
export function buildGridNav(input: GridNavInput): NavGraph {
  const { solids, bounds, supportHeightAt, rampHeightAt } = input;
  const maxWalkY = input.maxWalkY ?? MAX_WALK_Y;

  // Spatial hash of the solids so each clearance test only looks at nearby boxes.
  const hash = new Map<number, number[]>();
  const key = (ix: number, iz: number): number => ix * 4096 + iz;
  const hashRange = (s: Solid): [number, number, number, number] => [
    Math.floor(s.minX / HASH_CELL),
    Math.floor(s.maxX / HASH_CELL),
    Math.floor(s.minZ / HASH_CELL),
    Math.floor(s.maxZ / HASH_CELL),
  ];
  for (let i = 0; i < solids.length; i++) {
    const [x0, x1, z0, z1] = hashRange(solids[i]);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const k = key(ix, iz);
        const list = hash.get(k);
        if (list) list.push(i);
        else hash.set(k, [i]);
      }
    }
  }
  const nearScratch: number[] = [];
  const nearSolids = (x: number, z: number, r: number): number[] => {
    nearScratch.length = 0;
    const x0 = Math.floor((x - r) / HASH_CELL);
    const x1 = Math.floor((x + r) / HASH_CELL);
    const z0 = Math.floor((z - r) / HASH_CELL);
    const z1 = Math.floor((z + r) / HASH_CELL);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const list = hash.get(key(ix, iz));
        if (!list) continue;
        for (const idx of list) if (!nearScratch.includes(idx)) nearScratch.push(idx);
      }
    }
    return nearScratch;
  };
  const blocked = (x: number, z: number, y: number, r: number): boolean => {
    const list = nearSolids(x, z, r);
    for (const idx of list) {
      const s = solids[idx];
      if (s.maxY <= y + STEP_UP || s.minY >= y + BODY_HEIGHT - 0.04) continue;
      if (circleOverlapsBox(x, z, r, s.minX, s.maxX, s.minZ, s.maxZ)) return true;
    }
    const ramp = rampHeightAt(x, z);
    return ramp !== null && ramp > y + STEP_UP + 0.01;
  };

  // Lattice cells (multiples of the spacing) inside the play bounds.
  const kMinX = Math.ceil(bounds.minX / GRID_SPACING);
  const kMaxX = Math.floor(bounds.maxX / GRID_SPACING);
  const kMinZ = Math.ceil(bounds.minZ / GRID_SPACING);
  const kMaxZ = Math.floor(bounds.maxZ / GRID_SPACING);
  const cols = kMaxX - kMinX + 1;
  const rows = kMaxZ - kMinZ + 1;
  const cellNode = new Int32Array(cols * rows).fill(-1);
  const waypoints: NavWaypoint[] = [];
  for (let iz = 0; iz < rows; iz++) {
    for (let ix = 0; ix < cols; ix++) {
      const x = (kMinX + ix) * GRID_SPACING;
      const z = (kMinZ + iz) * GRID_SPACING;
      const y = supportHeightAt(x, z, 50);
      if (y > maxWalkY) continue;
      let level = true;
      for (const [ox, oz] of FOOTPRINT_SAMPLES) {
        if (Math.abs(supportHeightAt(x + ox, z + oz, y) - y) > STEP_UP) {
          level = false;
          break;
        }
      }
      if (!level) continue;
      if (blocked(x, z, y, NODE_CLEARANCE)) continue;
      cellNode[iz * cols + ix] = waypoints.length;
      waypoints.push({ x, y, z });
    }
  }

  const cellAt = (ix: number, iz: number): number => {
    if (ix < 0 || iz < 0 || ix >= cols || iz >= rows) return -1;
    return cellNode[iz * cols + ix];
  };

  // A* is not needed: each edge is validated once with the real walking rules.
  const edgeWalkable = (a: NavWaypoint, b: NavWaypoint): boolean => {
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(2, Math.ceil(len / 0.3));
    let cy = a.y;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      const sup = supportHeightAt(x, z, cy);
      if (Math.abs(sup - cy) > STEP_LIMIT) return false;
      cy = sup;
      if (blocked(x, z, cy, SAMPLE_RADIUS)) return false;
    }
    return Math.abs(cy - b.y) <= 0.3;
  };

  const adj: number[][] = waypoints.map(() => []);
  const dirs: readonly [number, number][] = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ];
  for (let iz = 0; iz < rows; iz++) {
    for (let ix = 0; ix < cols; ix++) {
      const a = cellNode[iz * cols + ix];
      if (a < 0) continue;
      for (const [dx, dz] of dirs) {
        const b = cellAt(ix + dx, iz + dz);
        if (b < 0) continue;
        if (!edgeWalkable(waypoints[a], waypoints[b])) continue;
        adj[a].push(b);
        adj[b].push(a);
      }
    }
  }

  // Patrol stops snap to the nearest node on the same level.
  const nearest = (px: number, py: number, pz: number): number => {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < waypoints.length; i++) {
      const w = waypoints[i];
      const d = Math.hypot(w.x - px, w.z - pz) + Math.abs(w.y - py) * 1.5;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  };
  const patrolRoute = input.stops.map((s) => nearest(s.x, s.y, s.z));

  return {
    waypoints,
    adj,
    patrolRoute,
    nodeReach: NODE_REACH,
    startRadius: START_RADIUS,
    coverRadius: COVER_RADIUS,
  };
}

/* ------------------------------ straight-walk check ------------------------------ */

/** What a straight walking test needs from an arena (GameMap fits). */
export interface WalkSurface {
  solids: readonly Solid[];
  supportHeightAt(x: number, z: number, feetY: number): number;
  rampHeightAt(x: number, z: number): number | null;
}

/** Radius of the straight-walk test: 2 cm inside the body so a body flush against a wall still counts as clear. */
const WALK_RADIUS = CAPSULE_RADIUS - 0.02;
/** Sample spacing of the straight-walk test (m). */
const WALK_SAMPLE = 0.25;

/**
 * True when a walking body (the bot capsule) can go in a straight line from one point to another.
 * Samples the segment and applies the same rules as bot movement: no solid overlapping the body
 * in its height band, no ledge or drop beyond the step height, no ramp face. `radius` defaults
 * to the body radius and can be raised for a wider corridor.
 */
export function straightWalkClear(
  surface: WalkSurface,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  radius: number = WALK_RADIUS,
): boolean {
  const dist = Math.hypot(x1 - x0, z1 - z0);
  const steps = Math.max(1, Math.ceil(dist / WALK_SAMPLE));
  let cy = y0;
  for (let k = 1; k <= steps; k++) {
    const t = k / steps;
    const x = x0 + (x1 - x0) * t;
    const z = z0 + (z1 - z0) * t;
    const support = surface.supportHeightAt(x, z, cy);
    if (Math.abs(support - cy) > STEP_UP + 0.03) return false;
    cy = support;
    for (const s of surface.solids) {
      if (s.maxY <= cy + STEP_UP || s.minY >= cy + BODY_HEIGHT - 0.04) continue;
      if (circleOverlapsBox(x, z, radius, s.minX, s.maxX, s.minZ, s.maxZ)) return false;
    }
    const ramp = surface.rampHeightAt(x, z);
    if (ramp !== null && ramp > cy + STEP_UP + 0.01) return false;
  }
  return Math.abs(cy - y1) <= STEP_UP + 0.03;
}
