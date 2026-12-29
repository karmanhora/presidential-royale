/**
 * Live audio layer: one AudioContext for the whole app, a master gain wired to the
 * volume slider and mute toggle, a soft compressor to stop autofire stacking, distance
 * attenuation for world cues, and a quiet synthesized suburb ambience.
 *
 * All sound design lives in synth.ts. This module only builds the graph, throttles
 * playback, and mixes. It never throws when Web Audio is missing.
 */
import type { GrooveStyle } from "../../data/emotes";
import { playEmoteGroove } from "./emoteMusic";
import { SOUND_DEFS, SOUND_NAMES, type SfxName, type SfxOptions } from "./synth";

export interface AudioDebug {
  state: "none" | "suspended" | "running" | "closed" | "interrupted";
  sampleRate: number;
  volume: number;
  muted: boolean;
  master: number;
  voices: number;
  ambience: boolean;
  played: Record<string, number>;
  /** Emote groove diagnostics: running flag, start count and last beat. */
  emoteMusic: boolean;
  emoteMusicStarts: number;
  lastEmoteBeat: { bpm: number; style: GrooveStyle; duration: number; gain: number } | null;
}

export interface SoundProbe {
  name: SfxName;
  rms: number;
  peak: number;
  duration: number;
  ok: boolean;
}

type AudioContextCtor = new (options?: AudioContextOptions) => AudioContext;

const MAX_VOICES = 26;
const VOICE_WINDOW_MS = 80;
const MAX_HEAR_DISTANCE = 34;
const TOWN_HALL_X = 0;
const TOWN_HALL_Z = 0;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let sfxBus: GainNode | null = null;
let ambBus: GainNode | null = null;

let volume = 70;
let muted = false;

let ambienceWanted = false;
let ambienceRig: AmbienceRig | null = null;

const lastPlayedAt = new Map<SfxName, number>();
let voiceTimes: number[] = [];
const played: Record<string, number> = {};

/** The one running emote groove (at most one at a time; world-attenuated from the listener). */
let emoteMusicStop: (() => void) | null = null;
let emoteMusicStarts = 0;
let lastEmoteBeat: AudioDebug["lastEmoteBeat"] = null;

interface AmbienceRig {
  sources: AudioScheduledSourceNode[];
  birdTimer: number;
  crowdGain: GainNode;
  crowdTarget: number;
  crowdWrittenAt: number;
}

function clampNum(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function masterTarget(): number {
  if (muted) return 0;
  return Math.pow(clampNum(volume, 0, 100) / 100, 1.5) * 0.9;
}

function applyMaster(): void {
  if (!ctx || !master) return;
  const now = ctx.currentTime;
  const target = masterTarget();
  try {
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(target, now, 0.03);
  } catch {
    // Audio parameters can be unavailable on a closed context.
  }
}

export function applyAudioSettings(nextVolume: number, nextMuted: boolean): void {
  volume = clampNum(Number.isFinite(nextVolume) ? nextVolume : 70, 0, 100);
  muted = nextMuted === true;
  applyMaster();
}

/**
 * Create the single AudioContext on first use and resume it. Safe to call on every
 * user gesture and on the Deploy click (autoplay policy).
 */
export function unlockAudio(): void {
  const w =
    typeof window !== "undefined"
      ? (window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor })
      : null;
  const Ctor = w?.AudioContext ?? w?.webkitAudioContext;
  if (!Ctor) return;

  if (!ctx) {
    try {
      ctx = new Ctor({ latencyHint: "interactive" });
      master = ctx.createGain();
      master.gain.value = masterTarget();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 18;
      comp.ratio.value = 5;
      comp.attack.value = 0.004;
      comp.release.value = 0.18;
      master.connect(comp);
      comp.connect(ctx.destination);
      sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.9;
      sfxBus.connect(master);
      ambBus = ctx.createGain();
      ambBus.gain.value = 0.85;
      ambBus.connect(master);
    } catch {
      ctx = null;
      master = null;
      sfxBus = null;
      ambBus = null;
      return;
    }
  }

  const active = ctx;
  if (active.state !== "running") {
    try {
      const started = active.resume();
      if (started && typeof started.then === "function") {
        started
          .then(() => {
            if (ambienceWanted && ctx === active) buildAmbience();
          })
          .catch(() => undefined);
      }
    } catch {
      // The browser may refuse to resume without a gesture; the next gesture retries.
    }
  } else if (ambienceWanted) {
    buildAmbience();
  }
}

