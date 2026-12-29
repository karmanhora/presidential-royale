import type { CampaignClass, Politician, Team } from "../data/roster";
import type { EmoteId } from "../data/emotes";
import type { SfxName } from "./audio/synth";
import type { GameMap } from "./maps/types";
import type { BannerKind, MemeItemId, PadId, TauntId } from "./meme";
import type { SpecialKind } from "./specials";
import type { MeleeSkinId, WeaponId } from "./weapons";

export type Vec3 = { x: number; y: number; z: number };

export interface CameraPose {
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  fov: number;
}

export interface TracerEvent {
  type: "tracer";
  fromX: number;
  fromY: number;
  fromZ: number;
  toX: number;
  toY: number;
  toZ: number;
  color: [number, number, number];
  width: number;
  /** True for the enemy bot's rifle; the renderer then starts the trace at the bot's muzzle. */
  bot?: boolean;
}

export interface BurstEvent {
  type: "burst";
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  count: number;
  team: Team;
  knockout: boolean;
}

export interface MuzzleEvent {
  type: "muzzle";
  x: number;
  y: number;
  z: number;
  weapon: WeaponId;
  /** True for the enemy bot's rifle. */
  bot?: boolean;
}

export interface HitmarkerEvent {
  type: "hitmarker";
  kind: "hit" | "knockout";
}

/** Sound cue published by the simulation. The audio layer alone decides how it sounds. */
export interface SfxEvent {
  type: "sfx";
  name: SfxName;
  /** World position for attenuation (optional). */
  x?: number;
  z?: number;
  /** Generic magnitude, e.g. landing speed. */
  value?: number;
}

/** One melee swing (visual slash / ribbon trail / hit flash). */
export interface MeleeEvent {
  type: "melee";
  skin: MeleeSkinId;
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirZ: number;
  hit: boolean;
  blindside: boolean;
  knockout: boolean;
}

/** Pork Barrel Launcher blast: big confetti burst and shockwave ring. */
export interface ExplosionEvent {
  type: "explosion";
  x: number;
  y: number;
  z: number;
  radius: number;
}

/** Character special activated (banner, sting and world cue). */
export interface SpecialEvent {
  type: "special";
  kind: SpecialKind;
  x: number;
  y: number;
  z: number;
}

/** An emote started on the taunt wheel. Audio plays the paired beat at (x, z). */
export interface EmoteEvent {
  type: "emote";
  id: EmoteId;
  name: string;
  x: number;
  y: number;
  z: number;
}

/** A neutral district finished its hold timer and flipped to the player's campaign. */
export interface CaptureEvent {
  type: "capture";
  district: string;
  x: number;
  z: number;
  serial: number;
}

export type SimEvent =
  | TracerEvent
  | BurstEvent
  | MuzzleEvent
  | HitmarkerEvent
  | SfxEvent
  | MeleeEvent
  | ExplosionEvent
  | SpecialEvent
  | EmoteEvent
  | CaptureEvent;

