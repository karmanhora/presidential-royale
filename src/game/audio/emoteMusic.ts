/**
 * Emote grooves: one short, original synthesised beat per emote, at the tempo table from the
 * emote delivery REPORT.md (rally 150, mic_drop 150, finger_guns 133, book_read 120,
 * concession 100, victory_lap 138, debate_point 150 BPM).
 *
 * Every pattern is written from scratch for this game: four-on-the-floor kick, offbeat hats,
 * claps on 2 and 4, a syncopated bass line and short horn-like stabs over a minor blues scale.
 * No song, melody or recording is quoted. The beats are original disco-funk in spirit only.
 *
 * The whole groove is scheduled up front at absolute times (same approach as synth.ts) so it
 * renders identically live and offline. `playEmoteGroove` returns a stop function that fades
 * the groove out immediately when the player cancels the emote.
 */
import type { GrooveStyle } from "../../data/emotes";

type Ctx = BaseAudioContext;

const NOISE_SECONDS = 2;
let noiseOffset = 0.23;
const noiseCache = new WeakMap<Ctx, AudioBuffer>();

function noiseBuffer(ctx: Ctx): AudioBuffer {
  let buf = noiseCache.get(ctx);
  if (buf) return buf;
  const len = Math.floor(ctx.sampleRate * NOISE_SECONDS);
  let seed = 0x5eed1234;
  buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  noiseCache.set(ctx, buf);
  return buf;
}

const hz = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

interface ToneSpec {
  type?: OscillatorType;
  f0: number;
  f1?: number;
  dur: number;
  gain: number;
  attack?: number;
  hold?: number;
  detune?: number;
  filter?: { type: BiquadFilterType; f0: number; f1?: number; q?: number };
}

function mtone(ctx: Ctx, dest: AudioNode, at: number, spec: ToneSpec): void {
  const t = Math.max(0, at);
  const dur = Math.max(0.03, spec.dur);
  const attack = Math.min(spec.attack ?? 0.004, dur - 0.01);
  const osc = ctx.createOscillator();
  osc.type = spec.type ?? "sine";
  osc.frequency.setValueAtTime(Math.max(20, spec.f0), t);
  if (spec.f1 !== undefined && spec.f1 !== spec.f0) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, spec.f1), t + dur);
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
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(Math.max(0.0002, spec.gain), t + attack);
  if (spec.hold && spec.hold > 0) {
    const end = Math.min(t + dur - 0.012, t + attack + spec.hold);
    if (end > t + attack + 0.002) g.gain.setValueAtTime(Math.max(0.0002, spec.gain), end);
  }
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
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
}

function mnoise(ctx: Ctx, dest: AudioNode, at: number, spec: NoiseSpec): void {
  const t = Math.max(0, at);
  const dur = Math.max(0.03, spec.dur);
  const attack = Math.min(spec.attack ?? 0.003, dur - 0.01);
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.loop = true;
  let node: AudioNode = src;
  if (spec.filter) {
    const f = ctx.createBiquadFilter();
    f.type = spec.filter.type;
    f.Q.setValueAtTime(spec.filter.q ?? 0.9, t);
    f.frequency.setValueAtTime(Math.max(20, spec.filter.f0), t);
    if (spec.filter.f1 !== undefined && spec.filter.f1 !== spec.filter.f0) {
      f.frequency.exponentialRampToValueAtTime(Math.max(20, spec.filter.f1), t + dur);
    }
    node.connect(f);
    node = f;
  }
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(Math.max(0.0002, spec.gain), t + attack);
  if (spec.hold && spec.hold > 0) {
    const end = Math.min(t + dur - 0.012, t + attack + spec.hold);
    if (end > t + attack + 0.002) g.gain.setValueAtTime(Math.max(0.0002, spec.gain), end);
  }
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  node.connect(g);
  g.connect(dest);
  noiseOffset = (noiseOffset + 0.271) % 1.5;
  src.start(t, noiseOffset);
  src.stop(t + dur + 0.04);
}

