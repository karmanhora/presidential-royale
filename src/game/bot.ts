import type { CampaignClass, Team } from "../data/roster";
import type { EmoteId } from "../data/emotes";
import type { SfxName } from "./audio/synth";
import { findPath, navDistances, nearestNavNode, straightWalkClear } from "./maps/nav";
import { supportWithSolidTops, type Solid } from "./map";
import type { GameMap, NavGraph } from "./maps/types";
import { clamp, lerp, rayAABB, rayCylinder, resolveCircleAgainstSolids } from "./math";
import type { BotEquipped, BotState, PickupState, SimulationState } from "./types";
import { reloadCuesFor, weaponById, type WeaponDef, type WeaponId } from "./weapons";
import { CTF, PICKUPS, botNeedsPickup } from "./pickups";

/**
 * Run 2.4: the 5v5 bot brain. Every difficulty and movement value lives in BOT_CONFIG below.
 * Bots run inside the fixed-step simulation, pick their own target (the nearest enemy combatant
 * in view: the player or an opposing bot), carry their own random weapon and move as a squad.
 */
const BOT_CONFIG = {
  /** Max approval (HP). */
  maxHp: 100,
  /** Walk speed while patrolling between districts (m/s). */
  patrolSpeed: 3.4,
  /** Strafe speed while attacking (m/s). */
  strafeSpeed: 3.6,
  /** Acceleration toward the wish velocity (m/s^2). */
  accel: 40,
  /** Turn rate toward a target in a fight or a retreat (rad/s). */
  turnRate: 7.5,
  /** Turn rate while patrolling (rad/s). */
  patrolTurnRate: 6,
  /** Distance at which a bot can notice an enemy (m). */
  viewRange: 34,
  /** cos(half-angle) of the view cone: 0.34 is a ~140 degree cone in front of the bot. */
  viewConeCos: 0.34,
  /** Seconds without line of sight before the bot gives up the chase. */
  loseSightTime: 1.6,
  /** Seconds after being shot for which a bot turns toward and hunts the shooter. */
  alertTime: 3,
  /** Delay between first seeing an enemy and the first shot (s). */
  reactionTime: 0.4,
  /** Shots per burst for automatic weapons (inclusive range). */
  burstMin: 3,
  burstMax: 4,
  /** Pause between bursts (s). */
  burstPauseMin: 0.55,
  burstPauseMax: 0.95,
  /** Aim error in radians: base + per metre of distance + per m/s of target speed. */
  aimErrorBase: 0.045,
  aimErrorPerMeter: 0.0022,
  aimErrorPerMoveSpeed: 0.011,
  /** Extra aim error (radians) on shots fired on the run (Capture the Flag runners and carriers): they fire less accurately than a bot that stops to aim. */
  runFireError: 0.06,
  /** On-the-run fire uses short bursts of 1-2 rounds (never above the weapon's own burst) and this pause multiplier between bursts. */
  runPauseMult: 1.5,
  /** Distance at which the bot stops chasing and starts fighting (m). */
  attackEnterRange: 19,
  /** While attacking: back off below attackMinRange, advance above attackMaxRange (m). */
  attackMinRange: 5.5,
  attackMaxRange: 17,
  /** Capture the Flag: an attacker or escort only stops its flag run to fight an enemy within this distance (m). */
  flagFightRange: 3,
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
  /** Radius of the target hit cylinder the bot shoots at (m). */
  playerHitRadius: 0.4,
  /** Bot target hit radius (m). */
  botHitRadius: 0.45,
  /** Max range at which the bot pulls the trigger (m). */
  fireRange: 30,
  /** Fire only when facing within this angle of the target (rad). */
  fireFacingAngle: 0.3,
  /** Reserve ammo multiplier applied to the carried weapon's own reserve. */
  reserveMult: 4,
  /** Run 2.8: bot shield pool (matches SHIELD_MAX in simulation.ts: 100 shield + 100 health). */
  maxShield: 100,
  /** Bot shield regeneration delay in seconds (matches SHIELD_REGEN_DELAY). */
  shieldRegenDelay: 5,
  /** Bot shield regeneration rate per second (matches SHIELD_REGEN_RATE). */
  shieldRegenRate: 20,
  /** Run 2.18: sprint speed (m/s) when chasing, falling back, or running to a pickup or flag goal. The player's sprint is 7.8 m/s. */
  sprintSpeed: 7.2,
  /** Jump take-off speed (m/s): the same as the player's JUMP_SPEED and gravity. */
  jumpSpeed: 6.55,
  /** Seconds between evasive hops while fighting at close range (s). */
  hopMinTime: 2.4,
  hopMaxTime: 4.4,
  /** Seconds a grounded bot blocked by a low obstacle keeps pushing before it hops to clear it (s). */
  hopBlockedTime: 0.16,
  /** Seconds of being blocked again before the next vault hop (the counter only runs while blocked) (s). */
  hopRetryTime: 1.2,
  /** A bot in a fight breaks off for a needed pickup within this distance (m): the same reach as the patrol seek. */
  pickupBreakRange: 24,
  /** Health below which a bot breaks off a fight for a pickup. */
  pickupBreakHp: 65,
  /** Shield below which a bot breaks off a fight for a pickup. */
  pickupBreakShield: 30,
} as const;

/** Per-weapon bot tuning: aim error scale, burst size and the pause between bursts. */
const WEAPON_AI: Record<string, { aimScale: number; burstMin: number; burstMax: number; pauseMin: number; pauseMax: number }> = {
  rifle: { aimScale: 1, burstMin: 3, burstMax: 4, pauseMin: 0.55, pauseMax: 0.95 },
  smg: { aimScale: 1.25, burstMin: 6, burstMax: 9, pauseMin: 0.5, pauseMax: 0.85 },
  marksman: { aimScale: 0.55, burstMin: 1, burstMax: 1, pauseMin: 0.8, pauseMax: 1.2 },
  scattergun: { aimScale: 0.9, burstMin: 1, burstMax: 1, pauseMin: 0.65, pauseMax: 1.05 },
};

/** Celebration emotes: chance per qualifying event and the global gap between any two bot emotes. */
export const BOT_EMOTE_COOLDOWN = 6;
export const BOT_KO_EMOTE_CHANCE = 0.45;
export const BOT_CAPTURE_EMOTE_CHANCE = 0.65;

/** Hit radius used for every bot target cylinder (matches BOT_HIT_* in simulation.ts). */
const BOT_TARGET_RADIUS = 0.45;
const BOT_TARGET_BOTTOM = 0.15;
const BOT_TARGET_TOP = 1.85;

export interface BotContext {
  rand(): number;
  cue(name: SfxName, x?: number, z?: number, value?: number): void;
  /** The bot's shot hit the player. */
  damagePlayer(damage: number, fromX: number, fromZ: number, shooter: BotState, opts?: { headshot?: boolean }): void;
  /** The bot's shot hit another bot. */
  damageBot(
    shooter: BotState,
    victimId: number,
    damage: number,
    dirX: number,
    dirZ: number,
    weapon: WeaponDef,
    opts?: { headshot?: boolean },
  ): void;
}

/** Run 2.8 bot head hitbox: narrower cylinder at the top of the body (1.50-1.85 m). */
const BOT_HEAD_RADIUS = 0.27;
const BOT_HEAD_BOTTOM = 1.5;
const BOT_HEAD_TOP = 1.85;
/** Player head hitbox radius (m); the vertical band follows the crouch blend. */
const PLAYER_HEAD_RADIUS = 0.25;
const PLAYER_HEAD_BOTTOM_STAND = 1.46;
const PLAYER_HEAD_TOP_STAND = 1.8;
const PLAYER_HEAD_BOTTOM_CROUCH = 0.86;
const PLAYER_HEAD_TOP_CROUCH = 1.12;
/** Marksman headshots are an instant knockout: 200 damage = full shield + health. */
const MARKSMAN_HEADSHOT_DAMAGE = 200;

