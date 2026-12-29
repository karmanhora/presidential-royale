import { scattergunNameFor, type Team } from "../data/roster";
import type { SfxName } from "./audio/synth";

export type WeaponId = "rifle" | "smg" | "marksman" | "redtape" | "scattergun" | "porkbarrel";

/** GLB files under public/models/ (built by Claude in Blender, v3 guns with Sight nodes). */
export type GunModelId =
  | "talking-point"
  | "filibuster-smg"
  | "exit-poll"
  | "red-tape"
  | "pork-barrel"
  | "wave-scattergun";

export type MeleeSkinId = "letter-opener" | "golden-scissors" | "executive-pen";

export type MeleeModelId = MeleeSkinId;

export type WeaponFireSfx = "rifle" | "filibusterSmg" | "exitPoll" | "redTapeFire" | "scatter" | "porkThump";

export interface WeaponDef {
  id: WeaponId;
  /** Card slot shown on the HUD (1 = primary / power, 2 = Wave Scattergun). */
  slot: 1 | 2;
  name: string;
  shortName: string;
  kicker: string;
  /** Loadout card blurb. */
  blurb: string;
  auto: boolean;
  magSize: number;
  reserveStart: number;
  fireInterval: number;
  reloadTime: number;
  swapTime: number;
  damage: number;
  pellets: number;
  spreadHip: number;
  spreadAim: number;
  spreadMoveMax: number;
  range: number;
  falloffStart: number;
  falloffEnd: number;
  minDamageMult: number;
  /** Impulse applied to a dummy, per pellet (or per projectile). */
  knockback: number;
  recoilPitch: number;
  recoilYaw: number;
  burstCount: number;
  tracer: [number, number, number];
  /** Screen-space line width for hitscan tracers (world units before projection). */
  tracerWidth: number;
  /** Aim zoom factor on the base FOV (0.8 is the classic aim zoom). */
  aimFovMult: number;
  /** Which GLB model draws in hand (every gun, including the Talking Point Rifle, is a GLB). */
  model: GunModelId;
  fireSfx: WeaponFireSfx;
  projectile: "none" | "tape" | "barrel";
  /** Power weapon: picked up from the Town Hall pad, temporary slot-1 replacement. */
  power: boolean;
  /** Loadout stat bars (1-7). */
  stats: { impact: number; cadence: number; range: number; stability: number };
}

const RIFLE_STATS = { impact: 5, cadence: 6, range: 6, stability: 5 } as const;

/** Live-build default slot 1. Stats unchanged. */
export const RIFLE: WeaponDef = {
  id: "rifle",
  slot: 1,
  name: "Talking Point Rifle",
  shortName: "Rifle",
  kicker: "Automatic · 24-round mag",
  blurb: "Automatic / 24-round mag",
  auto: true,
  magSize: 24,
  reserveStart: 96,
  fireInterval: 0.105,
  reloadTime: 1.35,
  swapTime: 0.34,
  damage: 19,
  pellets: 1,
  spreadHip: 0.014,
  spreadAim: 0.0032,
  spreadMoveMax: 0.014,
  range: 95,
  falloffStart: 24,
  falloffEnd: 55,
  minDamageMult: 0.65,
  knockback: 0.24,
  recoilPitch: 0.006,
  recoilYaw: 0.0026,
  burstCount: 10,
  tracer: [1.0, 0.9, 0.72],
  tracerWidth: 1.35,
  aimFovMult: 0.8,
  model: "talking-point",
  fireSfx: "rifle",
  projectile: "none",
  power: false,
  stats: RIFLE_STATS,
};

/** Live-build slot 2 for every loadout. Stats unchanged. */
export const SCATTERGUN: WeaponDef = {
  id: "scattergun",
  slot: 2,
  name: "Wave Scattergun",
  shortName: "Scattergun",
  kicker: "Semi-auto · 9 pellets · close-range knockback",
  blurb: "Semi-auto / 9 pellets / close-range knockback",
  auto: false,
  magSize: 6,
  reserveStart: 30,
  fireInterval: 0.72,
  reloadTime: 1.65,
  swapTime: 0.38,
  damage: 8.6,
  pellets: 9,
  spreadHip: 0.098,
  spreadAim: 0.064,
  spreadMoveMax: 0.022,
  range: 28,
  falloffStart: 7,
  falloffEnd: 21,
  minDamageMult: 0.3,
  knockback: 0.22,
  recoilPitch: 0.03,
  recoilYaw: 0.012,
  burstCount: 18,
  tracer: [1.0, 0.8, 0.64],
  tracerWidth: 0.85,
  aimFovMult: 0.8,
  model: "wave-scattergun",
  fireSfx: "scatter",
  projectile: "none",
  power: false,
  stats: { impact: 6, cadence: 3, range: 2, stability: 3 },
};