function mkick(ctx: Ctx, dest: AudioNode, at: number, gain: number): void {
  mtone(ctx, dest, at, { f0: 128, f1: 44, dur: 0.19, gain, attack: 0.003 });
  mnoise(ctx, dest, at, { dur: 0.02, gain: gain * 0.2, filter: { type: "lowpass", f0: 1200, q: 0.7 } });
}

function mclap(ctx: Ctx, dest: AudioNode, at: number, gain: number): void {
  // Three tiny noise bursts stacked like a hand clap.
  for (let i = 0; i < 3; i++) {
    mnoise(ctx, dest, at + i * 0.011, {
      dur: 0.11,
      gain: gain * (0.7 + i * 0.15),
      attack: 0.002,
      filter: { type: "bandpass", f0: 1500 + i * 180, q: 1.3 },
    });
  }
}

function mhat(ctx: Ctx, dest: AudioNode, at: number, gain: number, open = false): void {
  mnoise(ctx, dest, at, {
    dur: open ? 0.16 : 0.045,
    gain,
    filter: { type: "highpass", f0: 7200, q: 0.7 },
  });
}

function mbass(ctx: Ctx, dest: AudioNode, at: number, midi: number, dur: number, gain: number, type: OscillatorType = "sawtooth"): void {
  mtone(ctx, dest, at, {
    type,
    f0: hz(midi),
    dur,
    gain,
    attack: 0.006,
    hold: dur * 0.4,
    filter: { type: "lowpass", f0: 520, f1: 190, q: 1.6 },
  });
  mtone(ctx, dest, at, { type: "sine", f0: hz(midi - 12), dur: dur * 0.95, gain: gain * 0.6, attack: 0.006 });
}

function mstab(ctx: Ctx, dest: AudioNode, at: number, notes: readonly number[], dur: number, gain: number, bright = 1500): void {
  for (const midi of notes) {
    mtone(ctx, dest, at, {
      type: "sawtooth",
      f0: hz(midi),
      dur,
      gain,
      attack: 0.012,
      hold: dur * 0.35,
      detune: 6,
      filter: { type: "lowpass", f0: bright, f1: bright * 0.55, q: 1.1 },
    });
    mtone(ctx, dest, at, {
      type: "sawtooth",
      f0: hz(midi),
      dur,
      gain: gain * 0.55,
      attack: 0.014,
      hold: dur * 0.3,
      detune: -7,
      filter: { type: "lowpass", f0: bright * 0.8, q: 1.0 },
    });
  }
}

function mbell(ctx: Ctx, dest: AudioNode, at: number, midi: number, gain: number, dur = 0.42): void {
  mtone(ctx, dest, at, { f0: hz(midi), dur, gain, attack: 0.003 });
  mtone(ctx, dest, at, { f0: hz(midi + 12) * 1.005, dur: dur * 0.7, gain: gain * 0.4, attack: 0.003 });
  mtone(ctx, dest, at, { f0: hz(midi + 19), dur: dur * 0.4, gain: gain * 0.18, attack: 0.003 });
}

// Chord voicings (MIDI notes) over original minor-key progressions.
const CH_DM7 = [62, 65, 69, 72];
const CH_G7 = [55, 59, 62, 65];
const CH_CM7 = [60, 64, 67, 71];
const CH_AM7 = [57, 60, 64, 67];
const CH_FM7 = [53, 57, 60, 64];
const CH_E7 = [52, 56, 59, 62];

interface GroovePlan {
  /** Bass root notes per bar (one entry per bar, four bars loop). */
  roots: readonly number[];
  /** Chord per bar. */
  chords: readonly (readonly number[])[];
  /** Function called on every 16th step of the loop. */
  step: (ctx: Ctx, dest: AudioNode, t: number, step: number, bar: number, gain: number, beat: number) => void;
}

const STEPS = 16;

function fourOnTheFloor(kickGain: number) {
  return (ctx: Ctx, dest: AudioNode, t: number, s: number, bar: number, gain: number) => {
    if (s % 4 === 0) mkick(ctx, dest, t, kickGain * gain);
    if (s % 4 === 2) mhat(ctx, dest, t, 0.1 * gain, s === 14 && bar % 2 === 1);
    if (s === 4 || s === 12) mclap(ctx, dest, t, 0.2 * gain);
    if (s === 7 || s === 15) mhat(ctx, dest, t, 0.055 * gain);
  };
}

