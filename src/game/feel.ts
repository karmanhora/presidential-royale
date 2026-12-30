import { specialForPolitician, type SpecialKind } from "./specials";
import type { GunModelId } from "./weapons";

/** Every president that owns an ultimate cinematic, in roster order. */
export const ULTIMATE_PRESIDENT_IDS = ["ronald-grump", "george-shrub", "joel-byden", "barry-obama"] as const;
export type UltimatePresidentId = (typeof ULTIMATE_PRESIDENT_IDS)[number];

/** One ultimate cinematic: clip, title card, billboard, sting and camera move. */
export interface UltimateConfig {
  kind: SpecialKind;
  clip: string;
  sting: "ultGrump" | "ultShrub" | "ultByden" | "ultObama";
  kicker: string;
  title: string;
  subtitle: string;
  billboard: string;
  accent: string;
  camera: {
    fovStart: number;
    fovEnd: number;
    orbitStart: number;
    orbitEnd: number;
    distanceStart: number;
    distanceEnd: number;
    heightStart: number;
    heightEnd: number;
    lookAtY: number;
  };
}

/**
 * Run 2.12 "readability and game feel" tunables. Every presentation and pacing value the run
 * adds lives here so it can be tuned in one place: enemy outline and marker, rim light and hit
 * flash, speech-bubble keep-out, muzzle flash, recoil per gun, sound gains, and the pacing
 * rules (votes per knockout, score target, match length).
 */