function pruneVoices(nowMs: number): void {
  while (voiceTimes.length > 0 && nowMs - voiceTimes[0] > VOICE_WINDOW_MS) voiceTimes.shift();
}

/** Play a sound at the listener, with per-sound throttling and a global voice cap. */
export function playSfx(name: SfxName, opts?: SfxOptions): void {
  if (!ctx || !sfxBus || ctx.state !== "running") return;
  const def = SOUND_DEFS[name];
  if (!def) return;
  const nowMs = performance.now();
  const last = lastPlayedAt.get(name);
  if (last !== undefined && nowMs - last < def.throttleMs) return;
  pruneVoices(nowMs);
  if (voiceTimes.length >= MAX_VOICES) return;
  lastPlayedAt.set(name, nowMs);
  voiceTimes.push(nowMs);
  played[name] = (played[name] ?? 0) + 1;
  try {
    def.play(ctx, sfxBus, ctx.currentTime + 0.012, opts ?? {});
  } catch {
    // A failed voice must never break gameplay.
  }
}

/** Play a world cue with cheap distance attenuation from the listener. */
export function playWorldSfx(
  name: SfxName,
  x: number,
  z: number,
  listenerX: number,
  listenerZ: number,
  opts?: SfxOptions,
): void {
  const dist = Math.hypot(x - listenerX, z - listenerZ);
  const reach = clampNum(1.18 - dist / MAX_HEAR_DISTANCE, 0.14, 1);
  const gain = (opts?.gain ?? 1) * Math.pow(reach, 1.25);
  playSfx(name, { ...opts, gain });
}

/**
 * Start the paired beat for an emote at the emote's world position. Any previous groove is
 * stopped first. The beat is original synthesis (see emoteMusic.ts); nothing is sampled.
 */
export function startEmoteMusic(
  bpm: number,
  style: GrooveStyle,
  duration: number,
  x: number,
  z: number,
  listenerX: number,
  listenerZ: number,
): void {
  stopEmoteMusic();
  const dist = Math.hypot(x - listenerX, z - listenerZ);
  const reach = clampNum(1.15 - dist / MAX_HEAR_DISTANCE, 0.22, 1);
  const gain = Math.pow(reach, 1.15);
  emoteMusicStarts++;
  lastEmoteBeat = { bpm, style, duration, gain: Number(gain.toFixed(3)) };
  if (!ctx || !sfxBus || ctx.state !== "running") return;
  try {
    emoteMusicStop = playEmoteGroove(ctx, sfxBus, ctx.currentTime + 0.02, { bpm, style, duration, gain });
  } catch {
    emoteMusicStop = null;
  }
}

/** Fade out the running emote groove at once (emote ended, cancelled or the arena closed). */
export function stopEmoteMusic(): void {
  if (!emoteMusicStop) return;
  const stop = emoteMusicStop;
  emoteMusicStop = null;
  try {
    stop();
  } catch {
    // ignore
  }
}

export function getAudioDebug(): AudioDebug {
  const c = ctx;
  pruneVoices(performance.now());
  let state: AudioDebug["state"] = "none";
  if (c) {
    const s = c.state;
    state = s === "running" || s === "suspended" || s === "closed" ? s : "interrupted";
  }
  return {
    state,
    sampleRate: c ? c.sampleRate : 0,
    volume,
    muted,
    master: master ? Number(master.gain.value.toFixed(4)) : 0,
    voices: voiceTimes.length,
    ambience: ambienceRig !== null,
    played: { ...played },
    emoteMusic: emoteMusicStop !== null,
    emoteMusicStarts,
    lastEmoteBeat,
  };
}

// ---------------------------------------------------------------------------
// Ambience: wind bed, sparse distant birds, crowd murmur near Town Hall
// ---------------------------------------------------------------------------

function makeAmbientNoise(context: AudioContext, brown: boolean, seconds: number): AudioBufferSourceNode {
  const len = Math.floor(context.sampleRate * seconds);
  const buf = context.createBuffer(1, len, context.sampleRate);
  const data = buf.getChannelData(0);
  let seed = brown ? 0x71ac0de : 0x51b1de;
  let last = 0;
  for (let i = 0; i < len; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const w = (seed / 0xffffffff) * 2 - 1;
    if (brown) {
      last = (last + 0.02 * w) / 1.02;
      data[i] = clampNum(last * 3.4, -1, 1);
    } else {
      data[i] = w;
    }
  }
  const src = context.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  return src;
}