/** Capture the Flag roles by squad slot: three attackers, one defender, one escort. */
function ctfRoleForSlot(slot: number, ctf: boolean): BotState["ctfRole"] {
  if (!ctf) return "skirmish";
  switch (slot % 5) {
    case 1:
      return "defend";
    case 3:
      return "escort";
    default:
      return "attack";
  }
}

// Same body and collision values as the player (simulation.ts PLAYER_RADIUS / STEP_UP / heights).
const BOT_RADIUS = 0.38;
const BOT_STEP_UP = 0.55;
const BOT_HEIGHT = 1.8;
const BOT_EYE = 1.55;
const BOT_GRAVITY = -19.5;
/** External shove damping (1/s): a shove of v m/s slides the bot about v / 6 m. */
const BOT_KNOCK_DAMP = 6;
/** Cap on the shove velocity (m/s). */
const BOT_KNOCK_MAX = 24;
/** Contact tolerance (m) for the face test that keeps a flush body sliding instead of snapping. */
const BOT_SKIN = 0.002;
/** HQ spawn ring offsets per squad slot (x, z) so five bodies never stack on the pad. */
// Slot 0 is not [0, 0]: the player stands at the HQ spawn point, and allied bot 0 (slot 0)
// must not start inside the player's body.
const SPAWN_OFFSETS: readonly (readonly [number, number])[] = [
  [0.15, 1.55],
  [1.25, 0.55],
  [-1.25, 0.55],
  [1.1, -0.85],
  [-1.1, -0.85],
];

/* ------------------------------ navigation helpers ------------------------------ */

// The waypoint graph itself lives with the map (src/game/maps): Maple Heights uses a hand-built
// graph, Capitol Hill Plaza a collision grid generated from its GLB. Both expose the same shape.

function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function nearestNode(nav: NavGraph, x: number, y: number, z: number): number {
  return nearestNavNode(nav, x, y, z);
}