export const FEEL = {
  /** Run 2.13 art pass: per-map lighting presets and effect tunables. */
  lighting: {
    /** Maple Heights preset: "day" (bright warm daytime, Run 2.13) or "dusk" (Run 2.1 look). Add ?lighting=dusk or ?lighting=day to the URL to compare without editing this file. */
    maplePreset: "day" as "day" | "dusk",
  },
  /**
   * Match intro (Run 2.14): an 11.6 s skippable cinematic before every match, in every mode.
   * Presidential suite line -> jump from the campaign plane -> skyfall -> team parachutes ->
   * touchdown at the spawns. Space / Enter / Esc or the Skip button ends it at once.
   */
  intro: {
    seconds: 11.6,
    /** Each president's original line: 4 windows of 1.2 s, starting at 0.35 s. */
    lineStart: 0.35,
    lineSeconds: 1.2,
    jumpStart: 5.15,
    skyfallStart: 6.35,
    parachuteStart: 8.05,
    landStart: 10.35,
    endFadeSeconds: 0.3,
    /** Line order in the suite: the player's president is always featured at the podium. */
    order: ["ronald-grump", "george-shrub", "joel-byden", "barry-obama"] as readonly string[],
    lines: {
      "ronald-grump": "Buckle up. We're dropping the biggest rally in history.",
      "george-shrub": "Strap in, team. The banner's coming with us.",
      "joel-byden": "All aboard. Next stop: the other guy's HQ.",
      "barry-obama": "They gave me a mic and a parachute. Watch this.",
    } as Record<string, string>,
    /** Synth voice blip cue per president line. */
    voiceSfx: {
      "ronald-grump": "introGrump",
      "george-shrub": "introShrub",
      "joel-byden": "introByden",
      "barry-obama": "introObama",
    } as Record<string, "introGrump" | "introShrub" | "introByden" | "introObama">,
    /** Suite camera: doorway framing through the briefing-room partition, one angle per line. */
    suiteCamera: {
      fov: 38,
      speaker: { x: 0, y: 0, z: -5.02 },
      base: { x: 0.3, y: 1.46, z: -2.4 },
      lookY: 1.03,
      punchIn: 0.2,
      shake: 0.012,
    },
    /** Skyfall and parachute staging values (metres). */
    sky: {
      jumpSequence: 0.075,
      chuteStartY: 8.2,
      chuteEndY: 0.4,
    },
  },
  /**
   * Ultimate cinematic (Run 2.14): every president gets a 3.0 s skippable widescreen shot on X
   * when the Public Opinion meter is full. The ult clip plays on the live rig; the camera
   * punches in on the beat with per-president effects and a synth sting. Skip / Esc cancels
   * the shot early, and the special still fires at once.
   */
  ultimate: {
    /** Shot length in seconds (matches the 3.0 s ult clips). */
    seconds: 3.0,
    /** Camera punch-in: starts wide, eases into the close-up over this many seconds. */
    punchSeconds: 0.55,
    /** Peak beat: burst, billboard pop, extra shake and the main effect accent. */
    hitAt: 0.85,
    /** Letterbox bar height as a percent of the viewport height. */
    letterboxPct: 11,
    billboard: {
      delay: 0.22,
      popSeconds: 0.42,
      sideX: 0.84,
      back: 0.1,
      height: 1.98,
      width: 1.2,
    },
    byPolitician: {
      "ronald-grump": {
        kind: specialForPolitician("ronald-grump").kind,
        clip: "ult_grump_rally",
        sting: "ultGrump" as const,
        kicker: "Public Opinion Special · Ronald Grump",
        title: "The Rally King",
        subtitle: "A huge rally is about to begin.",
        billboard: "HUGE!",
        accent: "#ffcf3f",
        camera: { fovStart: 44, fovEnd: 30, orbitStart: -0.55, orbitEnd: 0.42, distanceStart: 5.3, distanceEnd: 3.2, heightStart: 1.25, heightEnd: 1.62, lookAtY: 1.46 },
      },
      "george-shrub": {
        kind: specialForPolitician("george-shrub").kind,
        clip: "ult_shrub_banner",
        sting: "ultShrub" as const,
        kicker: "Public Opinion Special · George Shrub",
        title: "Mission Accomplished",
        subtitle: "The banner goes up. The crowd goes wild.",
        billboard: "MISSION ACCOMPLISHED",
        accent: "#d9b13b",
        camera: { fovStart: 44, fovEnd: 31, orbitStart: 0.72, orbitEnd: -0.32, distanceStart: 5.0, distanceEnd: 3.45, heightStart: 1.12, heightEnd: 1.4, lookAtY: 1.52 },
      },
      "joel-byden": {
        kind: specialForPolitician("joel-byden").kind,
        clip: "ult_byden_train",
        sting: "ultByden" as const,
        kicker: "Public Opinion Special · Joel Byden",
        title: "Amtrak Joel",
        subtitle: "All aboard. Next stop: the other guy's HQ.",
        billboard: "ALL ABOARD!",
        accent: "#4f8dff",
        camera: { fovStart: 45, fovEnd: 31, orbitStart: 0.38, orbitEnd: -0.5, distanceStart: 5.3, distanceEnd: 3.3, heightStart: 1.15, heightEnd: 1.42, lookAtY: 1.38 },
      },
      "barry-obama": {
        kind: specialForPolitician("barry-obama").kind,
        clip: "ult_obama_orator",
        sting: "ultObama" as const,
        kicker: "Public Opinion Special · Barry O'Bama",
        title: "The Orator",
        subtitle: "The mic drops. The room stands.",
        billboard: "THE ORATOR",
        accent: "#7fb2ff",
        camera: { fovStart: 45, fovEnd: 29, orbitStart: -0.14, orbitEnd: 0.16, distanceStart: 5.1, distanceEnd: 3.0, heightStart: 1.28, heightEnd: 1.52, lookAtY: 1.44 },
      },
    } satisfies Record<UltimatePresidentId, UltimateConfig>,
  },
  /** Run 2.13 explosive knockouts: world flash, extra confetti, tiny camera shake and comic word. */
  knockout: {
    flash: {
      /** World flash sprite and HUD screen flash length in seconds. */
      seconds: 0.18,
      /** World flash sprite diameter in metres at full strength. */
      worldSize: 3.4,
      /** Screen tint strength (0 = off). */
      screenOpacity: 0.3,
    },
    confetti: {
      /** Extra confetti pieces added on top of the existing knockout burst. */
      extraCount: 54,
    },
    /** Tiny camera shake, applied only for the player's own knockouts (skipped under reduced motion). */
    shake: {
      seconds: 0.17,
      /** Metres of camera offset at full strength. */
      amplitude: 0.05,
      /** Oscillation rate in radians per second. */
      frequency: 46,
      /** Camera roll in radians at full strength. */
      roll: 0.007,
    },
    /** Comic word pop. It sits right of the crosshair so it never covers the middle of the screen. */
    comic: {
      seconds: 0.55,
      words: ["BOOM!", "KAPOW!", "WHAM!", "DING!"] as readonly string[],
      /** Gap between the screen centre and the left edge of the word, in pixels. */
      offsetX: 92,
    },
  },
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
      /** Hit flash length in seconds. The sim's damage, respawn and mic shove timers derive from it. */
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

const DEFAULT_ULTIMATE_PRESIDENT: UltimatePresidentId = "ronald-grump";

/** The one lookup from a president id to its ultimate config (unknown ids fall back to Grump). */
export function ultimateForPolitician(politicianId: string): UltimateConfig {
  return FEEL.ultimate.byPolitician[politicianId as UltimatePresidentId] ?? FEEL.ultimate.byPolitician[DEFAULT_ULTIMATE_PRESIDENT];
}

/** The reverse lookup from a special kind to the president that owns it. */
export function politicianForUltimateKind(kind: SpecialKind): UltimatePresidentId {
  return ULTIMATE_PRESIDENT_IDS.find((id) => FEEL.ultimate.byPolitician[id].kind === kind) ?? DEFAULT_ULTIMATE_PRESIDENT;
}

export const VOTES_PER_KNOCKOUT = FEEL.votesPerKnockout;
export const KNOCKOUT_VOTES = FEEL.votesPerKnockout;
export const SCORE_TARGET = FEEL.scoreTarget;
export const MATCH_START_SECONDS = FEEL.matchSeconds;
/** 270 / 13 = 20.77, so 21 knockouts win the match. */
export const KNOCKOUTS_TO_WIN = Math.ceil(FEEL.scoreTarget / FEEL.votesPerKnockout);
