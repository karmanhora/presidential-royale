/**
 * Character specials ("Public Opinion" meter), their tuning and each president's ultimate
 * identity. Simulation data; the HUD and renderer read it for names, durations, banners,
 * colours and the one president-to-ultimate mapping (clip, sting, kicker, title).
 *
 * Balance target: each special is a burst window on a full meter. With a 100-point meter
 * (hit +4, knockout +10, melee hit +6 / blindside +12, meme item use +25) a full bar takes
 * 25 hits, 3 rifle knockouts (6 hits + knockout = 34 each), 6 marksman knockouts
 * (2 hits + knockout = 18 each), 5 blindside knockouts (12 + 10 = 22 each) or 4 meme items.
 */

import { getPolitician } from "../data/roster";

export type SpecialKind = "rally" | "banner" | "train" | "orator";
type UltimateSting = "ultGrump" | "ultShrub" | "ultByden" | "ultObama";

type SpecialSfx = "specialRally" | "specialBanner" | "specialTrain" | "specialOrator";

export interface SpecialDef {
  kind: SpecialKind;
  /** Loadout/roster slogan slot it comes from. */
  name: string;
  /** Banner word or phrase shown on screen. */
  banner: string;
  /** One-line rule text on the HUD banner. */
  rule: string;
  duration: number;
  /** Key that starts the special. */
  key: "X";
  sfx: SpecialSfx;
  /** Follow-up loop cue and interval while active (rally cheer / rail clatter). */
  loopSfx?: "rallyCheer" | "railClatter";
  loopInterval?: number;
  /**
   * Ultimate identity: the story clip played on the live rig and the synth sting of the
   * president's ultimate cinematic. This table (president id → special) is the one owner of
   * the president↔ultimate mapping; feel.ts adds only the numeric and art tuning per kind.
   */
  ultimate: { clip: string; sting: UltimateSting };
}

const RALLY: SpecialDef = {
  kind: "rally",
  name: "The Rally King",
  banner: "HUGE RALLY",
  rule: "6 s: move and fire faster · confetti rain",
  duration: 6,
  key: "X",
  sfx: "specialRally",
  loopSfx: "rallyCheer",
  loopInterval: 0.72,
  ultimate: { clip: "ult_grump_rally", sting: "ultGrump" },
};

const BANNER: SpecialDef = {
  kind: "banner",
  name: "Mission Accomplished",
  banner: "MISSION ACCOMPLISHED",
  rule: "8 s banner zone: allies regenerate and reload instantly",
  duration: 8,
  key: "X",
  sfx: "specialBanner",
  ultimate: { clip: "ult_shrub_banner", sting: "ultShrub" },
};

const TRAIN: SpecialDef = {
  kind: "train",
  name: "Amtrak Joel",
  banner: "AMTRAK JOEL",
  rule: "4 s train dash: big speed boost · shoulder-checks knock dummies aside",
  duration: 4,
  key: "X",
  sfx: "specialTrain",
  loopSfx: "railClatter",
  loopInterval: 0.34,
  ultimate: { clip: "ult_byden_train", sting: "ultByden" },
};

const ORATOR: SpecialDef = {
  kind: "orator",
  name: "The Orator",
  banner: "THE ORATOR",
  rule: "Mic-drop shockwave · 4 s of hits apply fact-checked (seen through walls)",
  duration: 4,
  key: "X",
  sfx: "specialOrator",
  ultimate: { clip: "ult_obama_orator", sting: "ultObama" },
};

const SPECIAL_BY_POLITICIAN: Record<string, SpecialDef> = {
  "ronald-grump": RALLY,
  "george-shrub": BANNER,
  "joel-byden": TRAIN,
  "barry-obama": ORATOR,
};

export function specialForPolitician(politicianId: string): SpecialDef {
  return SPECIAL_BY_POLITICIAN[politicianId] ?? RALLY;
}

/** One president's ultimate identity: who owns it, its story clip, synth sting, kicker and title. */
export interface UltimateIdentity {
  politicianId: string;
  kind: SpecialKind;
  clip: string;
  sting: UltimateSting;
  kicker: string;
  title: string;
}

// Built once from the one president-to-special table above: no per-call table scans, template
// strings or objects while the HUD, camera and renderer read the ultimate identity.
const ULTIMATE_BY_POLITICIAN: Record<string, UltimateIdentity> = {};
const ULTIMATE_BY_KIND = {} as Record<SpecialKind, UltimateIdentity>;
for (const politicianId of Object.keys(SPECIAL_BY_POLITICIAN)) {
  const def = SPECIAL_BY_POLITICIAN[politicianId];
  const identity: UltimateIdentity = {
    politicianId,
    kind: def.kind,
    clip: def.ultimate.clip,
    sting: def.ultimate.sting,
    kicker: `Public Opinion Special · ${getPolitician(politicianId).name}`,
    title: def.name,
  };
  ULTIMATE_BY_POLITICIAN[politicianId] = identity;
  if (!ULTIMATE_BY_KIND[def.kind]) ULTIMATE_BY_KIND[def.kind] = identity;
}
const RALLY_IDENTITY = ULTIMATE_BY_POLITICIAN["ronald-grump"];

/** The president that owns a special kind (unknown kinds fall back like specialForPolitician). */
export function politicianForSpecialKind(kind: SpecialKind): string {
  return (ULTIMATE_BY_KIND[kind] ?? RALLY_IDENTITY).politicianId;
}

/** The ultimate identity of a special kind (the kind's owning president; unknown kinds fall back to the rally owner). */
export function ultimateIdentityForKind(kind: SpecialKind): UltimateIdentity {
  return ULTIMATE_BY_KIND[kind] ?? RALLY_IDENTITY;
}

export const OPINION = {
  max: 100,
  gainHit: 4,
  gainKnockout: 10,
  gainMemeItem: 25,
  gainMeleeHit: 6,
  gainMeleeBlindside: 12,
} as const;

export const SPECIAL_TUNING = {
  /** The Rally King: +18 % move speed and fire cooldown x0.8 inside the 9 m aura, which follows the caster. */
  rallySpeedMult: 1.18,
  /** On the 60 Hz fixed step this shortens the rifle from 7 to 6 steps per shot; the SMG stays at 3 steps. */
  rallyFireRateMult: 0.8,
  rallyRadius: 9,
  /** Mission Accomplished: banner zone at the caster's feet. */
  bannerRadius: 4.5,
  /** Approval (HP) regenerated per second inside the banner zone. */
  bannerRegenPerSec: 12,
  /** Amtrak Joel: dash speed multiplier and shoulder-check. */
  trainSpeedMult: 1.55,
  trainBumpRadius: 1.7,
  trainBumpDamage: 18,
  trainBumpPush: 10,
  /** M1 hook: district capture speed while the dash is active. */
  trainCaptureMult: 1.5,
  /** The Orator: mic-drop shockwave and the fact-check window. */
  shockRadius: 7,
  shockDamage: 15,
  shockPush: 10,
  shockSlowTime: 2.2,
  /** Seconds a dummy stays "fact-checked" (marked through walls) after a hit. */
  markTime: 6,
} as const;
