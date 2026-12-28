import type { Team } from "../data/roster";
import type { SfxName } from "./audio/synth";
import { PLAY_BOUNDS, SOLIDS, SPAWNS, rampHeightAt, supportHeightAt } from "./map";
import { circleOverlapsBox, clamp, lerp, rayAABB, rayCylinder } from "./math";
import type { BotState, SimulationState } from "./types";
import { RIFLE } from "./weapons";

/**
 * Run 2.0 enemy bot. Every difficulty and movement value lives in BOT_CONFIG below so the
 * 1v1 match can be tuned from one place. The bot runs inside the fixed-step simulation.
 */
export const BOT_CONFIG = {
  /** Max approval (HP). */
  maxHp: 100,
  /** Walk speed while patrolling between districts (m/s). */
  patrolSpeed: 3.4,
  /** Run speed while chasing (m/s). */
  chaseSpeed: 5.0,
  /** Run speed while falling back to cover (m/s). */
  retreatSpeed: 5.4,
  /** Strafe speed while attacking (m/s). */
  strafeSpeed: 3.6,
  /** Acceleration toward the wish velocity (m/s^2). */
  accel: 40,
  /** Turn rate toward the player in a fight or a retreat (rad/s). */
  turnRate: 7.5,
  /** Turn rate while patrolling (rad/s). */
  patrolTurnRate: 6,
  /** Distance at which the bot can notice the player (m). */
  viewRange: 34,
  /** cos(half-angle) of the view cone: 0.34 is a ~140 degree cone in front of the bot. */
  viewConeCos: 0.34,
  /** Seconds without line of sight before the bot gives up the chase. */
  loseSightTime: 1.6,
  /** Seconds after being shot for which the bot turns toward and hunts the player. */
  alertTime: 3,
  /** Delay between first seeing the player and the first shot (s). */
  reactionTime: 0.4,
  /** Shots per burst (inclusive range). */
  burstMin: 3,
  burstMax: 4,
  /** Pause between bursts (s). */
  burstPauseMin: 0.55,
  burstPauseMax: 0.95,
  /** Aim error in radians: base + per metre of distance + per m/s of player speed. */
  aimErrorBase: 0.045,
  aimErrorPerMeter: 0.0022,
  aimErrorPerMoveSpeed: 0.011,
  /** Distance at which the bot stops chasing and starts fighting (m). */
  attackEnterRange: 19,
  /** While attacking: back off below attackMinRange, advance above attackMaxRange (m). */
  attackMinRange: 5.5,
  attackMaxRange: 17,
  /** Strafe direction switch interval (s). */
  strafeMinTime: 0.7,
  strafeMaxTime: 1.4,
  /** Below this approval the bot retreats to cover. */
  retreatHp: 30,
  /** Seconds spent in cover before returning to the fight. */
  coverHoldTime: 2.2,
  /** Seconds after leaving cover before the bot may retreat again. */
  retreatCooldown: 7,
  /** Red Tape slow factor applied to the bot's move speed. */
  slowSpeedMult: 0.55,
  /** Radius of the player hit cylinder the bot shoots at (m). */
  playerHitRadius: 0.4,
  /** Max range at which the bot pulls the trigger (m). */
  fireRange: 30,
  /** Fire only when facing within this angle of the target (rad). */
  fireFacingAngle: 0.3,
  /** Reserve ammo on spawn. Magazine, fire rate, reload and damage are RIFLE's own values. */
  reserveAmmo: RIFLE.reserveStart,
} as const;

export interface BotContext {
  rand(): number;
  cue(name: SfxName, x?: number, z?: number, value?: number): void;
  /** The bot hit the player with a rifle round. */
  damagePlayer(damage: number, fromX: number, fromZ: number): void;
}

// Same body and collision values as the player (simulation.ts PLAYER_RADIUS / STEP_UP / heights).
const BOT_RADIUS = 0.38;
const BOT_STEP_UP = 0.55;
const BOT_HEIGHT = 1.8;
const BOT_EYE = 1.55;
const BOT_GRAVITY = -19.5;

/* ------------------------------ waypoint graph ------------------------------ */

interface Waypoint {
  id: string;
  x: number;
  y: number;
  z: number;
}

/**
 * Ground-level waypoint graph plus the rooftop ramps and deck. Nodes sit at least one body
 * radius clear of every solid, so the bot never grinds on walls, props or the ramp sides.
 */