/**
 * Filibuster SMG: very fast fire, low damage, 40-round drum, wide spread, fast reload.
 * Point-blank 10 x 10 = 100 damage in 9 x 0.045 = 0.405 s (rifle: 6 x 19 = 114 in 0.525 s).
 * Past its 9 m falloff start it loses badly: 0.4 x 10 = 4 per hit, 24 more hits (1.08 s) at 24 m+, with wide spread.
 */
export const SMG: WeaponDef = {
  id: "smg",
  slot: 1,
  name: "Filibuster SMG",
  shortName: "SMG",
  kicker: "Very fast auto · 40-round drum · wide spread",
  blurb: "Very fast auto / 40-round drum / wide spread",
  auto: true,
  magSize: 40,
  reserveStart: 120,
  fireInterval: 0.045,
  reloadTime: 0.95,
  swapTime: 0.28,
  damage: 10,
  pellets: 1,
  spreadHip: 0.036,
  spreadAim: 0.017,
  spreadMoveMax: 0.024,
  range: 45,
  falloffStart: 9,
  falloffEnd: 24,
  minDamageMult: 0.4,
  knockback: 0.1,
  recoilPitch: 0.0042,
  recoilYaw: 0.0042,
  burstCount: 8,
  tracer: [1.0, 0.86, 0.55],
  tracerWidth: 1.1,
  aimFovMult: 0.84,
  model: "filibuster-smg",
  fireSfx: "filibusterSmg",
  projectile: "none",
  power: false,
  stats: { impact: 3, cadence: 7, range: 3, stability: 2 },
};

/**
 * Exit Poll Marksman: slow semi-auto, high damage (2 hits = 120), tight aim zoom (0.58x FOV),
 * 5-round mag, 2.3 s reload. Hip fire is deliberately loose so it is an aim-down-sights gun.
 */
export const MARKSMAN: WeaponDef = {
  id: "marksman",
  slot: 1,
  name: "Exit Poll Marksman",
  shortName: "Marksman",
  kicker: "Semi-auto · 5-round mag · tight aim zoom",
  blurb: "Semi-auto / 5-round mag / high damage, tight aim zoom",
  auto: false,
  magSize: 5,
  reserveStart: 20,
  fireInterval: 0.55,
  reloadTime: 2.3,
  swapTime: 0.42,
  damage: 60,
  pellets: 1,
  spreadHip: 0.034,
  spreadAim: 0.0008,
  spreadMoveMax: 0.022,
  range: 120,
  falloffStart: 40,
  falloffEnd: 80,
  minDamageMult: 0.7,
  knockback: 0.5,
  recoilPitch: 0.03,
  recoilYaw: 0.006,
  burstCount: 14,
  tracer: [1.0, 0.35, 0.3],
  tracerWidth: 0.55,
  aimFovMult: 0.58,
  model: "exit-poll",
  fireSfx: "exitPoll",
  projectile: "none",
  power: false,
  stats: { impact: 7, cadence: 2, range: 7, stability: 6 },
};

/**
 * Red Tape Launcher: lobbed sticky globs. 14 direct damage, 5 s tape patch that slows dummies
 * in 1.7 m. Low damage, area denial.
 */
export const REDTAPE: WeaponDef = {
  id: "redtape",
  slot: 1,
  name: "Red Tape Launcher",
  shortName: "Red Tape",
  kicker: "Semi-auto · 4 tape globs · slows targets",
  blurb: "Lobbed sticky globs / 4-round drum / area denial",
  auto: false,
  magSize: 4,
  reserveStart: 12,
  fireInterval: 0.85,
  reloadTime: 1.9,
  swapTime: 0.4,
  damage: 14,
  pellets: 1,
  spreadHip: 0.02,
  spreadAim: 0.02,
  spreadMoveMax: 0.01,
  range: 30,
  falloffStart: 12,
  falloffEnd: 30,
  minDamageMult: 1,
  knockback: 0.2,
  recoilPitch: 0.014,
  recoilYaw: 0.004,
  burstCount: 8,
  tracer: [1.0, 0.4, 0.42],
  tracerWidth: 1.1,
  aimFovMult: 0.86,
  model: "red-tape",
  fireSfx: "redTapeFire",
  projectile: "tape",
  power: false,
  stats: { impact: 4, cadence: 3, range: 4, stability: 5 },
};

