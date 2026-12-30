import type { GunModelId } from "./weapons";

/**
 * Run 2.12 "readability and game feel" tunables. Every presentation and pacing value the run
 * adds lives here so it can be tuned in one place: enemy outline and marker, rim light and hit
 * flash, speech-bubble keep-out, muzzle flash, recoil per gun, sound gains, and the pacing
 * rules (votes per knockout, score target, match length).
 */
export const FEEL = {
  outline: {
    /** Bright team colour of the enemy outline hull and the overhead enemy marker. */
    colors: { red: 0xff3b3b, blue: 0x3b7cff },
    /** Hull extrusion (metres) at close range, growth per metre of camera distance, and cap. */
    thickness: 0.022,
    thicknessPerMeter: 0.003,
    thicknessMax: 0.15,
    marker: {
      /** World size at zero distance and growth per metre of camera distance (clamped). */
      sizePerMeter: 0.05,
      minSize: 0.5,
      maxSize: 2.8,
      /** Metres above the bot's feet. */
      height: 2.96,
      /** Enemies beyond this distance keep no marker. */
      maxDistance: 80,
    },
  },
  rim: {
    /** Fresnel edge glow strength and falloff power on every character material. */
    strength: 1.05,
    power: 2.3,
    /** Flat self-fill that brightens the character only (never the map). */
    fill: 0.17,
    warmColor: 0xffd9a8,
    warmMix: 0.35,
    /** White flash added on a hit; strength is multiplied by the hit timer (0..1). */
    hitColor: 0xffffff,
    hitStrength: 1.8,
  },
  effects: {
    hit: {
      /** Must match the sim's damage flash timer so the pulse ends exactly with the timer. */
      flashSeconds: 0.1,
      /** Quick backward flinch of the spine and head, in radians. */
      flinchSpine: 0.34,
      flinchHead: 0.2,
    },
    muzzle: {
      /** Lifetime and size multiplier of the muzzle puff. */
      time: 0.045,
      scale: 0.72,
    },
    bubble: {
      /** Screen keep-out (NDC half-extents) that speech bubbles never enter. */
      keepOutX: 0.24,
      keepOutY: 0.38,
      /** Sideways drift (m/s) that pushes new bubbles away from the centre line. */
      sideSpread: 1.15,
    },
    /** Seconds the one-shot "Special Ready" flash stays on screen. */
    specialReadyFlashSeconds: 1.6,
    hitGain: { body: 1.4, headshot: 1.7, knockout: 2.0 },
    /** Gain multiplier applied to the firing sound of every gun. */
    gunPunch: 1.4,
  },
  /** Viewmodel kick (was 1), exponential decay rate (was 9.5) and sim recoil multiplier per gun. */
  recoil: {
    "talking-point": { kick: 1.9, recovery: 24, cameraMult: 1.2 },
    "filibuster-smg": { kick: 1.1, recovery: 28, cameraMult: 1.08 },
    "exit-poll": { kick: 2.6, recovery: 19, cameraMult: 1.25 },
    "red-tape": { kick: 1.4, recovery: 24, cameraMult: 1.12 },
    "pork-barrel": { kick: 2.8, recovery: 16, cameraMult: 1.28 },
    "wave-scattergun": { kick: 3.3, recovery: 15, cameraMult: 1.32 },
  } satisfies Record<GunModelId, { kick: number; recovery: number; cameraMult: number }>,
  /** Pacing: each knockout banks this many electoral votes; first to scoreTarget wins. */
  votesPerKnockout: 13,
  scoreTarget: 270,
  /** Match clock in seconds (5 minutes). */
  matchSeconds: 300,
} as const;

export const VOTES_PER_KNOCKOUT = FEEL.votesPerKnockout;
export const KNOCKOUT_VOTES = FEEL.votesPerKnockout;
export const SCORE_TARGET = FEEL.scoreTarget;
export const MATCH_START_SECONDS = FEEL.matchSeconds;
/** 270 / 13 = 20.77, so 21 knockouts win the match. */
export const KNOCKOUTS_TO_WIN = Math.ceil(FEEL.scoreTarget / FEEL.votesPerKnockout);
