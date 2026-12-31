import type { CampaignClass, Politician, Team } from "../data/roster";
import type { EmoteId } from "../data/emotes";
import type { SfxName } from "./audio/synth";
import type { GameMap, MapPickupKind } from "./maps/types";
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
  /**
   * What the round ended on (Run 2.7): "bot" = a politician body, "world" = ground, ramp or
   * solid cover, "miss" = flew to its range limit. Drives surface impacts and passing snaps.
   */
  hit?: "bot" | "world" | "miss";
  /** True for a bot's shot; the renderer then starts the trace at that bot's muzzle. */
  bot?: boolean;
  /** Index of the bot that fired (sim.bots[botId]); selects the muzzle in the renderer. */
  botId?: number;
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

interface MuzzleEvent {
  type: "muzzle";
  x: number;
  y: number;
  z: number;
  weapon: WeaponId;
  /** True for a bot's shot. */
  bot?: boolean;
  /** Index of the bot that fired (sim.bots[botId]). */
  botId?: number;
}

interface HitmarkerEvent {
  type: "hitmarker";
  kind: "hit" | "knockout";
  /** Run 2.8: the hit was a headshot (gold hitmarker + ding on knockout). */
  headshot?: boolean;
}

/** Run 2.8: the player took damage, split into the shield and health parts for HUD numbers. */
interface DamageEvent {
  type: "damage";
  shield: number;
  health: number;
  headshot: boolean;
  fatal: boolean;
}

/** Match modes: Skirmish (electoral votes) and Capture the Flag (Maple Heights). */
export type MatchMode = "skirmish" | "ctf";