/**
 * Pork Barrel Launcher: Town Hall power weapon, 3 barrels. Direct hit (1.3 m) 110 damage =
 * one-hit knockout; splash 70 at 2.5 m down to 20 at 6.5 m; knockback on every target in 6.5 m.
 */
export const PORKBARREL: WeaponDef = {
  id: "porkbarrel",
  slot: 1,
  name: "Pork Barrel Launcher",
  shortName: "Pork Barrel",
  kicker: "Power weapon · 3 barrels · blast 6.5 m",
  blurb: "Power weapon at Town Hall / 3 barrels / explosive",
  auto: false,
  magSize: 3,
  reserveStart: 0,
  fireInterval: 1.0,
  reloadTime: 2.6,
  swapTime: 0.5,
  damage: 110,
  pellets: 1,
  spreadHip: 0.02,
  spreadAim: 0.02,
  spreadMoveMax: 0.01,
  range: 60,
  falloffStart: 40,
  falloffEnd: 60,
  minDamageMult: 1,
  knockback: 1.4,
  recoilPitch: 0.045,
  recoilYaw: 0.008,
  burstCount: 24,
  tracer: [1.0, 0.6, 0.35],
  tracerWidth: 1.4,
  aimFovMult: 0.86,
  model: "pork-barrel",
  fireSfx: "porkThump",
  projectile: "barrel",
  power: true,
  stats: { impact: 7, cadence: 1, range: 5, stability: 3 },
};

const BY_ID: Record<WeaponId, WeaponDef> = {
  rifle: RIFLE,
  smg: SMG,
  marksman: MARKSMAN,
  redtape: REDTAPE,
  scattergun: SCATTERGUN,
  porkbarrel: PORKBARREL,
};

export function weaponById(id: WeaponId): WeaponDef {
  return BY_ID[id];
}

/** Loadout primary choices. Rifle stays the default; Wave Scattergun is also a primary pick. */
export const PRIMARY_WEAPON_IDS: readonly WeaponId[] = ["rifle", "scattergun", "smg", "marksman", "redtape"];

export const DEFAULT_PRIMARY: WeaponId = "rifle";

/**
 * Run 2.8 secondary rule: slot 2 is always a different weapon class than slot 1. A Wave
 * Scattergun primary pairs with the Talking Point Rifle; every other primary (Rifle, SMG,
 * Marksman, Red Tape) pairs with the Wave Scattergun. Derived from the primary, so the two
 * slots can never hold the same class.
 */
export function secondaryWeaponFor(primary: WeaponId): WeaponId {
  return primary === "scattergun" ? "rifle" : "scattergun";
}

/** One reload sound cue: `at` is the reload progress (0..1) that matches the viewmodel hand pose. */
export interface ReloadCue {
  at: number;
  sfx: SfxName;
}

/**
 * Reload cues per weapon, synced to the reload animation shared by the first-person
 * viewmodel and the third-person rig (viewmodel.ts, glbOperative.ts): the magazine leaves
 * the well at progress 0.16 (magE starts) and the fresh one is seated at 0.84 (magE back
 * to 1). The scattergun racks its Pump node back from 0.16 and slams it forward at 0.84;
 * the Red Tape launcher spins its TapeRoll up from 0.16 and slaps the new roll home at
 * 0.84 (the tapeSlap sound carries the tape peel). The Pork Barrel never reloads (reserve 0).
 * The marksman has no bolt node in its model, so its bolt only sounds in the shot itself.
 */