export interface PlayerState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  grounded: boolean;
  coyote: number;
  jumpBuffer: number;
  crouching: boolean;
  crouchBlend: number;
  sliding: boolean;
  slideTimer: number;
  slideDirX: number;
  slideDirZ: number;
  slideSpeed: number;
  sprinting: boolean;
  aiming: boolean;
  speed: number;
  /** Approval (HP): 100 max; the Mission Accomplished banner zone regenerates it. */
  hp: number;
  weaponSlot: 0 | 1;
  /** Loadout primary; slot 1 carries slot1Weapon (the primary, or the power weapon on pickup). */
  primaryWeapon: WeaponId;
  slot1Weapon: WeaponId;
  savedPrimaryAmmo: number;
  savedPrimaryReserve: number;
  ammo: [number, number];
  reserve: [number, number];
  /** Melee skin and swing state (works with any gun out). */
  meleeSkin: MeleeSkinId;
  meleeTimer: number;
  meleeCooldown: number;
  meleeHitDone: boolean;
  meleeSerial: number;
  /** Consecutive shots without a pause; the SMG sound rises in pitch with it. */
  fireStreak: number;
  /** Public Opinion meter (0-100) and the running character special. */
  opinion: number;
  specialTimer: number;
  specialLoop: number;
  specialSerial: number;
  fireCooldown: number;
  muzzleKick: number;
  reloading: boolean;
  reloadTimer: number;
  reloadOutSent: boolean;
  reloadInSent: boolean;
  swapToSlot: 0 | 1 | null;
  swapTimer: number;
  abilityTimer: number;
  cameraDist: number;
  /** Meme layer. */
  heldItem: MemeItemId | null;
  taunt: TauntId;
  tauntTimer: number;
  redactedTimer: number;
  shieldTimer: number;
  /** Seconds left on the Fact-Check Shield's blocked-hit flash. */
  shieldFlash: number;
  laserTimer: number;
  filibusterTimer: number;
  micFlash: number;
  /** Emote wheel: active emote, seconds left, cooldown after it ends, and a start counter. */
  emote: EmoteId | null;
  emoteTimer: number;
  emoteCooldown: number;
  emoteSerial: number;
  /** Run 2.0 match: knocked out, respawn countdown (3 s) and short spawn protection. */
  dead: boolean;
  respawnTimer: number;
  spawnProtect: number;
  /** Damage feedback: seconds left on the hit indicator and world direction toward the attacker. */
  hurtTimer: number;
  hurtDirX: number;
  hurtDirZ: number;
}

export interface DummyState {
  id: number;
  anchorX: number;
  anchorY: number;
  anchorZ: number;
  team: Team;
  facing: number;
  active: boolean;
  hp: number;
  maxHp: number;
  flashTimer: number;
  respawnTimer: number;
  spawnTimer: number;
  recoilX: number;
  recoilZ: number;
  recoilVX: number;
  recoilVZ: number;
  /** Sleepy Grenade nap timer. */
  sleepTimer: number;
  /** Red Tape slow timer (seconds left). */
  slowTimer: number;
  /** Orator fact-checked mark timer: drawn through walls for the player. */
  markTimer: number;
  /** Amtrak Joel shoulder-check cooldown per dummy. */
  bumpTimer: number;
}

export type BotMode = "patrol" | "chase" | "attack" | "retreat";

/**
 * Run 2.0: the single enemy bot. It extends DummyState so every weapon, melee swing, special,
 * projectile and meme item that already targets sim.dummies hits the bot with no extra code.
 */
export interface BotState extends DummyState {
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  grounded: boolean;
  mode: BotMode;
  seesPlayer: boolean;
  hasTarget: boolean;
  lostSightTimer: number;
  /** Counts down after the player damages the bot: it turns toward and hunts the player. */
  alertTimer: number;
  reactionTimer: number;
  fireCooldown: number;
  burstLeft: number;
  burstPauseTimer: number;
  reloading: boolean;
  reloadTimer: number;
  ammo: number;
  reserve: number;
  muzzleKick: number;
  aiming: boolean;
  strafeDir: 1 | -1;
  strafeTimer: number;
  stuckTimer: number;
  /** Waypoint indices still to walk (index 0 is where the path started). */
  path: number[];
  pathIndex: number;
  pathGoal: number;
  patrolIndex: number;
  retreatNode: number;
  retreatCooldown: number;
  coverHoldTimer: number;
  lastSeenX: number;
  lastSeenZ: number;
  speed: number;
  /** External shove from the Debate Mic and Filibuster Beam (m/s); slides the bot and fades each step. */
  knockVX: number;
  knockVZ: number;
  /** Seconds left staggered by the Debate Mic or held in the Filibuster Beam (no steering, no fire). */
  stunTimer: number;
}

export interface TapeZoneState {
  id: number;
  x: number;
  y: number;
  z: number;
  timer: number;
  maxTimer: number;
  /** Dummy the glob stuck to, or -1 for a ground / wall patch. */
  dummyId: number;
}

export interface ProjectileState {
  id: number;
  kind: "tape" | "barrel";
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuse: number;
  spin: number;
}

export interface PowerPadState {
  x: number;
  y: number;
  z: number;
  active: boolean;
  respawnTimer: number;
}

export interface MemePadState {
  id: PadId;
  label: string;
  x: number;
  y: number;
  z: number;
  item: MemeItemId | null;
  /** Index in PAD_ROTATION for the next item this pad will show. */
  nextIndex: number;
  respawnTimer: number;
  itemTimer: number;
}