function lfo(context: AudioContext, freq: number, depth: number, target: AudioParam, sources: AudioScheduledSourceNode[]): void {
  const osc = context.createOscillator();
  osc.type = "sine";
  osc.frequency.value = freq;
  const g = context.createGain();
  g.gain.value = depth;
  osc.connect(g);
  g.connect(target);
  osc.start();
  sources.push(osc);
}

function playBird(context: AudioContext, dest: AudioNode, sources: AudioScheduledSourceNode[]): void {
  const t0 = context.currentTime + 0.05 + Math.random() * 0.4;
  const pips = 1 + Math.floor(Math.random() * 3);
  for (let i = 0; i < pips; i++) {
    const at = t0 + i * (0.1 + Math.random() * 0.05);
    const base = 2400 + Math.random() * 1300;
    const osc = context.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(base, at);
    osc.frequency.exponentialRampToValueAtTime(base * (i % 2 === 0 ? 1.22 : 0.84), at + 0.07);
    const g = context.createGain();
    const peak = 0.014 + Math.random() * 0.012;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
    osc.connect(g);
    g.connect(dest);
    osc.start(at);
    osc.stop(at + 0.12);
  }
  // One-shot pips clean themselves up; nothing is stored for teardown.
  void sources;
}

function buildAmbience(): void {
  if (!ctx || !ambBus || ambienceRig) return;
  if (ctx.state !== "running") return;
  const c = ctx;
  const bus = ambBus;
  const now = c.currentTime;
  try {
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(0.85, now);
  } catch {
    // ignore
  }
  const sources: AudioScheduledSourceNode[] = [];

  // Wind bed: low brown rumble plus a faint airy layer, each with a slow swell.
  const wind = makeAmbientNoise(c, true, 4);
  const windLp = c.createBiquadFilter();
  windLp.type = "lowpass";
  windLp.frequency.value = 420;
  windLp.Q.value = 0.4;
  const windGain = c.createGain();
  windGain.gain.value = 0.038;
  wind.connect(windLp);
  windLp.connect(windGain);
  windGain.connect(bus);
  lfo(c, 0.11, 0.012, windGain.gain, sources);
  wind.start(now);
  sources.push(wind);

  const air = makeAmbientNoise(c, false, 3);
  const airBp = c.createBiquadFilter();
  airBp.type = "bandpass";
  airBp.frequency.value = 900;
  airBp.Q.value = 0.6;
  const airGain = c.createGain();
  airGain.gain.value = 0.007;
  air.connect(airBp);
  airBp.connect(airGain);
  airGain.connect(bus);
  lfo(c, 0.07, 0.004, airGain.gain, sources);
  air.start(now, 0.7);
  sources.push(air);

  // Crowd murmur: two formant bands, gain driven by distance to Town Hall.
  const crowdGain = c.createGain();
  crowdGain.gain.value = 0.008;
  crowdGain.connect(bus);

  const murmurA = makeAmbientNoise(c, false, 3);
  const bpA = c.createBiquadFilter();
  bpA.type = "bandpass";
  bpA.frequency.value = 430;
  bpA.Q.value = 1.6;
  const gA = c.createGain();
  gA.gain.value = 1;
  murmurA.connect(bpA);
  bpA.connect(gA);
  gA.connect(crowdGain);
  murmurA.start(now, 0.3);
  sources.push(murmurA);

  const murmurB = makeAmbientNoise(c, false, 3);
  const bpB = c.createBiquadFilter();
  bpB.type = "bandpass";
  bpB.frequency.value = 1050;
  bpB.Q.value = 2.2;
  const gB = c.createGain();
  gB.gain.value = 0.42;
  murmurB.connect(bpB);
  bpB.connect(gB);
  gB.connect(crowdGain);
  murmurB.start(now, 1.4);
  sources.push(murmurB);
  lfo(c, 0.19, 0.004, crowdGain.gain, sources);

  // Sparse distant birds.
  const birdTimer = window.setInterval(() => {
    if (ambienceRig && ctx === c && c.state === "running" && ambBus) playBird(c, bus, sources);
  }, 2700);

  ambienceRig = {
    sources,
    birdTimer,
    crowdGain,
    crowdTarget: 0.008,
    crowdWrittenAt: now,
  };
  updateAmbienceListener(0, 0);
}