const WAYPOINTS: readonly Waypoint[] = [
  { id: "blue-hq", x: -37, y: 0, z: 0 },
  { id: "west-hq-gap", x: -31, y: 0, z: 0 },
  { id: "west-bypass", x: -30.6, y: 0, z: 3.6 },
  { id: "west-bypass-in", x: -24.5, y: 0, z: 3.6 },
  { id: "green-west", x: -20, y: 0, z: 0 },
  { id: "green-west-inner", x: -13.5, y: 0, z: 0 },
  { id: "green-south-west", x: -12.5, y: 0, z: 6.8 },
  { id: "green-south", x: 0, y: 0, z: 8.2 },
  { id: "green-south-east", x: 12.5, y: 0, z: 6.8 },
  { id: "green-east-inner", x: 12.5, y: 0, z: 0 },
  { id: "green-east", x: 20, y: 0, z: 0 },
  { id: "east-bypass-in", x: 24.5, y: 0, z: 3.6 },
  { id: "east-bypass", x: 30.6, y: 0, z: 3.6 },
  { id: "east-hq-gap", x: 31, y: 0, z: 0 },
  { id: "red-hq", x: 37, y: 0, z: 0 },
  { id: "south-west-far", x: -30, y: 0, z: 16.5 },
  { id: "south-west", x: -22, y: 0, z: 16.5 },
  { id: "south-mid-west", x: -12.5, y: 0, z: 16.5 },
  { id: "south-centre", x: 0, y: 0, z: 16.5 },
  { id: "south-mid-east", x: 12.5, y: 0, z: 16.5 },
  { id: "south-east", x: 22, y: 0, z: 16.5 },
  { id: "south-east-far", x: 30, y: 0, z: 16.5 },
  { id: "north-west-far", x: -30, y: 0, z: -16.5 },
  { id: "north-west", x: -20, y: 0, z: -16.5 },
  { id: "north-centre", x: 0, y: 0, z: -16.5 },
  { id: "north-east", x: 20, y: 0, z: -16.5 },
  { id: "north-east-far", x: 30, y: 0, z: -16.5 },
  // Rooftop Lane: west ramp, deck, east ramp.
  { id: "roof-foot-w", x: -26, y: 0, z: -10 },
  { id: "roof-ramp-w", x: -20, y: 2.25, z: -10 },
  { id: "roof-top-w", x: -16.6, y: 4.1625, z: -10 },
  { id: "roof-west", x: -12, y: 4.5, z: -8.5 },
  { id: "roof-centre", x: 0, y: 4.5, z: -8.5 },
  { id: "roof-east", x: 12, y: 4.5, z: -8.5 },
  { id: "roof-top-e", x: 16.6, y: 4.1625, z: -10 },
  { id: "roof-ramp-e", x: 20, y: 2.25, z: -10 },
  { id: "roof-foot-e", x: 26, y: 0, z: -10 },
];

const EDGES: readonly [string, string][] = [
  ["blue-hq", "west-hq-gap"],
  ["west-hq-gap", "west-bypass"],
  ["west-bypass", "west-bypass-in"],
  ["west-bypass-in", "green-west"],
  ["west-hq-gap", "south-west-far"],
  ["west-hq-gap", "north-west-far"],
  ["green-west", "green-west-inner"],
  ["green-west", "roof-foot-w"],
  ["roof-foot-w", "north-west-far"],
  ["roof-foot-w", "roof-ramp-w"],
  ["roof-ramp-w", "roof-top-w"],
  ["roof-top-w", "roof-west"],
  ["roof-west", "roof-centre"],
  ["roof-centre", "roof-east"],
  ["roof-east", "roof-top-e"],
  ["roof-top-e", "roof-ramp-e"],
  ["roof-ramp-e", "roof-foot-e"],
  ["roof-foot-e", "east-hq-gap"],
  ["roof-foot-e", "north-east-far"],
  ["green-west-inner", "green-south-west"],
  ["green-south-west", "green-south"],
  ["green-south", "green-south-east"],
  ["green-south-east", "green-east-inner"],
  ["green-south-west", "south-mid-west"],
  ["green-south-east", "south-mid-east"],
  ["green-east-inner", "green-east"],
  ["green-east", "east-bypass-in"],
  ["east-bypass-in", "east-bypass"],
  ["east-bypass", "east-hq-gap"],
  ["east-hq-gap", "red-hq"],
  ["east-hq-gap", "south-east-far"],
  ["east-hq-gap", "north-east-far"],
  ["south-west-far", "south-west"],
  ["south-west", "south-mid-west"],
  ["south-mid-west", "south-centre"],
  ["south-centre", "south-mid-east"],
  ["south-mid-east", "south-east"],
  ["south-east", "south-east-far"],
  ["north-west-far", "north-west"],
  ["north-west", "north-centre"],
  ["north-centre", "north-east"],
  ["north-east", "north-east-far"],
];

/** District stops the bot walks between while it patrols. */
const PATROL_ROUTE: readonly string[] = [
  "green-south",
  "south-west",
  "green-west",
  "north-west",
  "north-centre",
  "north-east",
  "green-east",
  "south-east",
  "south-centre",
];

const WP_INDEX: Record<string, number> = {};
for (let i = 0; i < WAYPOINTS.length; i++) WP_INDEX[WAYPOINTS[i].id] = i;

const ADJ: number[][] = WAYPOINTS.map(() => []);
for (const [a, b] of EDGES) {
  const ia = WP_INDEX[a];
  const ib = WP_INDEX[b];
  ADJ[ia].push(ib);
  ADJ[ib].push(ia);
}