/** Sound cue published by the simulation. The audio layer alone decides how it sounds. */
interface SfxEvent {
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

/** An emote started on the taunt wheel (player) or by a bot after a knockout or capture. */
interface EmoteEvent {
  type: "emote";
  id: EmoteId;
  name: string;
  x: number;
  y: number;
  z: number;
  /** True when a bot started the emote (no player emote music). */
  bot?: boolean;
  /** Index of the emoting bot (sim.bots[botId]). */
  botId?: number;
}

/** A neutral district finished its hold timer and flipped to the player's campaign. */
interface CaptureEvent {
  type: "capture";
  district: string;
  x: number;
  z: number;
  serial: number;
}

/** Run 2.13: one knockout happened, for the flash, extra confetti, comic word and camera shake. */
interface KnockoutFxEvent {
  type: "knockoutFx";
  x: number;
  y: number;
  z: number;
  team: Team;
  /** True when the player scored the knockout; only then does the camera shake and the comic word show. */
  byPlayer: boolean;
  victim: "bot" | "player";
}

export type SimEvent =
  | TracerEvent
  | BurstEvent
  | KnockoutFxEvent
  | MuzzleEvent
  | HitmarkerEvent
  | DamageEvent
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
  /** Approval (HP): 100 max; health pickups restore it. */
  hp: number;
  /** Run 2.8 shield: 100 max, absorbs damage before health and regenerates after 5 s without damage. */
  shield: number;
  /** Seconds until shield regeneration starts (reset by every hit). */
  shieldRegenTimer: number;
  /** Seconds left on the shield-break screen crack overlay. */
  shieldCrackTimer: number;
  /** Increments on every shield break so the HUD replays the crack animation. */
  crackSerial: number;
  /** Seconds until the next low-health heartbeat cue. */
  heartbeatTimer: number;
  /** Run 2.12: transient damage-flash timer copied onto bot rig views (unused on the player). */
  flashTimer?: number;
  weaponSlot: 0 | 1;
  /** Loadout primary; slot 1 carries slot1Weapon (the primary, or the power weapon on pickup). */
  primaryWeapon: WeaponId;
  slot1Weapon: WeaponId;
  /** Slot 2 weapon: always a different class than the primary (secondaryWeaponFor). */
  secondaryWeapon: WeaponId;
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
  /** Run 2.12: seconds left on the one-shot "Special Ready" HUD flash. */
  readyFlash: number;
  fireCooldown: number;
  muzzleKick: number;
  reloading: boolean;
  reloadTimer: number;
  /** Reload sound cues already fired for the current reload (Run 2.7). */
  reloadCuesSent: number;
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

/** Run 2.12: the hit that knocked the player out (respawn card "who / with what / arrow"). */
export interface LastHit {
  name: string;
  weapon: string;
  x: number;
  z: number;
  team: Team;
}

interface DummyState {
  id: number;
  anchorX: number;
  anchorY: number;
  anchorZ: number;
  team: Team;
  facing: number;
  active: boolean;
  hp: number;
  maxHp: number;
  /** Run 2.8 shield: absorbs damage before health; regenerates after 5 s without damage. */
  shield: number;
  shieldRegenTimer: number;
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

/** Cosmetic item ids a bot wears from the shop catalog (same slots as the player profile). */
export interface BotEquipped {
  emote: string;
  weaponSkin: string | null;
  suit: string | null;
  tie: string | null;
  banner: string | null;
  hat: string | null;
  backBling: string | null;
}

/**
 * Run 2.4: one bot of the 5v5 match. It extends DummyState (position, approval, timers) so the
 * shared damage helpers work on the single typed target list, sim.bots.
 */
export interface BotState extends DummyState {
  /** Spawn slot within its team (0..4): offsets the HQ spawn point and the patrol seed. */
  slot: number;
  politicianId: string;
  classId: CampaignClass["id"];
  weaponId: WeaponId;
  equipped: BotEquipped;
  /** KO feed flair tag from the bot's banner (null when it wears none). */
  flair: string | null;
  /** Celebration emote this bot plays after a knockout or capture (null = none). */
  emoteId: EmoteId | null;
  /** While non-null the bot stands still and plays this emote clip. */
  emote: EmoteId | null;
  emoteTimer: number;
  emoteSerial: number;
  /** Bot target: index into sim.bots (-1 when the target is the player or none). */
  targetBotId: number;
  targetPlayer: boolean;
  lastSeenY: number;
  /** Patrol route step per stop, so squad mates spread along the route. */
  patrolStride: number;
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
  /** Run 2.18: true while the bot moves at sprint speed (chase, fallback, pickup or flag run). */
  sprinting: boolean;
  /** Seconds until the next evasive hop while fighting. */
  hopTimer: number;
  /** Seconds blocked while trying to move; a grounded bot hops past a low obstacle at hopBlockedTime. */
  blockedTimer: number;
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
  /** Run 2.8 Capture the Flag: role in the squad plan (attack, defend, escort or skirmish). */
  ctfRole: "attack" | "defend" | "escort" | "skirmish";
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

interface ProjectileState {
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

interface PowerPadState {
  x: number;
  y: number;
  z: number;
  active: boolean;
  respawnTimer: number;
}

interface MemePadState {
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
  /** Banner flair tag of the scorer (shown on live knockout lines). */
  flair?: string | null;
  /** Run 2.8: the knockout was a headshot (feed shows a headshot icon). */
  headshot?: boolean;
}

/** One health, shield, ammo or Campaign Cash pickup on the map (Run 2.8). */
export interface PickupState {
  id: number;
  kind: MapPickupKind;
  x: number;
  y: number;
  z: number;
  active: boolean;
  respawnTimer: number;
}

/** Run 2.9 pickup toast: short HUD message when the player collects a pickup or power-up. */
export type PickupToastKind = MapPickupKind | "item";

/** Latest player pickup toast (Run 2.9). */
interface PickupToast {
  kind: PickupToastKind;
  text: string;
  /** Seconds left on screen. */
  timer: number;
}

/** One team flag in Capture the Flag (Run 2.8). */
interface CtfFlagState {
  state: "home" | "carried" | "dropped";
  /** "player" or a bot id while carried; null otherwise. */
  carrier: "player" | number | null;
  x: number;
  y: number;
  z: number;
  /** Seconds until a dropped flag returns to its HQ (0 otherwise). */
  returnTimer: number;
}

export interface CtfState {
  active: boolean;
  /** Captures needed to win. */
  target: number;
  captures: Record<Team, number>;
  /** flags[team] is that team's own flag. */
  flags: Record<Team, CtfFlagState>;
  home: Record<Team, { x: number; y: number; z: number }>;
  /** HUD ticker for the latest flag event. */
  eventSerial: number;
  eventText: string;
  eventTimer: number;
  eventTeam: Team | null;
}

/** Player match stats for the results screen (Run 2.8; Run 2.15 adds knockouts, captures and the long shot). */
export interface PlayerStats {
  shotsFired: number;
  shotsHit: number;
  headshots: number;
  damageDealt: number;
  deaths: number;
  cashPickups: number;
  /** Player knockouts (same count as SimulationState.playerKos). */
  knockouts: number;
  /** Player captures: flags in Capture the Flag, districts in Skirmish. */
  captures: number;
  /** Distance (m) of the player's longest knockout, 0 when none. */
  longestKo: number;
}

export interface KnockoutBanner {
  serial: number;
  kind: BannerKind;
  timer: number;
  maxTimer: number;
}

interface GrenadeState {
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
interface DistrictHold {
  id: string;
  label: string;
  hold: number;
  captured: boolean;
}

/** HUD flash when a district finishes its hold (campaign payout line: district capture). */
interface CaptureFlash {
  serial: number;
  label: string;
  timer: number;
  maxTimer: number;
}

/** A rival bot noticed the player's emote: short deadpan bubble above its head. */
interface BotReact {
  serial: number;
  text: string;
  timer: number;
  maxTimer: number;
  /** Index of the bot that reacted (sim.bots[botId]). */
  botId: number;
}

export interface SimulationState {
  time: number;
  matchTimer: number;
  /** Available arena and the active mode (Run 2.8). */
  map: GameMap;
  mode: MatchMode;
  /** Run 2.8 pickups and Capture the Flag state (ctf is null outside CTF). */
  pickups: PickupState[];
  ctf: CtfState | null;
  /** Run 2.9 pickup toast (latest player pickup) and its monotonic serial for HUD replay. */
  toast: PickupToast | null;
  toastSerial: number;
  /** Player results-screen stats. */
  stats: PlayerStats;
  team: Team;
  politicianId: string;
  classId: CampaignClass["id"];
  baseFov: number;
  player: PlayerState;
  /** Every damageable target in the match: 4 allied bots and 5 rival bots, in id order. */
  bots: BotState[];
  botTeam: Team;
  /** Rival politician id of the first rival bot (feed intro and debug stats). */
  botPoliticianId: string;
  /** Team score in electoral votes; knockouts add KNOCKOUT_VOTES, first to targetScore wins. */
  score: Record<Team, number>;
  targetScore: number;
  /** Knockouts credited to the player this match (payout input). */
  playerKos: number;
  /** KO feed flair tag for the player's own knockouts (equipped banner tag, or null). */
  playerFlair: string | null;
  /** Seconds until any bot may start another celebration emote (rate cap). */
  botEmoteCooldown: number;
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
  /** Run 2.12: latest hit that knocked the player out, or null before the first knockout. */
  lastHit: LastHit | null;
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
  /** Match mode: skirmish (default) or Capture the Flag on Maple Heights. */
  mode?: MatchMode;
}
