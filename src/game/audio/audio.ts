/**
 * Live audio layer: one AudioContext for the whole app, a pooled and throttled voice
 * mixer with per-voice distance filtering and stereo panning, a bus limiter, the master
 * gain wired to the volume slider and mute toggle, and a soft-clip safety net.
 *
 * All sound design lives in synth.ts. This module only builds the graph, pools voices,
 * throttles playback, and mixes. It never throws when Web Audio is missing.
 */
import type { GrooveStyle } from "../../data/emotes";
import { playEmoteGroove } from "./emoteMusic";
import { SOUND_DEFS, SOUND_NAMES, type SfxName, type SfxOptions, type SoundDef } from "./synth";

/** Surface a round struck; selects the impact sound. */
export type ImpactSurface = "marble" | "sand" | "wood" | "metal" | "water" | "grass";

/** Detail of the most recently started voice (for QA probes and tuning). */
export interface VoiceLog {
  name: SfxName;
  gain: number;
  pan: number;
  cutoff: number;
  dist: number;
  world: boolean;
}

export interface AudioDebug {
  state: "none" | "suspended" | "running" | "closed" | "interrupted";
  sampleRate: number;
  volume: number;
  muted: boolean;
  master: number;
  /** Voices sounding or booked right now. */
  voices: number;
  /** Hard cap on simultaneous voices. */
  maxVoices: number;
  /** Highest `voices` count reached since the page loaded. */
  maxActive: number;
  /** Total voices started. */
  started: number;
  /** Voices cut short (oldest first) to make room at the cap. */
  stolen: number;
  /** Cues dropped by the per-sound throttle, the hear limit or the voice cap. */
  dropped: number;
  ambience: boolean;
  played: Record<string, number>;
  last: VoiceLog | null;
  /** Run 2.8 sample layers loaded from public/sfx/ and how many layers were mixed in. */
  samples: { files: string[]; loaded: number; failed: number; layers: number };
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

/** Offline stress render of the real mix chain: full auto + specials + memes at gain 1. */
export interface MixStressProbe {
  seconds: number;
  voicesScheduled: number;
  /** Highest absolute sample after the limiter, master (volume 100) and soft clip. */
  peak: number;
  rms: number;
  /** Samples at or past full scale (|v| >= 0.999). */
  clipped: number;
  /** Samples in the soft-clip knee (|v| >= 0.7). */
  knee: number;
}

type AudioContextCtor = new (options?: AudioContextOptions) => AudioContext;

/** Hard cap on simultaneous voices. At the cap the oldest voice is faded out and reused. */
const MAX_VOICES = 28;
const HEAR_DEFAULT = 34;
/** Seconds added before a voice starts, to keep scheduling off the audio thread's edge. */
const LOOKAHEAD = 0.012;
/** Default voice lifetime when a SoundDef does not declare `dur`. */
const DEFAULT_DUR = 1.4;
const SNAP_RADIUS = 2.6;
/** Weapons that eject a brass casing after each shot. */
const FIREARM_SHOTS: ReadonlySet<SfxName> = new Set<SfxName>(["rifle", "filibusterSmg", "scatter", "exitPoll"]);
const IMPACT_SFX: Record<ImpactSurface, SfxName> = {
  marble: "impactMarble",
  sand: "impactSand",
  wood: "impactWood",
  metal: "impactMetal",
  water: "impactWater",
  grass: "impactGrass",
};
const TOWN_HALL_X = 0;
const TOWN_HALL_Z = 0;

/**
 * Run 2.8 sample layers: WAV files in public/sfx/ mixed under the synth voice for the same SfxName.
 * Each sample plays through the voice's gain and filter chain, so distance, pan and throttling
 * match the synth layer. Replace a file with the same name (for example an Arcade Guns sample)
 * and the loader picks it up with no code change. See public/sfx/manifest.json.
 */
const SAMPLE_LAYERS: Partial<Record<SfxName, { file: string; gain: number }>> = {
  rifle: { file: "arcade-rifle.wav", gain: 0.55 },
  filibusterSmg: { file: "arcade-smg.wav", gain: 0.55 },
  scatter: { file: "arcade-scatter.wav", gain: 0.6 },
  exitPoll: { file: "arcade-marksman.wav", gain: 0.65 },
  redTapeFire: { file: "arcade-redtape.wav", gain: 0.5 },
  porkThump: { file: "arcade-pork.wav", gain: 0.45 },
  casing: { file: "shell-drop.wav", gain: 0.55 },
  ricochet: { file: "ricochet.wav", gain: 0.5 },
};
const SAMPLE_FILES: readonly string[] = Array.from(new Set(Object.values(SAMPLE_LAYERS).map((l) => l!.file)));
const sampleBuffers = new Map<string, AudioBuffer>();
const sampleDebug = { loaded: 0, failed: 0, layers: 0 };
let samplesRequested = false;
let ricochetNextAt = 0;

/** Fetch and decode every public/sfx/ sample once the AudioContext exists. Safe to re-call. */
async function loadSamples(): Promise<void> {
  const c = ctx;
  if (!c || samplesRequested) return;
  samplesRequested = true;
  const base = typeof import.meta !== "undefined" && import.meta.env ? import.meta.env.BASE_URL || "/" : "/";
  for (const file of SAMPLE_FILES) {
    try {
      const res = await fetch(`${base}sfx/${file}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.arrayBuffer();
      const buf = await new Promise<AudioBuffer>((resolve, reject) => {
        c.decodeAudioData(data, resolve, (err) => reject(err));
      });
      sampleBuffers.set(file, buf);
      sampleDebug.loaded += 1;
    } catch {
      sampleDebug.failed += 1;
    }
  }
}

/** Mix the sample layer for this cue into the voice's gain node (after the synth layer). */
function layerSample(name: SfxName, voiceGain: GainNode, at: number, opts: SfxOptions): void {
  if (!ctx) return;
  const layer = SAMPLE_LAYERS[name];
  if (!layer) return;
  const buf = sampleBuffers.get(layer.file);
  if (!buf) return;
  try {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const pitch = opts.pitch ?? 1;
    if (Math.abs(pitch - 1) > 0.001) src.playbackRate.value = clampNum(pitch, 0.6, 1.8);
    const g = ctx.createGain();
    g.gain.value = layer.gain * Math.max(0, opts.gain ?? 1);
    src.connect(g);
    g.connect(voiceGain);
    src.start(Math.max(0, at));
    sampleDebug.layers += 1;
  } catch {
    // A missing or undecodable sample must never break a cue.
  }
}

interface Voice {
  gain: GainNode;
  filter: BiquadFilterNode;
  panner: StereoPannerNode | null;
  startAt: number;
  endAt: number;
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let sfxBus: GainNode | null = null;
let ambBus: GainNode | null = null;

let volume = 70;
let muted = false;

let ambienceWanted = false;
let ambienceRig: AmbienceRig | null = null;

const lastPlayedAt = new Map<SfxName, number>();
/** Live voices, oldest first (order of startAt). */
const voices: Voice[] = [];
let startedTotal = 0;
let maxActiveTotal = 0;
let stolenTotal = 0;
let droppedTotal = 0;
let lastVoice: VoiceLog | null = null;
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

/**
 * Soft-clip curve: unity gain below 0.7, then a tanh shoulder that reaches full scale at 1.
 * WaveShaper clamps its input to [-1, 1], so the curve's ends are a hard ceiling at 1.0.
 */
function softClipCurve(): Float32Array<ArrayBuffer> {
  const n = 2049;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const knee = 0.7;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= knee ? a : knee + (1 - knee) * Math.tanh((a - knee) / (1 - knee));
    curve[i] = x < 0 ? -y : y;
  }
  return curve;
}

interface MixChain {
  master: GainNode;
  sfxBus: GainNode;
  ambBus: GainNode;
}

/**
 * Output chain shared by the live context and the offline stress probe:
 *   voices -> buses -> limiter (fast, firm) -> master (volume/mute) -> soft clip -> destination
 */
function buildGraph(c: BaseAudioContext, masterValue: number): MixChain {
  const masterNode = c.createGain();
  masterNode.gain.value = masterValue;
  const clip = c.createWaveShaper();
  clip.curve = softClipCurve();
  clip.oversample = "2x";
  const limiter = c.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.12;
  const mix = c.createGain();
  mix.gain.value = 1;
  mix.connect(limiter);
  limiter.connect(masterNode);
  masterNode.connect(clip);
  clip.connect(c.destination);
  const sfx = c.createGain();
  sfx.gain.value = 0.9;
  sfx.connect(mix);
  const amb = c.createGain();
  amb.gain.value = 0.85;
  amb.connect(mix);
  return { master: masterNode, sfxBus: sfx, ambBus: amb };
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
      const chain = buildGraph(ctx, masterTarget());
      master = chain.master;
      sfxBus = chain.sfxBus;
      ambBus = chain.ambBus;
      // Kick off the public/sfx/ sample fetch as soon as the context exists.
      void loadSamples();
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

function releaseVoice(v: Voice): void {
  try {
    v.gain.disconnect();
    v.filter.disconnect();
    if (v.panner) v.panner.disconnect();
  } catch {
    // Already disconnected.
  }
}

/** Free every voice whose lifetime has elapsed. */
function pruneVoices(now: number): void {
  for (let i = voices.length - 1; i >= 0; i--) {
    if (voices[i].endAt <= now) {
      releaseVoice(voices[i]);
      voices.splice(i, 1);
    }
  }
}

/** At the cap: fade the oldest voice out over ~12 ms and hand its slot to the new cue. */
function stealOldest(now: number): void {
  let idx = -1;
  let oldest = Infinity;
  for (let i = 0; i < voices.length; i++) {
    if (voices[i].startAt < oldest) {
      oldest = voices[i].startAt;
      idx = i;
    }
  }
  if (idx < 0) return;
  const v = voices[idx];
  voices.splice(idx, 1);
  stolenTotal++;
  try {
    const g = v.gain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(1, now);
    g.linearRampToValueAtTime(0.0001, now + 0.012);
  } catch {
    // ignore
  }
  window.setTimeout(() => releaseVoice(v), 60);
}

interface VoicePlan {
  gain: number;
  pan: number;
  cutoff: number;
  dist: number;
  world: boolean;
  /** Automatic follow-up voices (casings) do not overwrite the `last` diagnostic entry. */
  quiet?: boolean;
}

/** Build one pooled voice (gain -> low-pass -> panner -> sfxBus) and start its sound. */
function startVoice(name: SfxName, at: number, opts: SfxOptions, plan: VoicePlan): boolean {
  if (!ctx || !sfxBus || ctx.state !== "running") return false;
  const def = SOUND_DEFS[name];
  if (!def) return false;
  const now = ctx.currentTime;
  pruneVoices(now);
  if (voices.length >= MAX_VOICES) stealOldest(now);
  let gain: GainNode;
  let filter: BiquadFilterNode;
  let panner: StereoPannerNode | null = null;
  try {
    gain = ctx.createGain();
    gain.gain.value = 1;
    filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = plan.cutoff;
    filter.Q.value = 0.7071;
    gain.connect(filter);
    if (plan.pan !== 0 && typeof ctx.createStereoPanner === "function") {
      panner = ctx.createStereoPanner();
      panner.pan.value = clampNum(plan.pan, -1, 1);
      filter.connect(panner);
      panner.connect(sfxBus);
    } else {
      filter.connect(sfxBus);
    }
  } catch {
    return false;
  }
  const dur = def.dur ?? DEFAULT_DUR;
  const gainValue = Math.max(0, plan.gain);
  voices.push({ gain, filter, panner, startAt: at, endAt: at + dur });
  startedTotal++;
  if (voices.length > maxActiveTotal) maxActiveTotal = voices.length;
  played[name] = (played[name] ?? 0) + 1;
  if (!plan.quiet) {
    lastVoice = {
      name,
      gain: Number(gainValue.toFixed(3)),
      pan: Number(clampNum(plan.pan, -1, 1).toFixed(3)),
      cutoff: Math.round(plan.cutoff),
      dist: Number(plan.dist.toFixed(2)),
      world: plan.world,
    };
  }
  try {
    def.play(ctx, gain, at, { ...opts, gain: gainValue });
  } catch {
    // A failed voice must never break gameplay.
  }
  layerSample(name, gain, at, { ...opts, gain: gainValue });
  return true;
}

/** Per-sound throttle. Returns true when the cue may play now. */
function takeThrottle(name: SfxName, def: SoundDef): boolean {
  if (def.throttleMs <= 0) return true;
  const nowMs = performance.now();
  const last = lastPlayedAt.get(name);
  if (last !== undefined && nowMs - last < def.throttleMs) {
    droppedTotal++;
    return false;
  }
  lastPlayedAt.set(name, nowMs);
  return true;
}

/**
 * World falloff. Long-range cues (SoundDef.hear set, e.g. gunfire at 95 m) fade smoothly to
 * silence at their hear distance; everything else keeps the short 34 m curve.
 */
function worldGain(def: SoundDef, dist: number, base: number): number {
  if (def.hear !== undefined) {
    return base * Math.pow(clampNum(1 - dist / def.hear, 0, 1), 1.35);
  }
  const reach = clampNum(1.18 - dist / HEAR_DEFAULT, 0.14, 1);
  return base * Math.pow(reach, 1.25);
}

/** Low-pass cutoff for distance: full bandwidth up close, muffled towards the hear limit. */
function distanceCutoff(dist: number, hear: number): number {
  if (dist <= 5) return 20000;
  const t = clampNum((dist - 5) / Math.max(1, hear - 5), 0, 1);
  return 20000 - 18400 * Math.pow(t, 1.4);
}

/** Stereo pan from the offset to the source relative to the listener's facing. */
function panFor(dx: number, dz: number, listenerYaw: number, dist: number): number {
  if (dist < 0.001) return 0;
  // Camera forward is (-sin yaw, -cos yaw), so right is (cos yaw, -sin yaw).
  const right = (dx * Math.cos(listenerYaw) - dz * Math.sin(listenerYaw)) / dist;
  return clampNum(right * 0.85, -1, 1);
}

/** Book a brass casing voice a moment after its shot (only for close, audible gunfire). */
function queueCasing(at: number, gain: number, pan: number, cutoff: number, dist: number): void {
  startVoice("casing", at, {}, { gain, pan, cutoff: Math.min(cutoff, 16000), dist, world: dist > 0, quiet: true });
}

/** Play a sound at the listener, with per-sound throttling and the global voice pool. */
export function playSfx(name: SfxName, opts?: SfxOptions): void {
  if (!ctx || ctx.state !== "running") return;
  const def = SOUND_DEFS[name];
  if (!def) return;
  if (!takeThrottle(name, def)) return;
  const at = ctx.currentTime + LOOKAHEAD;
  const gain = opts?.gain ?? 1;
  if (startVoice(name, at, opts ?? {}, { gain, pan: 0, cutoff: 20000, dist: 0, world: false }) && FIREARM_SHOTS.has(name)) {
    queueCasing(at + 0.27 + Math.random() * 0.1, 0.85, 0, 20000, 0);
  }
}

/**
 * Play a world cue: distance attenuation, distance low-pass, stereo direction from the
 * shooter's position relative to the listener's yaw, and a casing after close gunfire.
 */
export function playWorldSfx(
  name: SfxName,
  x: number,
  z: number,
  listenerX: number,
  listenerZ: number,
  opts?: SfxOptions,
  listenerYaw = 0,
): void {
  if (!ctx || ctx.state !== "running") return;
  const def = SOUND_DEFS[name];
  if (!def) return;
  const hear = def.hear ?? HEAR_DEFAULT;
  const dist = Math.hypot(x - listenerX, z - listenerZ);
  if (dist > hear) {
    droppedTotal++;
    return;
  }
  const gain = worldGain(def, dist, opts?.gain ?? 1);
  if (gain < 0.015) {
    droppedTotal++;
    return;
  }
  if (!takeThrottle(name, def)) return;
  const pan = panFor(x - listenerX, z - listenerZ, listenerYaw, dist);
  const cutoff = distanceCutoff(dist, hear);
  const at = ctx.currentTime + LOOKAHEAD;
  if (!startVoice(name, at, opts ?? {}, { gain, pan, cutoff, dist, world: true })) return;
  if (FIREARM_SHOTS.has(name) && dist < 22 && gain > 0.2) {
    queueCasing(at + 0.27 + Math.random() * 0.1, gain * 0.8, pan, cutoff, dist);
  }
}

/** Play a surface impact: gain and brightness fall with distance; stereo pan from the hit point. */
export function playImpact(
  surface: ImpactSurface,
  x: number,
  y: number,
  z: number,
  listenerX: number,
  listenerY: number,
  listenerZ: number,
  listenerYaw = 0,
): void {
  if (!ctx || ctx.state !== "running") return;
  const name = IMPACT_SFX[surface] ?? "impactMarble";
  const def = SOUND_DEFS[name];
  if (!def) return;
  const hear = def.hear ?? 26;
  // Compress height a little: the listener's ear is at chest height, so flat shots read neutrally.
  const dist = Math.hypot(x - listenerX, (y - (listenerY + 1.15)) * 0.6, z - listenerZ);
  if (dist > hear) {
    droppedTotal++;
    return;
  }
  const gain = Math.pow(clampNum(1 - dist / hear, 0, 1), 1.45);
  if (gain < 0.03) {
    droppedTotal++;
    return;
  }
  if (!takeThrottle(name, def)) return;
  const pan = panFor(x - listenerX, z - listenerZ, listenerYaw, dist);
  const at = ctx.currentTime + LOOKAHEAD;
  startVoice(name, at, {}, { gain, pan, cutoff: distanceCutoff(dist, hear), dist, world: true });
  // Run 2.8 ricochet: hard surfaces (metal, marble) sometimes throw a short whine after the hit.
  const rdef = SOUND_DEFS.ricochet;
  if (
    rdef &&
    (surface === "metal" || surface === "marble") &&
    ctx.currentTime >= ricochetNextAt &&
    Math.random() < (surface === "metal" ? 0.4 : 0.18) &&
    takeThrottle("ricochet", rdef)
  ) {
    ricochetNextAt = ctx.currentTime + 0.22;
    startVoice("ricochet", at + 0.035, { pitch: 0.9 + Math.random() * 0.3, gain: 0.75 }, { gain: gain * 0.85, pan, cutoff: distanceCutoff(dist, hear), dist, world: true });
  }
}

/**
 * Supersonic snap for a bot round that passes near the listener's head: the closest point
 * of the shot segment to the head must lie inside the segment (not at the muzzle, not at
 * the end point) and within SNAP_RADIUS metres. Gain rises as the miss distance shrinks;
 * pan follows the side the round passes on.
 */
export function playSupersonicSnap(
  fromX: number,
  fromY: number,
  fromZ: number,
  toX: number,
  toY: number,
  toZ: number,
  listenerX: number,
  listenerY: number,
  listenerZ: number,
  listenerYaw = 0,
): void {
  if (!ctx || ctx.state !== "running") return;
  const def = SOUND_DEFS.bulletSnap;
  if (!def) return;
  const cx = listenerX;
  const cy = listenerY + 1.5;
  const cz = listenerZ;
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dz = toZ - fromZ;
  const len2 = dx * dx + dy * dy + dz * dz;
  if (len2 < 1) return;
  const t = clampNum(((cx - fromX) * dx + (cy - fromY) * dy + (cz - fromZ) * dz) / len2, 0, 1);
  // The pass must happen along the flight, not at the muzzle and not at the stopping point.
  if (t <= 0.02 || t >= 0.985) return;
  const mx = fromX + dx * t;
  const my = fromY + dy * t;
  const mz = fromZ + dz * t;
  const d = Math.hypot(mx - cx, my - cy, mz - cz);
  if (d > SNAP_RADIUS) return;
  // Very close shooters are heard as the shot itself; rounds that stop on the listener are a hit.
  const shooterDist = Math.hypot(fromX - cx, fromZ - cz);
  if (shooterDist < 7) return;
  if (Math.hypot(toX - cx, toZ - cz) < 1.1) return;
  if (!takeThrottle("bulletSnap", def)) return;
  const gain = 0.14 + 0.72 * Math.pow(1 - d / SNAP_RADIUS, 1.25);
  const hx = mx - cx;
  const hz = mz - cz;
  const hd = Math.hypot(hx, hz);
  const pan = hd > 0.05 ? panFor(hx, hz, listenerYaw, hd) : 0;
  // The snap is heard when the round reaches the listener, not when the shot leaves the muzzle:
  // delay it by the bullet's flight time from the shooter (about 900 m/s).
  const flight = shooterDist / 900;
  startVoice("bulletSnap", ctx.currentTime + LOOKAHEAD + flight, {}, { gain, pan, cutoff: 14000, dist: d, world: true });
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
  const reach = clampNum(1.15 - dist / HEAR_DEFAULT, 0.22, 1);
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
  if (c) pruneVoices(c.currentTime);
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
    voices: voices.length,
    maxVoices: MAX_VOICES,
    maxActive: maxActiveTotal,
    started: startedTotal,
    stolen: stolenTotal,
    dropped: droppedTotal,
    ambience: ambienceRig !== null,
    played: { ...played },
    last: lastVoice,
    samples: { files: [...SAMPLE_FILES], loaded: sampleDebug.loaded, failed: sampleDebug.failed, layers: sampleDebug.layers },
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
        // The voice pool frees a voice at `dur`; a cue that renders past its own lifetime
        // would be cut off in live play, so the probe requires it to fit.
        ok: finite && rms > 0.0008 && peak <= 1.05 && duration > 0.01 && duration + 0.02 <= (def.dur ?? DEFAULT_DUR),
      });
    } catch {
      results.push({ name, rms: 0, peak: 0, duration: 0, ok: false });
    }
  }
  return results;
}

/**
 * Offline stress render through the real output chain at maximum volume (slider 100, master 0.9):
 * full-auto rifle and SMG, scattergun, marksman, launchers, impacts, casings, snaps, every
 * special, memes, KO pops, emote cues and UI sounds all layered in 2.6 seconds. The result
 * shows what the limiter, master gain and soft clip leave at the destination.
 */
export async function probeMixStress(): Promise<MixStressProbe | null> {
  const g = globalThis as unknown as { OfflineAudioContext?: OfflineCtor; webkitOfflineAudioContext?: OfflineCtor };
  const Offline = g.OfflineAudioContext ?? g.webkitOfflineAudioContext;
  if (!Offline) return null;
  const sr = 44100;
  const seconds = 3.4;
  const offline = new Offline(2, Math.floor(sr * seconds), sr);
  const chain = buildGraph(offline, 0.9);
  const t0 = 0.05;
  let scheduled = 0;
  const play = (name: SfxName, t: number, opts?: SfxOptions): void => {
    const def = SOUND_DEFS[name];
    if (!def) return;
    try {
      def.play(offline, chain.sfxBus, t0 + t, { gain: 1, ...opts });
      scheduled++;
    } catch {
      // ignore
    }
  };
  // Player weapons at their real cadences.
  for (let i = 0; i < 24; i++) play("rifle", i * 0.105);
  for (let i = 0; i < 48; i++) play("filibusterSmg", 0.08 + i * 0.045, { value: 1 + (i % 24) });
  for (let i = 0; i < 4; i++) play("scatter", 0.2 + i * 0.72);
  for (let i = 0; i < 4; i++) play("exitPoll", 0.3 + i * 0.62);
  for (let i = 0; i < 3; i++) play("redTapeFire", 0.4 + i * 0.85);
  play("porkThump", 1.5);
  play("porkWhistle", 1.2);
  play("porkBoom", 2.0);
  // Impacts, casings, snaps, reloads.
  for (let i = 0; i < 34; i++) play(i % 3 === 0 ? "impactWood" : i % 2 ? "casing" : "impactMarble", 0.1 + i * 0.07);
  play("impactMetal", 0.6);
  play("impactWater", 1.1);
  play("impactSand", 1.6);
  play("bulletSnap", 0.5);
  play("bulletSnap", 0.9);
  play("magOut", 0.4);
  play("magIn", 1.3);
  // Specials, memes, KO and emote cues stacked on top.
  play("rallyHorn", 0.1);
  play("specialRally", 0.25);
  play("rallyCheer", 0.5);
  play("specialBanner", 0.8);
  play("specialTrain", 1.0);
  play("specialOrator", 1.3);
  play("micDrop", 0.2);
  play("redactedOn", 0.5);
  play("filibuster", 0.7);
  play("shieldOn", 0.9);
  play("sleepyThrow", 1.1);
  play("sleepyPoof", 1.4);
  play("crowdGasp", 0.6);
  play("knockoutPop", 0.6);
  play("knockoutPop", 1.6);
  play("confettiPop", 0.3);
  play("confettiPop", 0.9);
  play("tauntCheer", 0.4);
  play("tauntDance", 0.7);
  play("feedPop", 0.5);
  play("capture", 1.0);
  play("levelUp", 0.9);
  const buf = await offline.startRendering();
  const channels = Math.min(2, buf.numberOfChannels);
  const data: Float32Array[] = [];
  for (let ch = 0; ch < channels; ch++) data.push(buf.getChannelData(ch));
  let peak = 0;
  let sumSq = 0;
  let clipped = 0;
  let knee = 0;
  for (let i = 0; i < buf.length; i++) {
    for (let ch = 0; ch < channels; ch++) {
      const v = data[ch][i];
      if (!Number.isFinite(v)) continue;
      const a = Math.abs(v);
      if (a > peak) peak = a;
      sumSq += v * v;
      if (a >= 0.999) clipped++;
      if (a >= 0.7) knee++;
    }
  }
  const rms = Math.sqrt(sumSq / (buf.length * channels));
  return {
    seconds,
    voicesScheduled: scheduled,
    peak: Number(peak.toFixed(4)),
    rms: Number(rms.toFixed(4)),
    clipped,
    knee,
  };
}