export interface FeedEntry {
  id: number;
  line: string;
  team: Team;
}

export interface KnockoutBanner {
  serial: number;
  kind: BannerKind;
  timer: number;
  maxTimer: number;
}

export interface GrenadeState {
  active: boolean;
  flying: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuse: number;
  cloudTimer: number;
  cloudX: number;
  cloudZ: number;
}

/** Hold timer for one neutral district (captured once per match). */
export interface DistrictHold {
  id: string;
  label: string;
  hold: number;
  captured: boolean;
}

/** HUD flash when a district finishes its hold (campaign payout line: district capture). */
export interface CaptureFlash {
  serial: number;
  label: string;
  timer: number;
  maxTimer: number;
}

/** The rival bot noticed the player's emote: short deadpan bubble above its head. */
export interface BotReact {
  serial: number;
  text: string;
  timer: number;
  maxTimer: number;
}

export interface SimulationState {
  time: number;
  matchTimer: number;
  /** Active arena: solids, ramps, zones, spawns, pads, navigation and lighting all come from here. */
  map: GameMap;
  team: Team;
  politicianId: string;
  classId: CampaignClass["id"];
  baseFov: number;
  player: PlayerState;
  /** Every player-damageable target: just the bot since Run 2.0 (sim.dummies = [sim.bot]). */
  dummies: DummyState[];
  /** Run 2.0 1v1 match: the enemy bot and its side. */
  bot: BotState;
  botTeam: Team;
  botPoliticianId: string;
  /** Knockouts per side; first to targetScore wins (or the leader at time out). */
  score: Record<Team, number>;
  targetScore: number;
  winner: Team | null;
  matchOver: boolean;
  suddenDeath: boolean;
  camera: CameraPose;
  prevCamera: CameraPose;
  /**
   * Presentation toggle set by the engine: true while the first-person view is active. Only the
   * hitscan ray origin changes (operative eye instead of the over-the-shoulder camera); movement,
   * hitboxes, damage, spread and recoil are identical in both views.
   */
  aimFromEye: boolean;
  prevX: number;
  prevY: number;
  prevZ: number;
  prevYaw: number;
  abilitySerial: number;
  rng: number;
  events: SimEvent[];
  steps: number;
  /** Meme layer. */
  pads: MemePadState[];
  feed: FeedEntry[];
  banner: KnockoutBanner | null;
  bannerSerial: number;
  knockoutCount: number;
  grenade: GrenadeState;
  /** Arsenal additions: Town Hall power pad, projectiles, tape patches, specials. */
  powerPad: PowerPadState;
  projectiles: ProjectileState[];
  tapeZones: TapeZoneState[];
  tapeSerial: number;
  specialSerial: number;
  specialX: number;
  specialZ: number;
  /** Phase 3 economy: district captures and meme-rule knockouts this match, plus HUD flashes. */
  captures: number;
  memeKos: number;
  captureSerial: number;
  captureFlash: CaptureFlash | null;
  captureHold: DistrictHold[];
  botReact: BotReact | null;
  stepAccum: number;
  stepFoot: 0 | 1;
}

export interface SimulationInput {
  moveX: number;
  moveZ: number;
  sprint: boolean;
  jumpHeld: boolean;
  crouchHeld: boolean;
  aimHeld: boolean;
  fireHeld: boolean;
  jumpPressed: boolean;
  crouchPressed: boolean;
  reloadPressed: boolean;
  firePressed: boolean;
  slotPressed: 0 | 1 | null;
  abilityPressed: boolean;
  useItemPressed: boolean;
  tauntPressed: boolean;
  /** Emote wheel pick this step (owned emote id), or null. */
  emotePressed: EmoteId | null;
  meleePressed: boolean;
  specialPressed: boolean;
  lookDX: number;
  lookDY: number;
}

export interface PoliticianLoadout {
  politician: Politician;
  classId: CampaignClass["id"];
  /** Loadout primary for slot 1 (rifle by default). */
  primary: WeaponId;
  /** Melee skin (same stats). */
  melee: MeleeSkinId;
}