const RELOAD_CUES: Record<WeaponId, readonly ReloadCue[]> = {
  rifle: [
    { at: 0.16, sfx: "magOut" },
    { at: 0.84, sfx: "magIn" },
  ],
  smg: [
    { at: 0.16, sfx: "magOut" },
    { at: 0.84, sfx: "magIn" },
  ],
  marksman: [
    { at: 0.16, sfx: "magOut" },
    { at: 0.84, sfx: "magIn" },
  ],
  scattergun: [
    { at: 0.16, sfx: "pumpBack" },
    { at: 0.84, sfx: "pumpForward" },
  ],
  redtape: [
    { at: 0.16, sfx: "tapeRoll" },
    { at: 0.84, sfx: "tapeSlap" },
  ],
  porkbarrel: [],
};

export function reloadCuesFor(id: WeaponId): readonly ReloadCue[] {
  return RELOAD_CUES[id] ?? [];
}

/** HUD name for any weapon, including the team-tinted scattergun. */
export function weaponDisplayName(weapon: WeaponDef, team: Team): string {
  return weapon.id === "scattergun" ? scattergunNameFor(team) : weapon.name;
}

// ---------------------------------------------------------------------------
// Melee skins (same stats, three props) and melee tuning
// ---------------------------------------------------------------------------

export interface MeleeSkinDef {
  id: MeleeSkinId;
  name: string;
  kicker: string;
  /** GLB file id under public/models/melee-<id>.glb */
  model: MeleeModelId;
}

export const MELEE_SKINS: readonly MeleeSkinDef[] = [
  { id: "letter-opener", name: "Letter Opener", kicker: "Brass desk opener · default", model: "letter-opener" },
  { id: "golden-scissors", name: "Golden Scissors", kicker: "Ribbon snip · confetti trail", model: "golden-scissors" },
  { id: "executive-pen", name: "Executive Pen", kicker: "Oversized pen · ink signature slash", model: "executive-pen" },
];

export const DEFAULT_MELEE: MeleeSkinId = "letter-opener";

const MELEE_BY_ID: Record<MeleeSkinId, MeleeSkinDef> = {
  "letter-opener": MELEE_SKINS[0],
  "golden-scissors": MELEE_SKINS[1],
  "executive-pen": MELEE_SKINS[2],
};

export function meleeSkinById(id: MeleeSkinId): MeleeSkinDef {
  return MELEE_BY_ID[id] ?? MELEE_SKINS[0];
}

export const MELEE = {
  /** Whole swing length in seconds. */
  duration: 0.42,
  /** Moment inside the swing when the hit is resolved. */
  hitTime: 0.16,
  /** Minimum time between swings. */
  cooldown: 0.6,
  /** Reach from the player centre in metres. */
  range: 2.5,
  /** Cone half-angle cosine. */
  coneCos: 0.5,
  /** Lunge speed applied along the aim at swing start (existing ground friction stops it in ~1 m). */
  lunge: 8.5,
  damage: 55,
  /** Blindside (hit from behind the dummy) damage: 121 = one-hit knockout on a 100 HP dummy. */
  blindsideDamage: 121,
  /** Blindside needs the attacker this far behind the dummy's facing plane. */
  blindsideDot: -0.35,
  knockback: 7.5,
} as const;

// ---------------------------------------------------------------------------
// Power weapon pad (Town Hall, free ground west of the steps)
// ---------------------------------------------------------------------------

export const POWER_PAD = {
  x: -4.6,
  z: 6.6,
  radius: 1.5,
  /** Seconds before the launcher spawns again after a pickup. */
  respawn: 20,
} as const;

// ---------------------------------------------------------------------------
// Projectiles and tape fields
// ---------------------------------------------------------------------------

export const TAPE = {
  /** Gravity on the lobbed glob. */
  gravity: 15,
  /** Launch speeds. */
  speed: 15.5,
  lift: 4.4,
  /** Direct hit damage and dummy slow. */
  slowTime: 3.2,
  /** Tape patch life in seconds on the ground. */
  patchTime: 5,
  /** Radius that slows dummies standing in it. */
  radius: 1.7,
  /** Maximum flight time before the glob just sticks where it is. */
  fuse: 2.2,
} as const;

export const BARREL = {
  gravity: 13,
  speed: 16,
  lift: 7.2,
  fuse: 3.2,
  /** Direct hit radius around the impact point. */
  directRadius: 1.3,
  directDamage: 110,
  /** Blast radius and splash damage band. */
  radius: 6.5,
  innerRadius: 2.5,
  innerDamage: 70,
  outerDamage: 20,
  /** Knockback impulse (scaled by distance) added to dummy recoil velocity. */
  knockback: 12,
} as const;
