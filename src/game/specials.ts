/**
 * Character specials ("Public Opinion" meter) and their tuning. Simulation-only data;
 * the HUD and renderer read it for names, durations, banners and colours.
 *
 * Balance target: each special is a burst window on a full meter. With a 100-point meter
 * (hit +4, knockout +10, melee hit +6 / blindside +12, meme item use +25) a full bar takes
 * 25 hits, 3 rifle knockouts (6 hits + knockout = 34 each), 6 marksman knockouts
 * (2 hits + knockout = 18 each), 5 blindside knockouts (12 + 10 = 22 each) or 4 meme items.
 */

export type SpecialKind = "rally" | "banner" | "train" | "orator";

export type SpecialSfx = "specialRally" | "specialBanner" | "specialTrain" | "specialOrator";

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
};

const BANNER: SpecialDef = {
  kind: "banner",
  name: "Mission Accomplished",
  banner: "MISSION ACCOMPLISHED",
  rule: "8 s banner zone: allies regenerate and reload instantly",
  duration: 8,
  key: "X",
  sfx: "specialBanner",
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
};

const ORATOR: SpecialDef = {
  kind: "orator",
  name: "The Orator",
  banner: "THE ORATOR",
  rule: "Mic-drop shockwave · 4 s of hits apply fact-checked (seen through walls)",
  duration: 4,
  key: "X",
  sfx: "specialOrator",
};

export const SPECIAL_BY_POLITICIAN: Record<string, SpecialDef> = {
  "ronald-grump": RALLY,
  "george-shrub": BANNER,
  "joel-byden": TRAIN,
  "barry-obama": ORATOR,
};

export function specialForPolitician(politicianId: string): SpecialDef {
  return SPECIAL_BY_POLITICIAN[politicianId] ?? RALLY;
}

/** The president that owns a special kind (unknown kinds fall back like specialForPolitician). */
export function politicianForSpecialKind(kind: SpecialKind): string {
  return Object.keys(SPECIAL_BY_POLITICIAN).find((id) => SPECIAL_BY_POLITICIAN[id].kind === kind) ?? "ronald-grump";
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
