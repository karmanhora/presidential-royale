import type { GameSettings, Quality } from "../state/settings";
import {
  publishHud,
  pulseDamage,
  pulseHit,
  resetHits,
  pulseKnockoutPulse,
  snapshotFromSimulation,
  type HitKind,
} from "../state/hudStore";
import {
  applyAudioSettings,
  getAudioDebug,
  playImpact,
  playSfx,
  playSupersonicSnap,
  playWorldSfx,
  probeMixStress,
  probeSounds,
  startAmbience,
  startEmoteMusic,
  stopAmbience,
  stopEmoteMusic,
  updateAmbienceListener,
  type AudioDebug,
} from "./audio/audio";
import { emoteById, emoteBySlot, type EmoteId } from "../data/emotes";
import { bannerFlair } from "../data/shop";
import { getCampaignClass, getPolitician } from "../data/roster";
import { setIntroCast, type IntroCast } from "../state/introCast";
import { preloadCinematicAssets } from "./render/cinematicAssets";
import { levelFromXp } from "../data/economy";
import { equipItem, getLastMatch, getProfile, ownsItem, recordMatch, type MatchSummary } from "../state/profile";
import {
  consumeWheelPickRequest,
  getEmoteWheel,
  resetEmoteWheel,
  setEmoteWheel,
  wheelSlotForVector,
} from "../state/emoteWheel";
import { pushLevelUp } from "../state/levelUp";
import type { GameMap } from "./maps/types";
import { getPickupPool } from "./pickupSpawns";
import type { BannerKind, MemeItemId, TauntId } from "./meme";
import type { BotEquipped, BotMode, BotState, FeedEntry, SimulationInput } from "./types";
import { OPINION, specialForPolitician, type SpecialKind } from "./specials";
import { InputController } from "./input";
import { Renderer, type RenderStats } from "./render/Renderer";
import { operativeLoadLog, type OperativeLoadRecord } from "./render/glbLoader";
import { pickupLoadLog } from "./render/pickupModels";
import type { CharacterDebugStats } from "./render/operative";
import {
  ALLY_BOT_COUNT,
  EMPTY_INPUT,
  FIXED_DT,
  createSimulation,
  currentWeapon,
  debugDamageBot,
  debugDamagePlayer,
  setBaseFov,
  stepSimulation,
} from "./simulation";
import type { PoliticianLoadout, SimulationState } from "./types";
import { FEEL, KNOCKOUT_VOTES, ultimateForKind } from "./feel";
import { clamp } from "./math";
import { cameraClearanceAt } from "./camera";
import type { CtfState, MatchMode, PlayerStats } from "./types";

const HUD_INTERVAL = 1 / 20;

/** QA snapshot of one bot (allied or rival) in the 5v5 squads. */
export interface BotDebugStats {
  id: number;
  team: string;
  slot: number;
  politicianId: string;
  politician: string;
  classId: string;
  weaponId: string;
  equipped: BotEquipped;
  flair: string | null;
  emote: string | null;
  emoteId: string | null;
  emoteTimer: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  mode: BotMode;
  hp: number;
  /** Run 2.8: bot shield pool and its 5 s regeneration timer. */
  shield: number;
  shieldRegenTimer: number;
  /** Capture the Flag role by slot (attack / defend / escort; "skirmish" outside CTF). */
  ctfRole: string;
  active: boolean;
  respawn: number;
  seesPlayer: boolean;
  hasTarget: boolean;
  targetBotId: number;
  targetPlayer: boolean;
  alert: number;
  reaction: number;
  burstLeft: number;
  burstPause: number;
  ammo: number;
  reserve: number;
  reloading: boolean;
  reloadTimer: number;
  grounded: boolean;
  speed: number;
  distance: number;
  patrolIndex: number;
  retreatCooldown: number;
  coverHold: number;
  knock: number;
  stun: number;
  kills: number;
}

/** One profile of a live bot for debug stats. */
function botDebugStats(sim: SimulationState, bot: BotState): BotDebugStats {
  const p = sim.player;
  return {
    id: bot.id,
    team: bot.team,
    slot: bot.slot,
    politicianId: bot.politicianId,
    politician: getPolitician(bot.politicianId).lastName,
    classId: bot.classId,
    weaponId: bot.weaponId,
    equipped: { ...bot.equipped },
    flair: bot.flair,
    emote: bot.emote,
    emoteId: bot.emoteId,
    emoteTimer: Number(bot.emoteTimer.toFixed(2)),
    x: Number(bot.x.toFixed(2)),
    y: Number(bot.y.toFixed(2)),
    z: Number(bot.z.toFixed(2)),
    yaw: Number(bot.yaw.toFixed(3)),
    mode: bot.mode,
    hp: Number(bot.hp.toFixed(1)),
    shield: Number(bot.shield.toFixed(1)),
    shieldRegenTimer: Number(bot.shieldRegenTimer.toFixed(2)),
    ctfRole: bot.ctfRole,
    active: bot.active,
    respawn: Number(bot.respawnTimer.toFixed(2)),
    seesPlayer: bot.seesPlayer,
    hasTarget: bot.hasTarget,
    targetBotId: bot.targetBotId,
    targetPlayer: bot.targetPlayer,
    alert: Number(bot.alertTimer.toFixed(2)),
    reaction: Number(bot.reactionTimer.toFixed(2)),
    burstLeft: bot.burstLeft,
    burstPause: Number(bot.burstPauseTimer.toFixed(2)),
    ammo: bot.ammo,
    reserve: bot.reserve,
    reloading: bot.reloading,
    reloadTimer: Number(bot.reloadTimer.toFixed(2)),
    grounded: bot.grounded,
    speed: Number(bot.speed.toFixed(2)),
    distance: Number(Math.hypot(bot.x - p.x, bot.z - p.z).toFixed(2)),
    patrolIndex: bot.patrolIndex,
    retreatCooldown: Number(bot.retreatCooldown.toFixed(2)),
    coverHold: Number(bot.coverHoldTimer.toFixed(2)),
    knock: Number(Math.hypot(bot.knockVX, bot.knockVZ).toFixed(2)),
    stun: Number(bot.stunTimer.toFixed(2)),
    kills: Math.round(sim.score[bot.team] / KNOCKOUT_VOTES),
  };
}

export interface EngineCallbacks {
  onPauseRequest: () => void;
  onLockChange: (locked: boolean) => void;
  onHit?: (kind: HitKind) => void;
}

