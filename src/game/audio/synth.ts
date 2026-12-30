/**
 * Synthesized sound library for Presidential Royale.
 *
 * Every sound is built in code from oscillators, filtered noise buffers and envelopes.
 * No samples, no music, no voice imitation and no words. Each `play` function schedules
 * its whole sound at an absolute time so the same code renders in a live AudioContext
 * and in an OfflineAudioContext (used by probeSounds to check levels and durations).
 */

import { FEEL } from "../feel";

export type SfxName =
  // Weapons and combat.
  | "rifle"
  | "scatter"
  | "dryFire"
  | "swap"
  | "hitTick"
  // Run 2.12: higher crisp tick for headshots, distinct low + bell confirm for knockouts.
  | "hitHeadshot"
  | "hitKill"
  | "confettiPop"
  | "knockoutPop"
  | "respawnBlip"
  // Run 2.0 match: the player took a hit.
  | "hurt"
  // Movement.
  | "stepHard"
  | "stepGrass"
  | "jump"
  | "land"
  | "slide"
  | "crouch"
  // Ability.
  | "rallyHorn"
  // Pickup pads and items.
  | "pickup"
  | "padSpawn"
  | "itemEmpty"
  | "crateStamp"
  | "micDrop"
  | "redactedOn"
  | "redactedOff"
  | "sleepyThrow"
  | "sleepyPoof"
  | "sleepyEnd"
  | "shieldOn"
  | "filibuster"
  | "alterEgo"
  // Taunts.
  | "tauntLaugh"
  | "tauntCheer"
  | "tauntDance"
  | "tauntRead"
  // Knockout feed and banners.
  | "feedPop"
  | "gagPhone"
  | "gagSplit"
  | "gagCards"
  // Interface.
  | "uiHover"
  | "uiSelect"
  | "uiDeploy"
  | "uiPauseOpen"
  | "uiPauseClose"
  | "uiSlider"
  // Arsenal: new guns, melee and character specials.
  | "filibusterSmg"
  | "exitPoll"
  | "redTapeFire"
  | "tapeStick"
  | "tapeRip"
  | "porkThump"
  | "porkWhistle"
  | "porkBoom"
  | "crowdGasp"
  | "meleeWhoosh"
  | "meleeTing"
  | "meleeSnip"
  | "meleeScratch"
  | "specialReady"
  | "specialRally"
  | "rallyCheer"
  | "specialBanner"
  | "specialTrain"
  | "railClatter"
  | "specialOrator"
  | "crowdOoh"
  | "powerPickup"
  // Phase 3: emote wheel, shop and campaign economy.
  | "emotePop"
  | "capture"
  | "uiBuy"
  | "uiStamp"
  | "uiDeny"
  | "uiEquip"
  | "uiLegendary"
  | "levelUp"
  // Run 2.7 ballistic layer: snaps, impacts, casings and synced reloads.
  | "bulletSnap"
  | "casing"
  | "impactMarble"
  | "impactSand"
  | "impactWood"
  | "impactMetal"
  | "impactWater"
  | "impactGrass"
  | "magOut"
  | "magIn"
  | "pumpBack"
  | "pumpForward"
  | "tapeRoll"
  | "tapeSlap"
  // Run 2.8: shield/health feedback, pickups, Capture the Flag, headshot ding, ricochet.
  | "shieldHit"
  | "shieldBreak"
  | "shieldRegen"
  | "heartbeat"
  | "headshotDing"
  | "ricochet"
  | "pickupHealth"
  | "pickupShield"
  | "pickupAmmo"
  | "pickupCash"
  | "flagPickup"
  | "flagDrop"
  | "flagReturn"
  | "flagScore"
  // Run 2.14 match intro: voice blips per president, jump, canopy, touchdown.
  | "introGrump"
  | "introShrub"
  | "introByden"
  | "introObama"
  | "introJump"
  | "introChute"
  | "introLand"
  // Run 2.14 ultimate cinematic stings (one per president).
  | "ultGrump"
  | "ultShrub"
  | "ultByden"
  | "ultObama";

export const SOUND_NAMES: readonly SfxName[] = [
  "rifle",
  "scatter",
  "dryFire",
  "swap",
  "hitTick",
  "hitHeadshot",
  "hitKill",
  "confettiPop",
  "knockoutPop",
  "respawnBlip",
  "hurt",
  "stepHard",
  "stepGrass",
  "jump",
  "land",
  "slide",
  "crouch",
  "rallyHorn",
  "pickup",
  "padSpawn",
  "itemEmpty",
  "crateStamp",
  "micDrop",
  "redactedOn",
  "redactedOff",
  "sleepyThrow",
  "sleepyPoof",
  "sleepyEnd",
  "shieldOn",
  "filibuster",
  "alterEgo",
  "tauntLaugh",
  "tauntCheer",
  "tauntDance",
  "tauntRead",
  "feedPop",
  "gagPhone",
  "gagSplit",
  "gagCards",
  "uiHover",
  "uiSelect",
  "uiDeploy",
  "uiPauseOpen",
  "uiPauseClose",
  "uiSlider",
  "filibusterSmg",
  "exitPoll",
  "redTapeFire",
  "tapeStick",
  "tapeRip",
  "porkThump",
  "porkWhistle",
  "porkBoom",
  "crowdGasp",
  "meleeWhoosh",
  "meleeTing",
  "meleeSnip",
  "meleeScratch",
  "specialReady",
  "specialRally",
  "rallyCheer",
  "specialBanner",
  "specialTrain",
  "railClatter",
  "specialOrator",
  "crowdOoh",
  "powerPickup",
  "emotePop",
  "capture",
  "uiBuy",
  "uiStamp",
  "uiDeny",
  "uiEquip",
  "uiLegendary",
  "levelUp",
  "bulletSnap",
  "casing",
  "impactMarble",
  "impactSand",
  "impactWood",
  "impactMetal",
  "impactWater",
  "impactGrass",
  "magOut",
  "magIn",
  "pumpBack",
  "pumpForward",
  "tapeRoll",
  "tapeSlap",
  "shieldHit",
  "shieldBreak",
  "shieldRegen",
  "heartbeat",
  "headshotDing",
  "ricochet",
  "pickupHealth",
  "pickupShield",
  "pickupAmmo",
  "pickupCash",
  "flagPickup",
  "flagDrop",
  "flagReturn",
  "flagScore",
  "introGrump",
  "introShrub",
  "introByden",
  "introObama",
  "introJump",
  "introChute",
  "introLand",
  "ultGrump",
  "ultShrub",
  "ultByden",
  "ultObama",
];

export interface SfxOptions {
  /** Multiplier on the designed level (default 1). */
  gain?: number;
  /** Multiplier on tuned pitches, where the sound supports it. */
  pitch?: number;
  /** Generic magnitude, e.g. landing speed. */
  value?: number;
}

export interface SoundDef {
  throttleMs: number;
  /** Longest lifetime of the voice's nodes in seconds, for voice-pool bookkeeping (default 1.4 s). */
  dur?: number;
  /** Furthest distance in metres a world cue of this sound can be heard (default: the shared 34 m). */
  hear?: number;
  play(ctx: BaseAudioContext, dest: AudioNode, at: number, opts: SfxOptions): void;
}

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

type Ctx = BaseAudioContext;

const NOISE_SECONDS = 2;
let noiseOffset = 0.11;

interface NoiseBank {
  white: AudioBuffer;
  brown: AudioBuffer;
}

const noiseCache = new WeakMap<Ctx, NoiseBank>();

/** Deterministic noise buffers, cached once per context (no per-shot allocation). */
function noiseBank(ctx: Ctx): NoiseBank {
  let bank = noiseCache.get(ctx);
  if (bank) return bank;
  const len = Math.floor(ctx.sampleRate * NOISE_SECONDS);
  let seed = 0x2f6e2b1;
  const next = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };
  const white = ctx.createBuffer(1, len, ctx.sampleRate);
  const wd = white.getChannelData(0);
  for (let i = 0; i < len; i++) wd[i] = next();
  const brown = ctx.createBuffer(1, len, ctx.sampleRate);
  const bd = brown.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = (last + 0.02 * next()) / 1.02;
    bd[i] = Math.max(-1, Math.min(1, last * 3.4));
  }
  bank = { white, brown };
  noiseCache.set(ctx, bank);
  return bank;
}

function clampNum(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

interface ToneSpec {
  type?: OscillatorType;
  f0: number;
  f1?: number;
  curve?: "exp" | "lin";
  dur: number;
  gain: number;
  attack?: number;
  hold?: number;
  detune?: number;
  filter?: { type: BiquadFilterType; f0: number; f1?: number; q?: number };
}

function applyEnvelope(
  g: GainNode,
  t: number,
  dur: number,
  attack: number,
  peak: number,
  hold: number | undefined,
): void {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  if (hold !== undefined && hold > 0) {
    const end = Math.min(t + dur - 0.012, t + attack + hold);
    if (end > t + attack + 0.002) g.gain.setValueAtTime(peak, end);
  }
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}

function tone(ctx: Ctx, dest: AudioNode, at: number, spec: ToneSpec): void {
  const t = Math.max(0, at);
  const dur = Math.max(0.03, spec.dur);
  const attack = clampNum(spec.attack ?? 0.004, 0.002, dur - 0.01);
  const peak = Math.max(0.0002, spec.gain);
  const osc = ctx.createOscillator();
  osc.type = spec.type ?? "sine";
  osc.frequency.setValueAtTime(Math.max(10, spec.f0), t);
  if (spec.f1 !== undefined && spec.f1 !== spec.f0) {
    const f1 = Math.max(10, spec.f1);
    if (spec.curve === "lin") osc.frequency.linearRampToValueAtTime(f1, t + dur);
    else osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
  }
  if (spec.detune !== undefined) osc.detune.setValueAtTime(spec.detune, t);
  let node: AudioNode = osc;
  if (spec.filter) {
    const f = ctx.createBiquadFilter();
    f.type = spec.filter.type;
    f.Q.setValueAtTime(spec.filter.q ?? 0.8, t);
    const ff0 = Math.max(20, spec.filter.f0);
    f.frequency.setValueAtTime(ff0, t);
    if (spec.filter.f1 !== undefined && spec.filter.f1 !== ff0) {
      f.frequency.exponentialRampToValueAtTime(Math.max(20, spec.filter.f1), t + dur);
    }
    node.connect(f);
    node = f;
  }
  const g = ctx.createGain();
  applyEnvelope(g, t, dur, attack, peak, spec.hold);
  node.connect(g);
  g.connect(dest);
  osc.start(t);
  osc.stop(t + dur + 0.04);
}

interface NoiseSpec {
  kind?: "white" | "brown";
  dur: number;
  gain: number;
  attack?: number;
  hold?: number;
  filter?: { type: BiquadFilterType; f0: number; f1?: number; q?: number };
  rate?: number;
}

function noise(ctx: Ctx, dest: AudioNode, at: number, spec: NoiseSpec): void {
  const t = Math.max(0, at);
  const dur = Math.max(0.03, spec.dur);
  const attack = clampNum(spec.attack ?? 0.004, 0.002, dur - 0.01);
  const peak = Math.max(0.0002, spec.gain);
  const bank = noiseBank(ctx);
  const src = ctx.createBufferSource();
  src.buffer = spec.kind === "brown" ? bank.brown : bank.white;
  src.loop = true;
  if (spec.rate !== undefined) src.playbackRate.setValueAtTime(spec.rate, t);
  let node: AudioNode = src;
  if (spec.filter) {
    const f = ctx.createBiquadFilter();
    f.type = spec.filter.type;
    f.Q.setValueAtTime(spec.filter.q ?? 0.9, t);
    const ff0 = Math.max(20, spec.filter.f0);
    f.frequency.setValueAtTime(ff0, t);
    if (spec.filter.f1 !== undefined && spec.filter.f1 !== ff0) {
      f.frequency.exponentialRampToValueAtTime(Math.max(20, spec.filter.f1), t + dur);
    }
    node.connect(f);
    node = f;
  }
  const g = ctx.createGain();
  applyEnvelope(g, t, dur, attack, peak, spec.hold);
  node.connect(g);
  g.connect(dest);
  noiseOffset = (noiseOffset + 0.317) % 1.6;
  src.start(t, noiseOffset);
  src.stop(t + dur + 0.04);
}

/** Short bell-like chime from three partials. */
function bell(ctx: Ctx, dest: AudioNode, at: number, freq: number, gain: number, dur: number, bright = 1): void {
  tone(ctx, dest, at, { f0: freq, dur, gain, attack: 0.004 });
  tone(ctx, dest, at, { f0: freq * 2.01, dur: dur * 0.7, gain: gain * 0.4 * bright, attack: 0.004 });
  tone(ctx, dest, at, { f0: freq * 3.02, dur: dur * 0.45, gain: gain * 0.18 * bright, attack: 0.003 });
}

/** Brass-ish voice: detuned saw pair through a closing lowpass with a soft attack. */
function brass(ctx: Ctx, dest: AudioNode, at: number, f0: number, dur: number, gain: number, bright = 1100): void {
  tone(ctx, dest, at, {
    type: "sawtooth",
    f0,
    dur,
    gain,
    attack: 0.028,
    hold: dur * 0.55,
    filter: { type: "lowpass", f0: bright, f1: bright * 0.72, q: 0.9 },
  });
  tone(ctx, dest, at, {
    type: "sawtooth",
    f0,
    f1: f0 * 0.992,
    dur,
    gain: gain * 0.5,
    attack: 0.034,
    hold: dur * 0.55,
    detune: 8,
    filter: { type: "lowpass", f0: bright * 0.9, q: 0.9 },
  });
}

/** Synthesized crowd swell ("ooh" / cheer vowel): detuned low saws plus formant noise. No words. */
function crowd(ctx: Ctx, dest: AudioNode, at: number, gain: number, dur: number, base = 300, bright = 1): void {
  tone(ctx, dest, at, {
    type: "sawtooth",
    f0: base,
    f1: base * 0.82,
    dur,
    gain: gain * 0.22,
    attack: dur * 0.16,
    hold: dur * 0.3,
    detune: -7,
    filter: { type: "lowpass", f0: 760, q: 0.7 },
  });
  tone(ctx, dest, at, {
    type: "sawtooth",
    f0: base * 1.5,
    f1: base * 1.23,
    dur,
    gain: gain * 0.13,
    attack: dur * 0.18,
    hold: dur * 0.28,
    detune: 6,
    filter: { type: "lowpass", f0: 880, q: 0.7 },
  });
  noise(ctx, dest, at, {
    dur,
    gain: gain * 0.46,
    attack: dur * 0.18,
    hold: dur * 0.26,
    filter: { type: "bandpass", f0: 520 * bright, f1: 430 * bright, q: 2.4 },
  });
  noise(ctx, dest, at, {
    dur: dur * 0.9,
    gain: gain * 0.24 * bright,
    attack: dur * 0.2,
    hold: dur * 0.22,
    filter: { type: "bandpass", f0: 980 * bright, f1: 820 * bright, q: 3.2 },
  });
  noise(ctx, dest, at, {
    dur: dur * 0.85,
    gain: gain * 0.1 * bright,
    attack: dur * 0.22,
    hold: dur * 0.18,
    filter: { type: "highpass", f0: 2400, q: 0.5 },
  });
}

/** Kick drum: pitched sine drop plus a tiny noise click. */
function kick(ctx: Ctx, dest: AudioNode, at: number, gain: number, f0 = 125, f1 = 45, dur = 0.17): void {
  tone(ctx, dest, at, { f0, f1, dur, gain, attack: 0.003 });
  noise(ctx, dest, at, { dur: 0.022, gain: gain * 0.18, filter: { type: "lowpass", f0: 1100, q: 0.7 } });
}

/**
 * Run 2.7 ballistic gunshot: three stacked layers, all synthesized.
 *   1. crack  - supersonic muzzle snap: a 1.5 ms high-passed noise burst plus a tiny square click.
 *   2. body   - chest thump: a fast falling sine plus low-passed brown noise, the "thud" of the report.
 *   3. tail   - outdoor echo: a wide band-passed noise tail with a few early reflection taps
 *               (single bounces off nearby walls; no feedback, so it never rings on).
 * `g` is the cue gain and `p` the pitch multiplier (weapon variant and random per-shot drift).
 */
interface GunLayers {
  crack: { dur: number; gain: number; hp: number; clickF: number; clickGain: number };
  body: { f0: number; f1: number; dur: number; gain: number; noiseDur: number; noiseGain: number };
  tail: { dur: number; gain: number; f0: number; f1: number; q: number; taps: readonly number[] };
}

let gunPunchCurve: Float32Array<ArrayBuffer> | null = null;

/** Soft-knee saturator curve shared by every gun shot: linear up to 0.7, then rounds off to 0.98. */
function getGunPunchCurve(): Float32Array<ArrayBuffer> {
  if (gunPunchCurve) return gunPunchCurve;
  const n = 1024;
  const curve = new Float32Array(n);
  const knee = 0.7;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const ax = Math.abs(x);
    const y = ax <= knee ? ax : knee + (0.98 - knee) * Math.tanh((ax - knee) / (0.98 - knee));
    curve[i] = Math.sign(x) * y;
  }
  gunPunchCurve = curve;
  return curve;
}