/** Bass hooks (16 steps, note offset from the bar root; -1 rests). Original lines. */
const BASS_FUNK: readonly number[] = [0, -1, 0, 12, -1, 0, 7, -1, 0, 0, -1, 10, 12, -1, 7, 5];
const BASS_DISCO: readonly number[] = [0, 0, 12, -1, 0, 7, 0, 12, -1, 0, 0, 12, -1, 7, 10, 12];
const BASS_POP: readonly number[] = [0, -1, 7, 0, -1, 12, -1, 7, 0, -1, 7, -1, 5, -1, 7, -1];
const BASS_LOUNGE: readonly number[] = [0, -1, -1, 4, -1, -1, 7, -1, 9, -1, -1, 7, -1, 4, -1, -1];
const BASS_BLUES: readonly number[] = [0, -1, -1, 0, -1, 3, -1, 0, -1, 5, -1, 6, -1, 7, -1, 10];
const BASS_MARCH: readonly number[] = [0, 0, -1, 7, 0, 0, -1, 7, 0, 0, 12, -1, 7, 0, 5, 7];
const BASS_STAB: readonly number[] = [0, -1, -1, -1, 0, -1, 12, -1, -1, -1, 0, -1, 7, -1, -1, -1];

const PLANS: Record<GrooveStyle, GroovePlan> = {
  // Rally Dance: 150 BPM disco-funk. Four-on-the-floor, offbeat hats, claps, syncopated bass, horn stabs.
  funk: {
    roots: [38, 38, 43, 36],
    chords: [CH_DM7, CH_DM7, CH_G7, CH_CM7],
    step(ctx, dest, t, s, bar, gain, beat) {
      fourOnTheFloor(0.62)(ctx, dest, t, s, bar, gain);
      const off = BASS_FUNK[s];
      if (off >= 0) mbass(ctx, dest, t, 38 + off, beat * 0.42, 0.21 * gain);
      if (s === 3 || s === 6 || s === 11 || s === 14) mstab(ctx, dest, t, PLANS.funk.chords[bar], 0.16, 0.05 * gain, 1500);
      if (s === 0 && bar === 0) mbell(ctx, dest, t, 74, 0.07 * gain);
      if (s === 10 && bar % 2 === 1) mbell(ctx, dest, t, 77, 0.055 * gain);
      if (s === 9 && bar % 4 === 3) mstab(ctx, dest, t, [69, 74, 77], 0.22, 0.06 * gain, 1900);
    },
  },
  // Mic Drop: 150 BPM. Two-bar hit, short drop stab, then a swaggering half-time bounce.
  stab: {
    roots: [36, 36, 41, 36],
    chords: [CH_CM7, CH_CM7, CH_FM7, CH_CM7],
    step(ctx, dest, t, s, bar, gain, beat) {
      if (s % 4 === 0) mkick(ctx, dest, t, 0.58 * gain);
      if (s === 4 || s === 12) mclap(ctx, dest, t, 0.22 * gain);
      if (s % 4 === 2) mhat(ctx, dest, t, 0.09 * gain);
      const off = BASS_STAB[s];
      if (off >= 0) mbass(ctx, dest, t, 36 + off, beat * 0.55, 0.24 * gain);
      if (s === 0) mstab(ctx, dest, t, PLANS.stab.chords[bar], 0.3, 0.1 * gain, 1700);
      if (s === 8 && bar % 2 === 0) mstab(ctx, dest, t, [67, 72, 75], 0.22, 0.075 * gain, 2000);
      if (s === 12 && bar % 2 === 1) mstab(ctx, dest, t, [64, 67, 72], 0.2, 0.07 * gain, 1800);
      if (s === 14 && bar === 3) mbell(ctx, dest, t, 79, 0.055 * gain, 0.3);
    },
  },
  // Finger Guns: 133 BPM. Bouncy bass, claps on 2 and 4, popcorn plucks and a wink bell.
  pop: {
    roots: [40, 40, 45, 43],
    chords: [CH_AM7, CH_AM7, CH_FM7, CH_G7],
    step(ctx, dest, t, s, bar, gain, beat) {
      if (s % 4 === 0 || s === 10) mkick(ctx, dest, t, 0.52 * gain);
      if (s === 4 || s === 12) mclap(ctx, dest, t, 0.2 * gain);
      if (s % 2 === 0) mhat(ctx, dest, t, 0.055 * gain);
      const off = BASS_POP[s];
      if (off >= 0) mbass(ctx, dest, t, 40 + off, beat * 0.42, 0.23 * gain, "square");
      if (s === 2 || s === 6 || s === 11) mstab(ctx, dest, t, [PLANS.pop.chords[bar][1] + 12, PLANS.pop.chords[bar][2] + 12], 0.11, 0.055 * gain, 2400);
      if (s === 14 && bar === 3) mbell(ctx, dest, t, 81, 0.06 * gain, 0.32);
    },
  },
  // Book Read: 120 BPM lounge. Soft brushes, walking bass, mellow electric-piano chords.
  lounge: {
    roots: [43, 43, 48, 45],
    chords: [CH_G7, CH_CM7, CH_FM7, CH_DM7],
    step(ctx, dest, t, s, bar, gain, beat) {
      if (s === 0 || s === 8) mkick(ctx, dest, t, 0.34 * gain);
      // Brushes: swung noise swish on every beat.
      if (s % 4 === 0) mnoise(ctx, dest, t, { dur: 0.22, gain: 0.07 * gain, attack: 0.03, filter: { type: "bandpass", f0: 2600, q: 0.9 } });
      if (s === 4 || s === 12) mnoise(ctx, dest, t, { dur: 0.09, gain: 0.08 * gain, filter: { type: "bandpass", f0: 1900, q: 1.2 } });
      const off = BASS_LOUNGE[s];
      if (off >= 0) mbass(ctx, dest, t, 43 + off + (bar === 1 ? 0 : 0), beat * 0.9, 0.2 * gain, "triangle");
      if (s === 0 || s === 10) {
        for (const midi of PLANS.lounge.chords[bar]) {
          mtone(ctx, dest, t, { type: "sine", f0: hz(midi), dur: beat * 1.6, gain: 0.045 * gain, attack: 0.02, hold: beat * 0.6 });
          mtone(ctx, dest, t, { type: "triangle", f0: hz(midi) * 2.002, dur: beat * 1.1, gain: 0.016 * gain, attack: 0.02 });
        }
      }
      if (s === 15 && bar === 3) mbell(ctx, dest, t, 76, 0.045 * gain, 0.5);
    },
  },
  // Concession Speech: 100 BPM slow blues. Shuffle hats, knees on 1 and 3, falling organ chords.
  blues: {
    roots: [45, 45, 50, 48],
    chords: [CH_AM7, CH_AM7, [57, 60, 63, 67], [56, 59, 62, 64]],
    step(ctx, dest, t, s, bar, gain, beat) {
      if (s === 0 || s === 8) mkick(ctx, dest, t, 0.42 * gain);
      if (s % 4 === 0) mhat(ctx, dest, t, 0.05 * gain);
      if (s % 4 === 3) mhat(ctx, dest, t, 0.032 * gain);
      if (s === 4 || s === 12) mnoise(ctx, dest, t, { dur: 0.1, gain: 0.08 * gain, filter: { type: "bandpass", f0: 1700, q: 1.1 } });
      const off = BASS_BLUES[s];
      if (off >= 0) mbass(ctx, dest, t, 45 + off, beat * 0.95, 0.23 * gain, "triangle");
      if (s === 0 || s === 6) {
        const chord = PLANS.blues.chords[bar];
        for (const midi of chord) {
          mtone(ctx, dest, t, { type: "sine", f0: hz(midi - 12), dur: beat * 1.3, gain: 0.06 * gain, attack: 0.03, hold: beat * 0.5 });
          mtone(ctx, dest, t, { type: "triangle", f0: hz(midi) * 1.0, dur: beat * 0.9, gain: 0.028 * gain, attack: 0.03 });
        }
      }
      if (s === 13 && bar === 3) mbell(ctx, dest, t, 69, 0.04 * gain, 0.55);
    },
  },
  // Victory Lap: 138 BPM disco. Four-on-the-floor, open hats, octave bass, string-like stabs.
  disco: {
    roots: [45, 45, 50, 43],
    chords: [CH_AM7, CH_AM7, CH_DM7, CH_FM7],
    step(ctx, dest, t, s, bar, gain, beat) {
      fourOnTheFloor(0.6)(ctx, dest, t, s, bar, gain);
      const off = BASS_DISCO[s];
      if (off >= 0) mbass(ctx, dest, t, 45 + off, beat * 0.4, 0.22 * gain);
      if (s === 0 || s === 6 || s === 10) mstab(ctx, dest, t, PLANS.disco.chords[bar], 0.2, 0.048 * gain, 2100);
      if (s === 8 && bar % 2 === 0) mstab(ctx, dest, t, [69, 76, 81], 0.26, 0.055 * gain, 2600);
      if (s === 0 && bar === 0) mbell(ctx, dest, t, 81, 0.07 * gain);
      if (s === 14 && bar === 2) mbell(ctx, dest, t, 84, 0.05 * gain, 0.3);
    },
  },
  // Debate Point / Laser Eyes: 150 BPM march. Snare rolls, clipped brass stabs, strict bass.
  march: {
    roots: [41, 41, 46, 43],
    chords: [CH_FM7, CH_FM7, CH_E7, CH_G7],
    step(ctx, dest, t, s, bar, gain, beat) {
      if (s === 0 || s === 8) mkick(ctx, dest, t, 0.5 * gain);
      if (s === 4 || s === 12) {
        mnoise(ctx, dest, t, { dur: 0.11, gain: 0.17 * gain, filter: { type: "bandpass", f0: 1900, q: 0.9 } });
        mtone(ctx, dest, t, { type: "triangle", f0: 190, f1: 150, dur: 0.09, gain: 0.09 * gain });
      }
      if (s % 2 === 1) mhat(ctx, dest, t, 0.03 * gain);
      const off = BASS_MARCH[s];
      if (off >= 0) mbass(ctx, dest, t, 41 + off, beat * 0.36, 0.22 * gain, "square");
      if (s === 0 || s === 10) mstab(ctx, dest, t, PLANS.march.chords[bar], 0.15, 0.08 * gain, 1800);
      if (s === 14 && bar === 3) mstab(ctx, dest, t, [65, 70, 74], 0.2, 0.08 * gain, 2000);
    },
  },
};