/** Clear line of sight between two points against the map solids and the ground. */
export function hasLineOfSight(map: GameMap, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dz = z1 - z0;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.05) return true;
  const ux = dx / dist;
  const uy = dy / dist;
  const uz = dz / dist;
  let bestT = dist;
  for (const s of map.solids) {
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

interface BotSpawnSpec {
  id: number;
  /** Slot within its own team (0..4): spawn offset and patrol seed. */
  slot: number;
  politicianId: string;
  classId: CampaignClass["id"];
  weaponId: WeaponId;
  equipped: BotEquipped;
  flair: string | null;
  emoteId: EmoteId | null;
}

/** HQ spawn point for one squad slot, snapped to the floor. */
function botSpawnPoint(map: GameMap, team: Team, slot: number): { x: number; y: number; z: number } {
  const spawn = map.spawns[team];
  const off = SPAWN_OFFSETS[slot % SPAWN_OFFSETS.length];
  const x = clamp(spawn.x + off[0], map.bounds.minX + 0.6, map.bounds.maxX - 0.6);
  const z = clamp(spawn.z + off[1], map.bounds.minZ + 0.6, map.bounds.maxZ - 0.6);
  const y = map.supportHeightAt(x, z, spawn.y + 1.2);
  return { x, y, z };
}

export function createBot(team: Team, map: GameMap, spec: BotSpawnSpec): BotState {
  const spawn = map.spawns[team];
  const at = botSpawnPoint(map, team, spec.slot);
  const weapon = weaponById(spec.weaponId);
  const route = map.nav.patrolRoute;
  const patrolLen = Math.max(1, route.length);
  const patrolIndex = (spec.id * 2 + (spec.slot % 2)) % patrolLen;
  return {
    id: spec.id,
    slot: spec.slot,
    politicianId: spec.politicianId,
    classId: spec.classId,
    weaponId: spec.weaponId,
    equipped: spec.equipped,
    flair: spec.flair,
    emoteId: spec.emoteId,
    emote: null,
    emoteTimer: 0,
    emoteSerial: 0,

    targetBotId: -1,
    targetPlayer: false,
    lastSeenY: at.y,
    patrolStride: 1 + (spec.slot % 2),
    anchorX: at.x,
    anchorY: at.y,
    anchorZ: at.z,
    team,
    facing: spawn.yaw + Math.PI,
    active: true,
    hp: BOT_CONFIG.maxHp,
    maxHp: BOT_CONFIG.maxHp,
    shield: BOT_CONFIG.maxShield,
    shieldRegenTimer: 0,
    ctfRole: "skirmish",
    flashTimer: 0,
    respawnTimer: 0,
    spawnTimer: 0.3 + spec.slot * 0.05,
    recoilX: 0,
    recoilZ: 0,
    recoilVX: 0,
    recoilVZ: 0,
    sleepTimer: 0,
    slowTimer: 0,
    markTimer: 0,
    bumpTimer: 0,
    x: at.x,
    y: at.y,
    z: at.z,
    prevX: at.x,
    prevY: at.y,
    prevZ: at.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: spawn.yaw + (spec.slot - 2) * 0.22,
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
    ammo: weapon.magSize,
    reserve: weapon.reserveStart * BOT_CONFIG.reserveMult,
    muzzleKick: 0,
    aiming: false,
    strafeDir: spec.slot % 2 === 0 ? 1 : -1,
    strafeTimer: 0,
    stuckTimer: 0,
    sprinting: false,
    hopTimer: 1 + (spec.slot % 3) * 0.35,
    blockedTimer: 0,
    path: [],
    pathIndex: 0,
    pathGoal: -1,
    patrolIndex,
    retreatNode: -1,
    retreatCooldown: 0,
    coverHoldTimer: 0,
    lastSeenX: spawn.x,
    lastSeenZ: spawn.z,
    speed: 0,
    knockVX: 0,
    knockVZ: 0,
    stunTimer: 0,
  };
}

/** Put a bot back on its HQ pad with full approval, ammo and a fresh patrol after a knockout. */
export function resetBot(sim: SimulationState, bot: BotState): void {
  const spawn = sim.map.spawns[bot.team];
  const at = botSpawnPoint(sim.map, bot.team, bot.slot);
  const weapon = weaponById(bot.weaponId);
  bot.x = at.x;
  bot.y = at.y;
  bot.z = at.z;
  bot.prevX = at.x;
  bot.prevY = at.y;
  bot.prevZ = at.z;
  bot.vx = 0;
  bot.vy = 0;
  bot.vz = 0;
  bot.yaw = spawn.yaw + (bot.slot - 2) * 0.22;
  bot.pitch = 0;
  bot.grounded = true;
  bot.anchorX = at.x;
  bot.anchorY = at.y;
  bot.anchorZ = at.z;
  bot.facing = spawn.yaw + Math.PI;
  bot.active = true;
  botPickupTarget.delete(bot);
  bot.hp = bot.maxHp;
  bot.shield = BOT_CONFIG.maxShield;
  bot.shieldRegenTimer = 0;
  bot.ctfRole = ctfRoleForSlot(bot.slot, sim.mode === "ctf");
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
  bot.emote = null;
  bot.emoteTimer = 0;
  bot.mode = "patrol";
  bot.seesPlayer = false;
  bot.hasTarget = false;
  bot.targetBotId = -1;
  bot.targetPlayer = false;
  bot.lostSightTimer = 0;
  bot.alertTimer = 0;
  bot.reactionTimer = 0;
  bot.fireCooldown = 0;
  bot.burstLeft = 0;
  bot.burstPauseTimer = 0;
  bot.reloading = false;
  bot.reloadTimer = 0;
  bot.ammo = weapon.magSize;
  bot.reserve = weapon.reserveStart * BOT_CONFIG.reserveMult;
  bot.muzzleKick = 0;
  bot.aiming = false;
  bot.strafeDir = bot.slot % 2 === 0 ? 1 : -1;
  bot.strafeTimer = 0;
  bot.stuckTimer = 0;
  bot.sprinting = false;
  bot.hopTimer = 1 + (bot.slot % 3) * 0.35;
  bot.blockedTimer = 0;
  bot.path = [];
  bot.pathIndex = 0;
  bot.pathGoal = -1;
  bot.retreatNode = -1;
  bot.retreatCooldown = 0;
  bot.coverHoldTimer = 0;
  bot.lastSeenX = spawn.x;
  bot.lastSeenZ = spawn.z;
  bot.lastSeenY = spawn.y;
  bot.speed = 0;
  bot.knockVX = 0;
  bot.knockVZ = 0;
  bot.stunTimer = 0;
}

/**
 * Shove a bot: adds ux/uz * speed (m/s) to its knockback velocity (capped). The shove slides the
 * bot with normal capsule collision and fades at BOT_KNOCK_DAMP per second.
 */
export function shoveBot(_sim: SimulationState, bot: BotState, ux: number, uz: number, speed: number): void {
  if (!bot.active) return;
  const len = Math.hypot(ux, uz) || 1;
  let nx = bot.knockVX + (ux / len) * speed;
  let nz = bot.knockVZ + (uz / len) * speed;
  const mag = Math.hypot(nx, nz);
  if (mag > BOT_KNOCK_MAX) {
    nx = (nx / mag) * BOT_KNOCK_MAX;
    nz = (nz / mag) * BOT_KNOCK_MAX;
  }
  bot.knockVX = nx;
  bot.knockVZ = nz;
}

/** The player just damaged this bot: it turns toward the player and hunts for a while. */
export function onBotDamaged(sim: SimulationState, bot: BotState): void {
  if (!bot.active) return;
  bot.alertTimer = BOT_CONFIG.alertTime;
  bot.hasTarget = true;
  bot.targetPlayer = true;
  bot.targetBotId = -1;
  bot.lastSeenX = sim.player.x;
  bot.lastSeenY = sim.player.y;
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

/**
 * True when the capsule at (x, z) overlaps a solid by more than floating-point noise. The 0.1 mm
 * skin keeps a body that is flush against a face sliding along it, instead of reading the
 * double-precision touch (22.5 - 0.38 = 22.12 leaves dx 0.379999999999999 < 0.38) as a hit.
 */
function overlapsSolid(x: number, z: number, s: Solid): boolean {
  const nx = clamp(x, s.minX, s.maxX);
  const nz = clamp(z, s.minZ, s.maxZ);
  const dx = x - nx;
  const dz = z - nz;
  const r = BOT_RADIUS - 1e-4;
  return dx * dx + dz * dz < r * r;
}

/**
 * Horizontal capsule move against solids, ramp cheeks and the play bounds (same rules as the
 * player), one axis at a time. A blocked axis resolves only against the face the bot was outside
 * of before the move; a body already beside the box (flush or at a corner) stops on that axis and
 * is never snapped across to the far face. `stopBodyVel` zeroes the walk velocity on a blocked
 * axis; an external shove passes false so the slide does not cancel the bot's own movement.
 */
function slideBot(sim: SimulationState, bot: BotState, moveX: number, moveZ: number, stopBodyVel: boolean): void {
  const map = sim.map;
  const solids = map.solids;
  const bounds = map.bounds;
  if (Math.abs(moveX) > 1e-6) {
    const fromX = bot.x;
    let nx = fromX + moveX;
    let blocked = false;
    for (const s of solids) {
      if (s.maxY <= bot.y + BOT_STEP_UP || s.minY >= bot.y + BOT_HEIGHT - 0.04) continue;
      if (!overlapsSolid(nx, bot.z, s)) continue;
      if (moveX > 0 && fromX <= s.minX - BOT_RADIUS + BOT_SKIN) nx = s.minX - BOT_RADIUS;
      else if (moveX < 0 && fromX >= s.maxX + BOT_RADIUS - BOT_SKIN) nx = s.maxX + BOT_RADIUS;
      else nx = fromX;
      blocked = true;
    }
    const ramp = map.rampHeightAt(nx, bot.z);
    if (ramp !== null && ramp > bot.y + BOT_STEP_UP) {
      nx = fromX;
      blocked = true;
    }
    bot.x = clamp(nx, bounds.minX, bounds.maxX);
    if (blocked && stopBodyVel) bot.vx = 0;
  }
  if (Math.abs(moveZ) > 1e-6) {
    const fromZ = bot.z;
    let nz = fromZ + moveZ;
    let blocked = false;
    for (const s of solids) {
      if (s.maxY <= bot.y + BOT_STEP_UP || s.minY >= bot.y + BOT_HEIGHT - 0.04) continue;
      if (!overlapsSolid(bot.x, nz, s)) continue;
      if (moveZ > 0 && fromZ <= s.minZ - BOT_RADIUS + BOT_SKIN) nz = s.minZ - BOT_RADIUS;
      else if (moveZ < 0 && fromZ >= s.maxZ + BOT_RADIUS - BOT_SKIN) nz = s.maxZ + BOT_RADIUS;
      else nz = fromZ;
      blocked = true;
    }
    const ramp = map.rampHeightAt(bot.x, nz);
    if (ramp !== null && ramp > bot.y + BOT_STEP_UP) {
      nz = fromZ;
      blocked = true;
    }
    bot.z = clamp(nz, bounds.minZ, bounds.maxZ);
    if (blocked && stopBodyVel) bot.vz = 0;
  }
}

/** One steering step: unit direction toward a goal, straight when allowed and the line is walkable, else along the waypoint graph. */
function goalDirection(
  map: GameMap,
  bot: BotState,
  gx: number,
  gz: number,
  gy: number,
  allowDirect: boolean,
): [number, number] {
  const [tx, tz] = steerGoal(map, bot, gx, gz, gy, allowDirect);
  const dx = tx - bot.x;
  const dz = tz - bot.z;
  const dl = Math.hypot(dx, dz) || 1;
  return [dx / dl, dz / dl];
}

function moveBot(sim: SimulationState, bot: BotState, wishVX: number, wishVZ: number, dt: number, jump = false): void {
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
  const map = sim.map;
  slideBot(sim, bot, bot.vx * dt, bot.vz * dt, true);

  // Keep a gap from the player capsule (the player's own push in the sim does the rest).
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
  // Soft separation between bots on the same level so squad mates do not stack on one spot.
  for (const other of sim.bots) {
    if (other === bot || !other.active) continue;
    const dx = bot.x - other.x;
    const dz = bot.z - other.z;
    const d = Math.hypot(dx, dz);
    const minDist = BOT_RADIUS * 2 + 0.06;
    if (d < minDist && Math.abs(bot.y - other.y) < 1.4) {
      const push = d > 1e-4 ? (minDist - d) * 0.3 : minDist * 0.3;
      const ux = d > 1e-4 ? dx / d : 1;
      const uz = d > 1e-4 ? dz / d : 0;
      bot.x += ux * push;
      bot.z += uz * push;
    }
  }
  // A shove from the player or a squad mate can press a bot into a solid at a crowded wall;
  // push it back out along the shortest exit so no bot is ever left embedded.
  const out = resolveCircleAgainstSolids(bot.x, bot.z, BOT_RADIUS, bot.y, BOT_HEIGHT, BOT_STEP_UP, map.solids);
  bot.x = clamp(out[0], map.bounds.minX, map.bounds.maxX);
  bot.z = clamp(out[1], map.bounds.minZ, map.bounds.maxZ);

  // Vertical motion and ground snapping (ramps, raised floors, falls).
  // A jump starts from the ground with the player's take-off speed; gravity brings it back.
  if (jump && bot.grounded) {
    bot.vy = BOT_CONFIG.jumpSpeed;
    bot.grounded = false;
  }
  if (bot.grounded) {
    const support = supportWithSolidTops(map, bot.x, bot.z, bot.y);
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
      const landSupport = supportWithSolidTops(map, bot.x, bot.z, oldY);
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
  map: GameMap,
  bot: BotState,
  gx: number,
  gz: number,
  gy: number,
  allowDirect: boolean,
): [number, number] {
  const nav = map.nav;
  const straightDist = Math.hypot(gx - bot.x, gz - bot.z);
  // Run 2.11: the direct walk is only taken when the straight line is really walkable for the
  // bot body on its own level. A pickup or target behind a wall inside the 11 m shortcut used
  // to pull the bot straight into the wall: stuck and graph mode traded every other step and
  // the bot never got around. Now it follows the waypoint graph until a clear straight walk
  // opens up.
  if (
    allowDirect &&
    straightDist < 11 &&
    Math.abs(gy - bot.y) < 1.6 &&
    straightWalkClear(map, bot.x, bot.y, bot.z, gx, gy, gz)
  ) {
    bot.path = [];
    bot.pathGoal = -1;
    return [gx, gz];
  }
  const to = nearestNode(nav, gx, gy, gz);
  if (bot.path.length === 0 || bot.pathGoal !== to) {
    const from = bestStartNode(map, bot.x, bot.y, bot.z, to);
    bot.path = findPath(nav, from, to);
    bot.pathIndex = 0;
    bot.pathGoal = to;
  }
  while (bot.pathIndex < bot.path.length) {
    const node = nav.waypoints[bot.path[bot.pathIndex]];
    const d = Math.hypot(node.x - bot.x, node.z - bot.z);
    const last = bot.pathIndex === bot.path.length - 1;
    // Height slack stays above the biggest ramp step (0.62) but below a platform level (1.5+):
    // a walker on the ground can never "reach" a node up on a landing or terrace.
    const reached = d < (last ? 0.4 : nav.nodeReach) && Math.abs(node.y - bot.y) < 0.85;
    if (reached) bot.pathIndex++;
    else break;
  }
  if (bot.pathIndex >= bot.path.length) return [gx, gz];
  const node = nav.waypoints[bot.path[bot.pathIndex]];
  return [node.x, node.z];
}

/**
 * First node to walk to on a new route: the node the bot can see (within the graph's start
 * radius), scored by the straight walk to it plus the shortest graph distance from it to the
 * goal node. This lets the bot step back onto the better end of a leg it stands beside.
 */
function bestStartNode(map: GameMap, bx: number, by: number, bz: number, to: number): number {
  const nav = map.nav;
  const nodes = nav.waypoints;
  let best = nearestNode(nav, bx, by, bz);
  let bestCost = Infinity;
  const dist = navDistances(nav, to);
  for (let i = 0; i < nodes.length; i++) {
    const w = nodes[i];
    const first = Math.hypot(w.x - bx, w.z - bz);
    // Start nodes must sit on the bot's own level; anything higher is climbed through the graph.
    if (first > nav.startRadius || Math.abs(w.y - by) > 0.9) continue;
    if (!Number.isFinite(dist[i])) continue;
    const cost = first + dist[i];
    if (cost >= bestCost) continue;
    // Run 2.11: the first leg is a straight walk, so the whole body must fit along it. The thin
    // line-of-sight test missed pole corners and wall edges, and a bot that picked such a start
    // node jammed on the corner (stuck, same path again). A node that fails is skipped; if none
    // passes, best stays the bot's own node (from), which needs no start leg.
    if (first > 0.05 && !straightWalkClear(map, bx, by, bz, w.x, w.y, w.z)) continue;
    bestCost = cost;
    best = i;
  }
  return best;
}

function pickCoverNode(sim: SimulationState, bot: BotState, tx: number, ty: number, tz: number, targetLive: boolean): number {
  const map = sim.map;
  const nav = map.nav;
  const nodes = nav.waypoints;
  let best = -1;
  let bestCost = Infinity;
  for (let i = 0; i < nodes.length; i++) {
    const w = nodes[i];
    const fromBot = Math.hypot(w.x - bot.x, w.z - bot.z);
    if (fromBot > nav.coverRadius) continue;
    const dp = Math.hypot(w.x - tx, w.z - tz);
    if (dp < 7 && Math.abs(w.y - ty) < 2) continue;
    if (targetLive && hasLineOfSight(map, w.x, w.y + 1.45, w.z, tx, ty + 1.2, tz)) continue;
    const cost = fromBot + Math.abs(w.y - bot.y) * 2;
    if (cost < bestCost) {
      bestCost = cost;
      best = i;
    }
  }
  return best >= 0 ? best : nearestNode(nav, bot.x, bot.y, bot.z);
}

/* ------------------------------ combat ------------------------------ */

function startReload(bot: BotState, ctx: BotContext): void {
  const weapon = weaponById(bot.weaponId);
  if (bot.reloading || bot.ammo >= weapon.magSize || bot.reserve <= 0) return;
  bot.reloading = true;
  bot.reloadTimer = weapon.reloadTime;
  bot.burstLeft = 0;
  const firstCue = reloadCuesFor(weapon.id)[0];
  if (firstCue) ctx.cue(firstCue.sfx, bot.x, bot.z);
}

interface TargetPoint {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  bottom: number;
  top: number;
  /** Run 2.8 head hitbox: radius and vertical band of the head cylinder. */
  headRadius: number;
  headBottom: number;
  headTop: number;
  alive: boolean;
}

/** Current aim point and hit cylinder for a bot's target ("player" or another bot). */
function targetPoint(sim: SimulationState, target: BotState | "player" | null): TargetPoint | null {
  if (target === null) return null;
  if (target === "player") {
    const p = sim.player;
    return {
      x: p.x,
      y: p.y + 1.15 - 0.4 * p.crouchBlend,
      z: p.z,
      vx: p.vx,
      vz: p.vz,
      radius: BOT_CONFIG.playerHitRadius,
      bottom: p.y + 0.15,
      top: p.y + lerp(1.8, 1.12, p.crouchBlend),
      headRadius: PLAYER_HEAD_RADIUS,
      headBottom: p.y + lerp(PLAYER_HEAD_BOTTOM_STAND, PLAYER_HEAD_BOTTOM_CROUCH, p.crouchBlend),
      headTop: p.y + lerp(PLAYER_HEAD_TOP_STAND, PLAYER_HEAD_TOP_CROUCH, p.crouchBlend),
      alive: !p.dead,
    };
  }
  return {
    x: target.x,
    y: target.y + 1.15,
    z: target.z,
    vx: target.vx,
    vz: target.vz,
    radius: BOT_TARGET_RADIUS,
    bottom: target.y + BOT_TARGET_BOTTOM,
    top: target.y + BOT_TARGET_TOP,
    headRadius: BOT_HEAD_RADIUS,
    headBottom: target.y + BOT_HEAD_BOTTOM,
    headTop: target.y + BOT_HEAD_TOP,
    alive: target.active,
  };
}

function fireBotShot(sim: SimulationState, bot: BotState, target: BotState | "player", ctx: BotContext, onRun = false): void {
  const cfg = BOT_CONFIG;
  const weapon = weaponById(bot.weaponId);
  const ai = WEAPON_AI[weapon.id] ?? WEAPON_AI.rifle;
  const tp = targetPoint(sim, target);
  if (!tp) return;
  bot.ammo -= 1;
  bot.burstLeft -= 1;
  bot.fireCooldown = weapon.fireInterval;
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

  // Aim at the target's torso. Error grows with distance and with how fast the target moves.
  const tx = tp.x - eyeX;
  const ty = tp.y - eyeY;
  const tz = tp.z - eyeZ;
  const range = Math.hypot(tx, ty, tz) || 1;
  const moveSpeed = Math.hypot(tp.vx, tp.vz);
  const runErr = onRun ? cfg.runFireError : 0;
  const err = (cfg.aimErrorBase * ai.aimScale + cfg.aimErrorPerMeter * range + cfg.aimErrorPerMoveSpeed * moveSpeed + runErr);
  const baseYaw = Math.atan2(-tx, -tz);
  const basePitch = Math.atan2(ty, Math.hypot(tx, tz));
  const yaw = baseYaw + (ctx.rand() * 2 - 1) * err;
  const pitch = clamp(basePitch + (ctx.rand() * 2 - 1) * err, -0.9, 0.9);

  // Scattergun: every pellet gets its own small cone; other guns fire one round.
  const pellets = Math.max(1, weapon.pellets);
  const pelletSpread = pellets > 1 ? weapon.spreadHip * 0.55 : 0;
  let totalDamage = 0;
  let dirXAcc = 0;
  let dirZAcc = 0;
  let hitPoint: { x: number; y: number; z: number } | null = null;
  let hitAnyTarget = false;
  let hitHeadAny = false;

  for (let i = 0; i < pellets; i++) {
    const yawP = yaw + (pellets > 1 ? (ctx.rand() * 2 - 1) * pelletSpread : 0);
    const pitchP = clamp(pitch + (pellets > 1 ? (ctx.rand() * 2 - 1) * pelletSpread : 0), -0.9, 0.9);
    const dx = -Math.sin(yawP) * Math.cos(pitchP);
    const dy = Math.sin(pitchP);
    const dz = -Math.cos(yawP) * Math.cos(pitchP);

    // Same hitscan rules as the player's weapons: solids and ground stop the round first.
    let bestT = weapon.range;
    for (const s of sim.map.solids) {
      const t = rayAABB(eyeX, eyeY, eyeZ, dx, dy, dz, s, bestT);
      if (t < bestT) bestT = t;
    }
    if (dy < -1e-6) {
      const groundT = -eyeY / dy;
      if (groundT > 0 && groundT < bestT) bestT = groundT;
    }
    let hitTarget = false;
    let hitHead = false;
    if (tp.alive) {
      const prevT = bestT;
      const t = rayCylinder(eyeX, eyeY, eyeZ, dx, dy, dz, tp.x, tp.z, tp.radius, tp.bottom, tp.top, prevT);
      const th = rayCylinder(eyeX, eyeY, eyeZ, dx, dy, dz, tp.x, tp.z, tp.headRadius, tp.headBottom, tp.headTop, prevT);
      const tMin = Math.min(t, th);
      if (tMin < prevT) {
        bestT = tMin;
        hitTarget = true;
        hitHead = Number.isFinite(th);
      }
    }
    if (i === 0 || hitTarget) hitPoint = { x: eyeX + dx * bestT, y: eyeY + dy * bestT, z: eyeZ + dz * bestT };
    if (hitTarget) hitAnyTarget = true;
    if (hitTarget) {
      const falloffT = clamp((bestT - weapon.falloffStart) / Math.max(0.01, weapon.falloffEnd - weapon.falloffStart), 0, 1);
      let dmg = weapon.damage * lerp(1, weapon.minDamageMult, falloffT);
      // Run 2.8 bot headshots: Marksman headshot = 200 damage (instant knockout); every other
      // weapon doubles the pellet damage.
      if (hitHead) {
        dmg = weapon.id === "marksman" ? MARKSMAN_HEADSHOT_DAMAGE : dmg * 2;
        hitHeadAny = true;
      }
      totalDamage += dmg;
      const hl = Math.hypot(dx, dz) || 1;
      dirXAcc += dx / hl;
      dirZAcc += dz / hl;
    }
  }

  const end = hitPoint ?? { x: eyeX - Math.sin(yaw) * weapon.range, y: eyeY, z: eyeZ - Math.cos(yaw) * weapon.range };
  sim.events.push({ type: "muzzle", x: muzzleX, y: muzzleY, z: muzzleZ, weapon: weapon.id, bot: true, botId: bot.id });
  sim.events.push({
    type: "tracer",
    fromX: muzzleX,
    fromY: muzzleY,
    fromZ: muzzleZ,
    toX: end.x,
    toY: end.y,
    toZ: end.z,
    color: weapon.tracer,
    width: weapon.tracerWidth,
    hit: hitAnyTarget ? "bot" : hitPoint ? "world" : "miss",
    bot: true,
    botId: bot.id,
  });
  ctx.cue(weapon.fireSfx, bot.x, bot.z);

  if (totalDamage > 0) {
    if (target === "player") ctx.damagePlayer(totalDamage, bot.x, bot.z, bot, { headshot: hitHeadAny });
    else ctx.damageBot(bot, target.id, totalDamage, dirXAcc || -Math.sin(yaw), dirZAcc || -Math.cos(yaw), weapon, { headshot: hitHeadAny });
  }
}

/* ------------------------------ Run 2.8: pickups and Capture the Flag ------------------------------ */

/** True while this bot carries the enemy flag. */
function botCarryingFlag(sim: SimulationState, bot: BotState): boolean {
  if (!sim.ctf) return false;
  const enemy: Team = bot.team === "red" ? "blue" : "red";
  const flag = sim.ctf.flags[enemy];
  return flag.state === "carried" && flag.carrier === bot.id;
}

interface BotGoal {
  x: number;
  y: number;
  z: number;
}

/**
 * Run 2.11: the pickup a bot has committed to (pickup id). A bot starts on the nearest needed
 * pickup within PICKUPS.botSeekRange straight-line metres and keeps walking to it until it is
 * collected, no longer needed, or out of PICKUP_COMMIT_DROP metres. Without the commit a pickup
 * across a block (close on a straight line, long walk around) fell out of the 24 m range in the
 * middle of the detour: the bot went back to patrol, saw it again, and paced at the 24 m line.
 */
const botPickupTarget = new WeakMap<BotState, number>();
/** Straight-line distance at which a committed pickup goal is dropped (m). */
const PICKUP_COMMIT_DROP = 48;

/** Nearest active pickup this bot would use (health, shield, ammo) within reach, else null. */
function botPickupGoal(sim: SimulationState, bot: BotState): BotGoal | null {
  const weapon = weaponById(bot.weaponId);
  const needed = (pk: PickupState): boolean =>
    pk.active && botNeedsPickup(pk.kind, bot.hp, bot.shield, bot.ammo, bot.reserve, weapon.magSize);
  const committedId = botPickupTarget.get(bot);
  if (committedId !== undefined) {
    const pk = sim.pickups.find((p) => p.id === committedId);
    if (pk && needed(pk) && Math.hypot(pk.x - bot.x, pk.z - bot.z) < PICKUP_COMMIT_DROP) {
      return { x: pk.x, y: pk.y, z: pk.z };
    }
  }
  let best: PickupState | null = null;
  let bestDist: number = PICKUPS.botSeekRange;
  for (const pk of sim.pickups) {
    if (!needed(pk)) continue;
    const d = Math.hypot(pk.x - bot.x, pk.z - bot.z);
    if (d < bestDist) {
      bestDist = d;
      best = pk;
    }
  }
  if (best === null) {
    botPickupTarget.delete(bot);
    return null;
  }
  botPickupTarget.set(bot, best.id);
  return { x: best.x, y: best.y, z: best.z };
}

/**
 * Capture the Flag goal for a bot: carriers run their flag home; defenders guard the own flag
 * (or chase the enemy carrier / touch a dropped flag to return it); escorts hover ahead of the
 * team's carrier; attackers go for the enemy flag (or support the carrier on the way home).
 */
function ctfBotGoal(sim: SimulationState, bot: BotState): BotGoal | null {
  const ctf = sim.ctf;
  if (!ctf) return null;
  const own = bot.team;
  const enemy: Team = own === "red" ? "blue" : "red";
  const ownFlag = ctf.flags[own];
  const enemyFlag = ctf.flags[enemy];
  const homeOwn = ctf.home[own];
  if (enemyFlag.state === "carried" && enemyFlag.carrier === bot.id) {
    return { x: homeOwn.x, y: homeOwn.y, z: homeOwn.z };
  }
  const allyCarrier = (): BotGoal | null => {
    if (enemyFlag.state !== "carried") return null;
    if (enemyFlag.carrier === "player" && sim.team === own && !sim.player.dead) {
      return { x: sim.player.x, y: sim.player.y, z: sim.player.z };
    }
    if (typeof enemyFlag.carrier === "number") {
      const c = sim.bots[enemyFlag.carrier];
      if (c && c.active && c.team === own) return { x: c.x, y: c.y, z: c.z };
    }
    return null;
  };
  if (bot.ctfRole === "defend") {
    if (ownFlag.state === "dropped") return { x: ownFlag.x, y: ownFlag.y, z: ownFlag.z };
    if (ownFlag.state === "carried") {
      if (ownFlag.carrier === "player" && sim.team === enemy && !sim.player.dead) {
        return { x: sim.player.x, y: sim.player.y, z: sim.player.z };
      }
      if (typeof ownFlag.carrier === "number") {
        const c = sim.bots[ownFlag.carrier];
        if (c && c.active && c.team === enemy) return { x: c.x, y: c.y, z: c.z };
      }
    }
    return { x: homeOwn.x, y: homeOwn.y, z: homeOwn.z };
  }
  const ally = allyCarrier();
  if (bot.ctfRole === "escort") {
    if (ally) {
      const dx = homeOwn.x - ally.x;
      const dz = homeOwn.z - ally.z;
      const d = Math.hypot(dx, dz) || 1;
      return { x: ally.x + (dx / d) * 2.4, y: ally.y, z: ally.z + (dz / d) * 2.4 };
    }
    return { x: enemyFlag.x, y: enemyFlag.y, z: enemyFlag.z };
  }
  // Attack (and any unknown role): take the enemy flag; if a team mate already carries it, screen.
  if (ally) return { x: (ally.x + homeOwn.x) * 0.5, y: ally.y, z: (ally.z + homeOwn.z) * 0.5 };
  return { x: enemyFlag.x, y: enemyFlag.y, z: enemyFlag.z };
}

/* ------------------------------ fixed-step update ------------------------------ */

/**
 * Aimed burst fire at the current target. Returns true when the target is in sight, targetable
 * and in weapon range (`fireRange` cap): only then does the bot aim at it and, once its reaction
 * time and reload allow and it faces the target (within `fireFacingAngle`), fire a burst. The
 * caller owns what aiming means: the attack branch turns and strafes with `onRun` false (the
 * weapon's full aimed burst); Capture the Flag runners and carriers pass `onRun` true and keep
 * running their flag goal while firing (1-2 round bursts, longer pauses, and the extra spread
 * in `fireBotShot`).
 */
function fireBurst(
  sim: SimulationState,
  bot: BotState,
  ctx: BotContext,
  target: BotState | "player" | null,
  targetable: boolean,
  sees: boolean,
  tp: TargetPoint | null,
  dist: number,
  weapon: WeaponDef,
  aimYaw: number,
  onRun: boolean,
): boolean {
  if (!sees || !targetable || !tp || dist > Math.min(BOT_CONFIG.fireRange, weapon.range)) return false;
  if (bot.reactionTimer > 0 || bot.reloading) return true;
  const ai = WEAPON_AI[weapon.id] ?? WEAPON_AI.rifle;
  const burstMin = onRun ? Math.min(ai.burstMin, 1) : ai.burstMin;
  const burstMax = onRun ? Math.min(ai.burstMax, 2) : ai.burstMax;
  const pauseMin = onRun ? ai.pauseMin * BOT_CONFIG.runPauseMult : ai.pauseMin;
  const pauseMax = onRun ? ai.pauseMax * BOT_CONFIG.runPauseMult : ai.pauseMax;
  const facingErr = Math.abs(wrapAngle(aimYaw - bot.yaw));
  if (bot.burstLeft <= 0 && bot.burstPauseTimer <= 0 && facingErr <= BOT_CONFIG.fireFacingAngle) {
    if (bot.ammo <= 0) startReload(bot, ctx);
    else bot.burstLeft = burstMin + Math.floor(ctx.rand() * (burstMax - burstMin + 1));
  }
  if (bot.burstLeft > 0 && bot.fireCooldown <= 0 && facingErr <= BOT_CONFIG.fireFacingAngle) {
    if (bot.ammo <= 0) {
      startReload(bot, ctx);
    } else {
      fireBotShot(sim, bot, target as BotState | "player", ctx, onRun);
      if (bot.burstLeft <= 0) {
        bot.burstPauseTimer = pauseMin + ctx.rand() * (pauseMax - pauseMin);
      }
    }
  }
  return true;
}

/** Step every bot in the match, in id order. */
export function stepBots(sim: SimulationState, dt: number, ctx: BotContext): void {
  for (const bot of sim.bots) stepBot(sim, bot, dt, ctx);
}

function stepBot(sim: SimulationState, bot: BotState, dt: number, ctx: BotContext): void {
  const cfg = BOT_CONFIG;
  const p = sim.player;
  bot.prevX = bot.x;
  bot.prevY = bot.y;
  bot.prevZ = bot.z;
  if (!bot.active) return;

  const startX = bot.x;
  const startZ = bot.z;

  bot.fireCooldown = Math.max(0, bot.fireCooldown - dt);
  bot.muzzleKick = Math.max(0, bot.muzzleKick - dt * 10);
  bot.alertTimer = Math.max(0, bot.alertTimer - dt);
  bot.reactionTimer = Math.max(0, bot.reactionTimer - dt);
  bot.burstPauseTimer = Math.max(0, bot.burstPauseTimer - dt);
  bot.retreatCooldown = Math.max(0, bot.retreatCooldown - dt);
  bot.stunTimer = Math.max(0, bot.stunTimer - dt);

  // External shove (Debate Mic, Filibuster Beam): slide with capsule collision, then fade.
  if (bot.knockVX !== 0 || bot.knockVZ !== 0) {
    slideBot(sim, bot, bot.knockVX * dt, bot.knockVZ * dt, false);
    const decay = Math.exp(-BOT_KNOCK_DAMP * dt);
    bot.knockVX *= decay;
    bot.knockVZ *= decay;
    if (Math.hypot(bot.knockVX, bot.knockVZ) < 0.08) {
      bot.knockVX = 0;
      bot.knockVZ = 0;
    }
  }

  // Celebration emote after a knockout or a district capture: stand still for the whole clip.
  if (bot.emote !== null) {
    bot.seesPlayer = false;
    bot.burstLeft = 0;
    bot.aiming = false;
    bot.reloading = false;
    bot.emoteTimer -= dt;
    if (bot.emoteTimer <= 0) {
      bot.emote = null;
      bot.emoteTimer = 0;
    }
    bot.sprinting = false;
    moveBot(sim, bot, 0, 0, dt);
    bot.speed = Math.hypot(bot.vx, bot.vz);
    syncAnchor(bot);
    return;
  }

  // Sleepy Grenade: nap in place.
  if (bot.sleepTimer > 0) {
    bot.seesPlayer = false;
    bot.hasTarget = false;
    bot.burstLeft = 0;
    bot.aiming = false;
    bot.sprinting = false;
    moveBot(sim, bot, 0, 0, dt);
    bot.speed = Math.hypot(bot.vx, bot.vz);
    syncAnchor(bot);
    return;
  }

  // Staggered by the Debate Mic or held in the Filibuster Beam: no steering, no shooting.
  if (bot.stunTimer > 0) {
    bot.burstLeft = 0;
    bot.aiming = false;
    bot.sprinting = false;
    moveBot(sim, bot, 0, 0, dt);
    bot.speed = Math.hypot(bot.vx, bot.vz);
    syncAnchor(bot);
    return;
  }

  if (bot.reloading) {
    bot.reloadTimer -= dt;
    if (bot.reloadTimer <= 0) {
      const weapon = weaponById(bot.weaponId);
      const need = weapon.magSize - bot.ammo;
      const take = Math.min(need, bot.reserve);
      bot.ammo += take;
      bot.reserve -= take;
      bot.reloading = false;
      bot.reloadTimer = 0;
      const cues = reloadCuesFor(weapon.id);
      const lastCue = cues[cues.length - 1];
      if (lastCue) ctx.cue(lastCue.sfx, bot.x, bot.z);
    }
  }

  // --- Perception: nearest targetable enemy (the player or an opposing bot) in view with LOS.
  const eyeY = bot.y + BOT_EYE;
  const fwdX = -Math.sin(bot.yaw);
  const fwdZ = -Math.cos(bot.yaw);
  const viewRange = cfg.viewRange;
  const alerted = bot.alertTimer > 0;
  const candidates: Array<{ kind: BotState | "player"; score: number }> = [];
  const consider = (kind: BotState | "player", x: number, z: number, torsoY: number): void => {
    const dx = x - bot.x;
    const dz = z - bot.z;
    const dist = Math.hypot(dx, dz);
    if (dist > viewRange) return;
    const toX = dist > 1e-4 ? dx / dist : 1;
    const toZ = dist > 1e-4 ? dz / dist : 0;
    if (!alerted && fwdX * toX + fwdZ * toZ < cfg.viewConeCos) return;
    // A bot that was just shot keeps hunting the shooter even without LOS for a moment.
    if (!hasLineOfSight(sim.map, bot.x, eyeY, bot.z, x, torsoY, z)) return;
    let score = dist;
    if (kind === "player" ? bot.targetPlayer : bot.targetBotId === kind.id) score -= 4;
    candidates.push({ kind, score });
  };

  // The player is only an enemy of rival bots, and only while targetable.
  if (bot.team !== sim.team) {
    if (!p.dead && p.spawnProtect <= 0 && p.redactedTimer <= 0) {
      consider("player", p.x, p.z, p.y + 1.15 - 0.4 * p.crouchBlend);
    }
  }
  for (const other of sim.bots) {
    if (other === bot || other.team === bot.team || !other.active) continue;
    consider(other, other.x, other.z, other.y + 1.15);
  }
  let found: BotState | "player" | null = null;
  let foundScore = Infinity;
  for (const c of candidates) {
    if (c.score < foundScore) {
      foundScore = c.score;
      found = c.kind;
    }
  }

  const sees = found !== null;
  const sameTargetAsBefore =
    found === null
      ? false
      : found === "player"
        ? bot.targetPlayer
        : !bot.targetPlayer && bot.targetBotId === found.id;
  bot.seesPlayer = found === "player";

  if (found !== null) {
    if (!sameTargetAsBefore) bot.reactionTimer = cfg.reactionTime;
    bot.targetPlayer = found === "player";
    bot.targetBotId = found === "player" ? -1 : found.id;
    bot.hasTarget = true;
    bot.lostSightTimer = 0;
    if (found === "player") {
      bot.lastSeenX = p.x;
      bot.lastSeenY = p.y;
      bot.lastSeenZ = p.z;
    } else {
      bot.lastSeenX = found.x;
      bot.lastSeenY = found.y;
      bot.lastSeenZ = found.z;
    }
  } else if (bot.hasTarget) {
    bot.lostSightTimer += dt;
    if (bot.lostSightTimer >= cfg.loseSightTime) {
      bot.hasTarget = false;
      bot.burstLeft = 0;
    }
  }

  // Current target object (may be out of sight while chasing the last seen spot).
  let target: BotState | "player" | null = bot.targetPlayer
    ? "player"
    : bot.targetBotId >= 0
      ? sim.bots[bot.targetBotId] ?? null
      : null;
  let targetLive = target === "player" ? !p.dead : target !== null && target.active;
  // A knocked-out target ends the hunt at once; the bot picks a new target or goes back to patrol.
  if (target !== null && !targetLive) {
    bot.hasTarget = false;
    bot.burstLeft = 0;
    bot.targetPlayer = false;
    bot.targetBotId = -1;
    target = null;
    targetLive = false;
  }
  const targetable = targetLive && !(target === "player" && (p.spawnProtect > 0 || p.redactedTimer > 0));
  const tp = targetPoint(sim, target);
  const dist = tp ? Math.hypot(tp.x - bot.x, tp.z - bot.z) : Infinity;
  const toX = tp && dist > 1e-4 ? (tp.x - bot.x) / dist : 1;
  const toZ = tp && dist > 1e-4 ? (tp.z - bot.z) / dist : 0;
  const weapon = weaponById(bot.weaponId);

  // --- State choice.
  // Run 2.18: a bot with no ammo left anywhere (magazine and reserve empty) does not stand
  // and strafe: it chases, and the chase branch diverts it to a needed pickup when one is near.
  const dry = bot.ammo <= 0 && bot.reserve <= 0 && !bot.reloading;
  // Run 2.19: a flag carrier runs straight home (the patrol branch steers its Capture the Flag goal)
  // and never stops to fight or take cover.
  const carrying = sim.ctf !== null && botCarryingFlag(sim, bot);
  // Run 2.8: refresh the Capture the Flag role (skirmish maps use "skirmish").
  bot.ctfRole = ctfRoleForSlot(bot.slot, sim.ctf !== null);
  if (!carrying && bot.mode !== "retreat" && bot.hp < cfg.retreatHp && bot.retreatCooldown <= 0 && bot.hasTarget && tp && targetLive) {
    bot.mode = "retreat";
    bot.retreatNode = pickCoverNode(sim, bot, tp.x, tp.y, tp.z, targetLive);
    bot.coverHoldTimer = cfg.coverHoldTime;
    bot.path = [];
    bot.pathGoal = -1;
    bot.burstLeft = 0;
  }
  if (carrying) {
    bot.mode = "patrol";
  } else if (bot.mode !== "retreat") {
    // Run 2.19: in Capture the Flag an attacker or escort keeps running to the flag and only stops
    // to fight an enemy within flagFightRange. Before this, any enemy in sight pulled the whole
    // squad into a mid-map brawl and no bot ever reached the enemy flag (0 captures in 40 s and
    // 60 s probes). Run 2.20: runners and carriers also fire on the run (patrol branch). Outside
    // CTF the roles are "skirmish".
    const runner = bot.ctfRole === "attack" || bot.ctfRole === "escort";
    const fight = !runner || dist <= cfg.flagFightRange;
    if (fight && sees && dist <= cfg.attackEnterRange && !dry) bot.mode = "attack";
    else if (fight && (sees || bot.hasTarget)) bot.mode = "chase";
    else bot.mode = "patrol";
  }

  // --- Per-state steering, facing and fire control.
  let wishX = 0;
  let wishZ = 0;
  let speed = 0;
  let desiredYaw: number | null = null;
  let aiming = false;
  let sprinting = false;
  let hop = false;
  const slow = bot.slowTimer > 0 ? cfg.slowSpeedMult : 1;

  // Run 2.18: a bot that is hurt, low on shield or out of ammo breaks off the fight to grab a
  // needed pickup within reach (it sprints there and picks the fight back up once it has it).
  const needed = botPickupGoal(sim, bot);
  const pickupBreak =
    !carrying &&
    needed !== null &&
    Math.hypot(needed.x - bot.x, needed.z - bot.z) <= cfg.pickupBreakRange &&
    (bot.hp < cfg.pickupBreakHp || bot.shield < cfg.pickupBreakShield || dry);

  if (pickupBreak && needed) {
    [wishX, wishZ] = goalDirection(sim.map, bot, needed.x, needed.z, needed.y, bot.stuckTimer < 0.3);
    speed = cfg.sprintSpeed;
    sprinting = true;
  } else if (bot.mode === "attack") {
    aiming = true;
    const aimYaw = Math.atan2(-toX, -toZ);
    desiredYaw = aimYaw;

    // Evasive hop: while fighting, a grounded bot jumps on a timer to break the target's aim.
    bot.hopTimer -= dt;
    if (bot.hopTimer <= 0) {
      bot.hopTimer = cfg.hopMinTime + ctx.rand() * (cfg.hopMaxTime - cfg.hopMinTime);
      if (bot.grounded) hop = true;
    }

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

    fireBurst(sim, bot, ctx, target, targetable, sees, tp, dist, weapon, aimYaw, false);
  } else if (bot.mode === "chase") {
    const seenPoint = sees ? tp : null;
    // Run 2.18: no ammo at all (magazine and reserve empty): run for the needed pickup, which for
    // a dry bot is the ammo pickup `botPickupGoal` picked above.
    const dryPickup = dry ? needed : null;
    const gx = dryPickup ? dryPickup.x : seenPoint ? seenPoint.x : bot.lastSeenX;
    const gz = dryPickup ? dryPickup.z : seenPoint ? seenPoint.z : bot.lastSeenZ;
    const gy = dryPickup ? dryPickup.y : seenPoint ? seenPoint.y - 1.15 : bot.lastSeenY;
    [wishX, wishZ] = goalDirection(sim.map, bot, gx, gz, gy, (dryPickup !== null || seenPoint !== null) && bot.stuckTimer < 0.3);
    // Sprint to close the gap or get back to the fight: the bot fires from attack range, not here.
    speed = cfg.sprintSpeed;
    sprinting = true;
    if (sees && tp) {
      aiming = true;
      desiredYaw = Math.atan2(-toX, -toZ);
    } else if (bot.alertTimer > 0 && tp) {
      // Shot from outside sight: keep facing the shooter while hunting.
      desiredYaw = Math.atan2(-toX, -toZ);
    }
    if (!bot.reloading && bot.ammo < weapon.magSize * 0.5 && bot.reserve > 0 && !sees) startReload(bot, ctx);
  } else if (bot.mode === "retreat") {
    const nav = sim.map.nav;
    const node = nav.waypoints[bot.retreatNode] ?? nav.waypoints[nearestNode(nav, bot.x, bot.y, bot.z)];
    const dNode = Math.hypot(node.x - bot.x, node.z - bot.z);
    const atCover = dNode <= 0.8 && Math.abs(node.y - bot.y) <= 1.2;
    if (!atCover && bot.coverHoldTimer > 0) {
      [wishX, wishZ] = goalDirection(sim.map, bot, node.x, node.z, node.y, bot.stuckTimer < 0.3);
      speed = cfg.sprintSpeed;
      sprinting = true;
      // Hold the timer until the bot reaches the cover node.
      bot.coverHoldTimer = cfg.coverHoldTime;
    } else {
      // In cover: keep facing the threat and wait out the cooldown.
      aiming = dist > 0.1;
      if (aiming && tp) {
        const fx = sees ? toX : bot.lastSeenX - bot.x;
        const fz = sees ? toZ : bot.lastSeenZ - bot.z;
        if (Math.hypot(fx, fz) > 0.1) desiredYaw = Math.atan2(-fx, -fz);
      }
      if (!bot.reloading && bot.ammo < weapon.magSize && bot.reserve > 0) startReload(bot, ctx);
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
    // Run 2.8: a bot that needs health, shield or ammo makes for the nearest active pickup.
    // In Capture the Flag the squad runs its role goal (attack / defend / escort / carrier home).
    // Run 2.19: a flag carrier ignores pickups and keeps running home until it scores.
    const pickup = carrying ? null : needed;
    const ctfGoal = sim.ctf ? ctfBotGoal(sim, bot) : null;
    const goal = pickup ?? ctfGoal;
    if (goal) {
      const holdDist = ctfGoal && !pickup && bot.ctfRole === "defend" ? 2.8 : 1.0;
      const onStation = Math.hypot(goal.x - bot.x, goal.z - bot.z) < holdDist && Math.abs(goal.y - bot.y) < 1.5;
      if (!onStation) {
        [wishX, wishZ] = goalDirection(sim.map, bot, goal.x, goal.z, goal.y, (pickup !== null || carrying) && bot.stuckTimer < 0.3);
        // Sprint to a pickup or a Capture the Flag goal (carrying, attacking, defending, escorting);
        // idle patrol stops stay at a walk. The carrier penalty applies below, as it does to the player.
        const urgent = pickup !== null || carrying || ctfGoal !== null;
        speed = urgent ? cfg.sprintSpeed : cfg.patrolSpeed * 1.35;
        sprinting = urgent;
      } else if (ctfGoal && bot.ctfRole === "defend" && sim.ctf) {
        // On guard: face the enemy HQ so an incoming carrier is met head-on.
        const eh = sim.ctf.home[bot.team === "red" ? "blue" : "red"];
        const mx = eh.x - bot.x;
        const mz = eh.z - bot.z;
        if (Math.hypot(mx, mz) > 0.1) desiredYaw = Math.atan2(-mx, -mz);
      }
      if (!bot.reloading && bot.ammo < weapon.magSize * 0.5 && bot.reserve > 0) startReload(bot, ctx);
      // Run 2.20: Capture the Flag runners and carriers fire at an enemy they see in weapon range
      // while they keep running their flag goal (onRun true: short bursts and extra spread). Only
      // the aim turns to the target; the route and sprint speed stay (the run never stops or
      // strafes for the fight).
      if (sim.ctf && ctfGoal && pickup === null) {
        const runAimYaw = Math.atan2(-toX, -toZ);
        if (fireBurst(sim, bot, ctx, target, targetable, sees, tp, dist, weapon, runAimYaw, true)) {
          desiredYaw = runAimYaw;
          aiming = true;
        }
      }
    } else {
      // Patrol between districts along the waypoint graph, spread across the squad.
      const route = sim.map.nav.patrolRoute;
      const len = Math.max(1, route.length);
      let stop = sim.map.nav.waypoints[route[bot.patrolIndex % len]];
      if (Math.hypot(stop.x - bot.x, stop.z - bot.z) < 1.6 && Math.abs(stop.y - bot.y) < 1.3) {
        bot.patrolIndex = (bot.patrolIndex + bot.patrolStride) % len;
        bot.path = [];
        bot.pathGoal = -1;
        stop = sim.map.nav.waypoints[route[bot.patrolIndex % len]];
      }
      // Each bot walks to its own side of the stop so squad mates fan out.
      const lateral = 1.1;
      const ox = Math.cos(bot.id * 2.399 + 0.7) * lateral;
      const oz = Math.sin(bot.id * 2.399 + 0.7) * lateral;
      [wishX, wishZ] = goalDirection(sim.map, bot, stop.x + ox, stop.z + oz, stop.y, false);
      speed = cfg.patrolSpeed;
      if (!bot.reloading && bot.ammo < weapon.magSize * 0.5 && bot.reserve > 0) startReload(bot, ctx);
    }
  }

  // Run 2.8: flag carriers move slower (same multiplier as the player's carrier penalty).
  if (carrying) speed *= CTF.carrierSpeedMult;

  // Facing: the target while fighting or alert, otherwise the direction of travel.
  if (desiredYaw === null && speed > 0.05) desiredYaw = Math.atan2(-wishX, -wishZ);
  if (desiredYaw !== null) {
    turnToward(bot, desiredYaw, bot.mode === "patrol" ? cfg.patrolTurnRate : cfg.turnRate, dt);
  }
  bot.aiming = aiming;
  bot.pitch = 0;

  // Vault hop: blocked by a low obstacle while trying to move (kerb, crate, planter), a grounded
  // bot jumps so its feet clear the step-up lip and it can carry on. A failed hop waits a moment
  // before the next try, so a bot never bounces against a wall.
  if (!hop && bot.mode !== "attack" && bot.grounded && speed > 0.5 && bot.blockedTimer >= cfg.hopBlockedTime) {
    hop = true;
    bot.blockedTimer = -cfg.hopRetryTime;
  }

  moveBot(sim, bot, wishX * speed * slow, wishZ * speed * slow, dt, hop);
  bot.speed = Math.hypot(bot.vx, bot.vz);
  bot.sprinting = sprinting && bot.grounded;

  // Stuck detection: if a full step moved far less than asked, try a new route or strafe side.
  if (speed > 0.1) {
    const moved = Math.hypot(bot.x - startX, bot.z - startZ);
    if (moved < speed * slow * dt * 0.25) {
      bot.stuckTimer += dt;
      bot.blockedTimer = Math.min(1, bot.blockedTimer + dt);
      if (bot.stuckTimer > 0.5 && bot.mode !== "attack") {
        bot.path = [];
        bot.pathGoal = -1;
        bot.stuckTimer = 0;
      }
    } else {
      bot.stuckTimer = Math.max(0, bot.stuckTimer - dt * 2);
      bot.blockedTimer = Math.min(0, bot.blockedTimer);
    }
  } else {
    bot.stuckTimer = 0;
    bot.blockedTimer = Math.min(0, bot.blockedTimer);
  }

  syncAnchor(bot);
}

/** Fallback rifle used when a bot has no weapon id (not used in the 5v5 roster). */