function gunShot(ctx: Ctx, dest: AudioNode, at: number, g: number, p: number, l: GunLayers): void {
  // Run 2.12 gun punch: drive every layer harder, then round off the top of the transient with
  // a soft-knee saturator. Quiet and mid layers pass untouched (full gain lift); peaks stay
  // under the probe limit (<= 1.05) and never hard-clip in the live mix.
  const punch = FEEL.effects.gunPunch;
  let out: AudioNode = dest;
  if (punch > 1.001) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = getGunPunchCurve();
    shaper.oversample = "2x";
    shaper.connect(dest);
    out = shaper;
  }
  g *= punch;
  noise(ctx, out, at, { dur: l.crack.dur, gain: l.crack.gain * g, attack: 0.0015, filter: { type: "highpass", f0: l.crack.hp * p, q: 0.7 } });
  tone(ctx, out, at, { type: "square", f0: l.crack.clickF * p, f1: l.crack.clickF * 0.45 * p, dur: 0.015, gain: l.crack.clickGain * g, attack: 0.0015, filter: { type: "lowpass", f0: 5200, q: 0.7 } });
  tone(ctx, out, at, { f0: l.body.f0 * p, f1: l.body.f1 * p, dur: l.body.dur, gain: l.body.gain * g, attack: 0.003 });
  noise(ctx, out, at, { kind: "brown", dur: l.body.noiseDur, gain: l.body.noiseGain * g, filter: { type: "lowpass", f0: 820 * p, f1: 170 * p, q: 0.8 } });
  noise(ctx, out, at, { dur: l.tail.dur, gain: l.tail.gain * g, attack: 0.012, hold: l.tail.dur * 0.1, filter: { type: "bandpass", f0: l.tail.f0 * p, f1: l.tail.f1 * p, q: l.tail.q } });
  for (let i = 0; i < l.tail.taps.length; i++) {
    noise(ctx, out, at + l.tail.taps[i], { dur: l.tail.dur * 0.4, gain: l.tail.gain * g * (0.6 / (i + 1)), attack: 0.01, filter: { type: "bandpass", f0: l.tail.f0 * p * 0.8, f1: l.tail.f1 * p * 0.72, q: l.tail.q } });
  }
  noise(ctx, out, at, { dur: 0.035, gain: 0.055 * g, attack: 0.004, filter: { type: "highpass", f0: 5400, q: 0.6 } });
}

/** Small brass tick: a two-partial click used by bolts, latches and magazines. */
function mechClick(ctx: Ctx, dest: AudioNode, at: number, gain: number, f: number, dur = 0.028): void {
  noise(ctx, dest, at, { dur, gain, filter: { type: "bandpass", f0: f, q: 1.7 } });
  tone(ctx, dest, at, { type: "triangle", f0: f * 0.62, f1: f * 0.38, dur: dur * 1.7, gain: gain * 0.5, attack: 0.002 });
}

// ---------------------------------------------------------------------------
// Sound definitions
// ---------------------------------------------------------------------------