export interface EngineDebugStats {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  pixelRatio: number;
  shadows: boolean;
  fog: boolean;
  quality: Quality;
  paused: boolean;
  locked: boolean;
  mapId: string;
  simTime: number;
  steps: number;
  fov: number;
  baseFov: number;
  cameraDist: number;
  position: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  speed: number;
  grounded: boolean;
  crouching: boolean;
  sliding: boolean;
  sprinting: boolean;
  aiming: boolean;
  weaponSlot: number;
  weaponId: string;
  primaryWeapon: string;
  slot1Weapon: string;
  meleeSkin: string;
  meleeTimer: number;
  meleeCooldown: number;
  fireStreak: number;
  hp: number;
  /** Run 2.8: 100 shield over 100 health, secondary weapon, camera clearance, pickups and CTF. */
  shield: number;
  shieldRegenTimer: number;
  shieldCrackTimer: number;
  crackSerial: number;
  heartbeatTimer: number;
  secondaryWeapon: string;
  mode: MatchMode;
  cameraClearance: number;
  pickups: Array<{ id: number; kind: string; x: number; y: number; z: number; active: boolean; respawn: number }>;
  ctf: CtfState | null;
  stats: PlayerStats;
  opinion: number;
  specialTimer: number;
  specialKind: string;
  specialSerial: number;
  specialX: number;
  specialZ: number;
  powerPad: { x: number; z: number; active: boolean; respawn: number };
  projectiles: Array<{ id: number; kind: string; x: number; y: number; z: number; fuse: number }>;
  tapeZones: Array<{ id: number; x: number; y: number; z: number; timer: number; dummyId: number }>;
  ammo: number;
  reserve: number;
  reloading: boolean;
  reloadTimer: number;
  abilityTimer: number;
  hitmarkers: number;
  camera: { x: number; y: number; z: number };
  character: CharacterDebugStats;
  dummies: Array<{
    id: number;
    hp: number;
    active: boolean;
    respawn: number;
    recoil: number;
    flash: number;
    sleep: number;
    slow: number;
    mark: number;
  }>;
  /** Meme layer and audio diagnostics. */
  heldItem: MemeItemId | null;
  taunt: TauntId;
  tauntTimer: number;
  redactedTimer: number;
  shieldTimer: number;
  shieldFlash: number;
  laserTimer: number;
  filibusterTimer: number;
  micFlash: number;
  bannerKind: BannerKind | null;
  bannerTimer: number;
  feed: FeedEntry[];
  knockoutCount: number;
  /** Emote wheel, district captures and match payout diagnostics. */
  emote: { id: EmoteId | null; timer: number; cooldown: number; serial: number; clip: string };
  captures: number;
  memeKos: number;
  captureFlash: { district: string; timer: number; serial: number } | null;
  botReact: { text: string; timer: number; botId: number } | null;
  wheel: { open: boolean; highlight: number };
  lastMatch: MatchSummary | null;
  /** Run 2.4 5v5 match state: electoral vote scores, winner and the player's knockout / respawn state. */
  match: {
    redScore: number;
    blueScore: number;
    targetScore: number;
    winner: string | null;
    matchOver: boolean;
    suddenDeath: boolean;
    botTeam: string;
    botPoliticianId: string;
    playerKos: number;
    playerFlair: string | null;
    botEmoteCooldown: number;
  };
  dead: boolean;
  respawnTimer: number;
  spawnProtect: number;
  hurtTimer: number;
  /** First rival bot (kept for older probes). */
  bot: BotDebugStats;
  /** All nine bots: 4 allies (ids 0-3) then 5 rivals (ids 4-8). */
  bots: BotDebugStats[];
  /** Per-bot rig readiness and nameplate banner state. */
  squad: Array<{ id: number; loaded: boolean; banner: boolean }>;
  pads: Array<{ id: string; item: string | null; respawn: number }>;
  grenade: { active: boolean; flying: boolean; x: number; y: number; z: number; cloud: number };
  audio: AudioDebug;
  /** GLB fetches this session (key, duration, bytes, ok). */
  glbLoads: OperativeLoadRecord[];
  /** Run 2.9 pickup / power-up GLB fetches (name, ok, duration). */
  pickupModels: Array<{ name: string; ok: boolean; ms: number }>;
  /** Run 2.14 match intro clock and phase ("suite" | "jump" | "skyfall" | "parachute" | "land"). */
  intro: { active: boolean; seconds: number; total: number; phase: string; assetsReady: boolean };
  /** Run 2.14 ultimate cinematic clock and president kind. */
  cinematic: { active: boolean; seconds: number; total: number; kind: SpecialKind | null };
  /** Camera mode state (presentation only): B toggles it. */
  view: {
    mode: "first" | "third";
    blend: number;
    scoped: boolean;
    viewmodelVisible: boolean;
    screenBounds: { left: number; right: number; top: number; bottom: number; width: number; height: number } | null;
  };
}

export class GameEngine {
  readonly canvas: HTMLCanvasElement;
  /** Live simulation. Replaced by restartMatch() (Play Again). */
  sim: SimulationState;
  private readonly loadout: PoliticianLoadout;
  private readonly map: GameMap;
  private readonly input: InputController;
  private readonly renderer: Renderer;
  private readonly callbacks: EngineCallbacks;
  private wasMatchOver = false;
  /** Emote picked on the wheel; handed to the next fixed simulation step. */
  private queuedEmote: EmoteId | null = null;
  /** Serial of the emote whose beat is playing through the emote music channel (-1 = silent). */
  private emoteMusicSerial = -1;

  private paused = false;
  private raf = 0;
  private lastTime = 0;
  private accumulator = 0;
  private hudAccumulator = HUD_INTERVAL;
  private destroying = false;
  private hadLock = false;
  /** True while the engine itself releases the pointer lock for a skippable overlay. */
  private overlayUnlock = false;
  private needsRender = true;
  private ambienceAccum = 0;

  private fpsFrames = 0;
  private fpsElapsed = 0;
  private fps = 0;
  private frameMs = 0;
  private hitCount = 0;
  /** Run 2.13: rotates the comic words so one knockout never repeats the last one. */
  private koWordIndex = 0;
  /** Run 2.14 match intro: seconds left on the Presidential Suite intro (0 = match is live). */
  private introRemaining: number = FEEL.intro.seconds;
  /** Run 2.14 ultimate cinematic: seconds left on the widescreen shot (0 = not playing). */
  private cinematicRemaining: number = 0;
  /** Which president's ultimate shot is playing (null = none). */
  private cinematicKind: SpecialKind | null = null;
  /** The special press is held back until the cinematic ends or is skipped. */
  private pendingSpecial = false;
  /** Intro holds its clock until the cinematic GLBs are ready (or the short fallback timeout). */
  private introAssetsReady = false;
  private introWarmDone = false;
  private introHoldTimer = 0;
  private introLinePlayed: boolean[] = [];
  private introCues = { jump: false, chute: false, land: false };
  private renderStats: RenderStats;