function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function findPath(from: number, to: number): number[] {
  if (from === to) return [from];
  const prev = new Int16Array(WAYPOINTS.length).fill(-1);
  const queue: number[] = [from];
  prev[from] = from;
  for (let qi = 0; qi < queue.length; qi++) {
    const cur = queue[qi];
    if (cur === to) break;
    for (const nb of ADJ[cur]) {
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

function nearestNode(x: number, y: number, z: number): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < WAYPOINTS.length; i++) {
    const w = WAYPOINTS[i];
    const d = Math.hypot(w.x - x, w.z - z) + Math.abs(w.y - y) * 1.5;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** Clear line of sight between two points against the map solids and the ground. */
function hasLineOfSight(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dz = z1 - z0;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.05) return true;
  const ux = dx / dist;
  const uy = dy / dist;
  const uz = dz / dist;
  let bestT = dist;
  for (const s of SOLIDS) {
    const t = rayAABB(x0, y0, z0, ux, uy, uz, s, bestT);
    if (t < bestT) bestT = t;
  }
  if (bestT < dist - 0.05) return false;
  if (uy < -1e-6) {
    const groundT = -y0 / uy;
    if (groundT > 0 && groundT < dist - 0.05) return false;
  }
  return true;
}

/* ------------------------------ bot lifecycle ------------------------------ */

export function createBot(team: Team): BotState {
  const spawn = SPAWNS[team];
  return {
    id: 0,
    anchorX: spawn.x,
    anchorY: spawn.y,
    anchorZ: spawn.z,
    team,
    facing: spawn.yaw + Math.PI,
    active: true,
    hp: BOT_CONFIG.maxHp,
    maxHp: BOT_CONFIG.maxHp,
    flashTimer: 0,
    respawnTimer: 0,
    spawnTimer: 0.3,
    recoilX: 0,
    recoilZ: 0,
    recoilVX: 0,
    recoilVZ: 0,
    sleepTimer: 0,
    slowTimer: 0,
    markTimer: 0,
    bumpTimer: 0,
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    prevX: spawn.x,
    prevY: spawn.y,
    prevZ: spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: spawn.yaw,
    pitch: 0,
    grounded: true,
    mode: "patrol",
    seesPlayer: false,
    hasTarget: false,
    lostSightTimer: 0,
    alertTimer: 0,
    reactionTimer: 0,
    fireCooldown: 0,
    burstLeft: 0,
    burstPauseTimer: 0,
    reloading: false,
    reloadTimer: 0,
    ammo: RIFLE.magSize,
    reserve: BOT_CONFIG.reserveAmmo,
    muzzleKick: 0,
    aiming: false,
    strafeDir: 1,
    strafeTimer: 0,
    stuckTimer: 0,
    path: [],
    pathIndex: 0,
    pathGoal: -1,
    patrolIndex: 0,
    retreatNode: -1,
    retreatCooldown: 0,
    coverHoldTimer: 0,
    lastSeenX: spawn.x,
    lastSeenZ: spawn.z,
    speed: 0,
  };
}

/** Put the bot back on its HQ pad with full approval and ammo after a knockout or a restart. */
export function resetBot(sim: SimulationState): void {
  const bot = sim.bot;
  const spawn = SPAWNS[bot.team];
  bot.x = spawn.x;
  bot.y = spawn.y;
  bot.z = spawn.z;
  bot.prevX = spawn.x;
  bot.prevY = spawn.y;
  bot.prevZ = spawn.z;
  bot.vx = 0;
  bot.vy = 0;
  bot.vz = 0;
  bot.yaw = spawn.yaw;
  bot.pitch = 0;
  bot.grounded = true;
  bot.anchorX = spawn.x;
  bot.anchorY = spawn.y;
  bot.anchorZ = spawn.z;
  bot.facing = spawn.yaw + Math.PI;
  bot.active = true;
  bot.hp = bot.maxHp;
  bot.flashTimer = 0;
  bot.respawnTimer = 0;
  bot.recoilX = 0;
  bot.recoilZ = 0;
  bot.recoilVX = 0;
  bot.recoilVZ = 0;
  bot.sleepTimer = 0;
  bot.slowTimer = 0;
  bot.markTimer = 0;
  bot.bumpTimer = 0;
  bot.mode = "patrol";
  bot.seesPlayer = false;
  bot.hasTarget = false;
  bot.lostSightTimer = 0;
  bot.alertTimer = 0;
  bot.reactionTimer = 0;
  bot.fireCooldown = 0;
  bot.burstLeft = 0;
  bot.burstPauseTimer = 0;
  bot.reloading = false;
  bot.reloadTimer = 0;
  bot.ammo = RIFLE.magSize;
  bot.reserve = BOT_CONFIG.reserveAmmo;
  bot.muzzleKick = 0;
  bot.aiming = false;
  bot.strafeDir = 1;
  bot.strafeTimer = 0;
  bot.stuckTimer = 0;
  bot.path = [];
  bot.pathIndex = 0;
  bot.pathGoal = -1;
  bot.patrolIndex = 0;
  bot.retreatNode = -1;
  bot.retreatCooldown = 0;
  bot.coverHoldTimer = 0;
  bot.lastSeenX = spawn.x;
  bot.lastSeenZ = spawn.z;
  bot.speed = 0;
}

/** The player just damaged the bot: it turns toward the player and hunts for a while. */
export function onBotDamaged(sim: SimulationState): void {
  const bot = sim.bot;
  if (!bot.active) return;
  bot.alertTimer = BOT_CONFIG.alertTime;
  bot.hasTarget = true;
  bot.lastSeenX = sim.player.x;
  bot.lastSeenZ = sim.player.z;
  if (bot.mode === "patrol") bot.mode = "chase";
}

/* ------------------------------ movement ------------------------------ */

function syncAnchor(bot: BotState): void {
  bot.anchorX = bot.x;
  bot.anchorY = bot.y;
  bot.anchorZ = bot.z;
  bot.facing = bot.yaw + Math.PI;
}

function moveBot(sim: SimulationState, bot: BotState, wishVX: number, wishVZ: number, dt: number): void {
  const dvx = wishVX - bot.vx;
  const dvz = wishVZ - bot.vz;
  const dvLen = Math.hypot(dvx, dvz);
  const maxDelta = BOT_CONFIG.accel * dt;
  if (dvLen <= maxDelta) {
    bot.vx = wishVX;
    bot.vz = wishVZ;
  } else {
    bot.vx += (dvx / dvLen) * maxDelta;
    bot.vz += (dvz / dvLen) * maxDelta;
  }

  // Horizontal collision against solids and ramps, one axis at a time. Same rules as the player.
  const moveX = bot.vx * dt;
  const moveZ = bot.vz * dt;
  if (Math.abs(moveX) > 1e-6) {
    let nx = bot.x + moveX;
    for (const s of SOLIDS) {
      if (s.maxY <= bot.y + BOT_STEP_UP || s.minY >= bot.y + BOT_HEIGHT - 0.04) continue;
      if (circleOverlapsBox(nx, bot.z, BOT_RADIUS, s.minX, s.maxX, s.minZ, s.maxZ)) {
        nx = moveX > 0 ? s.minX - BOT_RADIUS : s.maxX + BOT_RADIUS;
        bot.vx = 0;
      }
    }
    const ramp = rampHeightAt(nx, bot.z);
    if (ramp !== null && ramp > bot.y + BOT_STEP_UP) {
      nx = bot.x;
      bot.vx = 0;
    }
    bot.x = clamp(nx, PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX);
  }
  if (Math.abs(moveZ) > 1e-6) {
    let nz = bot.z + moveZ;
    for (const s of SOLIDS) {
      if (s.maxY <= bot.y + BOT_STEP_UP || s.minY >= bot.y + BOT_HEIGHT - 0.04) continue;
      if (circleOverlapsBox(bot.x, nz, BOT_RADIUS, s.minX, s.maxX, s.minZ, s.maxZ)) {
        nz = moveZ > 0 ? s.minZ - BOT_RADIUS : s.maxZ + BOT_RADIUS;
        bot.vz = 0;
      }
    }
    const ramp = rampHeightAt(bot.x, nz);
    if (ramp !== null && ramp > bot.y + BOT_STEP_UP) {
      nz = bot.z;
      bot.vz = 0;
    }
    bot.z = clamp(nz, PLAY_BOUNDS.minZ, PLAY_BOUNDS.maxZ);
  }

  // Keep a body's gap from the player capsule (the player's own push in the sim does the rest).
  const p = sim.player;
  if (!p.dead) {
    const dx = bot.x - p.x;
    const dz = bot.z - p.z;
    const d = Math.hypot(dx, dz);
    const minDist = BOT_RADIUS + BOT_RADIUS + 0.04;
    if (d < minDist && Math.abs(bot.y - p.y) < 1.6) {
      const push = d > 1e-4 ? (minDist - d) * 0.6 : minDist * 0.6;
      const ux = d > 1e-4 ? dx / d : 1;
      const uz = d > 1e-4 ? dz / d : 0;
      bot.x += ux * push;
      bot.z += uz * push;
    }
  }

  // Vertical motion and ground snapping (ramps, deck, falls).
  if (bot.grounded) {
    const support = supportHeightAt(bot.x, bot.z, bot.y);
    const delta = support - bot.y;
    if (Math.abs(delta) <= BOT_STEP_UP + 0.03) {
      bot.y = support;
      bot.vy = 0;
    } else {
      bot.grounded = false;
    }
  }
  if (!bot.grounded) {
    bot.vy += BOT_GRAVITY * dt;
    if (bot.vy < -32) bot.vy = -32;
    const oldY = bot.y;
    bot.y += bot.vy * dt;
    if (bot.vy <= 0) {
      const landSupport = supportHeightAt(bot.x, bot.z, oldY);
      if (bot.y <= landSupport) {
        bot.y = landSupport;
        bot.vy = 0;
        bot.grounded = true;
      }
    }
  }
}

function turnToward(bot: BotState, targetYaw: number, rate: number, dt: number): void {
  const diff = wrapAngle(targetYaw - bot.yaw);
  const step = rate * dt;
  bot.yaw = wrapAngle(bot.yaw + clamp(diff, -step, step));
}

/* ------------------------------ navigation ------------------------------ */

/**
 * Next point to walk toward for a goal. Uses the waypoint graph; aims straight at the goal
 * when allowDirect is set (short, visibly clear chases).
 *
 * An active route is kept until it is finished, the goal node changes, or the caller clears
 * it (stuck reset). Re-rooting the path on a timer used to flip the start node every 0.7 s
 * around the HQ gap nodes and left the bot walking back and forth in front of them.
 */
function steerGoal(
  bot: BotState,
  gx: number,
  gz: number,
  gy: number,
  allowDirect: boolean,
): [number, number] {
  const straightDist = Math.hypot(gx - bot.x, gz - bot.z);
  if (allowDirect && straightDist < 11 && Math.abs(gy - bot.y) < 1.6) {
    bot.path = [];
    bot.pathGoal = -1;
    return [gx, gz];
  }
  const to = nearestNode(gx, gy, gz);
  if (bot.path.length === 0 || bot.pathGoal !== to) {
    const from = bestStartNode(bot.x, bot.y, bot.z, to);
    bot.path = findPath(from, to);
    bot.pathIndex = 0;
    bot.pathGoal = to;
  }
  while (bot.pathIndex < bot.path.length) {
    const node = WAYPOINTS[bot.path[bot.pathIndex]];
    const d = Math.hypot(node.x - bot.x, node.z - bot.z);
    const last = bot.pathIndex === bot.path.length - 1;
    const reached = d < (last ? 0.4 : 0.95) && Math.abs(node.y - bot.y) < 1.3;
    if (reached) bot.pathIndex++;
    else break;
  }
  if (bot.pathIndex >= bot.path.length) return [gx, gz];
  const node = WAYPOINTS[bot.path[bot.pathIndex]];
  return [node.x, node.z];
}

/**
 * First node to walk to on a new route: the nearest node the bot can see (within 7 m), scored
 * by the straight walk to it plus the graph distance from it to the goal node. This lets the
 * bot step back onto the better end of a leg it is standing beside instead of cutting corners.
 */
function bestStartNode(bx: number, by: number, bz: number, to: number): number {
  let best = nearestNode(bx, by, bz);
  let bestCost = Infinity;
  for (let i = 0; i < WAYPOINTS.length; i++) {
    const w = WAYPOINTS[i];
    const first = Math.hypot(w.x - bx, w.z - bz);
    if (first > 7 || Math.abs(w.y - by) > 2.2) continue;
    if (first > 1.2 && !hasLineOfSight(bx, by + 1.0, bz, w.x, w.y + 1.0, w.z)) continue;
    const path = findPath(i, to);
    if (path.length === 0 || path[0] !== i || path[path.length - 1] !== to) continue;
    let len = first;
    for (let k = 1; k < path.length; k++) {
      const a = WAYPOINTS[path[k - 1]];
      const b = WAYPOINTS[path[k]];
      len += Math.hypot(a.x - b.x, a.z - b.z) + Math.abs(a.y - b.y) * 2;
    }
    if (len < bestCost) {
      bestCost = len;
      best = i;
    }
  }
  return best;
}

function pickCoverNode(sim: SimulationState, bot: BotState): number {
  const p = sim.player;
  let best = -1;
  let bestCost = Infinity;
  for (let i = 0; i < WAYPOINTS.length; i++) {
    const w = WAYPOINTS[i];
    const dp = Math.hypot(w.x - p.x, w.z - p.z);
    if (dp < 7 && Math.abs(w.y - p.y) < 2) continue;
    if (!p.dead && hasLineOfSight(w.x, w.y + 1.45, w.z, p.x, p.y + 1.2, p.z)) continue;
    const cost = Math.hypot(w.x - bot.x, w.z - bot.z) + Math.abs(w.y - bot.y) * 2;
    if (cost < bestCost) {
      bestCost = cost;
      best = i;
    }
  }
  return best >= 0 ? best : nearestNode(bot.x, bot.y, bot.z);
}

/* ------------------------------ combat ------------------------------ */

function startReload(bot: BotState, ctx: BotContext): void {
  if (bot.reloading || bot.ammo >= RIFLE.magSize || bot.reserve <= 0) return;
  bot.reloading = true;
  bot.reloadTimer = RIFLE.reloadTime;
  bot.burstLeft = 0;
  ctx.cue("reloadOut", bot.x, bot.z);
}

function fireBotShot(sim: SimulationState, bot: BotState, ctx: BotContext): void {
  const cfg = BOT_CONFIG;
  const p = sim.player;
  bot.ammo -= 1;
  bot.burstLeft -= 1;
  bot.fireCooldown = RIFLE.fireInterval;
  bot.muzzleKick = 1;

  const fx = -Math.sin(bot.yaw);
  const fz = -Math.cos(bot.yaw);
  const rx = Math.cos(bot.yaw);
  const rz = -Math.sin(bot.yaw);
  const muzzleX = bot.x + rx * 0.34 + fx * 0.62;
  const muzzleY = bot.y + 1.24;
  const muzzleZ = bot.z + rz * 0.34 + fz * 0.62;
  const eyeX = bot.x;
  const eyeY = bot.y + BOT_EYE;
  const eyeZ = bot.z;

  // Aim at the player's torso. Error grows with distance and with how fast the player moves.
  const tx = p.x - eyeX;
  const ty = p.y + 1.15 - 0.4 * p.crouchBlend - eyeY;
  const tz = p.z - eyeZ;
  const range = Math.hypot(tx, ty, tz) || 1;
  const moveSpeed = Math.hypot(p.vx, p.vz);
  const err = cfg.aimErrorBase + cfg.aimErrorPerMeter * range + cfg.aimErrorPerMoveSpeed * moveSpeed;
  const yawErr = (ctx.rand() * 2 - 1) * err;
  const pitchErr = (ctx.rand() * 2 - 1) * err;
  const baseYaw = Math.atan2(-tx, -tz);
  const basePitch = Math.atan2(ty, Math.hypot(tx, tz));
  const yaw = baseYaw + yawErr;
  const pitch = clamp(basePitch + pitchErr, -0.9, 0.9);
  const dx = -Math.sin(yaw) * Math.cos(pitch);
  const dy = Math.sin(pitch);
  const dz = -Math.cos(yaw) * Math.cos(pitch);

  // Same hitscan rules as the player's rifle: solids and ground stop the round first.
  let bestT = RIFLE.range;
  for (const s of SOLIDS) {
    const t = rayAABB(eyeX, eyeY, eyeZ, dx, dy, dz, s, bestT);
    if (t < bestT) bestT = t;
  }
  if (dy < -1e-6) {
    const groundT = -eyeY / dy;
    if (groundT > 0 && groundT < bestT) bestT = groundT;
  }
  let hitPlayer = false;
  if (!p.dead) {
    const pHeight = lerp(1.8, 1.12, p.crouchBlend);
    const t = rayCylinder(
      eyeX,
      eyeY,
      eyeZ,
      dx,
      dy,
      dz,
      p.x,
      p.z,
      cfg.playerHitRadius,
      p.y + 0.15,
      p.y + pHeight,
      bestT,
    );
    if (t < bestT) {
      bestT = t;
      hitPlayer = true;
    }
  }

  sim.events.push({ type: "muzzle", x: muzzleX, y: muzzleY, z: muzzleZ, weapon: RIFLE.id, bot: true });
  sim.events.push({
    type: "tracer",
    fromX: muzzleX,
    fromY: muzzleY,
    fromZ: muzzleZ,
    toX: eyeX + dx * bestT,
    toY: eyeY + dy * bestT,
    toZ: eyeZ + dz * bestT,
    color: RIFLE.tracer,
    width: RIFLE.tracerWidth,
    bot: true,
  });
  ctx.cue(RIFLE.fireSfx, bot.x, bot.z);

  if (hitPlayer) {
    const falloffT = clamp((bestT - RIFLE.falloffStart) / (RIFLE.falloffEnd - RIFLE.falloffStart), 0, 1);
    const damage = RIFLE.damage * lerp(1, RIFLE.minDamageMult, falloffT);
    ctx.damagePlayer(damage, bot.x, bot.z);
  }
}

/* ------------------------------ fixed-step update ------------------------------ */

export function stepBot(sim: SimulationState, dt: number, ctx: BotContext): void {
  const cfg = BOT_CONFIG;
  const bot = sim.bot;
  bot.prevX = bot.x;
  bot.prevY = bot.y;
  bot.prevZ = bot.z;
  if (!bot.active) return;

  const p = sim.player;
  const startX = bot.x;
  const startZ = bot.z;

  bot.fireCooldown = Math.max(0, bot.fireCooldown - dt);
  bot.muzzleKick = Math.max(0, bot.muzzleKick - dt * 10);
  bot.alertTimer = Math.max(0, bot.alertTimer - dt);
  bot.reactionTimer = Math.max(0, bot.reactionTimer - dt);
  bot.burstPauseTimer = Math.max(0, bot.burstPauseTimer - dt);
  bot.retreatCooldown = Math.max(0, bot.retreatCooldown - dt);

  // Sleepy Grenade: nap in place.
  if (bot.sleepTimer > 0) {
    bot.seesPlayer = false;
    bot.hasTarget = false;
    bot.burstLeft = 0;
    bot.aiming = false;
    moveBot(sim, bot, 0, 0, dt);
    bot.speed = Math.hypot(bot.vx, bot.vz);
    syncAnchor(bot);
    return;
  }

  if (bot.reloading) {
    bot.reloadTimer -= dt;
    if (bot.reloadTimer <= 0) {
      const need = RIFLE.magSize - bot.ammo;
      const take = Math.min(need, bot.reserve);
      bot.ammo += take;
      bot.reserve -= take;
      bot.reloading = false;
      bot.reloadTimer = 0;
      ctx.cue("reloadIn", bot.x, bot.z);
    }
  }

  // --- Perception: clear line of sight, inside the view cone, unless alerted by a hit.
  const dxp = p.x - bot.x;
  const dzp = p.z - bot.z;
  const dist = Math.hypot(dxp, dzp);
  const toX = dist > 1e-4 ? dxp / dist : 1;
  const toZ = dist > 1e-4 ? dzp / dist : 0;
  const targetable = !p.dead && p.spawnProtect <= 0;
  const eyeY = bot.y + BOT_EYE;
  const torsoY = p.y + 1.15 - 0.4 * p.crouchBlend;
  const los = targetable && dist <= cfg.viewRange && hasLineOfSight(bot.x, eyeY, bot.z, p.x, torsoY, p.z);
  const fwdX = -Math.sin(bot.yaw);
  const fwdZ = -Math.cos(bot.yaw);
  const inCone = fwdX * toX + fwdZ * toZ >= cfg.viewConeCos || bot.alertTimer > 0;
  const sees = los && inCone;
  const wasSeeing = bot.seesPlayer;
  bot.seesPlayer = sees;
  if (sees) {
    if (!wasSeeing) bot.reactionTimer = cfg.reactionTime;
    bot.hasTarget = true;
    bot.lostSightTimer = 0;
    bot.lastSeenX = p.x;
    bot.lastSeenZ = p.z;
  } else if (!targetable) {
    // Spawn protection (or a knocked-out player) hides the target from the bot, but a hit
    // still leaves it alert: it keeps hunting and turning toward the shooter, without firing.
    bot.burstLeft = 0;
    if (bot.alertTimer <= 0) bot.hasTarget = false;
  } else if (bot.hasTarget) {
    bot.lostSightTimer += dt;
    if (bot.lostSightTimer >= cfg.loseSightTime) {
      bot.hasTarget = false;
      bot.burstLeft = 0;
    }
  }

  // --- State choice.
  if (bot.mode !== "retreat" && !p.dead && bot.hp < cfg.retreatHp && bot.retreatCooldown <= 0) {
    bot.mode = "retreat";
    bot.retreatNode = pickCoverNode(sim, bot);
    bot.coverHoldTimer = cfg.coverHoldTime;
    bot.path = [];
    bot.pathGoal = -1;
    bot.burstLeft = 0;
  }
  if (bot.mode !== "retreat") {
    if (sees && dist <= cfg.attackEnterRange) bot.mode = "attack";
    else if (sees || bot.hasTarget) bot.mode = "chase";
    else bot.mode = "patrol";
  }

  // --- Per-state steering, facing and fire control.
  let wishX = 0;
  let wishZ = 0;
  let speed = 0;
  let desiredYaw: number | null = null;
  let aiming = false;
  const slow = bot.slowTimer > 0 ? cfg.slowSpeedMult : 1;

  if (bot.mode === "attack") {
    aiming = true;
    const aimYaw = Math.atan2(-toX, -toZ);
    desiredYaw = aimYaw;

    // Strafe while firing: flip direction on a timer or when a wall stops the strafe.
    bot.strafeTimer -= dt;
    if (bot.strafeTimer <= 0 || bot.stuckTimer > 0.35) {
      const flip = bot.stuckTimer > 0.35;
      bot.strafeDir = flip ? (bot.strafeDir === 1 ? -1 : 1) : ctx.rand() < 0.5 ? 1 : -1;
      bot.strafeTimer = cfg.strafeMinTime + ctx.rand() * (cfg.strafeMaxTime - cfg.strafeMinTime);
      bot.stuckTimer = 0;
    }
    let dirX = -toZ * bot.strafeDir;
    let dirZ = toX * bot.strafeDir;
    if (dist > cfg.attackMaxRange) {
      dirX += toX * 0.9;
      dirZ += toZ * 0.9;
    } else if (dist < cfg.attackMinRange) {
      dirX -= toX * 0.9;
      dirZ -= toZ * 0.9;
    }
    const dl = Math.hypot(dirX, dirZ) || 1;
    wishX = dirX / dl;
    wishZ = dirZ / dl;
    speed = cfg.strafeSpeed;

    if (sees && targetable && bot.reactionTimer <= 0 && !bot.reloading && dist <= cfg.fireRange) {
      const facingErr = Math.abs(wrapAngle(aimYaw - bot.yaw));
      if (bot.burstLeft <= 0 && bot.burstPauseTimer <= 0 && facingErr <= cfg.fireFacingAngle) {
        if (bot.ammo <= 0) startReload(bot, ctx);
        else bot.burstLeft = cfg.burstMin + Math.floor(ctx.rand() * (cfg.burstMax - cfg.burstMin + 1));
      }
      if (bot.burstLeft > 0 && bot.fireCooldown <= 0 && facingErr <= cfg.fireFacingAngle) {
        if (bot.ammo <= 0) {
          startReload(bot, ctx);
        } else {
          fireBotShot(sim, bot, ctx);
          if (bot.burstLeft <= 0) {
            bot.burstPauseTimer = cfg.burstPauseMin + ctx.rand() * (cfg.burstPauseMax - cfg.burstPauseMin);
          }
        }
      }
    }
  } else if (bot.mode === "chase") {
    const gx = sees ? p.x : bot.lastSeenX;
    const gz = sees ? p.z : bot.lastSeenZ;
    const gy = sees ? p.y : 0;
    const [tx, tz] = steerGoal(bot, gx, gz, gy, sees && bot.stuckTimer < 0.3);
    const dx = tx - bot.x;
    const dz = tz - bot.z;
    const dl = Math.hypot(dx, dz) || 1;
    wishX = dx / dl;
    wishZ = dz / dl;
    speed = cfg.chaseSpeed;
    if (sees) {
      aiming = true;
      desiredYaw = Math.atan2(-toX, -toZ);
    } else if (bot.alertTimer > 0) {
      // Shot from outside sight: keep facing the shooter while hunting.
      desiredYaw = Math.atan2(-toX, -toZ);
    }
    if (!bot.reloading && bot.ammo < RIFLE.magSize * 0.5 && bot.reserve > 0 && !sees) startReload(bot, ctx);
  } else if (bot.mode === "retreat") {
    const node = WAYPOINTS[bot.retreatNode] ?? WAYPOINTS[nearestNode(bot.x, bot.y, bot.z)];
    const dNode = Math.hypot(node.x - bot.x, node.z - bot.z);
    const atCover = dNode <= 0.8 && Math.abs(node.y - bot.y) <= 1.2;
    if (!atCover && bot.coverHoldTimer > 0) {
      const [tx, tz] = steerGoal(bot, node.x, node.z, node.y, bot.stuckTimer < 0.3);
      const dx = tx - bot.x;
      const dz = tz - bot.z;
      const dl = Math.hypot(dx, dz) || 1;
      wishX = dx / dl;
      wishZ = dz / dl;
      speed = cfg.retreatSpeed;
      // Hold the timer until the bot reaches the cover node.
      bot.coverHoldTimer = cfg.coverHoldTime;
    } else {
      // In cover: keep facing the player and wait out the cooldown.
      aiming = dist > 0.1;
      if (aiming) {
        const fx = sees ? toX : bot.lastSeenX - bot.x;
        const fz = sees ? toZ : bot.lastSeenZ - bot.z;
        if (Math.hypot(fx, fz) > 0.1) desiredYaw = Math.atan2(-fx, -fz);
      }
      if (!bot.reloading && bot.ammo < RIFLE.magSize && bot.reserve > 0) startReload(bot, ctx);
      bot.coverHoldTimer -= dt;
      if (bot.coverHoldTimer <= 0) {
        bot.retreatCooldown = cfg.retreatCooldown;
        bot.retreatNode = -1;
        bot.path = [];
        bot.pathGoal = -1;
        bot.mode = "patrol";
      }
    }
  } else {
    // Patrol between districts along the waypoint graph.
    let stop = WAYPOINTS[WP_INDEX[PATROL_ROUTE[bot.patrolIndex]]];
    if (Math.hypot(stop.x - bot.x, stop.z - bot.z) < 1.4 && Math.abs(stop.y - bot.y) < 1.3) {
      bot.patrolIndex = (bot.patrolIndex + 1) % PATROL_ROUTE.length;
      bot.path = [];
      bot.pathGoal = -1;
      stop = WAYPOINTS[WP_INDEX[PATROL_ROUTE[bot.patrolIndex]]];
    }
    const [tx, tz] = steerGoal(bot, stop.x, stop.z, stop.y, false);
    const dx = tx - bot.x;
    const dz = tz - bot.z;
    const dl = Math.hypot(dx, dz) || 1;
    wishX = dx / dl;
    wishZ = dz / dl;
    speed = cfg.patrolSpeed;
    if (!bot.reloading && bot.ammo < RIFLE.magSize * 0.5 && bot.reserve > 0) startReload(bot, ctx);
  }

  // Facing: the player while fighting or alert, otherwise the direction of travel.
  if (desiredYaw === null && speed > 0.05) desiredYaw = Math.atan2(-wishX, -wishZ);
  if (desiredYaw !== null) {
    turnToward(bot, desiredYaw, bot.mode === "patrol" ? cfg.patrolTurnRate : cfg.turnRate, dt);
  }
  bot.aiming = aiming;
  bot.pitch = 0;

  moveBot(sim, bot, wishX * speed * slow, wishZ * speed * slow, dt);
  bot.speed = Math.hypot(bot.vx, bot.vz);

  // Stuck detection: if a full step moved far less than asked, try a new route or strafe side.
  if (speed > 0.1) {
    const moved = Math.hypot(bot.x - startX, bot.z - startZ);
    if (moved < speed * slow * dt * 0.25) {
      bot.stuckTimer += dt;
      if (bot.stuckTimer > 0.5 && bot.mode !== "attack") {
        bot.path = [];
        bot.pathGoal = -1;
        bot.stuckTimer = 0;
      }
    } else {
      bot.stuckTimer = Math.max(0, bot.stuckTimer - dt * 2);
    }
  } else {
    bot.stuckTimer = 0;
  }

  syncAnchor(bot);
}