export const SOUND_DEFS: Record<SfxName, SoundDef> = {
  // --- Weapons ---------------------------------------------------------------

  rifle: {
    throttleMs: 16,
    dur: 0.42,
    hear: 95,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      const p = (opts.pitch ?? 1) * (0.95 + Math.random() * 0.1);
      // Talking Point Rifle: sharp crack over a firm body thump, short slap-back tail.
      gunShot(ctx, dest, at, g, p, {
        crack: { dur: 0.034, gain: 0.42, hp: 1900, clickF: 3000, clickGain: 0.16 },
        body: { f0: 190, f1: 62, dur: 0.12, gain: 0.46, noiseDur: 0.11, noiseGain: 0.3 },
        tail: { dur: 0.3, gain: 0.11, f0: 980, f1: 520, q: 0.7, taps: [0.05, 0.105] },
      });
    },
  },

  scatter: {
    throttleMs: 28,
    dur: 0.78,
    hear: 78,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      const p = (opts.pitch ?? 1) * (0.96 + Math.random() * 0.08);
      // Wave Scattergun: wide boom (crack + deep body + rolling tail), then the pump action.
      gunShot(ctx, dest, at, g, p, {
        crack: { dur: 0.05, gain: 0.38, hp: 1300, clickF: 2300, clickGain: 0.13 },
        body: { f0: 132, f1: 38, dur: 0.34, gain: 0.58, noiseDur: 0.3, noiseGain: 0.4 },
        tail: { dur: 0.46, gain: 0.11, f0: 760, f1: 360, q: 0.6, taps: [0.075, 0.155] },
      });
      const b = 0.3;
      mechClick(ctx, dest, at + b, 0.2 * g, 1500 * p, 0.075);
      tone(ctx, dest, at + b, { type: "triangle", f0: 420 * p, f1: 255 * p, dur: 0.07, gain: 0.09 * g, attack: 0.004 });
      mechClick(ctx, dest, at + b + 0.085, 0.16 * g, 2300, 0.028);
      mechClick(ctx, dest, at + b + 0.17, 0.22 * g, 880 * p, 0.07);
      mechClick(ctx, dest, at + b + 0.24, 0.2 * g, 1900, 0.034);
      tone(ctx, dest, at + b + 0.24, { type: "square", f0: 300, f1: 175, dur: 0.035, gain: 0.09 * g, attack: 0.002 });
    },
  },

  dryFire: {
    throttleMs: 60,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      noise(ctx, dest, at, { dur: 0.026, gain: 0.11 * g, filter: { type: "highpass", f0: 2300, q: 0.7 } });
      tone(ctx, dest, at, { type: "square", f0: 1250, f1: 880, dur: 0.024, gain: 0.045 * g });
    },
  },

  swap: {
    throttleMs: 80,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      noise(ctx, dest, at, { dur: 0.18, gain: 0.13 * g, attack: 0.05, filter: { type: "bandpass", f0: 480, f1: 1500, q: 1.3 } });
      noise(ctx, dest, at + 0.19, { dur: 0.024, gain: 0.11 * g, filter: { type: "highpass", f0: 2200, q: 0.7 } });
      tone(ctx, dest, at + 0.19, { f0: 430, f1: 270, dur: 0.045, gain: 0.07 * g });
    },
  },

  hitTick: {
    throttleMs: 32,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      tone(ctx, dest, at, { f0: 1500, f1: 1280, dur: 0.038, gain: 0.12 * g, attack: 0.002 });
      noise(ctx, dest, at, { dur: 0.016, gain: 0.045 * g, filter: { type: "highpass", f0: 3000, q: 0.7 } });
    },
  },

  hitHeadshot: {
    throttleMs: 32,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Run 2.12 headshot tick: clearly higher and brighter than the body tick, with a tiny ping.
      tone(ctx, dest, at, { type: "triangle", f0: 2450, f1: 2120, dur: 0.036, gain: 0.15 * g, attack: 0.0015 });
      tone(ctx, dest, at, { f0: 3720, dur: 0.075, gain: 0.065 * g, attack: 0.0015 });
      noise(ctx, dest, at, { dur: 0.014, gain: 0.055 * g, filter: { type: "highpass", f0: 5200, q: 0.7 } });
    },
  },

  hitKill: {
    throttleMs: 60,
    dur: 0.5,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Run 2.12 knockout confirm: low thump, short air slap, then a tight rising two-note bell.
      tone(ctx, dest, at, { f0: 185, f1: 54, dur: 0.17, gain: 0.44 * g, attack: 0.003 });
      noise(ctx, dest, at, { kind: "brown", dur: 0.12, gain: 0.2 * g, filter: { type: "lowpass", f0: 720, f1: 180, q: 0.8 } });
      noise(ctx, dest, at, { dur: 0.024, gain: 0.1 * g, filter: { type: "highpass", f0: 4200, q: 0.7 } });
      bell(ctx, dest, at + 0.015, 988, 0.17 * g, 0.24, 1.3);
      bell(ctx, dest, at + 0.085, 1480, 0.16 * g, 0.3, 1.4);
    },
  },

  confettiPop: {
    throttleMs: 25,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      tone(ctx, dest, at, { type: "triangle", f0: 520, f1: 900, dur: 0.055, gain: 0.14 * g });
      noise(ctx, dest, at, { dur: 0.06, gain: 0.12 * g, filter: { type: "bandpass", f0: 2000, q: 1.2 } });
      tone(ctx, dest, at, { f0: 260, f1: 140, dur: 0.065, gain: 0.12 * g });
    },
  },

  knockoutPop: {
    throttleMs: 110,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Bigger pop, then a short synthesized crowd "ooh" swell.
      tone(ctx, dest, at, { f0: 240, f1: 60, dur: 0.19, gain: 0.46 * g, attack: 0.003 });
      noise(ctx, dest, at, { dur: 0.13, gain: 0.18 * g, filter: { type: "bandpass", f0: 1300, f1: 520, q: 1.1 } });
      crowd(ctx, dest, at + 0.07, 0.3 * g, 0.8, 300);
    },
  },

  respawnBlip: {
    throttleMs: 60,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      tone(ctx, dest, at, { f0: 560, f1: 880, dur: 0.09, gain: 0.085 * g, attack: 0.006 });
      tone(ctx, dest, at + 0.09, { f0: 880, f1: 1320, dur: 0.11, gain: 0.075 * g, attack: 0.006 });
    },
  },

  hurt: {
    throttleMs: 70,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Run 2.0: a dull body thump with a short static crack, so taking a hit reads clearly.
      tone(ctx, dest, at, { f0: 190, f1: 70, dur: 0.16, gain: 0.42 * g, attack: 0.003 });
      noise(ctx, dest, at, { dur: 0.09, gain: 0.2 * g, filter: { type: "bandpass", f0: 1500, f1: 520, q: 0.8 } });
      tone(ctx, dest, at + 0.02, { type: "triangle", f0: 520, f1: 260, dur: 0.08, gain: 0.1 * g });
    },
  },

  // --- Movement --------------------------------------------------------------

  stepHard: {
    throttleMs: 45,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      noise(ctx, dest, at, { dur: 0.05, gain: 0.12 * g, filter: { type: "bandpass", f0: 950, q: 1.1 } });
      noise(ctx, dest, at, { kind: "brown", dur: 0.06, gain: 0.14 * g, filter: { type: "lowpass", f0: 520, q: 0.8 } });
      tone(ctx, dest, at, { f0: 108, f1: 70, dur: 0.055, gain: 0.14 * g });
    },
  },

  stepGrass: {
    throttleMs: 45,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      noise(ctx, dest, at, { kind: "brown", dur: 0.095, gain: 0.2 * g, attack: 0.012, filter: { type: "lowpass", f0: 480, f1: 300, q: 0.7 } });
      tone(ctx, dest, at, { f0: 86, f1: 60, dur: 0.055, gain: 0.08 * g });
      noise(ctx, dest, at, { dur: 0.06, gain: 0.035 * g, attack: 0.015, filter: { type: "bandpass", f0: 1500, q: 0.8 } });
    },
  },

  jump: {
    throttleMs: 80,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      noise(ctx, dest, at, { dur: 0.16, gain: 0.12 * g, attack: 0.04, filter: { type: "bandpass", f0: 320, f1: 950, q: 1.2 } });
      tone(ctx, dest, at, { f0: 240, f1: 420, dur: 0.12, gain: 0.045 * g, attack: 0.02 });
    },
  },

  land: {
    throttleMs: 70,
    play(ctx, dest, at, opts) {
      const v = clampNum((opts.value ?? 8) / 8, 0.4, 1.6);
      const g = (opts.gain ?? 1) * v;
      tone(ctx, dest, at, { f0: 95, f1: 45, dur: 0.14, gain: 0.34 * g, attack: 0.004 });
      noise(ctx, dest, at, { kind: "brown", dur: 0.12, gain: 0.26 * g, filter: { type: "lowpass", f0: 380, q: 0.7 } });
      noise(ctx, dest, at, { dur: 0.022, gain: 0.045 * g, filter: { type: "bandpass", f0: 1200, q: 1 } });
    },
  },

  slide: {
    throttleMs: 250,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      noise(ctx, dest, at, { dur: 0.55, gain: 0.13 * g, attack: 0.04, filter: { type: "bandpass", f0: 1300, f1: 700, q: 0.8 } });
      noise(ctx, dest, at, { kind: "brown", dur: 0.5, gain: 0.1 * g, attack: 0.04, filter: { type: "lowpass", f0: 300, q: 0.7 } });
      for (let i = 0; i < 5; i++) {
        noise(ctx, dest, at + 0.06 + i * 0.09, { dur: 0.035, gain: 0.03 * g, filter: { type: "bandpass", f0: 1500 + i * 170, q: 2 } });
      }
    },
  },

  crouch: {
    throttleMs: 120,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      noise(ctx, dest, at, { dur: 0.11, gain: 0.08 * g, attack: 0.025, filter: { type: "bandpass", f0: 1900, q: 0.7 } });
      noise(ctx, dest, at + 0.05, { dur: 0.07, gain: 0.045 * g, attack: 0.02, filter: { type: "bandpass", f0: 2700, q: 0.8 } });
    },
  },

  // --- Ability ---------------------------------------------------------------

  rallyHorn: {
    throttleMs: 400,
    dur: 1.5,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Two-note brass fanfare into a crowd cheer swell.
      brass(ctx, dest, at, 262, 0.24, 0.13 * g, 1300);
      brass(ctx, dest, at, 392, 0.24, 0.09 * g, 1400);
      brass(ctx, dest, at + 0.2, 330, 0.44, 0.13 * g, 1400);
      brass(ctx, dest, at + 0.2, 440, 0.44, 0.09 * g, 1500);
      crowd(ctx, dest, at + 0.16, 0.24 * g, 1.25, 360, 1.15);
    },
  },

  // --- Pickup pads and items --------------------------------------------------

  pickup: {
    throttleMs: 60,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      noise(ctx, dest, at, { dur: 0.022, gain: 0.09 * g, filter: { type: "bandpass", f0: 1900, q: 1.1 } });
      tone(ctx, dest, at, { f0: 300, f1: 200, dur: 0.075, gain: 0.18 * g });
      tone(ctx, dest, at + 0.055, { type: "triangle", f0: 660, f1: 880, dur: 0.075, gain: 0.07 * g });
    },
  },

  padSpawn: {
    throttleMs: 120,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      tone(ctx, dest, at, { f0: 880, dur: 0.075, gain: 0.06 * g, attack: 0.006 });
      tone(ctx, dest, at + 0.07, { f0: 1320, dur: 0.13, gain: 0.05 * g, attack: 0.006 });
      noise(ctx, dest, at + 0.02, { dur: 0.15, gain: 0.025 * g, attack: 0.04, filter: { type: "highpass", f0: 3000, q: 0.6 } });
    },
  },

  itemEmpty: {
    throttleMs: 100,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      noise(ctx, dest, at, { dur: 0.02, gain: 0.055 * g, filter: { type: "highpass", f0: 2000, q: 0.7 } });
      tone(ctx, dest, at, { type: "square", f0: 600, f1: 450, dur: 0.028, gain: 0.032 * g });
    },
  },

  crateStamp: {
    throttleMs: 250,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      tone(ctx, dest, at, { f0: 130, f1: 52, dur: 0.17, gain: 0.46 * g, attack: 0.004 });
      noise(ctx, dest, at, { dur: 0.09, gain: 0.22 * g, filter: { type: "lowpass", f0: 620, f1: 260, q: 0.8 } });
      noise(ctx, dest, at, { dur: 0.03, gain: 0.1 * g, filter: { type: "bandpass", f0: 950, q: 1.4 } });
    },
  },

  micDrop: {
    throttleMs: 400,
    dur: 2.0,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Mic feedback screech: gliding tone with slow tremolo, into a bass thump and crowd "oooh".
      const fb = ctx.createGain();
      fb.gain.setValueAtTime(0.0001, at);
      fb.gain.linearRampToValueAtTime(0.12 * g, at + 0.05);
      fb.gain.setValueAtTime(0.12 * g, at + 0.42);
      fb.gain.exponentialRampToValueAtTime(0.0001, at + 0.58);
      fb.connect(dest);
      const lfo = ctx.createOscillator();
      lfo.frequency.setValueAtTime(7.5, at);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(0.045 * g, at);
      lfo.connect(lfoGain);
      lfoGain.connect(fb.gain);
      lfo.start(at);
      lfo.stop(at + 0.6);
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(1950, at);
      osc.frequency.exponentialRampToValueAtTime(2560, at + 0.56);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.8, at);
      osc.connect(og);
      og.connect(fb);
      osc.start(at);
      osc.stop(at + 0.6);
      noise(ctx, dest, at, { dur: 0.56, gain: 0.035 * g, attack: 0.06, hold: 0.34, filter: { type: "bandpass", f0: 2200, f1: 2600, q: 6 } });
      // Bass thump.
      tone(ctx, dest, at + 0.58, { f0: 118, f1: 36, dur: 0.56, gain: 0.62 * g, attack: 0.005 });
      noise(ctx, dest, at + 0.58, { kind: "brown", dur: 0.24, gain: 0.2 * g, filter: { type: "lowpass", f0: 460, q: 0.7 } });
      crowd(ctx, dest, at + 0.62, 0.32 * g, 1.05, 330, 1.05);
    },
  },

  redactedOn: {
    throttleMs: 200,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Paper shuffle: six short swishes.
      const swishes: Array<[number, number, number]> = [
        [0.0, 1900, 0.07],
        [0.07, 2600, 0.06],
        [0.13, 1700, 0.08],
        [0.2, 2900, 0.06],
        [0.26, 2100, 0.07],
        [0.32, 2500, 0.06],
      ];
      for (const [dt, f, dur] of swishes) {
        noise(ctx, dest, at + dt, { dur, gain: 0.065 * g, attack: 0.018, filter: { type: "bandpass", f0: f, f1: f * 0.7, q: 1.4 } });
      }
      // Censor beep.
      tone(ctx, dest, at + 0.3, { type: "square", f0: 1000, dur: 0.17, gain: 0.1 * g, attack: 0.005, hold: 0.125, filter: { type: "lowpass", f0: 2200, q: 0.6 } });
    },
  },

  redactedOff: {
    throttleMs: 200,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      tone(ctx, dest, at, { type: "square", f0: 1000, f1: 680, dur: 0.1, gain: 0.08 * g, attack: 0.005, hold: 0.05, filter: { type: "lowpass", f0: 2000, q: 0.6 } });
      noise(ctx, dest, at + 0.08, { dur: 0.18, gain: 0.05 * g, attack: 0.03, filter: { type: "bandpass", f0: 1900, f1: 800, q: 1.2 } });
    },
  },

  sleepyThrow: {
    throttleMs: 100,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      noise(ctx, dest, at, { dur: 0.22, gain: 0.14 * g, attack: 0.015, filter: { type: "lowpass", f0: 420, f1: 200, q: 0.7 } });
      tone(ctx, dest, at, { f0: 220, f1: 95, dur: 0.2, gain: 0.12 * g, attack: 0.01 });
    },
  },

  sleepyPoof: {
    throttleMs: 150,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      noise(ctx, dest, at, { dur: 0.3, gain: 0.2 * g, attack: 0.012, filter: { type: "lowpass", f0: 520, f1: 200, q: 0.7 } });
      tone(ctx, dest, at, { f0: 170, f1: 70, dur: 0.28, gain: 0.18 * g, attack: 0.008 });
      noise(ctx, dest, at + 0.26, { dur: 0.09, gain: 0.045 * g, attack: 0.02, filter: { type: "bandpass", f0: 900, q: 0.9 } });
    },
  },

  sleepyEnd: {
    throttleMs: 150,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Cartoon alarm clock: two quick bright bells.
      bell(ctx, dest, at, 1320, 0.14 * g, 0.42, 1.1);
      bell(ctx, dest, at + 0.02, 1760, 0.1 * g, 0.38, 1.1);
      noise(ctx, dest, at, { dur: 0.02, gain: 0.04 * g, filter: { type: "highpass", f0: 3000, q: 0.7 } });
      bell(ctx, dest, at + 0.21, 1320, 0.12 * g, 0.42, 1.1);
      bell(ctx, dest, at + 0.23, 1760, 0.085 * g, 0.38, 1.1);
    },
  },

  shieldOn: {
    throttleMs: 300,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Rubber-stamp thunk, then a bright "ding — TRUE" bell pair.
      tone(ctx, dest, at, { f0: 150, f1: 58, dur: 0.15, gain: 0.4 * g, attack: 0.004 });
      noise(ctx, dest, at, { dur: 0.075, gain: 0.18 * g, filter: { type: "lowpass", f0: 700, f1: 320, q: 0.8 } });
      noise(ctx, dest, at, { dur: 0.026, gain: 0.09 * g, filter: { type: "bandpass", f0: 1100, q: 1.4 } });
      bell(ctx, dest, at + 0.17, 1318.5, 0.17 * g, 0.8, 1.15);
      bell(ctx, dest, at + 0.35, 1568, 0.15 * g, 0.7, 1.1);
    },
  },

  filibuster: {
    throttleMs: 500,
    dur: 2.4,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Rapid "blah-blah" babble: formant-swept saw blips with consonant ticks. No words.
      let seed = 0x51f15e;
      const rnd = (): number => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 0xffffffff;
      };
      for (let i = 0; i < 24; i++) {
        const t = at + i * 0.085;
        const f = 122 + rnd() * 92;
        const f2 = f * (0.86 + rnd() * 0.3);
        const formant = 520 + rnd() * 380;
        tone(ctx, dest, t, {
          type: "sawtooth",
          f0: f,
          f1: f2,
          dur: 0.078,
          gain: 0.08 * g,
          attack: 0.01,
          hold: 0.02,
          filter: { type: "bandpass", f0: formant, f1: formant * 0.82, q: 3.4 },
        });
        noise(ctx, dest, t, { dur: 0.018, gain: 0.032 * g, filter: { type: "bandpass", f0: 1700 + rnd() * 700, q: 2 } });
      }
      // Gavel double-knock to close.
      const gavel = (t: number): void => {
        tone(ctx, dest, t, { type: "triangle", f0: 250, f1: 165, dur: 0.055, gain: 0.36 * g, attack: 0.003 });
        noise(ctx, dest, t, { dur: 0.024, gain: 0.12 * g, filter: { type: "bandpass", f0: 1500, q: 1.6 } });
      };
      gavel(at + 2.06);
      gavel(at + 2.16);
    },
  },

  alterEgo: {
    throttleMs: 400,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Synth power-up riser, then a laser zap and sizzle.
      tone(ctx, dest, at, { type: "sawtooth", f0: 160, f1: 1300, dur: 0.66, gain: 0.1 * g, attack: 0.06, hold: 0.2, filter: { type: "lowpass", f0: 600, f1: 3200, q: 1.2 } });
      tone(ctx, dest, at, { type: "triangle", f0: 220, f1: 1760, dur: 0.66, gain: 0.06 * g, attack: 0.06, hold: 0.2 });
      noise(ctx, dest, at, { dur: 0.66, gain: 0.055 * g, attack: 0.1, hold: 0.2, filter: { type: "bandpass", f0: 320, f1: 3000, q: 1.6 } });
      tone(ctx, dest, at + 0.62, { type: "sawtooth", f0: 2400, f1: 320, dur: 0.17, gain: 0.15 * g, attack: 0.004 });
      tone(ctx, dest, at + 0.62, { f0: 5000, f1: 800, dur: 0.13, gain: 0.05 * g, attack: 0.004 });
      noise(ctx, dest, at + 0.62, { dur: 0.22, gain: 0.085 * g, filter: { type: "highpass", f0: 2400, q: 0.7 } });
    },
  },

  // --- Taunts ----------------------------------------------------------------

  tauntLaugh: {
    throttleMs: 900,
    play(ctx, dest, at, opts) {
      // Volume-capped so it cannot be spammed into pain.
      const g = Math.min(1.15, opts.gain ?? 1) * 0.8;
      // Short airhorn: raspy, slightly falling brassy honk.
      tone(ctx, dest, at, { type: "sawtooth", f0: 392, f1: 330, dur: 0.36, gain: 0.13 * g, attack: 0.012, hold: 0.2, filter: { type: "lowpass", f0: 1900, q: 1.1 } });
      tone(ctx, dest, at, { type: "sawtooth", f0: 392, f1: 330, dur: 0.36, gain: 0.09 * g, attack: 0.014, hold: 0.2, detune: 14, filter: { type: "lowpass", f0: 1600, q: 1.1 } });
      tone(ctx, dest, at, { type: "square", f0: 196, f1: 165, dur: 0.34, gain: 0.05 * g, attack: 0.012, hold: 0.2, filter: { type: "lowpass", f0: 900, q: 0.8 } });
      // Chatter-like "ha ha ha" blips (no words, no voice imitation).
      for (let i = 0; i < 6; i++) {
        const t = at + 0.42 + i * 0.075;
        tone(ctx, dest, t, { type: "sawtooth", f0: 300 - i * 12, f1: 240 - i * 10, dur: 0.065, gain: 0.03 * g, attack: 0.008, filter: { type: "bandpass", f0: 900, f1: 700, q: 3 } });
      }
    },
  },

  tauntCheer: {
    throttleMs: 900,
    play(ctx, dest, at, opts) {
      const g = Math.min(1.2, opts.gain ?? 1);
      crowd(ctx, dest, at, 0.26 * g, 1.05, 380, 1.25);
      tone(ctx, dest, at + 0.16, { f0: 2300, f1: 3100, dur: 0.2, gain: 0.035 * g, attack: 0.01 });
      tone(ctx, dest, at + 0.5, { f0: 2600, f1: 2050, dur: 0.22, gain: 0.03 * g, attack: 0.01 });
    },
  },

  tauntDance: {
    throttleMs: 900,
    dur: 1.85,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Original disco-ish sting at about 118 BPM: four-on-the-floor kick, offbeat hats,
      // a short funky bass vamp and a chord stab. Written for this game.
      const beat = 0.34;
      for (let i = 0; i < 4; i++) kick(ctx, dest, at + i * beat, 0.4 * g, 128, 46, 0.16);
      for (let i = 0; i < 5; i++) {
        noise(ctx, dest, at + 0.17 + i * beat, { dur: 0.03, gain: 0.045 * g, filter: { type: "highpass", f0: 6500, q: 0.7 } });
      }
      const bassNotes = [73.4, 73.4, 87.3, 87.3, 98, 98, 110, 98];
      bassNotes.forEach((f, i) => {
        tone(ctx, dest, at + i * 0.17, {
          type: "sawtooth",
          f0: f,
          dur: 0.15,
          gain: 0.11 * g,
          attack: 0.008,
          hold: 0.04,
          filter: { type: "lowpass", f0: 520, f1: 360, q: 2.2 },
        });
      });
      const stab = (t: number, dur: number, gain: number): void => {
        for (const f of [293.7, 370, 440]) {
          tone(ctx, dest, t, { type: "sawtooth", f0: f, dur, gain, attack: 0.01, hold: dur * 0.3, filter: { type: "lowpass", f0: 1700, f1: 900, q: 1 } });
        }
      };
      stab(at, 0.17, 0.038 * g);
      stab(at + 0.68, 0.17, 0.038 * g);
      stab(at + 1.36, 0.3, 0.045 * g);
      noise(ctx, dest, at + 1.36, { dur: 0.26, gain: 0.035 * g, filter: { type: "highpass", f0: 5000, q: 0.6 } });
    },
  },

  tauntRead: {
    throttleMs: 900,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Page flip, then flat metronome ticks.
      noise(ctx, dest, at, { dur: 0.16, gain: 0.07 * g, attack: 0.035, filter: { type: "bandpass", f0: 1500, f1: 2800, q: 1.1 } });
      noise(ctx, dest, at + 0.1, { dur: 0.1, gain: 0.04 * g, attack: 0.02, filter: { type: "bandpass", f0: 2800, f1: 1700, q: 1.1 } });
      for (const dt of [0.36, 0.76]) {
        tone(ctx, dest, at + dt, { type: "square", f0: 1120, dur: 0.032, gain: 0.06 * g, attack: 0.003, filter: { type: "lowpass", f0: 2400, q: 0.6 } });
        noise(ctx, dest, at + dt, { dur: 0.014, gain: 0.03 * g, filter: { type: "highpass", f0: 2600, q: 0.7 } });
      }
    },
  },

  // --- Knockout feed and banners ----------------------------------------------

  feedPop: {
    throttleMs: 120,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      tone(ctx, dest, at, { f0: 720, f1: 980, dur: 0.065, gain: 0.09 * g, attack: 0.004 });
      noise(ctx, dest, at, { dur: 0.014, gain: 0.035 * g, filter: { type: "highpass", f0: 2200, q: 0.7 } });
    },
  },

  gagPhone: {
    throttleMs: 300,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Retro ring: 440 + 480 Hz warbled by a 21 Hz tremolo, two bursts, then a receiver click.
      const ring = ctx.createGain();
      ring.gain.setValueAtTime(0.0001, at);
      ring.connect(dest);
      const burst = (start: number, length: number): void => {
        ring.gain.setValueAtTime(0.0001, start);
        ring.gain.linearRampToValueAtTime(0.07 * g, start + 0.02);
        ring.gain.setValueAtTime(0.07 * g, start + length - 0.03);
        ring.gain.linearRampToValueAtTime(0.0001, start + length);
      };
      burst(at, 0.34);
      burst(at + 0.44, 0.34);
      const lfo = ctx.createOscillator();
      lfo.frequency.setValueAtTime(21, at);
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.setValueAtTime(0.05 * g, at);
      lfo.connect(lfoDepth);
      lfoDepth.connect(ring.gain);
      lfo.start(at);
      lfo.stop(at + 0.82);
      for (const f of [440, 480]) {
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(f, at);
        const og = ctx.createGain();
        og.gain.setValueAtTime(0.62, at);
        osc.connect(og);
        og.connect(ring);
        osc.start(at);
        osc.stop(at + 0.84);
      }
      // Receiver click.
      noise(ctx, dest, at + 0.86, { dur: 0.022, gain: 0.11 * g, filter: { type: "bandpass", f0: 2400, q: 1.3 } });
      tone(ctx, dest, at + 0.86, { type: "triangle", f0: 390, f1: 220, dur: 0.045, gain: 0.07 * g });
      noise(ctx, dest, at + 0.9, { dur: 0.018, gain: 0.06 * g, filter: { type: "highpass", f0: 2000, q: 0.7 } });
    },
  },

  gagSplit: {
    throttleMs: 300,
    dur: 1.8,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Record scratch: two quick reversed-pitch sweeps with needle noise.
      tone(ctx, dest, at, { type: "sawtooth", f0: 900, f1: 220, dur: 0.12, gain: 0.11 * g, attack: 0.004, filter: { type: "bandpass", f0: 1300, q: 2.4 } });
      tone(ctx, dest, at + 0.11, { type: "sawtooth", f0: 300, f1: 1150, dur: 0.13, gain: 0.1 * g, attack: 0.004, filter: { type: "bandpass", f0: 1500, q: 2.4 } });
      noise(ctx, dest, at, { dur: 0.25, gain: 0.06 * g, filter: { type: "bandpass", f0: 1900, q: 1.2 } });
      // Generic descending "wah wah wah waaah" brass notes.
      const notes: Array<[number, number, number]> = [
        [0.31, 220, 0.21],
        [0.55, 207.7, 0.21],
        [0.79, 196, 0.21],
        [1.03, 174.6, 0.55],
      ];
      for (const [dt, f, dur] of notes) {
        tone(ctx, dest, at + dt, { type: "sawtooth", f0: f, f1: f * 0.94, dur, gain: 0.12 * g, attack: 0.03, hold: dur * 0.45, filter: { type: "lowpass", f0: 950, f1: 480, q: 1.6 } });
        tone(ctx, dest, at + dt, { type: "sawtooth", f0: f, f1: f * 0.94, dur, gain: 0.07 * g, attack: 0.035, hold: dur * 0.45, detune: 12, filter: { type: "lowpass", f0: 820, q: 1.4 } });
      }
    },
  },

  gagCards: {
    throttleMs: 250,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Three card flips.
      for (let i = 0; i < 3; i++) {
        const t = at + i * 0.14;
        noise(ctx, dest, t, { dur: 0.055, gain: 0.09 * g, attack: 0.006, filter: { type: "bandpass", f0: 2600, f1: 1200, q: 1.3 } });
        noise(ctx, dest, t, { dur: 0.016, gain: 0.045 * g, filter: { type: "highpass", f0: 2000, q: 0.7 } });
      }
      // Pencil scribble: quick alternating swishes.
      for (let i = 0; i < 6; i++) {
        const t = at + 0.38 + i * 0.07;
        noise(ctx, dest, t, { dur: 0.06, gain: 0.04 * g, attack: 0.015, filter: { type: "bandpass", f0: i % 2 === 0 ? 3200 : 2500, f1: i % 2 === 0 ? 2600 : 3400, q: 1.8 } });
      }
    },
  },

  // --- Interface ---------------------------------------------------------------

  uiHover: {
    throttleMs: 50,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      tone(ctx, dest, at, { f0: 1750, f1: 1900, dur: 0.03, gain: 0.06 * g, attack: 0.003 });
    },
  },

  uiSelect: {
    throttleMs: 70,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      noise(ctx, dest, at, { dur: 0.018, gain: 0.05 * g, filter: { type: "bandpass", f0: 1800, q: 1.2 } });
      tone(ctx, dest, at, { f0: 240, f1: 120, dur: 0.095, gain: 0.17 * g, attack: 0.004 });
      tone(ctx, dest, at + 0.03, { type: "triangle", f0: 440, f1: 520, dur: 0.06, gain: 0.04 * g, attack: 0.006 });
    },
  },

  uiDeploy: {
    throttleMs: 500,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Broadcast sting: three-note brass arpeggio (D4, G4, D5) with a fifth under the last note.
      brass(ctx, dest, at, 293.7, 0.14, 0.085 * g, 1500);
      brass(ctx, dest, at + 0.12, 392, 0.14, 0.085 * g, 1600);
      brass(ctx, dest, at + 0.24, 587.3, 0.46, 0.09 * g, 1800);
      brass(ctx, dest, at + 0.24, 440, 0.46, 0.06 * g, 1600);
      brass(ctx, dest, at + 0.24, 146.8, 0.48, 0.07 * g, 700);
      noise(ctx, dest, at + 0.2, { dur: 0.5, gain: 0.055 * g, attack: 0.1, hold: 0.16, filter: { type: "bandpass", f0: 900, f1: 2600, q: 0.9 } });
    },
  },

  uiPauseOpen: {
    throttleMs: 80,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      tone(ctx, dest, at, { f0: 540, dur: 0.085, gain: 0.075 * g, attack: 0.006, hold: 0.03 });
      tone(ctx, dest, at + 0.08, { f0: 400, dur: 0.12, gain: 0.075 * g, attack: 0.006, hold: 0.04 });
    },
  },

  uiPauseClose: {
    throttleMs: 80,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      tone(ctx, dest, at, { f0: 400, dur: 0.085, gain: 0.075 * g, attack: 0.006, hold: 0.03 });
      tone(ctx, dest, at + 0.08, { f0: 540, dur: 0.12, gain: 0.075 * g, attack: 0.006, hold: 0.04 });
    },
  },

  uiSlider: {
    throttleMs: 40,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      tone(ctx, dest, at, { type: "triangle", f0: 1100, f1: 920, dur: 0.024, gain: 0.065 * g, attack: 0.003 });
      noise(ctx, dest, at, { dur: 0.014, gain: 0.032 * g, filter: { type: "highpass", f0: 2500, q: 0.7 } });
    },
  },

  // --- Arsenal: new guns --------------------------------------------------------

  filibusterSmg: {
    throttleMs: 9,
    dur: 0.13,
    hear: 78,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // value = consecutive shots held; pitch climbs with the streak (the "talking over everyone" gun).
      const streak = clampNum((opts.value ?? 1) - 1, 0, 23);
      const p = (0.86 + streak * 0.023) * (0.96 + Math.random() * 0.08);
      // Fast chatter: a clipped crack and a tight body with a very short tail, so 22 shots a second stay crisp.
      gunShot(ctx, dest, at, g, p, {
        crack: { dur: 0.017, gain: 0.38, hp: 2500, clickF: 3600, clickGain: 0.14 },
        body: { f0: 168, f1: 86, dur: 0.05, gain: 0.3, noiseDur: 0.045, noiseGain: 0.18 },
        tail: { dur: 0.07, gain: 0.05, f0: 1500, f1: 950, q: 0.9, taps: [] },
      });
    },
  },

  exitPoll: {
    throttleMs: 35,
    dur: 1.0,
    hear: 98,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      const p = (opts.pitch ?? 1) * (0.97 + Math.random() * 0.06);
      // Exit Poll Marksman: deep boom with a long rolling tail, then the bolt cycle.
      gunShot(ctx, dest, at, g, p, {
        crack: { dur: 0.06, gain: 0.42, hp: 1500, clickF: 2500, clickGain: 0.14 },
        body: { f0: 128, f1: 30, dur: 0.5, gain: 0.6, noiseDur: 0.6, noiseGain: 0.38 },
        tail: { dur: 0.95, gain: 0.15, f0: 700, f1: 330, q: 0.55, taps: [0.09, 0.19, 0.33] },
      });
      const b = 0.21;
      mechClick(ctx, dest, at + b, 0.12 * g, 3000, 0.028);
      tone(ctx, dest, at + b, { type: "triangle", f0: 1800 * p, dur: 0.03, gain: 0.05 * g, attack: 0.002 });
      noise(ctx, dest, at + b + 0.035, { dur: 0.09, gain: 0.1 * g, attack: 0.02, filter: { type: "bandpass", f0: 1200 * p, f1: 700 * p, q: 2 } });
      mechClick(ctx, dest, at + b + 0.15, 0.14 * g, 2100, 0.04);
      tone(ctx, dest, at + b + 0.15, { type: "triangle", f0: 1250 * p, f1: 900 * p, dur: 0.05, gain: 0.06 * g, attack: 0.002 });
      mechClick(ctx, dest, at + b + 0.245, 0.13 * g, 2600, 0.028);
      tone(ctx, dest, at + b + 0.245, { f0: 2300 * p, dur: 0.06, gain: 0.035 * g, attack: 0.002 });
    },
  },

  redTapeFire: {
    throttleMs: 45,
    dur: 0.5,
    hear: 72,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * FEEL.effects.gunPunch;
      // Red Tape Launcher: the tube thunks, then the sticky glob whooshes out of the barrel.
      tone(ctx, dest, at, { f0: 165, f1: 58, dur: 0.17, gain: 0.55 * g, attack: 0.004 });
      noise(ctx, dest, at, { kind: "brown", dur: 0.13, gain: 0.32 * g, filter: { type: "lowpass", f0: 620, f1: 190, q: 0.8 } });
      noise(ctx, dest, at, { dur: 0.03, gain: 0.12 * g, filter: { type: "bandpass", f0: 760, q: 1.5 } });
      noise(ctx, dest, at + 0.03, { dur: 0.36, gain: 0.24 * g, attack: 0.05, hold: 0.06, filter: { type: "bandpass", f0: 320, f1: 1700, q: 1.3 } });
      noise(ctx, dest, at + 0.04, { dur: 0.22, gain: 0.06 * g, attack: 0.04, filter: { type: "highpass", f0: 2600, q: 0.7 } });
    },
  },

  tapeStick: {
    throttleMs: 50,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Tape hitting a surface: small wet slap with a papery flap.
      tone(ctx, dest, at, { f0: 145, f1: 62, dur: 0.1, gain: 0.2 * g, attack: 0.004 });
      noise(ctx, dest, at, { dur: 0.11, gain: 0.15 * g, filter: { type: "lowpass", f0: 760, f1: 240, q: 0.8 } });
      noise(ctx, dest, at + 0.02, { dur: 0.07, gain: 0.06 * g, attack: 0.01, filter: { type: "bandpass", f0: 1500, f1: 900, q: 1.6 } });
    },
  },

  tapeRip: {
    throttleMs: 60,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Sticky tape peeling off: rising zippy band sweep with a few crackles.
      noise(ctx, dest, at, { dur: 0.3, gain: 0.15 * g, attack: 0.03, hold: 0.08, filter: { type: "bandpass", f0: 1300, f1: 3600, q: 3.2 } });
      tone(ctx, dest, at, { type: "triangle", f0: 760, f1: 1650, dur: 0.26, gain: 0.045 * g, attack: 0.04 });
      for (let i = 0; i < 4; i++) {
        noise(ctx, dest, at + 0.04 + i * 0.055, { dur: 0.022, gain: 0.05 * g, filter: { type: "bandpass", f0: 2600 + i * 300, q: 2.4 } });
      }
      noise(ctx, dest, at + 0.3, { dur: 0.05, gain: 0.08 * g, filter: { type: "lowpass", f0: 600, q: 0.8 } });
    },
  },

  porkThump: {
    throttleMs: 90,
    dur: 0.62,
    hear: 98,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * FEEL.effects.gunPunch;
      // Pork Barrel Launcher: mortar thunk and latch clank, then the barrel's air whoosh.
      tone(ctx, dest, at, { f0: 112, f1: 34, dur: 0.38, gain: 0.72 * g, attack: 0.004 });
      noise(ctx, dest, at, { kind: "brown", dur: 0.34, gain: 0.46 * g, filter: { type: "lowpass", f0: 420, f1: 110, q: 0.8 } });
      noise(ctx, dest, at, { dur: 0.035, gain: 0.12 * g, filter: { type: "bandpass", f0: 760, q: 1.5 } });
      tone(ctx, dest, at + 0.05, { type: "triangle", f0: 330, f1: 210, dur: 0.07, gain: 0.08 * g });
      noise(ctx, dest, at + 0.04, { dur: 0.42, gain: 0.3 * g, attack: 0.05, hold: 0.08, filter: { type: "bandpass", f0: 240, f1: 1400, q: 1.2 } });
      noise(ctx, dest, at + 0.05, { dur: 0.26, gain: 0.07 * g, attack: 0.05, filter: { type: "highpass", f0: 2400, q: 0.7 } });
    },
  },

  porkWhistle: {
    throttleMs: 250,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Falling barrel whistle from high to low.
      tone(ctx, dest, at, { f0: 1500, f1: 480, dur: 0.72, gain: 0.085 * g, attack: 0.06, hold: 0.12 });
      noise(ctx, dest, at, { dur: 0.66, gain: 0.035 * g, attack: 0.08, hold: 0.1, filter: { type: "bandpass", f0: 1300, f1: 560, q: 5 } });
    },
  },

  porkBoom: {
    throttleMs: 200,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Big confetti boom: sub drop, brown rumble, bright pop and crackle.
      tone(ctx, dest, at, { f0: 96, f1: 26, dur: 0.62, gain: 0.72 * g, attack: 0.004 });
      noise(ctx, dest, at, { kind: "brown", dur: 0.72, gain: 0.52 * g, filter: { type: "lowpass", f0: 980, f1: 110, q: 0.8 } });
      noise(ctx, dest, at, { dur: 0.3, gain: 0.2 * g, filter: { type: "bandpass", f0: 2100, f1: 520, q: 0.8 } });
      for (let i = 0; i < 6; i++) {
        const t = at + 0.06 + i * 0.055;
        noise(ctx, dest, t, { dur: 0.04, gain: 0.06 * g, filter: { type: "bandpass", f0: 1800 + (i % 3) * 600, q: 1.8 } });
      }
    },
  },

  crowdGasp: {
    throttleMs: 400,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Sharp collective intake, then falling murmur.
      noise(ctx, dest, at, { dur: 0.42, gain: 0.22 * g, attack: 0.05, hold: 0.1, filter: { type: "bandpass", f0: 900, f1: 520, q: 1.8 } });
      crowd(ctx, dest, at + 0.04, 0.3 * g, 0.78, 500, 1.3);
    },
  },

  powerPickup: {
    throttleMs: 200,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Heavy launcher hoist: clunk, latch and a low two-note confirm.
      tone(ctx, dest, at, { f0: 165, f1: 58, dur: 0.15, gain: 0.42 * g, attack: 0.004 });
      noise(ctx, dest, at, { dur: 0.08, gain: 0.15 * g, filter: { type: "lowpass", f0: 720, f1: 300, q: 0.8 } });
      noise(ctx, dest, at + 0.09, { dur: 0.024, gain: 0.1 * g, filter: { type: "bandpass", f0: 2000, q: 1.4 } });
      brass(ctx, dest, at + 0.1, 196, 0.18, 0.08 * g, 1100);
      brass(ctx, dest, at + 0.24, 293.7, 0.34, 0.085 * g, 1400);
    },
  },

  // --- Arsenal: melee ----------------------------------------------------------

  meleeWhoosh: {
    throttleMs: 60,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Quick swing: band-swept noise that opens and closes, with a soft cloth body.
      noise(ctx, dest, at, { dur: 0.17, gain: 0.17 * g, attack: 0.035, hold: 0.04, filter: { type: "bandpass", f0: 480, f1: 1700, q: 1.3 } });
      noise(ctx, dest, at + 0.02, { dur: 0.12, gain: 0.08 * g, attack: 0.03, filter: { type: "bandpass", f0: 1700, f1: 700, q: 1.6 } });
      tone(ctx, dest, at, { f0: 150, f1: 240, dur: 0.14, gain: 0.035 * g, attack: 0.03 });
    },
  },

  meleeTing: {
    throttleMs: 60,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Brass letter opener: bright metallic ting with two inharmonic partials and a small click.
      tone(ctx, dest, at, { f0: 2050, dur: 0.32, gain: 0.11 * g, attack: 0.002 });
      tone(ctx, dest, at, { f0: 3260, dur: 0.2, gain: 0.055 * g, attack: 0.002 });
      tone(ctx, dest, at, { f0: 5120, dur: 0.1, gain: 0.028 * g, attack: 0.002 });
      noise(ctx, dest, at, { dur: 0.02, gain: 0.06 * g, filter: { type: "highpass", f0: 3200, q: 0.7 } });
      tone(ctx, dest, at, { f0: 240, f1: 120, dur: 0.07, gain: 0.12 * g, attack: 0.003 });
    },
  },

  meleeSnip: {
    throttleMs: 60,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Ribbon-cutting scissors: two bright blade snips.
      const snip = (t: number, pitch: number): void => {
        noise(ctx, dest, t, { dur: 0.045, gain: 0.14 * g, filter: { type: "bandpass", f0: 3300 * pitch, f1: 2400 * pitch, q: 3.4 } });
        tone(ctx, dest, t, { type: "triangle", f0: 1950 * pitch, f1: 2750 * pitch, dur: 0.035, gain: 0.075 * g, attack: 0.002 });
        tone(ctx, dest, t + 0.012, { f0: 4200 * pitch, dur: 0.16, gain: 0.035 * g, attack: 0.002 });
      };
      snip(at, 1);
      snip(at + 0.075, 1.12);
    },
  },

  meleeScratch: {
    throttleMs: 60,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Oversized fountain pen: nib scratch across paper, then a tiny ink drop.
      noise(ctx, dest, at, { dur: 0.17, gain: 0.14 * g, attack: 0.012, hold: 0.05, filter: { type: "bandpass", f0: 2500, f1: 1500, q: 2.4 } });
      noise(ctx, dest, at + 0.03, { dur: 0.1, gain: 0.07 * g, attack: 0.01, filter: { type: "highpass", f0: 3600, q: 0.8 } });
      tone(ctx, dest, at, { type: "triangle", f0: 880, f1: 520, dur: 0.15, gain: 0.05 * g, attack: 0.015 });
      tone(ctx, dest, at + 0.19, { f0: 520, f1: 260, dur: 0.05, gain: 0.06 * g, attack: 0.003 });
    },
  },

  // --- Arsenal: character specials ---------------------------------------------

  specialReady: {
    throttleMs: 600,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Broadcast three-note chime: the meter is full.
      bell(ctx, dest, at, 880, 0.11 * g, 0.28, 1.1);
      bell(ctx, dest, at + 0.11, 1108.7, 0.1 * g, 0.28, 1.1);
      bell(ctx, dest, at + 0.22, 1318.5, 0.12 * g, 0.44, 1.2);
      noise(ctx, dest, at + 0.18, { dur: 0.34, gain: 0.03 * g, attack: 0.05, filter: { type: "bandpass", f0: 1200, f1: 3600, q: 1 } });
    },
  },

  // --- Run 2.14: intro voice blips, jump/chute/land cues and ultimate stings ----------------

  introGrump: {
    throttleMs: 300,
    dur: 1.1,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Confident, brassy blip run: six short formant pulses with a downward finish.
      const notes = [124, 146, 131, 156, 138, 110];
      notes.forEach((f, i) => {
        const t = at + i * 0.135;
        tone(ctx, dest, t, { type: "sawtooth", f0: f, f1: f * 0.93, dur: 0.13, gain: 0.11 * g, attack: 0.012, hold: 0.045, filter: { type: "bandpass", f0: 720, f1: 520, q: 2.6 } });
        tone(ctx, dest, t, { type: "square", f0: f * 0.5, dur: 0.12, gain: 0.035 * g, attack: 0.012, hold: 0.04, filter: { type: "lowpass", f0: 600, q: 0.8 } });
        noise(ctx, dest, t, { dur: 0.04, gain: 0.022 * g, filter: { type: "highpass", f0: 2600, q: 0.7 } });
      });
    },
  },

  introShrub: {
    throttleMs: 300,
    dur: 1.1,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Bright, upbeat blip run: higher tenor pulses with a chirpy rise.
      const notes = [176, 196, 184, 208, 220, 198];
      notes.forEach((f, i) => {
        const t = at + i * 0.13;
        tone(ctx, dest, t, { type: "triangle", f0: f, f1: f * 1.05, dur: 0.12, gain: 0.15 * g, attack: 0.01, hold: 0.04, filter: { type: "bandpass", f0: 980, f1: 1320, q: 2.2 } });
        tone(ctx, dest, t, { type: "sawtooth", f0: f * 0.5, dur: 0.11, gain: 0.05 * g, attack: 0.01, hold: 0.035, filter: { type: "lowpass", f0: 900, q: 0.9 } });
        noise(ctx, dest, t, { dur: 0.035, gain: 0.02 * g, filter: { type: "highpass", f0: 3200, q: 0.7 } });
      });
    },
  },

  introByden: {
    throttleMs: 300,
    dur: 1.15,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Low, gravelly conductor blips with a slow rhythm and a warm low-pass bed.
      const notes = [104, 96, 112, 102, 90, 98];
      notes.forEach((f, i) => {
        const t = at + i * 0.15;
        tone(ctx, dest, t, { type: "sawtooth", f0: f, f1: f * 0.9, dur: 0.16, gain: 0.12 * g, attack: 0.016, hold: 0.06, filter: { type: "bandpass", f0: 520, f1: 380, q: 2.4 } });
        tone(ctx, dest, t, { type: "triangle", f0: f * 2, dur: 0.14, gain: 0.05 * g, attack: 0.014, hold: 0.05 });
        noise(ctx, dest, t, { dur: 0.06, gain: 0.025 * g, kind: "brown", filter: { type: "lowpass", f0: 900, q: 0.7 } });
      });
    },
  },

  introObama: {
    throttleMs: 300,
    dur: 1.1,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Resonant orator blips: rounded vowels with a long, measured cadence.
      const notes = [131, 147, 165, 156, 139, 175];
      notes.forEach((f, i) => {
        const t = at + i * 0.14;
        tone(ctx, dest, t, { type: "triangle", f0: f, f1: f * 0.96, dur: 0.16, gain: 0.14 * g, attack: 0.014, hold: 0.065, filter: { type: "bandpass", f0: 640, f1: 580, q: 3.1 } });
        tone(ctx, dest, t, { type: "sine", f0: f * 2, dur: 0.15, gain: 0.05 * g, attack: 0.02, hold: 0.06 });
        noise(ctx, dest, t, { dur: 0.05, gain: 0.018 * g, filter: { type: "highpass", f0: 2400, q: 0.7 } });
      });
    },
  },

  introJump: {
    throttleMs: 300,
    dur: 1.4,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Jump-door thunk into a wide rushing-air whoosh.
      tone(ctx, dest, at, { f0: 150, f1: 46, dur: 0.32, gain: 0.34 * g, attack: 0.006, hold: 0.06 });
      noise(ctx, dest, at, { kind: "brown", dur: 0.42, gain: 0.22 * g, filter: { type: "lowpass", f0: 520, f1: 180, q: 0.8 } });
      noise(ctx, dest, at + 0.12, { dur: 1.05, gain: 0.16 * g, attack: 0.18, hold: 0.2, filter: { type: "bandpass", f0: 520, f1: 2100, q: 0.7 } });
      tone(ctx, dest, at + 0.1, { type: "sawtooth", f0: 180, f1: 420, dur: 0.55, gain: 0.035 * g, attack: 0.06, hold: 0.14, filter: { type: "lowpass", f0: 1100, q: 0.9 } });
    },
  },

  introChute: {
    throttleMs: 300,
    dur: 1.3,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Canopy snap: sharp fabric crack then a settling airy sway.
      noise(ctx, dest, at, { dur: 0.09, gain: 0.3 * g, attack: 0.004, filter: { type: "bandpass", f0: 1700, f1: 420, q: 1.1 } });
      noise(ctx, dest, at + 0.02, { kind: "brown", dur: 0.24, gain: 0.26 * g, attack: 0.006, hold: 0.04, filter: { type: "lowpass", f0: 380, f1: 170, q: 0.8 } });
      noise(ctx, dest, at + 0.18, { dur: 0.95, gain: 0.08 * g, attack: 0.12, hold: 0.3, filter: { type: "bandpass", f0: 900, f1: 520, q: 0.8 } });
      tone(ctx, dest, at + 0.3, { type: "triangle", f0: 392, dur: 0.5, gain: 0.045 * g, attack: 0.08, hold: 0.1 });
    },
  },

  introLand: {
    throttleMs: 300,
    dur: 1.1,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Two boots hit the ground, followed by a dust puff.
      kick(ctx, dest, at, 0.42 * g, 130, 42, 0.24);
      kick(ctx, dest, at + 0.11, 0.34 * g, 110, 38, 0.26);
      noise(ctx, dest, at, { kind: "brown", dur: 0.36, gain: 0.2 * g, filter: { type: "lowpass", f0: 700, f1: 220, q: 0.8 } });
      noise(ctx, dest, at + 0.14, { dur: 0.42, gain: 0.06 * g, attack: 0.04, hold: 0.06, filter: { type: "bandpass", f0: 1600, f1: 2600, q: 0.7 } });
    },
  },

  ultGrump: {
    throttleMs: 500,
    dur: 2.7,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Airhorn blast into a bright brass climb, crowd swell and a punchy kick on the hit beat.
      for (const f of [392, 415.3]) {
        tone(ctx, dest, at, { type: "sawtooth", f0: f, f1: f * 1.012, dur: 0.62, gain: 0.13 * g, attack: 0.02, hold: 0.3, detune: f > 400 ? 14 : 0, filter: { type: "lowpass", f0: 2200, q: 1 } });
      }
      brass(ctx, dest, at + 0.62, 293.7, 0.18, 0.11 * g, 1700);
      brass(ctx, dest, at + 0.8, 392, 0.18, 0.11 * g, 1800);
      brass(ctx, dest, at + 0.98, 493.9, 1.15, 0.12 * g, 2000);
      brass(ctx, dest, at + 0.98, 587.3, 1.15, 0.08 * g, 2100);
      kick(ctx, dest, at + 0.85, 0.42 * g, 140, 44, 0.3);
      crowd(ctx, dest, at + 0.55, 0.3 * g, 1.6, 380, 1.35);
      noise(ctx, dest, at + 0.82, { dur: 0.7, gain: 0.07 * g, attack: 0.02, filter: { type: "highpass", f0: 2400, q: 0.7 } });
    },
  },

  ultShrub: {
    throttleMs: 500,
    dur: 2.7,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Brass fanfare, snare roll and a fabric unfurl into a held major chord.
      for (let i = 0; i < 6; i++) {
        noise(ctx, dest, at + i * 0.085, { dur: 0.06, gain: 0.055 * g * (0.7 + i * 0.06), filter: { type: "bandpass", f0: 1900, f1: 1300, q: 1.6 } });
      }
      brass(ctx, dest, at + 0.42, 293.7, 0.18, 0.12 * g, 1600);
      brass(ctx, dest, at + 0.6, 369.99, 0.18, 0.12 * g, 1700);
      brass(ctx, dest, at + 0.78, 440, 0.18, 0.12 * g, 1800);
      brass(ctx, dest, at + 0.96, 587.33, 1.2, 0.13 * g, 1950);
      brass(ctx, dest, at + 0.96, 440, 1.2, 0.08 * g, 1700);
      brass(ctx, dest, at + 0.96, 293.7, 1.2, 0.08 * g, 1400);
      noise(ctx, dest, at + 0.5, { dur: 0.62, gain: 0.08 * g, attack: 0.1, filter: { type: "bandpass", f0: 700, f1: 2600, q: 0.8 } });
      bell(ctx, dest, at + 1.02, 1174.7, 0.07 * g, 0.9, 0.7);
      kick(ctx, dest, at + 0.85, 0.36 * g, 130, 42, 0.28);
    },
  },

  ultByden: {
    throttleMs: 500,
    dur: 2.8,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Two-tone train whistle over accelerating clickety-clack and a growing diesel rumble.
      for (const f of [311.1, 370]) {
        tone(ctx, dest, at + 0.05, { type: "sawtooth", f0: f, f1: f * 0.99, dur: 1.1, gain: 0.12 * g, attack: 0.03, hold: 0.62, filter: { type: "lowpass", f0: 1800, f1: 1250, q: 1 } });
        tone(ctx, dest, at + 0.05, { type: "sawtooth", f0: f, f1: f * 0.99, dur: 1.1, gain: 0.07 * g, attack: 0.035, hold: 0.62, detune: 11, filter: { type: "lowpass", f0: 1400, q: 1 } });
      }
      for (let i = 0; i < 6; i++) {
        const t = at + 0.5 + i * 0.3;
        noise(ctx, dest, t, { dur: 0.05, gain: 0.085 * g, filter: { type: "bandpass", f0: 1500, f1: 900, q: 2.6 } });
        tone(ctx, dest, t, { type: "triangle", f0: 220, f1: 112, dur: 0.065, gain: 0.11 * g, attack: 0.003 });
        noise(ctx, dest, t + 0.09, { dur: 0.05, gain: 0.07 * g, filter: { type: "bandpass", f0: 1400, f1: 860, q: 2.6 } });
      }
      noise(ctx, dest, at, { kind: "brown", dur: 2.1, gain: 0.3 * g, attack: 0.25, hold: 0.9, filter: { type: "lowpass", f0: 300, f1: 170, q: 0.8 } });
      kick(ctx, dest, at + 0.85, 0.4 * g, 120, 38, 0.32);
      noise(ctx, dest, at + 0.83, { dur: 0.5, gain: 0.1 * g, attack: 0.05, hold: 0.08, filter: { type: "bandpass", f0: 2600, f1: 1400, q: 1.2 } });
    },
  },

  ultObama: {
    throttleMs: 500,
    dur: 2.8,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Low braam swell, a rising civic chord and a bright chime on the hit beat.
      tone(ctx, dest, at, { type: "sawtooth", f0: 55, f1: 55, dur: 1.5, gain: 0.16 * g, attack: 0.35, hold: 0.6, filter: { type: "lowpass", f0: 340, f1: 720, q: 1.2 } });
      tone(ctx, dest, at, { type: "sawtooth", f0: 82.4, f1: 82.4, dur: 1.4, gain: 0.08 * g, attack: 0.4, hold: 0.5, detune: 9, filter: { type: "lowpass", f0: 520, q: 1.1 } });
      for (const [f, d] of [[293.7, 0.5], [440, 0.62], [587.3, 0.74], [880, 0.86]] as const) {
        tone(ctx, dest, at + d, { type: "triangle", f0: f, dur: 1.15, gain: 0.085 * g, attack: 0.09, hold: 0.42, filter: { type: "bandpass", f0: f * 2.1, q: 1.2 } });
      }
      kick(ctx, dest, at + 0.85, 0.46 * g, 110, 36, 0.4);
      bell(ctx, dest, at + 0.9, 1318.5, 0.085 * g, 1.25, 0.8);
      bell(ctx, dest, at + 0.98, 1568, 0.06 * g, 1.1, 0.8);
      crowd(ctx, dest, at + 0.95, 0.24 * g, 1.5, 320, 0.9);
    },
  },

  specialRally: {
    throttleMs: 500,
    dur: 1.75,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Airhorn blast into a chant-like crowd swell (no words).
      tone(ctx, dest, at, { type: "sawtooth", f0: 392, f1: 415, dur: 0.5, gain: 0.15 * g, attack: 0.015, hold: 0.28, filter: { type: "lowpass", f0: 2100, q: 1.1 } });
      tone(ctx, dest, at, { type: "sawtooth", f0: 392, f1: 415, dur: 0.5, gain: 0.1 * g, attack: 0.018, hold: 0.28, detune: 16, filter: { type: "lowpass", f0: 1700, q: 1.1 } });
      tone(ctx, dest, at, { type: "square", f0: 196, f1: 208, dur: 0.48, gain: 0.055 * g, attack: 0.015, hold: 0.26, filter: { type: "lowpass", f0: 900, q: 0.8 } });
      tone(ctx, dest, at + 0.5, { type: "sawtooth", f0: 440, f1: 466, dur: 0.34, gain: 0.11 * g, attack: 0.015, hold: 0.16, filter: { type: "lowpass", f0: 2000, q: 1.1 } });
      crowd(ctx, dest, at + 0.3, 0.34 * g, 1.25, 350, 1.2);
      // Chant rhythm: four short formant blips under the cheer.
      for (let i = 0; i < 4; i++) {
        const t = at + 0.55 + i * 0.16;
        tone(ctx, dest, t, { type: "sawtooth", f0: 190 + (i % 2) * 24, f1: 165, dur: 0.11, gain: 0.07 * g, attack: 0.012, hold: 0.03, filter: { type: "bandpass", f0: 720, f1: 560, q: 3 } });
      }
    },
  },

  rallyCheer: {
    throttleMs: 220,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Loop bed for the 6 s rally aura: short crowd cheer swells with bright handclap noise.
      crowd(ctx, dest, at, 0.26 * g, 0.62, 400, 1.3);
      for (let i = 0; i < 3; i++) {
        noise(ctx, dest, at + 0.08 + i * 0.14, { dur: 0.03, gain: 0.035 * g, filter: { type: "bandpass", f0: 2200 + i * 240, q: 2 } });
      }
    },
  },

  specialBanner: {
    throttleMs: 500,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Brass fanfare: rising D-G-B-D arpeggio into a held D major chord with a low root.
      brass(ctx, dest, at, 293.7, 0.16, 0.1 * g, 1500);
      brass(ctx, dest, at + 0.14, 392, 0.16, 0.1 * g, 1600);
      brass(ctx, dest, at + 0.28, 493.9, 0.16, 0.1 * g, 1700);
      brass(ctx, dest, at + 0.42, 587.3, 0.72, 0.11 * g, 1800);
      brass(ctx, dest, at + 0.42, 440, 0.72, 0.07 * g, 1600);
      brass(ctx, dest, at + 0.42, 293.7, 0.72, 0.06 * g, 1500);
      brass(ctx, dest, at + 0.42, 146.8, 0.74, 0.08 * g, 700);
      noise(ctx, dest, at + 0.4, { dur: 0.5, gain: 0.05 * g, attack: 0.08, hold: 0.12, filter: { type: "bandpass", f0: 1400, f1: 3400, q: 0.9 } });
    },
  },

  specialTrain: {
    throttleMs: 500,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Two-tone train horn (detuned saw pair, long hold) over a diesel rumble and brake hiss.
      for (const f of [311.1, 370]) {
        tone(ctx, dest, at, { type: "sawtooth", f0: f, f1: f * 0.985, dur: 0.95, gain: 0.12 * g, attack: 0.03, hold: 0.55, filter: { type: "lowpass", f0: 1700, f1: 1200, q: 1 } });
        tone(ctx, dest, at, { type: "sawtooth", f0: f, f1: f * 0.985, dur: 0.95, gain: 0.075 * g, attack: 0.035, hold: 0.55, detune: 11, filter: { type: "lowpass", f0: 1400, q: 1 } });
      }
      noise(ctx, dest, at, { kind: "brown", dur: 1.1, gain: 0.34 * g, attack: 0.05, hold: 0.5, filter: { type: "lowpass", f0: 300, f1: 160, q: 0.8 } });
      noise(ctx, dest, at + 0.85, { dur: 0.4, gain: 0.1 * g, attack: 0.03, hold: 0.08, filter: { type: "bandpass", f0: 2600, f1: 1500, q: 1.2 } });
      tone(ctx, dest, at, { f0: 74, f1: 52, dur: 1.0, gain: 0.2 * g, attack: 0.06, hold: 0.4 });
    },
  },

  railClatter: {
    throttleMs: 55,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Clickety-clack wheel pair with a low joint thump.
      const clack = (t: number, gain: number): void => {
        noise(ctx, dest, t, { dur: 0.045, gain: 0.1 * gain * g, filter: { type: "bandpass", f0: 1500, f1: 900, q: 2.6 } });
        tone(ctx, dest, t, { type: "triangle", f0: 230, f1: 118, dur: 0.055, gain: 0.14 * gain * g, attack: 0.003 });
      };
      clack(at, 1);
      clack(at + 0.095, 0.8);
      noise(ctx, dest, at, { kind: "brown", dur: 0.2, gain: 0.12 * g, filter: { type: "lowpass", f0: 260, q: 0.7 } });
    },
  },

  specialOrator: {
    throttleMs: 500,
    dur: 1.5,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Mic feedback drop into a bass thump and a rising crowd "oooh".
      const fb = ctx.createGain();
      fb.gain.setValueAtTime(0.0001, at);
      fb.gain.linearRampToValueAtTime(0.1 * g, at + 0.03);
      fb.gain.setValueAtTime(0.1 * g, at + 0.2);
      fb.gain.exponentialRampToValueAtTime(0.0001, at + 0.34);
      fb.connect(dest);
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(2100, at);
      osc.frequency.exponentialRampToValueAtTime(1450, at + 0.32);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.8, at);
      osc.connect(og);
      og.connect(fb);
      osc.start(at);
      osc.stop(at + 0.36);
      noise(ctx, dest, at, { dur: 0.32, gain: 0.03 * g, attack: 0.04, filter: { type: "bandpass", f0: 2300, f1: 1900, q: 6 } });
      // Bass thump.
      kick(ctx, dest, at + 0.3, 0.56 * g, 120, 34, 0.5);
      noise(ctx, dest, at + 0.3, { kind: "brown", dur: 0.3, gain: 0.2 * g, filter: { type: "lowpass", f0: 420, q: 0.7 } });
      crowd(ctx, dest, at + 0.34, 0.3 * g, 1.0, 330, 1.0);
    },
  },

  crowdOoh: {
    throttleMs: 250,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Short collective "oooh" from the ring: one falling formant swell, no words.
      crowd(ctx, dest, at, 0.32 * g, 0.78, 310, 0.95);
      noise(ctx, dest, at, { dur: 0.5, gain: 0.08 * g, attack: 0.08, hold: 0.1, filter: { type: "bandpass", f0: 620, f1: 420, q: 2.8 } });
    },
  },

  // --- Phase 3: emote wheel, district capture, shop and levels -----------------

  emotePop: {
    throttleMs: 40,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * (opts.pitch ?? 1);
      // Wheel pick: a soft rubber pop with a small upward blip.
      tone(ctx, dest, at, { type: "triangle", f0: 410, f1: 760, dur: 0.09, gain: 0.14 * g, attack: 0.004 });
      noise(ctx, dest, at, { dur: 0.03, gain: 0.05 * g, filter: { type: "bandpass", f0: 1700, q: 1.2 } });
      bell(ctx, dest, at + 0.05, 880 * (0.9 + 0.2 * (opts.pitch ?? 1)), 0.06 * g, 0.22, 0.8);
    },
  },

  capture: {
    throttleMs: 500,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 0.9;
      // Two-note brass call, a stamp thud and a quick crowd swell: district flips to you.
      brass(ctx, dest, at, 392, 0.16, 0.17 * g, 1500);
      brass(ctx, dest, at + 0.14, 523.25, 0.34, 0.19 * g, 1800);
      bell(ctx, dest, at + 0.14, 1046.5, 0.07 * g, 0.5);
      kick(ctx, dest, at + 0.14, 0.34 * g, 130, 52, 0.16);
      crowd(ctx, dest, at + 0.16, 0.16 * g, 0.7, 320, 1.05);
    },
  },

  uiBuy: {
    throttleMs: 120,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 0.9;
      // Cash register: two bright dings, a drawer rattle and a few coin ticks.
      bell(ctx, dest, at, 1568, 0.16 * g, 0.34, 1.2);
      bell(ctx, dest, at + 0.085, 2093, 0.15 * g, 0.42, 1.3);
      noise(ctx, dest, at + 0.02, { dur: 0.12, gain: 0.08 * g, attack: 0.004, filter: { type: "bandpass", f0: 900, f1: 2400, q: 0.9 } });
      kick(ctx, dest, at + 0.1, 0.22 * g, 150, 70, 0.1);
      for (let i = 0; i < 4; i++) {
        const f = 3100 + i * 420;
        tone(ctx, dest, at + 0.16 + i * 0.035, { f0: f, f1: f * 1.06, dur: 0.08, gain: 0.045 * g, attack: 0.002 });
      }
    },
  },

  uiStamp: {
    throttleMs: 80,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 0.9;
      // Rubber stamp on paper: a papery slap first, then a low desk thud.
      noise(ctx, dest, at, { dur: 0.07, gain: 0.16 * g, filter: { type: "bandpass", f0: 1900, f1: 700, q: 0.8 } });
      kick(ctx, dest, at + 0.012, 0.42 * g, 110, 46, 0.16);
      tone(ctx, dest, at + 0.01, { type: "triangle", f0: 150, f1: 84, dur: 0.13, gain: 0.16 * g, attack: 0.003 });
    },
  },

  uiDeny: {
    throttleMs: 160,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 0.8;
      // Not enough Campaign Cash: two dull low buzzes.
      for (let i = 0; i < 2; i++) {
        tone(ctx, dest, at + i * 0.13, {
          type: "square",
          f0: 131 + i * 8,
          dur: 0.1,
          gain: 0.085 * g,
          attack: 0.006,
          hold: 0.05,
          filter: { type: "lowpass", f0: 700, q: 0.8 },
        });
      }
    },
  },

  uiEquip: {
    throttleMs: 60,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 0.9;
      // Pin-back snap: two tiny mechanical clicks and a settled tick.
      noise(ctx, dest, at, { dur: 0.028, gain: 0.14 * g, filter: { type: "bandpass", f0: 2600, q: 1.4 } });
      noise(ctx, dest, at + 0.045, { dur: 0.03, gain: 0.1 * g, filter: { type: "bandpass", f0: 1700, q: 1.6 } });
      tone(ctx, dest, at + 0.045, { type: "triangle", f0: 700, f1: 560, dur: 0.06, gain: 0.06 * g });
    },
  },

  uiLegendary: {
    throttleMs: 400,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 0.9;
      // Legendary pull: a bright bell flourish over a rising crowd cheer.
      const notes = [72, 76, 79, 84];
      notes.forEach((m, i) => bell(ctx, dest, at + i * 0.075, 440 * Math.pow(2, (m - 69) / 12), 0.09 * g, 0.5, 1.2));
      crowd(ctx, dest, at + 0.05, 0.46 * g, 1.25, 340, 1.15);
      noise(ctx, dest, at + 0.1, { dur: 1.0, gain: 0.1 * g, attack: 0.12, hold: 0.3, filter: { type: "highpass", f0: 3000, q: 0.6 } });
    },
  },

  levelUp: {
    throttleMs: 500,
    dur: 1.65,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 0.9;
      // Approval jumps: a rising brass fanfare, sparkle bells and a confetti pop.
      const call: Array<[number, number, number]> = [
        [392.0, 0, 0.16],
        [493.88, 0.13, 0.16],
        [587.33, 0.26, 0.18],
        [783.99, 0.42, 0.5],
      ];
      for (const [f, dt, dur] of call) {
        brass(ctx, dest, at + dt, f, dur, 0.17 * g, 1800);
        brass(ctx, dest, at + dt, f * 1.5, dur, 0.065 * g, 2200);
      }
      [84, 88, 91, 96].forEach((m, i) => bell(ctx, dest, at + 0.44 + i * 0.06, 440 * Math.pow(2, (m - 69) / 12), 0.06 * g, 0.5, 1.1));
      noise(ctx, dest, at + 0.42, { dur: 0.3, gain: 0.1 * g, filter: { type: "bandpass", f0: 2200, f1: 700, q: 0.7 } });
      crowd(ctx, dest, at + 0.46, 0.3 * g, 1.0, 330, 1.1);
    },
  },

  // --- Run 2.7: ballistic layer (snaps, casings, impacts, synced reloads) ------------

  bulletSnap: {
    throttleMs: 24,
    dur: 0.12,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      const p = (opts.pitch ?? 1) * (0.93 + Math.random() * 0.14);
      // Supersonic N-wave: a 1 ms bright snap into a short falling zip. Heard as a round passes by.
      noise(ctx, dest, at, { dur: 0.018, gain: 0.5 * g, attack: 0.0012, filter: { type: "highpass", f0: 3400 * p, q: 0.6 } });
      noise(ctx, dest, at, { dur: 0.06, gain: 0.2 * g, attack: 0.002, filter: { type: "bandpass", f0: 5200 * p, f1: 1500 * p, q: 1.1 } });
      tone(ctx, dest, at, { type: "triangle", f0: 4600 * p, f1: 1500 * p, dur: 0.035, gain: 0.1 * g, attack: 0.0015 });
    },
  },

  casing: {
    throttleMs: 0,
    dur: 0.5,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      const p = (opts.pitch ?? 1) * (0.9 + Math.random() * 0.2);
      // Brass shell casing: a bright inharmonic tink, then two or three quick bounces.
      const ting = (t: number, gain: number, pp: number): void => {
        tone(ctx, dest, t, { f0: 4100 * pp, dur: 0.055, gain: 0.085 * gain, attack: 0.002 });
        tone(ctx, dest, t, { f0: 6180 * pp, dur: 0.04, gain: 0.045 * gain, attack: 0.002 });
        tone(ctx, dest, t, { f0: 8900 * pp, dur: 0.026, gain: 0.026 * gain, attack: 0.002 });
        noise(ctx, dest, t, { dur: 0.012, gain: 0.05 * gain, filter: { type: "highpass", f0: 5200, q: 0.6 } });
      };
      const x = 0.92 + Math.random() * 0.16;
      ting(at, g, p);
      ting(at + 0.075 * x, g * 0.62, p * 1.07);
      ting(at + 0.125 * x, g * 0.38, p * 0.94);
      ting(at + 0.16 * x, g * 0.2, p * 1.12);
    },
  },

  impactMarble: {
    throttleMs: 34,
    dur: 0.2,
    hear: 28,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      const p = (opts.pitch ?? 1) * (0.92 + Math.random() * 0.16);
      // Hard stone: sharp chip click, bright tick and a small dusty hiss.
      noise(ctx, dest, at, { dur: 0.022, gain: 0.32 * g, attack: 0.0015, filter: { type: "bandpass", f0: 3100 * p, q: 1.9 } });
      tone(ctx, dest, at, { type: "triangle", f0: 1900 * p, f1: 1250 * p, dur: 0.036, gain: 0.14 * g, attack: 0.0015 });
      tone(ctx, dest, at, { f0: 230 * p, f1: 150 * p, dur: 0.055, gain: 0.14 * g, attack: 0.002 });
      noise(ctx, dest, at + 0.012, { dur: 0.09, gain: 0.055 * g, attack: 0.012, filter: { type: "highpass", f0: 4200, q: 0.7 } });
    },
  },

  impactSand: {
    throttleMs: 34,
    dur: 0.32,
    hear: 24,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      const p = (opts.pitch ?? 1) * (0.92 + Math.random() * 0.16);
      // Sand: a damped puff into the grains with a soft hiss of scattered grit.
      noise(ctx, dest, at, { kind: "brown", dur: 0.13, gain: 0.36 * g, attack: 0.004, filter: { type: "lowpass", f0: 880 * p, f1: 280 * p, q: 0.8 } });
      tone(ctx, dest, at, { f0: 96 * p, f1: 58 * p, dur: 0.07, gain: 0.14 * g, attack: 0.003 });
      noise(ctx, dest, at + 0.015, { dur: 0.17, gain: 0.05 * g, attack: 0.02, filter: { type: "highpass", f0: 3800, q: 0.7 } });
    },
  },

  impactWood: {
    throttleMs: 34,
    dur: 0.2,
    hear: 26,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      const p = (opts.pitch ?? 1) * (0.9 + Math.random() * 0.2);
      // Timber: hollow knocked tone with a short wood crack.
      tone(ctx, dest, at, { f0: 290 * p, f1: 160 * p, dur: 0.075, gain: 0.34 * g, attack: 0.002 });
      tone(ctx, dest, at, { type: "triangle", f0: 560 * p, f1: 400 * p, dur: 0.035, gain: 0.12 * g, attack: 0.002 });
      noise(ctx, dest, at, { dur: 0.045, gain: 0.2 * g, attack: 0.002, filter: { type: "bandpass", f0: 980 * p, f1: 620 * p, q: 1.5 } });
      noise(ctx, dest, at + 0.02, { dur: 0.06, gain: 0.05 * g, attack: 0.012, filter: { type: "highpass", f0: 3200, q: 0.7 } });
    },
  },

  impactMetal: {
    throttleMs: 34,
    dur: 0.34,
    hear: 30,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      const p = (opts.pitch ?? 1) * (0.92 + Math.random() * 0.16);
      // Sheet metal: bright ping with three inharmonic partials ringing on, plus a dull clank.
      noise(ctx, dest, at, { dur: 0.02, gain: 0.3 * g, attack: 0.0015, filter: { type: "highpass", f0: 4800, q: 0.7 } });
      tone(ctx, dest, at, { f0: 2500 * p, dur: 0.3, gain: 0.15 * g, attack: 0.002 });
      tone(ctx, dest, at, { f0: 3920 * p, dur: 0.2, gain: 0.08 * g, attack: 0.002 });
      tone(ctx, dest, at, { f0: 5870 * p, dur: 0.11, gain: 0.04 * g, attack: 0.002 });
      tone(ctx, dest, at, { f0: 190 * p, f1: 120 * p, dur: 0.06, gain: 0.13 * g, attack: 0.002 });
    },
  },

  impactWater: {
    throttleMs: 34,
    dur: 0.42,
    hear: 28,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      const p = (opts.pitch ?? 1) * (0.92 + Math.random() * 0.16);
      // Splash: plop, spreading spray hiss and a few falling bubble blips.
      noise(ctx, dest, at, { dur: 0.26, gain: 0.34 * g, attack: 0.008, hold: 0.03, filter: { type: "bandpass", f0: 1300 * p, f1: 520 * p, q: 0.8 } });
      noise(ctx, dest, at + 0.02, { dur: 0.3, gain: 0.08 * g, attack: 0.02, filter: { type: "highpass", f0: 3200, q: 0.6 } });
      tone(ctx, dest, at, { f0: 190 * p, f1: 80 * p, dur: 0.08, gain: 0.16 * g, attack: 0.004 });
      for (let i = 0; i < 4; i++) {
        tone(ctx, dest, at + 0.035 + i * 0.04 + Math.random() * 0.02, { f0: (520 + i * 140) * p, f1: (980 + i * 160) * p, dur: 0.035, gain: 0.05 * g, attack: 0.004 });
      }
      noise(ctx, dest, at + 0.12, { dur: 0.22, gain: 0.05 * g, attack: 0.03, filter: { type: "bandpass", f0: 2200, f1: 1400, q: 1.2 } });
    },
  },

  impactGrass: {
    throttleMs: 34,
    dur: 0.2,
    hear: 22,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      const p = (opts.pitch ?? 1) * (0.92 + Math.random() * 0.16);
      // Turf: a soft thud into the lawn with a little leafy rustle.
      noise(ctx, dest, at, { kind: "brown", dur: 0.1, gain: 0.26 * g, attack: 0.005, filter: { type: "lowpass", f0: 720 * p, f1: 260 * p, q: 0.7 } });
      tone(ctx, dest, at, { f0: 88 * p, f1: 56 * p, dur: 0.06, gain: 0.1 * g, attack: 0.004 });
      noise(ctx, dest, at + 0.01, { dur: 0.12, gain: 0.045 * g, attack: 0.02, filter: { type: "highpass", f0: 2800, q: 0.7 } });
    },
  },

  magOut: {
    throttleMs: 60,
    dur: 0.32,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Magazine release: latch click, mag sliding out of the well, a light rattle.
      mechClick(ctx, dest, at, 0.14 * g, 2500, 0.022);
      tone(ctx, dest, at, { type: "square", f0: 480, f1: 300, dur: 0.03, gain: 0.07 * g, attack: 0.002 });
      noise(ctx, dest, at + 0.03, { dur: 0.13, gain: 0.11 * g, attack: 0.02, filter: { type: "bandpass", f0: 1500, f1: 700, q: 1.5 } });
      tone(ctx, dest, at + 0.03, { f0: 210, f1: 130, dur: 0.07, gain: 0.13 * g, attack: 0.004 });
      noise(ctx, dest, at + 0.17, { dur: 0.02, gain: 0.07 * g, filter: { type: "highpass", f0: 2400, q: 0.8 } });
    },
  },

  magIn: {
    throttleMs: 60,
    dur: 0.34,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Fresh magazine: slides in, seats with a slap, latch snaps shut.
      noise(ctx, dest, at, { dur: 0.11, gain: 0.1 * g, attack: 0.015, filter: { type: "bandpass", f0: 900, f1: 1700, q: 1.6 } });
      mechClick(ctx, dest, at + 0.085, 0.17 * g, 2200, 0.024);
      tone(ctx, dest, at + 0.085, { f0: 300, f1: 170, dur: 0.055, gain: 0.16 * g, attack: 0.003 });
      tone(ctx, dest, at + 0.085, { type: "square", f0: 820, f1: 560, dur: 0.026, gain: 0.075 * g, attack: 0.002 });
      noise(ctx, dest, at + 0.17, { dur: 0.02, gain: 0.08 * g, filter: { type: "highpass", f0: 2600, q: 0.8 } });
    },
  },

  pumpBack: {
    throttleMs: 60,
    dur: 0.24,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Pump shotgun, action slides back and locks open.
      noise(ctx, dest, at, { dur: 0.085, gain: 0.2 * g, attack: 0.012, filter: { type: "bandpass", f0: 1500, f1: 780, q: 1.7 } });
      tone(ctx, dest, at, { type: "triangle", f0: 420, f1: 255, dur: 0.07, gain: 0.09 * g, attack: 0.004 });
      mechClick(ctx, dest, at + 0.08, 0.15 * g, 2300, 0.028);
    },
  },

  pumpForward: {
    throttleMs: 60,
    dur: 0.24,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Pump shotgun, action slams forward and locks.
      noise(ctx, dest, at, { dur: 0.08, gain: 0.22 * g, attack: 0.01, filter: { type: "bandpass", f0: 880, f1: 1700, q: 1.5 } });
      mechClick(ctx, dest, at + 0.07, 0.2 * g, 1900, 0.036);
      tone(ctx, dest, at + 0.07, { type: "square", f0: 300, f1: 175, dur: 0.035, gain: 0.1 * g, attack: 0.002 });
      tone(ctx, dest, at + 0.07, { f0: 165, f1: 105, dur: 0.06, gain: 0.14 * g, attack: 0.002 });
    },
  },

  tapeRoll: {
    throttleMs: 60,
    dur: 0.34,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Red Tape reload: empty spool klik, tape unspooling zip.
      mechClick(ctx, dest, at, 0.1 * g, 2100, 0.025);
      tone(ctx, dest, at, { f0: 200, f1: 120, dur: 0.06, gain: 0.13 * g, attack: 0.004 });
      noise(ctx, dest, at + 0.02, { dur: 0.26, gain: 0.16 * g, attack: 0.03, hold: 0.06, filter: { type: "bandpass", f0: 1200, f1: 3200, q: 3 } });
      tone(ctx, dest, at + 0.02, { type: "triangle", f0: 720, f1: 1400, dur: 0.22, gain: 0.045 * g, attack: 0.04 });
    },
  },

  tapeSlap: {
    throttleMs: 60,
    dur: 0.34,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Red Tape reload: fresh roll seats, the loose end peels and snaps taut.
      noise(ctx, dest, at, { dur: 0.12, gain: 0.16 * g, attack: 0.02, filter: { type: "bandpass", f0: 1000, f1: 2200, q: 2.2 } });
      tone(ctx, dest, at, { f0: 190, f1: 100, dur: 0.075, gain: 0.18 * g, attack: 0.003 });
      mechClick(ctx, dest, at + 0.1, 0.15 * g, 2400, 0.024);
      tone(ctx, dest, at + 0.1, { type: "triangle", f0: 640, f1: 420, dur: 0.04, gain: 0.06 * g });
      noise(ctx, dest, at + 0.15, { dur: 0.14, gain: 0.09 * g, attack: 0.02, filter: { type: "bandpass", f0: 2600, f1: 1400, q: 2.6 } });
    },
  },

  // --- Run 2.8: shield and health feedback ------------------------------------

  shieldHit: {
    throttleMs: 55,
    dur: 0.3,
    play(ctx, dest, at, opts) {
      const g = opts.gain ?? 1;
      // Shield eats a round: glassy energy ping with a short electric sizzle.
      tone(ctx, dest, at, { type: "triangle", f0: 1180, f1: 900, dur: 0.1, gain: 0.2 * g, attack: 0.002 });
      tone(ctx, dest, at, { f0: 2360, f1: 1980, dur: 0.14, gain: 0.08 * g, attack: 0.002 });
      noise(ctx, dest, at, { dur: 0.11, gain: 0.14 * g, attack: 0.002, filter: { type: "bandpass", f0: 3400, f1: 1700, q: 1.8 } });
      tone(ctx, dest, at + 0.015, { type: "sawtooth", f0: 300, f1: 140, dur: 0.08, gain: 0.07 * g, filter: { type: "lowpass", f0: 1400, q: 0.8 } });
    },
  },

  shieldBreak: {
    throttleMs: 120,
    dur: 0.7,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 1.05;
      // Shield collapse: bright glass shatter over a falling power-down sweep and a low thump.
      for (let i = 0; i < 7; i++) {
        const f = 1900 + ((i * 733) % 2400);
        const dt = i * 0.022;
        noise(ctx, dest, at + dt, { dur: 0.06, gain: 0.16 * g, attack: 0.001, filter: { type: "bandpass", f0: f, q: 2.4 } });
        tone(ctx, dest, at + dt, { type: "triangle", f0: f * 1.3, f1: f * 0.8, dur: 0.1, gain: 0.055 * g, attack: 0.001 });
      }
      tone(ctx, dest, at, { type: "sawtooth", f0: 720, f1: 110, dur: 0.42, gain: 0.16 * g, attack: 0.004, filter: { type: "lowpass", f0: 1800, f1: 420, q: 1.2 } });
      tone(ctx, dest, at, { type: "square", f0: 380, f1: 90, dur: 0.3, gain: 0.08 * g, attack: 0.004, filter: { type: "lowpass", f0: 900, q: 0.8 } });
      tone(ctx, dest, at, { f0: 130, f1: 48, dur: 0.22, gain: 0.34 * g, attack: 0.003 });
      noise(ctx, dest, at + 0.06, { dur: 0.36, gain: 0.1 * g, attack: 0.03, filter: { type: "highpass", f0: 4200, q: 0.7 } });
    },
  },

  shieldRegen: {
    throttleMs: 300,
    dur: 0.6,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 0.8;
      // Shield coming back: soft rising shimmer.
      tone(ctx, dest, at, { f0: 440, f1: 880, dur: 0.32, gain: 0.1 * g, attack: 0.05 });
      tone(ctx, dest, at + 0.08, { type: "triangle", f0: 660, f1: 1320, dur: 0.34, gain: 0.07 * g, attack: 0.05 });
      bell(ctx, dest, at + 0.24, 1320, 0.06 * g, 0.3, 0.8);
      noise(ctx, dest, at, { dur: 0.4, gain: 0.03 * g, attack: 0.12, filter: { type: "highpass", f0: 3600, q: 0.6 } });
    },
  },

  heartbeat: {
    throttleMs: 180,
    dur: 0.5,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 0.9;
      // Low-health warning: lub-dub pair of low, soft thumps.
      tone(ctx, dest, at, { f0: 82, f1: 46, dur: 0.13, gain: 0.42 * g, attack: 0.012 });
      noise(ctx, dest, at, { kind: "brown", dur: 0.1, gain: 0.14 * g, attack: 0.01, filter: { type: "lowpass", f0: 210, q: 0.7 } });
      tone(ctx, dest, at + 0.15, { f0: 68, f1: 40, dur: 0.15, gain: 0.3 * g, attack: 0.012 });
      noise(ctx, dest, at + 0.15, { kind: "brown", dur: 0.1, gain: 0.1 * g, attack: 0.01, filter: { type: "lowpass", f0: 180, q: 0.7 } });
    },
  },

  headshotDing: {
    throttleMs: 60,
    dur: 0.7,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 0.95;
      // Headshot knockout: bright two-tone ding with a metallic ring.
      bell(ctx, dest, at, 1760, 0.2 * g, 0.5, 1.4);
      bell(ctx, dest, at + 0.055, 2637, 0.14 * g, 0.42, 1.5);
      tone(ctx, dest, at, { f0: 3520, dur: 0.26, gain: 0.04 * g, attack: 0.002 });
      noise(ctx, dest, at, { dur: 0.03, gain: 0.12 * g, attack: 0.001, filter: { type: "highpass", f0: 5600, q: 0.7 } });
    },
  },

  ricochet: {
    throttleMs: 45,
    dur: 0.6,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 0.8;
      const p = (opts.pitch ?? 1) * (0.9 + Math.random() * 0.22);
      // Ricochet whine: fast falling sine whistle with a short bright ping and air hiss.
      const f = 3100 * p;
      tone(ctx, dest, at, { f0: f, f1: f * 0.34, dur: 0.34, gain: 0.12 * g, attack: 0.004 });
      tone(ctx, dest, at, { f0: f * 0.5, f1: f * 0.17, dur: 0.38, gain: 0.06 * g, attack: 0.004 });
      noise(ctx, dest, at, { dur: 0.025, gain: 0.2 * g, filter: { type: "highpass", f0: 5200, q: 0.7 } });
      noise(ctx, dest, at + 0.02, { dur: 0.3, gain: 0.035 * g, attack: 0.02, filter: { type: "bandpass", f0: f * 0.7, f1: f * 0.3, q: 4 } });
    },
  },

  // --- Run 2.8: map pickups and Capture the Flag -------------------------------

  pickupHealth: {
    throttleMs: 90,
    dur: 0.5,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 0.95;
      // Health: warm rising two-note chime plus a soft heartbeat thump.
      bell(ctx, dest, at, 523.25, 0.16 * g, 0.26, 1.0);
      bell(ctx, dest, at + 0.09, 783.99, 0.18 * g, 0.34, 1.1);
      tone(ctx, dest, at, { f0: 120, f1: 70, dur: 0.12, gain: 0.2 * g, attack: 0.006 });
    },
  },

  pickupShield: {
    throttleMs: 90,
    dur: 0.5,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 0.95;
      // Shield: bright crystal arpeggio with a glassy shimmer.
      bell(ctx, dest, at, 880, 0.13 * g, 0.24, 1.3);
      bell(ctx, dest, at + 0.06, 1318.5, 0.13 * g, 0.26, 1.3);
      bell(ctx, dest, at + 0.12, 1760, 0.12 * g, 0.34, 1.4);
      noise(ctx, dest, at, { dur: 0.28, gain: 0.04 * g, attack: 0.03, filter: { type: "highpass", f0: 4600, q: 0.7 } });
    },
  },

  pickupAmmo: {
    throttleMs: 90,
    dur: 0.4,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 0.95;
      // Ammo: two magazine clacks and a brass tick.
      mechClick(ctx, dest, at, 0.2 * g, 1500, 0.03);
      mechClick(ctx, dest, at + 0.07, 0.2 * g, 900, 0.04);
      tone(ctx, dest, at + 0.07, { f0: 220, f1: 130, dur: 0.07, gain: 0.2 * g, attack: 0.002 });
      tone(ctx, dest, at + 0.15, { type: "triangle", f0: 2200, f1: 1700, dur: 0.09, gain: 0.06 * g, attack: 0.002 });
    },
  },

  pickupCash: {
    throttleMs: 90,
    dur: 0.6,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 0.95;
      // Campaign Cash: register cha-ching and coin sparkle.
      bell(ctx, dest, at, 1568, 0.15 * g, 0.22, 1.3);
      bell(ctx, dest, at + 0.07, 2093, 0.16 * g, 0.4, 1.4);
      for (let i = 0; i < 3; i++) {
        tone(ctx, dest, at + 0.14 + i * 0.04, { f0: 3100 + i * 380, f1: 3260 + i * 380, dur: 0.09, gain: 0.05 * g, attack: 0.002 });
      }
    },
  },

  flagPickup: {
    throttleMs: 150,
    dur: 0.5,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 0.95;
      // Flag taken: quick rising brass call and cloth whip.
      brass(ctx, dest, at, 392, 0.14, 0.16 * g, 1600);
      brass(ctx, dest, at + 0.1, 587.33, 0.2, 0.17 * g, 1900);
      noise(ctx, dest, at, { dur: 0.16, gain: 0.1 * g, attack: 0.02, filter: { type: "bandpass", f0: 900, f1: 2000, q: 1.2 } });
    },
  },

  flagDrop: {
    throttleMs: 150,
    dur: 0.5,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 0.95;
      // Flag dropped: falling two-note brass and a dull ground thud.
      brass(ctx, dest, at, 440, 0.14, 0.16 * g, 1300);
      brass(ctx, dest, at + 0.1, 311.13, 0.24, 0.17 * g, 1000);
      tone(ctx, dest, at, { f0: 140, f1: 62, dur: 0.16, gain: 0.26 * g, attack: 0.004 });
      noise(ctx, dest, at, { dur: 0.12, gain: 0.09 * g, attack: 0.01, filter: { type: "lowpass", f0: 900, q: 0.8 } });
    },
  },

  flagReturn: {
    throttleMs: 150,
    dur: 0.6,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 0.95;
      // Flag home: two-note chime and a soft whoosh.
      bell(ctx, dest, at, 698.46, 0.14 * g, 0.24, 1.1);
      bell(ctx, dest, at + 0.1, 1046.5, 0.15 * g, 0.36, 1.2);
      noise(ctx, dest, at, { dur: 0.24, gain: 0.06 * g, attack: 0.05, filter: { type: "bandpass", f0: 700, f1: 1800, q: 1.0 } });
    },
  },

  flagScore: {
    throttleMs: 200,
    // The crowd swell runs to ~1.2 s after the fanfare; the voice lifetime must cover it.
    dur: 1.45,
    play(ctx, dest, at, opts) {
      const g = (opts.gain ?? 1) * 1.0;
      // Capture: three-note brass fanfare, bell sparkle, stamp thud and a crowd swell.
      brass(ctx, dest, at, 392, 0.15, 0.17 * g, 1500);
      brass(ctx, dest, at + 0.13, 523.25, 0.15, 0.18 * g, 1800);
      brass(ctx, dest, at + 0.26, 783.99, 0.4, 0.2 * g, 2100);
      bell(ctx, dest, at + 0.26, 1568, 0.08 * g, 0.5, 0.8);
      kick(ctx, dest, at + 0.26, 0.36 * g, 130, 50, 0.18);
      crowd(ctx, dest, at + 0.28, 0.2 * g, 0.85, 320, 1.08);
    },
  },
};