export interface EmoteGrooveOptions {
  bpm: number;
  style: GrooveStyle;
  /** Clip length in seconds. The beat fills the clip and stops there. */
  duration: number;
  gain?: number;
}

/**
 * Schedule one emote groove and return a stop function. The groove never outlives the emote:
 * the last scheduled hit ends at or before `duration`.
 */
export function playEmoteGroove(
  ctx: BaseAudioContext,
  dest: AudioNode,
  at: number,
  options: EmoteGrooveOptions,
): () => void {
  const plan = PLANS[options.style] ?? PLANS.funk;
  const bpm = Math.min(200, Math.max(60, options.bpm));
  const beat = 60 / bpm;
  const stepDur = beat / 4;
  const gain = options.gain ?? 1;
  // A per-play gain so stopping is one ramp and never touches other sounds.
  const bus = ctx.createGain();
  bus.gain.value = 0.5 * gain;
  bus.connect(dest);
  const end = at + options.duration;
  let step = 0;
  let bar = 0;
  for (let t = at; t < end - 0.02; t += stepDur) {
    const s = step % STEPS;
    if (s === 0 && step > 0) bar = (bar + 1) % plan.roots.length;
    // Final hit lands exactly on the clip end, quieter, like a button.
    const last = t + stepDur >= end - 0.02;
    plan.step(ctx, bus, t, s, bar, last ? gain * 0.6 : gain, beat);
    step++;
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    try {
      const now = ctx.currentTime;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), now);
      bus.gain.linearRampToValueAtTime(0.0001, now + 0.06);
    } catch {
      // ignore
    }
    window.setTimeout(() => {
      try {
        bus.disconnect();
      } catch {
        // ignore
      }
    }, 900);
  };
}
