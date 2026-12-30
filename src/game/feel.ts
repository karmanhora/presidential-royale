import type { GunModelId } from "./weapons";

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
  /** Run 2.13 bigger presidents: head scale, caricature size, hitbox and overhead label heights. */
  character: {
    /** Uniform scale on the Head bone (every animation clip keys Head.scale; feel.ts wins). */
    headScale: 1.5,
    /** Extra size multiplier for the procedural caricature features attached to the head. */
    caricatureScale: 1,
    /** Bot head hitbox: cylinder radius and feet-relative band, matched to the 1.5x head. */
    headHitbox: { radius: 0.34, bottom: 1.46, top: 2.01 },
    /** Overhead label heights above the feet (nameplate, redacted plate, speech bubble). */
    nameplateY: 2.36,
    redactedPlateY: 2.31,
    bubbleY: 2.98,
  },
  /** Run 2.13 cinematic special: Ronald Grump's "The Rally King" opens with a widescreen moment. */
  cinematic: {
    /** Only this president gets the cinematic before his special. */
    politicianId: "ronald-grump",
    grumpRally: {
      /** Widescreen moment length in seconds (3 to 4 s). Skip ends it at once. */
      seconds: 3.4,
      /** Camera: front orbit from left to right, pulling slightly closer and rising. */
      fov: 32,
      orbitStart: -0.5,
      orbitEnd: 0.42,
      distanceStart: 4.6,
      distanceEnd: 3.9,
      heightStart: 1.32,
      heightEnd: 1.62,
      lookAtY: 1.5,
      /** Gold crown: landing height above the feet, drop height and drop length (with bounce). */
      crownHeight: 2.02,
      crownDropFrom: 1.6,
      crownDropSeconds: 0.85,
      /** \"HUGE!\" billboard: delay, pop length, side offset, depth behind the player, height above feet and width. */
      hugeDelay: 0.22,
      hugePopSeconds: 0.42,
      hugeSideX: 1.28,
      hugeBack: 0.85,
      hugeHeight: 2.08,
      hugeWidth: 1.9,
      /** Opening confetti burst count, extra rally rain multiplier and gold floor glow opacity. */
      burstCount: 90,
      confettiRate: 1.6,
      glowOpacity: 0.75,
      /** Letterbox bar height as a percent of the viewport height. */
      letterboxPct: 11,
      /** Overlay text. */
      kicker: "Public Opinion Special · Ronald Grump",
      title: "The Rally King",
      subtitle: "A huge rally is about to begin.",
    },
  },
  /** Run 2.13 face-off intro: a skippable freeze before every match. Card lines are each president's slogan. */
  faceOff: {
    /** Intro length in seconds. Space, Enter, Esc or the Skip button end it at once. */
    seconds: 3,
    /**
     * 3D stage framing for the four presidents (Grump, Shrub | Byden, O'Bama from left to right),
     * matched to the loadout inspect preview: 26° lens, lean-back camera height, light bob.
     */
    stage: {
      fov: 26,
      cameraZ: 10.8,
      cameraY: 1.3,
      lookAtY: 0.92,
      /** Narrow canvases (portrait phones) pull the camera back to keep this half-width, so figures never overlap. */
      minHalfWidth: 2.45,
      /** Slot x positions as a signed fraction of the half-width: [Grump, Shrub | Byden, O'Bama]. */
      slotFractions: [-0.76, -0.26, 0.26, 0.76],
      /** Outer figures turn this far toward the centre (radians); idle sway, bob and drop-in. */
      turnIn: 0.24,
      sway: 0.07,
      swayRate: 1.5,
      bob: 0.02,
      bobRate: 2.2,
      drop: 0.12,
    },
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
      /** Metres above the bot's feet (matches FEEL.character.markerHeight). */
      height: 3.2,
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

export const VOTES_PER_KNOCKOUT = FEEL.votesPerKnockout;
export const KNOCKOUT_VOTES = FEEL.votesPerKnockout;
export const SCORE_TARGET = FEEL.scoreTarget;
export const MATCH_START_SECONDS = FEEL.matchSeconds;
/** 270 / 13 = 20.77, so 21 knockouts win the match. */
export const KNOCKOUTS_TO_WIN = Math.ceil(FEEL.scoreTarget / FEEL.votesPerKnockout);