  constructor(
    canvas: HTMLCanvasElement,
    loadout: PoliticianLoadout,
    settings: GameSettings,
    callbacks: EngineCallbacks,
    map: GameMap,
  ) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.loadout = loadout;
    this.map = map;
    this.sim = createSimulation(loadout, settings.fov, map);
    // Run 2.4: the player's banner flair rides on KO feed lines the player scores.
    const profileNow = getProfile();
    this.sim.playerFlair = bannerFlair(profileNow.equipped.banner);
    this.input = new InputController(canvas);
    // The arena starts unpaused, so input must start enabled before the first setPaused() call.
    this.input.setEnabled(true);
    // Equipped cosmetics ride into the arena: suit, tie, hat, back bling, weapon skin, banner, level title.
    this.renderer = new Renderer(canvas, loadout.politician, settings.quality, map, {
      equipped: profileNow.equipped,
      title: levelFromXp(profileNow.xp).title,
    }, this.sim);
    this.renderStats = this.renderer.getStats();
    // Run 2.14: publish the intro cast (player + bots with their real cosmetics) and warm the
    // cinematic GLBs so the suite opens with every operative already dressed.
    this.publishIntroCast();
    this.armIntroAssets();

    this.applySettings(settings);
    startAmbience();
    publishHud(snapshotFromSimulation(this.sim, this.viewSnapshot()));