export function startAmbience(): void {
  ambienceWanted = true;
  if (ctx && ctx.state === "running") buildAmbience();
}

function teardownAmbience(fade: boolean): void {
  const rig = ambienceRig;
  if (!rig) return;
  ambienceRig = null;
  window.clearInterval(rig.birdTimer);
  if (!ctx || !ambBus) return;
  const c = ctx;
  const bus = ambBus;
  const now = c.currentTime;
  for (const src of rig.sources) {
    try {
      src.stop(now + (fade ? 0.16 : 0.01));
    } catch {
      // Already stopped.
    }
  }
  try {
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), now);
    bus.gain.linearRampToValueAtTime(0.0001, now + (fade ? 0.14 : 0.01));
  } catch {
    // ignore
  }
  // Restore the bus level for the next ambience build unless one has already started.
  window.setTimeout(() => {
    if (!ambienceRig && ctx === c) {
      try {
        bus.gain.cancelScheduledValues(c.currentTime);
        bus.gain.setValueAtTime(0.85, c.currentTime);
      } catch {
        // ignore
      }
    }
  }, 220);
}

export function stopAmbience(): void {
  ambienceWanted = false;
  teardownAmbience(true);
}

/** Called about four times a second with the player position. Rate-limited internally. */
export function updateAmbienceListener(x: number, z: number): void {
  const rig = ambienceRig;
  if (!rig || !ctx) return;
  const dist = Math.hypot(x - TOWN_HALL_X, z - TOWN_HALL_Z);
  const near = clampNum(1 - dist / 26, 0, 1);
  const target = 0.008 + 0.09 * Math.pow(near, 1.6);
  const now = ctx.currentTime;
  if (Math.abs(target - rig.crowdTarget) < 0.005 && now - rig.crowdWrittenAt < 1.2) return;
  rig.crowdTarget = target;
  rig.crowdWrittenAt = now;
  try {
    rig.crowdGain.gain.setTargetAtTime(target, now, 0.45);
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Offline probe: render every sound and measure level, peak and duration
// ---------------------------------------------------------------------------

type OfflineCtor = new (channels: number, length: number, sampleRate: number) => OfflineAudioContext;

export async function probeSounds(): Promise<SoundProbe[]> {
  const g = globalThis as unknown as { OfflineAudioContext?: OfflineCtor; webkitOfflineAudioContext?: OfflineCtor };
  const Offline = g.OfflineAudioContext ?? g.webkitOfflineAudioContext;
  const results: SoundProbe[] = [];
  if (!Offline) return results;
  const sr = 44100;
  const seconds = 4.2;
  for (const name of SOUND_NAMES) {
    const def = SOUND_DEFS[name];
    const offline = new Offline(2, Math.floor(sr * seconds), sr);
    try {
      def.play(offline, offline.destination, 0.02, { value: 8 });
      const buf = await offline.startRendering();
      const channels = Math.min(2, buf.numberOfChannels);
      const data: Float32Array[] = [];
      for (let ch = 0; ch < channels; ch++) data.push(buf.getChannelData(ch));
      let peak = 0;
      let sumSq = 0;
      let last = 0;
      let finite = true;
      for (let i = 0; i < buf.length; i++) {
        for (let ch = 0; ch < channels; ch++) {
          const v = data[ch][i];
          if (!Number.isFinite(v)) {
            finite = false;
            continue;
          }
          const a = Math.abs(v);
          if (a > peak) peak = a;
          sumSq += v * v;
          if (a > 1e-4) {
            const t = i / sr;
            if (t > last) last = t;
          }
        }
      }
      const rms = Math.sqrt(sumSq / (buf.length * channels));
      const duration = Math.max(0, last - 0.02);
      results.push({
        name,
        rms: Number(rms.toFixed(5)),
        peak: Number(peak.toFixed(4)),
        duration: Number(duration.toFixed(3)),
        ok: finite && rms > 0.0008 && peak <= 1.05 && duration > 0.01,
      });
    } catch {
      results.push({ name, rms: 0, peak: 0, duration: 0, ok: false });
    }
  }
  return results;
}