    document.addEventListener("pointerlockchange", this.onPointerLockChange);
    document.addEventListener("pointerlockerror", this.onPointerLockError);
    window.addEventListener("blur", this.onWindowBlur);
  }

  start(): void {
    if (this.raf) return;
    this.lastTime = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  applySettings(settings: GameSettings): void {
    this.input.setSensitivity(settings.sensitivity);
    setBaseFov(this.sim, settings.fov);
    this.renderer.setQuality(settings.quality);
    applyAudioSettings(settings.volume, settings.muted);
    this.needsRender = true;
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    // Pausing (Esc while the wheel is open, window blur) must also shut the emote wheel.
    if (paused) this.closeEmoteWheel();
    this.input.setEnabled(!paused);
    this.accumulator = 0;
    this.hudAccumulator = HUD_INTERVAL;
    this.lastTime = performance.now();
    this.needsRender = true;
    if (!paused) {
      publishHud(snapshotFromSimulation(this.sim, this.viewSnapshot()));
    }
  }

  /** View state for the HUD (scope overlay, first-person overlays, crosshair gap, intro and cinematic clocks). */
  private viewSnapshot(): {
    firstPerson: boolean;
    scoped: boolean;
    introActive: boolean;
    introSeconds: number;
    introTotal: number;
    cinematicActive: boolean;
    cinematicSeconds: number;
    cinematicTotal: number;
    cinematicKind: SpecialKind | null;
  } {
    return {
      firstPerson: this.renderer.isFirstPerson(),
      scoped: this.renderer.isScoped(),
      introActive: this.introRemaining > 0,
      introSeconds: this.introRemaining,
      introTotal: FEEL.intro.seconds,
      cinematicActive: this.cinematicRemaining > 0,
      cinematicSeconds: this.cinematicRemaining,
      cinematicTotal: FEEL.ultimate.seconds,
      cinematicKind: this.cinematicKind,
    };
  }

  /** Run 2.14: publish the match roster (player + nine bots) with its real equipped cosmetics. */
  private publishIntroCast(): void {
    const profileNow = getProfile();
    const title = levelFromXp(profileNow.xp).title;
    const sim = this.sim;
    const cast: IntroCast = {
      mode: sim.mode,
      mapId: sim.map.id,
      playerTeam: sim.team,
      playerId: "player",
      primaryWeapon: this.loadout.primary,
      melee: this.loadout.melee,
      playerTitle: title,
      members: [
        {
          id: "player",
          politicianId: sim.politicianId,
          team: sim.team,
          isPlayer: true,
          equipped: { ...profileNow.equipped },
          bannerTitle: title,
          className: getCampaignClass(sim.classId).name,
        },
        ...sim.bots.map((bot) => ({
          id: `bot-${bot.id}`,
          politicianId: bot.politicianId,
          team: bot.team as IntroCast["playerTeam"],
          isPlayer: false,
          equipped: { ...bot.equipped },
          bannerTitle: getCampaignClass(bot.classId).name.toUpperCase(),
          className: getCampaignClass(bot.classId).name,
        })),
      ],
    };
    setIntroCast(cast);
  }

  /** Hold the intro clock until the intro GLBs are ready (max 1.4 s), then release it. */
  private armIntroAssets(): void {
    this.introAssetsReady = false;
    this.introWarmDone = false;
    this.introLinePlayed = FEEL.intro.order.map(() => false);
    this.introCues = { jump: false, chute: false, land: false };
    if (this.introHoldTimer) window.clearTimeout(this.introHoldTimer);
    this.introHoldTimer = window.setTimeout(() => {
      this.introHoldTimer = 0;
      this.introAssetsReady = true;
    }, 1400);
    void preloadCinematicAssets().then(() => {
      if (this.introHoldTimer) {
        window.clearTimeout(this.introHoldTimer);
        this.introHoldTimer = 0;
      }
      this.introAssetsReady = true;
    });
  }

  /** Suite voice blips and phase sound cues fire once as the intro clock crosses them. */
  private triggerIntroAudio(elapsed: number): void {
    FEEL.intro.order.forEach((id, index) => {
      if (this.introLinePlayed[index]) return;
      const start = FEEL.intro.lineStart + index * FEEL.intro.lineSeconds;
      if (elapsed >= start) {
        this.introLinePlayed[index] = true;
        const cue = FEEL.intro.voiceSfx[id];
        if (cue) playSfx(cue);
      }
    });
    if (!this.introCues.jump && elapsed >= FEEL.intro.jumpStart) {
      this.introCues.jump = true;
      playSfx("introJump");
    }
    if (!this.introCues.chute && elapsed >= FEEL.intro.parachuteStart) {
      this.introCues.chute = true;
      playSfx("introChute");
    }
    if (!this.introCues.land && elapsed >= FEEL.intro.landStart) {
      this.introCues.land = true;
      playSfx("introLand");
    }
  }

  private introPhaseAt(elapsed: number): string {
    if (elapsed < FEEL.intro.jumpStart) return "suite";
    if (elapsed < FEEL.intro.skyfallStart) return "jump";
    if (elapsed < FEEL.intro.parachuteStart) return "skyfall";
    if (elapsed < FEEL.intro.landStart) return "parachute";
    return "land";
  }

  /** Run 2.14: true while an ultimate cinematic freezes the match. */
  isCinematicActive(): boolean {
    return this.cinematicRemaining > 0;
  }

  /**
   * Cancel rule: Space / Enter / Esc / Skip ends the ult shot early. The shot is presentation
   * only, so the meter stays full and the special fires on the next simulation step.
   */
  skipCinematic(): void {
    if (this.cinematicRemaining <= 0) return;
    this.cinematicRemaining = 0;
    this.finishCinematic();
  }

  /**
   * Ultimate trigger rule: X only opens the cinematic at a full Public Opinion meter, while
   * alive, outside an active special and with the match still live. The live rig must also
   * carry the president's ult clip (it always does after the intro preload; if a GLB ever
   * fails, X simply fires the special without the shot). Bots never trigger the player shot.
   */
  private canStartUltCinematic(): boolean {
    const p = this.sim.player;
    return (
      p.opinion >= OPINION.max &&
      p.specialTimer <= 0 &&
      !p.dead &&
      !this.sim.matchOver &&
      this.renderer.canPlayUltCinematic()
    );
  }

  private startCinematic(): void {
    const kind = specialForPolitician(this.sim.politicianId).kind;
    const cfg = ultimateForKind(kind);
    this.cinematicRemaining = FEEL.ultimate.seconds;
    this.cinematicKind = kind;
    this.pendingSpecial = false;
    // The simulation is frozen for the shot, so drop crouch, slide, emote and aim posture here:
    // the ult clip and the punch-in framing assume the standing pose. A held crouch key
    // crouches again on the first live step after the cinematic.
    const p = this.sim.player;
    p.crouching = false;
    p.crouchBlend = 0;
    p.sliding = false;
    p.slideTimer = 0;
    p.slideSpeed = 0;
    p.sprinting = false;
    p.aiming = false;
    p.emote = null;
    p.emoteTimer = 0;
    p.speed = 0;
    p.vx = 0;
    p.vz = 0;
    this.renderer.setCinematic(kind);
    playSfx(cfg.sting);
    // Free the cursor for the shot so the Skip button is clickable with a mouse.
    if (document.pointerLockElement === this.canvas) {
      this.overlayUnlock = true;
      document.exitPointerLock();
    }
    this.accumulator = 0;
    this.hudAccumulator = HUD_INTERVAL;
    this.needsRender = true;
    publishHud(snapshotFromSimulation(this.sim, this.viewSnapshot()));
  }

  private finishCinematic(): void {
    const p = this.sim.player;
    this.cinematicRemaining = 0;
    this.cinematicKind = null;
    this.renderer.setCinematic(null);
    // Every president's shot queues the held special press: normal end and early cancel both
    // fire the special at once (the meter was never spent).
    this.pendingSpecial = p.opinion >= OPINION.max && p.specialTimer <= 0 && !p.dead && !this.sim.matchOver;
    // Hand the mouse back to the arena for mouselook (no-op when paused or at match end).
    if (!this.paused && !this.sim.matchOver) this.requestPointerLock();
    this.accumulator = 0;
    this.hudAccumulator = HUD_INTERVAL;
    this.needsRender = true;
    publishHud(snapshotFromSimulation(this.sim, this.viewSnapshot()));
  }

  /** Run 2.14 match intro: true while the intro overlay freezes the simulation. */
  isIntroActive(): boolean {
    return this.introRemaining > 0;
  }

  /** Run 2.14: end the intro early (Skip button, Space, Enter, Esc or pointer-lock loss). */
  skipIntro(): void {
    if (this.introRemaining <= 0) return;
    this.introRemaining = 0;
    this.finishIntro();
  }

  private finishIntro(): void {
    // Any remaining intro cue is skipped with the intro.
    this.introLinePlayed = FEEL.intro.order.map(() => true);
    this.introCues = { jump: true, chute: true, land: true };
    // The intro leaves the cursor free (Skip button). Lock the mouse for live play now.
    if (!this.paused && !this.sim.matchOver) this.requestPointerLock();
    this.accumulator = 0;
    this.hudAccumulator = HUD_INTERVAL;
    this.needsRender = true;
    publishHud(snapshotFromSimulation(this.sim, this.viewSnapshot()));
  }

  isPaused(): boolean {
    return this.paused;
  }

  requestPointerLock(): void {
    if (document.pointerLockElement === this.canvas) return;
    // Run 2.14: the intro and the ultimate shot keep the cursor free so their Skip buttons work
    // with a real mouse click. The lock is requested again as soon as the overlay closes.
    if (this.introRemaining > 0 || this.cinematicRemaining > 0 || this.sim.matchOver || this.paused) return;
    try {
      const result = this.canvas.requestPointerLock() as unknown;
      if (result && typeof (result as Promise<void>).catch === "function") {
        (result as Promise<void>).catch(() => {
          if (!this.destroying) this.callbacks.onLockChange(false);
        });
      }
    } catch {
      this.callbacks.onLockChange(false);
    }
  }

  private onPointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.canvas;
    this.input.onPointerLockChange(locked);
    // Losing the pointer lock (Esc, tab switch, match end) closes the emote wheel with it.
    if (!locked) this.closeEmoteWheel();
    if (locked) {
      this.overlayUnlock = false;
      this.hadLock = true;
      this.callbacks.onLockChange(true);
      return;
    }
    // Run 2.0: losing the lock at match end is expected (the win/lose screen needs the cursor).
    // Run 2.14: the engine itself releases the lock when the ultimate shot opens (so the Skip
    // button is clickable). That release is not a user cancel. Any other loss of the lock during
    // a shot still cancels it instead of opening the pause card; cancel fires the special.
    if (this.overlayUnlock) {
      this.overlayUnlock = false;
      this.hadLock = false;
      this.callbacks.onLockChange(false);
      return;
    }
    const hadLock = this.hadLock;
    this.hadLock = false;
    if (this.introRemaining > 0) {
      this.skipIntro();
      this.callbacks.onLockChange(false);
      return;
    }
    if (this.cinematicRemaining > 0) {
      this.skipCinematic();
      this.callbacks.onLockChange(false);
      return;
    }
    const shouldPause = hadLock && !this.paused && !this.destroying && !this.sim.matchOver;
    this.callbacks.onLockChange(false);
    if (shouldPause) this.callbacks.onPauseRequest();
  };

  private onPointerLockError = (): void => {
    if (!this.destroying) this.callbacks.onLockChange(false);
  };

  private onWindowBlur = (): void => {
    // A blur on the Victory/Defeat card must not open the pause card over it.
    if (!this.paused && !this.destroying && !this.sim.matchOver) this.callbacks.onPauseRequest();
  };

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const delta = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const realDt = clamp(Number.isFinite(delta) ? delta : 0, 0, 0.1);

    if (this.paused) {
      if (this.needsRender) {
        this.needsRender = false;
        this.renderer.render(this.sim, 0, 1 / 60);
        this.renderStats = this.renderer.getStats();
      }
      return;
    }

    // Rolling FPS over half-second windows.
    this.fpsFrames++;
    this.fpsElapsed += realDt;
    this.frameMs = realDt * 1000;
    if (this.fpsElapsed >= 0.5) {
      this.fps = this.fpsFrames / this.fpsElapsed;
      this.fpsFrames = 0;
      this.fpsElapsed = 0;
    }

    // Run 2.14 match intro: freeze the match while the Presidential Suite cinematics play. The
    // intro overlay owns its own full-screen WebGL canvas; the arena is rendered once here to
    // warm its shaders/GLB rigs, then left alone until the match starts. The clock is held
    // until the cinematic GLBs are ready, and pauses with the engine.
    if (this.introRemaining > 0) {
      if (!this.introWarmDone) {
        this.introWarmDone = true;
        this.renderer.render(this.sim, 0, 1 / 60);
        this.renderStats = this.renderer.getStats();
      }
      if (this.introAssetsReady) this.introRemaining = Math.max(0, this.introRemaining - realDt);
      this.triggerIntroAudio(FEEL.intro.seconds - this.introRemaining);
      if (this.introRemaining > 0) {
        this.hudAccumulator += realDt;
        if (this.hudAccumulator >= HUD_INTERVAL) {
          this.hudAccumulator %= HUD_INTERVAL;
          publishHud(snapshotFromSimulation(this.sim, this.viewSnapshot()));
        }
        return;
      }
      this.finishIntro();
      this.accumulator = 0;
      this.lastTime = now;
    }

    // Run 2.14 ultimate cinematic: freeze the match and render the widescreen shot.
    if (this.cinematicRemaining > 0) {
      this.cinematicRemaining = Math.max(0, this.cinematicRemaining - realDt);
      if (this.cinematicRemaining > 0) {
        this.renderer.render(this.sim, 0, realDt);
        this.renderStats = this.renderer.getStats();
        this.hudAccumulator += realDt;
        if (this.hudAccumulator >= HUD_INTERVAL) {
          this.hudAccumulator %= HUD_INTERVAL;
          publishHud(snapshotFromSimulation(this.sim, this.viewSnapshot()));
        }
        return;
      }
      this.finishCinematic();
    }

    // First-person view: the simulation keeps the same movement, hitboxes, damage and spread,
    // and only starts hitscan rays at the operative's eye (see SimulationState.aimFromEye).
    this.sim.aimFromEye = this.renderer.isFirstPerson();

    // Emote wheel: T toggles it, number keys or a click pick a wedge, movement closes it.
    this.handleEmoteWheel();

    this.accumulator += realDt;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < 5) {
      const stepInput = this.input.buildStepInput();
      if (this.queuedEmote !== null) {
        stepInput.emotePressed = this.queuedEmote;
        this.queuedEmote = null;
      }
      // Run 2.13: the held special press from a finished cinematic fires on this step. It must
      // go straight to the simulation: do not open the cinematic a second time for it.
      let heldFromCinematic = false;
      if (this.pendingSpecial) {
        stepInput.specialPressed = true;
        this.pendingSpecial = false;
        heldFromCinematic = true;
      }
      // Run 2.14: every president's full-meter special opens with a skippable ult cinematic.
      if (stepInput.specialPressed && !heldFromCinematic && this.canStartUltCinematic()) {
        stepInput.specialPressed = false;
        this.startCinematic();
        this.accumulator = 0;
        break;
      }
      stepSimulation(this.sim, stepInput, FIXED_DT);
      for (const event of this.sim.events) {
        if (event.type === "knockoutFx") {
          // Run 2.13: world flash + extra confetti for every knockout; screen flash, comic word
          // and camera shake only when the player scored it.
          this.renderer.onSimEvent(event);
          if (event.byPlayer) {
            const words = FEEL.knockout.comic.words;
            const word = words[this.koWordIndex % words.length];
            this.koWordIndex += 1;
            pulseKnockoutPulse(word, FEEL.knockout.comic.seconds);
            this.renderer.addCameraShake();
          }
        } else if (event.type === "hitmarker") {
          this.hitCount++;
          pulseHit(event.kind, event.headshot === true);
          // Run 2.12: crisp body tick, higher headshot tick, distinct knockout confirm.
          if (event.kind === "knockout") playSfx("hitKill", { gain: FEEL.effects.hitGain.knockout });
          else if (event.headshot) playSfx("hitHeadshot", { gain: FEEL.effects.hitGain.headshot });
          else playSfx("hitTick", { gain: FEEL.effects.hitGain.body });
          this.callbacks.onHit?.(event.kind);
        } else if (event.type === "damage") {
          // Run 2.8 damage feedback: split shield / health floating numbers (the vignette and
          // directional arc read the HUD snapshot's hurtTimer and hurtAngle).
          pulseDamage({ shield: event.shield, health: event.health, headshot: event.headshot, fatal: event.fatal });
          this.renderer.onSimEvent(event);
        } else if (event.type === "emote") {
          // Paired beat for the player's own clips only; bot celebrations play the emote callout, no music.
          const def = emoteById(event.id);
          if (def && !event.bot) {
            const pl = this.sim.player;
            startEmoteMusic(def.bpm, def.groove, def.duration, event.x, event.z, pl.x, pl.z);
            this.emoteMusicSerial = pl.emoteSerial;
            if (def.rarity === "legendary") playSfx("uiLegendary");
          }
          this.renderer.onSimEvent(event);
        } else if (event.type === "sfx") {
          // World cues fade with distance from the player and pan by direction; player cues stay centred.
          if (event.x !== undefined && event.z !== undefined) {
            const pl = this.sim.player;
            playWorldSfx(event.name, event.x, event.z, pl.x, pl.z, { value: event.value }, pl.yaw);
          } else {
            playSfx(event.name, { value: event.value });
          }
        } else if (event.type === "tracer") {
          // Ballistic layer (Run 2.7): a world hit plays the impact for the struck surface; a bot
          // round that passes the player's head plays the supersonic snap.
          const pl = this.sim.player;
          if (event.hit === "world") {
            const surface = this.sim.map.impactSurfaceAt
              ? this.sim.map.impactSurfaceAt(event.toX, event.toY, event.toZ)
              : "marble";
            playImpact(surface, event.toX, event.toY, event.toZ, pl.x, pl.y, pl.z, pl.yaw);
          }
          if (event.bot && !pl.dead) {
            playSupersonicSnap(
              event.fromX,
              event.fromY,
              event.fromZ,
              event.toX,
              event.toY,
              event.toZ,
              pl.x,
              pl.y,
              pl.z,
              pl.yaw,
            );
          }
          this.renderer.onSimEvent(event);
        } else {
          this.renderer.onSimEvent(event);
        }
      }
      this.accumulator -= FIXED_DT;
      steps++;
    }
    if (steps === 5 && this.accumulator >= FIXED_DT) {
      this.accumulator = 0;
    }

    // The emote beat stops the moment the emote ends, is cancelled, or the round is over.
    if (this.emoteMusicSerial !== -1) {
      const pl = this.sim.player;
      if (pl.emote === null || pl.dead || this.sim.matchOver) {
        stopEmoteMusic();
        this.emoteMusicSerial = -1;
      }
    }

    // B toggles first-person / third-person. Presentation only: the simulation never sees it.
    if (this.input.consumeViewToggle()) {
      this.renderer.toggleView();
      this.sim.aimFromEye = this.renderer.isFirstPerson();
      publishHud(snapshotFromSimulation(this.sim, this.viewSnapshot()));
      this.needsRender = true;
    }

    // Run 2.0: when the match ends, pay out Campaign Cash + XP + pass progress and release the
    // mouse once so the win/lose screen is clickable.
    if (this.sim.matchOver && !this.wasMatchOver) {
      this.wasMatchOver = true;
      this.settleMatch();
      this.closeEmoteWheel();
      if (this.emoteMusicSerial !== -1) {
        stopEmoteMusic();
        this.emoteMusicSerial = -1;
      }
      if (document.pointerLockElement === this.canvas) {
        try {
          document.exitPointerLock();
        } catch {
          // The browser may have already released the lock.
        }
      }
    }

    const alpha = clamp(this.accumulator / FIXED_DT, 0, 1);
    this.renderer.render(this.sim, alpha, realDt);
    this.renderStats = this.renderer.getStats();

    this.hudAccumulator += realDt;
    if (this.hudAccumulator >= HUD_INTERVAL) {
      this.hudAccumulator %= HUD_INTERVAL;
      publishHud(snapshotFromSimulation(this.sim, this.viewSnapshot()));
    }

    // The crowd bed follows the player near Town Hall without per-frame audio calls.
    this.ambienceAccum += realDt;
    if (this.ambienceAccum >= 0.25) {
      this.ambienceAccum = 0;
      updateAmbienceListener(this.sim.player.x, this.sim.player.z);
    }
  };

  /** Close the emote wheel in both owners (input and the HUD store) and drop any pending pick. */
  private closeEmoteWheel(): void {
    if (this.input.isWheelOpen()) this.input.setWheelOpen(false);
    resetEmoteWheel();
  }

  /**
   * Emote wheel (T). The wheel state lives in the emoteWheel store so the HUD can draw it every
   * frame; picks are owned emotes only (locked wedges buzz), then queued for the next sim step.
   */
  private handleEmoteWheel(): void {
    const input = this.input;
    if (input.consumeWheelToggle()) {
      const wantOpen = !input.isWheelOpen();
      if (wantOpen && (this.sim.matchOver || this.sim.player.dead)) {
        this.closeEmoteWheel();
      } else {
        input.setWheelOpen(wantOpen);
        if (wantOpen) {
          const equipped = getProfile().equipped.emote;
          let highlight = 2;
          for (let slot = 1; slot <= 8; slot++) {
            if (emoteBySlot(slot)?.id === equipped) {
              highlight = slot;
              break;
            }
          }
          setEmoteWheel({ open: true, highlight });
          playSfx("emotePop");
        } else {
          resetEmoteWheel();
        }
      }
    }
    if (!input.isWheelOpen()) {
      // Drop stale picks/closes while the wheel is shut (including DOM wedge clicks).
      input.consumeWheelPick();
      input.consumeWheelMotion();
      consumeWheelPickRequest();
      return;
    }
    const motion = input.consumeWheelMotion();
    if (motion.dx !== 0 || motion.dy !== 0) {
      const slot = wheelSlotForVector(motion.dx, motion.dy);
      if (slot !== null && slot !== getEmoteWheel().highlight) {
        setEmoteWheel({ highlight: slot });
        playSfx("uiHover");
      }
    }
    const pick = input.consumeWheelPick();
    const requested = consumeWheelPickRequest();
    const pickedSlot = pick.slot ?? requested;
    if (pickedSlot !== null || pick.click) {
      const slot = pickedSlot ?? getEmoteWheel().highlight;
      const def = emoteBySlot(slot);
      this.closeEmoteWheel();
      if (def) {
        if (ownsItem(getProfile(), def.id)) {
          this.queuedEmote = def.id;
          // Picking a wedge also equips it, so the next T press starts from that wedge.
          if (getProfile().equipped.emote !== def.id) equipItem(def.id);
        } else {
          playSfx("uiDeny");
        }
      }
    } else if (pick.close) {
      this.closeEmoteWheel();
    }
  }

  /** One payout per finished match: Campaign Cash, XP, level-ups and Campaign Trail Pass tiers. */
  private settleMatch(): void {
    const me = this.sim.team;
    const summary = recordMatch({
      won: this.sim.winner === me,
      // Payout counts the knockouts the player scored themselves (score is electoral votes now).
      kos: this.sim.playerKos,
      memeKos: this.sim.memeKos,
      captures: this.sim.captures,
      cashDrops: this.sim.stats.cashPickups,
      dailyFirst: true,
    });
    if (summary.levelAfter > summary.levelBefore) {
      pushLevelUp(summary.levelAfter, summary.titleAfter, summary.titleUnlocked);
      playSfx("levelUp");
      // The payout raised the level title: re-render the live nameplate banner and republish
      // the intro cast so the results ticket and the next intro card show the new title.
      this.renderer.refreshPlayerBanner();
      this.publishIntroCast();
    }
  }

  /** Run 2.0 Play Again: a fresh simulation (0-0, full timers, both back at HQ) and a re-lock. */
  restartMatch(): void {
    this.queuedEmote = null;
    if (this.emoteMusicSerial !== -1) {
      stopEmoteMusic();
      this.emoteMusicSerial = -1;
    }
    this.closeEmoteWheel();
    // Play Again keeps the same map and mode (Skirmish or Capture the Flag).
    const keepMode: PoliticianLoadout = { ...this.loadout, mode: this.sim.mode };
    this.sim = createSimulation(keepMode, this.sim.baseFov, this.map);
    this.sim.playerFlair = bannerFlair(getProfile().equipped.banner);
    this.sim.aimFromEye = this.renderer.isFirstPerson();
    this.renderer.syncBots(this.sim);
    // Run 2.10: the new match has fresh random pickup kinds and spots, so rebuild their visuals.
    this.renderer.syncPickups(this.sim);
    this.wasMatchOver = false;
    this.accumulator = 0;
    this.hudAccumulator = HUD_INTERVAL;
    this.lastTime = performance.now();
    this.hitCount = 0;
    this.koWordIndex = 0;
    // Run 2.14: cancel any running cinematic and replay the match intro for the new roster
    // (Play Again rolls fresh bots, so the intro cast and its cosmetics are rebuilt too).
    this.cinematicRemaining = 0;
    this.cinematicKind = null;
    this.pendingSpecial = false;
    this.renderer.setCinematic(null);
    this.introRemaining = FEEL.intro.seconds;
    this.publishIntroCast();
    // The payout may have raised the level title: refresh the live nameplate banner so it
    // matches the new IntroCast (intro card, ultimate strip and results ticket).
    this.renderer.refreshPlayerBanner();
    this.armIntroAssets();
    resetHits();
    publishHud(snapshotFromSimulation(this.sim, this.viewSnapshot()));
    this.needsRender = true;
    this.requestPointerLock();
  }

  getDebugStats(): EngineDebugStats {
    const p = this.sim.player;
    const cam = this.sim.camera;
    const bots = this.sim.bots;
    const bot = bots[ALLY_BOT_COUNT];
    return {
      fps: Number(this.fps.toFixed(1)),
      frameMs: Number(this.frameMs.toFixed(2)),
      drawCalls: this.renderStats.calls,
      triangles: this.renderStats.triangles,
      pixelRatio: this.renderStats.pixelRatio,
      shadows: this.renderStats.shadows,
      fog: this.renderStats.fog,
      quality: this.renderStats.quality,
      paused: this.paused,
      locked: this.input.isLocked(),
      mapId: this.sim.map.id,
      simTime: Number(this.sim.time.toFixed(3)),
      steps: this.sim.steps,
      fov: Number(cam.fov.toFixed(2)),
      baseFov: this.sim.baseFov,
      cameraDist: Number(p.cameraDist.toFixed(2)),
      position: { x: Number(p.x.toFixed(2)), y: Number(p.y.toFixed(2)), z: Number(p.z.toFixed(2)) },
      yaw: Number(p.yaw.toFixed(3)),
      pitch: Number(p.pitch.toFixed(3)),
      speed: Number(p.speed.toFixed(2)),
      grounded: p.grounded,
      crouching: p.crouching,
      sliding: p.sliding,
      sprinting: p.sprinting,
      aiming: p.aiming,
      weaponSlot: p.weaponSlot,
      weaponId: currentWeapon(this.sim).id,
      primaryWeapon: p.primaryWeapon,
      slot1Weapon: p.slot1Weapon,
      meleeSkin: p.meleeSkin,
      meleeTimer: Number(p.meleeTimer.toFixed(2)),
      meleeCooldown: Number(p.meleeCooldown.toFixed(2)),
      fireStreak: p.fireStreak,
      hp: Number(p.hp.toFixed(1)),
      shield: Number(p.shield.toFixed(1)),
      shieldRegenTimer: Number(p.shieldRegenTimer.toFixed(2)),
      shieldCrackTimer: Number(p.shieldCrackTimer.toFixed(2)),
      crackSerial: p.crackSerial,
      heartbeatTimer: Number(p.heartbeatTimer.toFixed(2)),
      secondaryWeapon: p.secondaryWeapon,
      mode: this.sim.mode,
      cameraClearance: Number(cameraClearanceAt(this.map, cam.x, cam.y, cam.z).toFixed(2)),
      pickups: this.sim.pickups.map((pk) => ({
        id: pk.id,
        kind: pk.kind,
        x: pk.x,
        y: pk.y,
        z: pk.z,
        active: pk.active,
        respawn: Number(pk.respawnTimer.toFixed(1)),
      })),
      ctf: this.sim.ctf
        ? {
            ...this.sim.ctf,
            flags: {
              red: { ...this.sim.ctf.flags.red },
              blue: { ...this.sim.ctf.flags.blue },
            },
            home: { red: { ...this.sim.ctf.home.red }, blue: { ...this.sim.ctf.home.blue } },
          }
        : null,
      stats: { ...this.sim.stats },
      opinion: Number(p.opinion.toFixed(1)),
      specialTimer: Number(p.specialTimer.toFixed(2)),
      specialKind: specialForPolitician(this.sim.politicianId).kind,
      specialSerial: this.sim.specialSerial,
      specialX: Number(this.sim.specialX.toFixed(2)),
      specialZ: Number(this.sim.specialZ.toFixed(2)),
      powerPad: {
        x: this.sim.powerPad.x,
        z: this.sim.powerPad.z,
        active: this.sim.powerPad.active,
        respawn: Number(this.sim.powerPad.respawnTimer.toFixed(1)),
      },
      projectiles: this.sim.projectiles.map((pr) => ({
        id: pr.id,
        kind: pr.kind,
        x: Number(pr.x.toFixed(2)),
        y: Number(pr.y.toFixed(2)),
        z: Number(pr.z.toFixed(2)),
        fuse: Number(pr.fuse.toFixed(2)),
      })),
      tapeZones: this.sim.tapeZones.map((tz) => ({
        id: tz.id,
        x: Number(tz.x.toFixed(2)),
        y: Number(tz.y.toFixed(2)),
        z: Number(tz.z.toFixed(2)),
        timer: Number(tz.timer.toFixed(2)),
        dummyId: tz.dummyId,
      })),
      ammo: p.ammo[p.weaponSlot],
      reserve: p.reserve[p.weaponSlot],
      reloading: p.reloading,
      reloadTimer: Number(p.reloadTimer.toFixed(2)),
      abilityTimer: Number(p.abilityTimer.toFixed(2)),
      hitmarkers: this.hitCount,
      camera: { x: Number(cam.x.toFixed(2)), y: Number(cam.y.toFixed(2)), z: Number(cam.z.toFixed(2)) },
      character: this.renderer.getCharacterDebugStats(),
      dummies: this.sim.bots.map((d) => ({
        id: d.id,
        hp: Number(d.hp.toFixed(1)),
        shield: Number(d.shield.toFixed(1)),
        active: d.active,
        respawn: Number(d.respawnTimer.toFixed(2)),
        recoil: Number(Math.hypot(d.recoilX, d.recoilZ).toFixed(2)),
        flash: Number(d.flashTimer.toFixed(2)),
        sleep: Number(d.sleepTimer.toFixed(2)),
        slow: Number(d.slowTimer.toFixed(2)),
        mark: Number(d.markTimer.toFixed(2)),
      })),
      heldItem: p.heldItem,
      taunt: p.taunt,
      tauntTimer: Number(p.tauntTimer.toFixed(2)),
      redactedTimer: Number(p.redactedTimer.toFixed(2)),
      shieldTimer: Number(p.shieldTimer.toFixed(2)),
      shieldFlash: Number(p.shieldFlash.toFixed(2)),
      laserTimer: Number(p.laserTimer.toFixed(2)),
      filibusterTimer: Number(p.filibusterTimer.toFixed(2)),
      micFlash: Number(p.micFlash.toFixed(2)),
      bannerKind: this.sim.banner ? this.sim.banner.kind : null,
      bannerTimer: this.sim.banner ? Number(this.sim.banner.timer.toFixed(2)) : 0,
      feed: this.sim.feed,
      knockoutCount: this.sim.knockoutCount,
      emote: {
        id: p.emote,
        timer: Number(p.emoteTimer.toFixed(2)),
        cooldown: Number(p.emoteCooldown.toFixed(2)),
        serial: p.emoteSerial,
        clip: this.renderer.getCharacterDebugStats().emote,
      },
      captures: this.sim.captures,
      memeKos: this.sim.memeKos,
      captureFlash: this.sim.captureFlash
        ? {
            district: this.sim.captureFlash.label,
            timer: Number(this.sim.captureFlash.timer.toFixed(2)),
            serial: this.sim.captureFlash.serial,
          }
        : null,
      botReact: this.sim.botReact
        ? {
            text: this.sim.botReact.text,
            timer: Number(this.sim.botReact.timer.toFixed(2)),
            botId: this.sim.botReact.botId ?? -1,
          }
        : null,
      wheel: { open: getEmoteWheel().open, highlight: getEmoteWheel().highlight },
      lastMatch: getLastMatch(),
      match: {
        redScore: this.sim.score.red,
        blueScore: this.sim.score.blue,
        targetScore: this.sim.targetScore,
        winner: this.sim.winner,
        matchOver: this.sim.matchOver,
        suddenDeath: this.sim.suddenDeath,
        botTeam: this.sim.botTeam,
        botPoliticianId: this.sim.botPoliticianId,
        playerKos: this.sim.playerKos,
        playerFlair: this.sim.playerFlair,
        botEmoteCooldown: Number(this.sim.botEmoteCooldown.toFixed(2)),
      },
      dead: p.dead,
      respawnTimer: Number(p.respawnTimer.toFixed(2)),
      spawnProtect: Number(p.spawnProtect.toFixed(2)),
      hurtTimer: Number(p.hurtTimer.toFixed(2)),
      bot: botDebugStats(this.sim, bot),
      bots: bots.map((b) => botDebugStats(this.sim, b)),
      squad: this.renderer.getSquadDebug(),
      pads: this.sim.pads.map((pad) => ({
        id: pad.id,
        item: pad.item,
        respawn: Number(pad.respawnTimer.toFixed(1)),
      })),
      grenade: {
        active: this.sim.grenade.active,
        flying: this.sim.grenade.flying,
        x: Number(this.sim.grenade.x.toFixed(2)),
        y: Number(this.sim.grenade.y.toFixed(2)),
        z: Number(this.sim.grenade.z.toFixed(2)),
        cloud: Number(this.sim.grenade.cloudTimer.toFixed(2)),
      },
      audio: getAudioDebug(),
      glbLoads: [...operativeLoadLog],
      pickupModels: pickupLoadLog.map((r) => ({ name: r.name, ok: r.ok, ms: r.ms })),
      intro: {
        active: this.introRemaining > 0,
        seconds: Number(this.introRemaining.toFixed(2)),
        total: FEEL.intro.seconds,
        phase: this.introPhaseAt(FEEL.intro.seconds - this.introRemaining),
        assetsReady: this.introAssetsReady,
      },
      cinematic: {
        active: this.cinematicRemaining > 0,
        seconds: Number(this.cinematicRemaining.toFixed(2)),
        total: FEEL.ultimate.seconds,
        kind: this.cinematicKind,
      },
      view: this.renderer.getViewDebug(),
    };
  }

  /** QA hook: live pickup visuals (GLB ready, spin/bob, glow pulse), random spawn layout and the pickup GLB load log. */
  debugPickupProbe() {
    return {
      models: pickupLoadLog.map((r) => ({ ...r })),
      poolSize: getPickupPool(this.map).length,
      pool: getPickupPool(this.map).map((s) => ({ x: s.x, z: s.z })),
      spawns: this.sim.pickups.map((pk) => ({ id: pk.id, kind: pk.kind, x: pk.x, y: pk.y, z: pk.z, active: pk.active })),
      ...this.renderer.getPickupProbe(),
    };
  }

  /** QA hook: apply damage to the player (checks that damage never cancels an emote). */
  debugHurtPlayer(amount: number): void {
    debugDamagePlayer(this.sim, amount);
    this.needsRender = true;
  }

  /** QA hook: damage the bot through the regular damage path (meme KO bookkeeping). */
  debugHurtBot(amount: number): void {
    debugDamageBot(this.sim, amount);
    this.needsRender = true;
  }

  /** Presentation-only knockout preview (QA and M1 hook). Plays the clip once and holds it. */
  debugPlayKnockout(): boolean {
    return this.renderer.debugPlayKnockout();
  }

  /** Clears the knockout preview by resetting the mixer so the held confetti never blends back. */
  debugResetKnockout(): boolean {
    return this.renderer.debugResetKnockout();
  }

  /** QA probe: render every sound definition offline and return level, peak and duration. */
  debugProbeSounds(): ReturnType<typeof probeSounds> {
    return probeSounds();
  }

  /** QA probe: offline stress render of the live mix chain (full auto + specials + memes). */
  debugProbeMix(): ReturnType<typeof probeMixStress> {
    return probeMixStress();
  }

  /**
   * QA only: advance the fixed-step simulation without real input (bot matches, reachability
   * probes). Presentation, audio and pointer lock are not touched.
   */
  debugStepSim(steps: number, partial?: Partial<SimulationInput>): void {
    const input: SimulationInput = partial ? { ...EMPTY_INPUT, ...partial } : EMPTY_INPUT;
    for (let i = 0; i < steps; i++) {
      stepSimulation(this.sim, input, FIXED_DT);
      this.sim.events.length = 0;
    }
    this.needsRender = true;
  }

  /** QA only: set the camera mode and optionally hold the dolly at a blend for a still frame. */
  debugSetView(firstPerson: boolean, blend?: number): void {
    this.renderer.debugSetView(firstPerson, blend);
    this.sim.aimFromEye = this.renderer.isFirstPerson();
    publishHud(snapshotFromSimulation(this.sim, this.viewSnapshot()));
  }

  dispose(): void {
    this.destroying = true;
    if (this.introHoldTimer) {
      window.clearTimeout(this.introHoldTimer);
      this.introHoldTimer = 0;
    }
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    document.removeEventListener("pointerlockchange", this.onPointerLockChange);
    document.removeEventListener("pointerlockerror", this.onPointerLockError);
    window.removeEventListener("blur", this.onWindowBlur);
    this.input.dispose();
    if (document.pointerLockElement === this.canvas) {
      try {
        document.exitPointerLock();
      } catch {
        // The browser may have already released the lock.
      }
    }
    stopAmbience();
    stopEmoteMusic();
    resetEmoteWheel();
    this.renderer.dispose();
  }
}
