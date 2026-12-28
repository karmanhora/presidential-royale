import type { GameSettings, Quality } from "../state/settings";
import {
  publishHud,
  pulseHit,
  snapshotFromSimulation,
  type HitKind,
} from "../state/hudStore";
import {
  applyAudioSettings,
  getAudioDebug,
  playSfx,
  playWorldSfx,
  startAmbience,
  stopAmbience,
  updateAmbienceListener,
  type AudioDebug,
} from "./audio/audio";
import type { BannerKind, MemeItemId, TauntId } from "./meme";
import type { FeedEntry } from "./types";
import { specialForPolitician } from "./specials";
import { InputController } from "./input";
import { Renderer, type RenderStats } from "./render/Renderer";
import { operativeLoadLog, type OperativeLoadRecord } from "./render/glbLoader";
import type { CharacterDebugStats } from "./render/operative";
import {
  FIXED_DT,
  createSimulation,
  currentWeapon,
  setBaseFov,
  stepSimulation,
} from "./simulation";
import type { PoliticianLoadout, SimulationState } from "./types";
import { clamp } from "./math";

const HUD_INTERVAL = 1 / 20;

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
  laserTimer: number;
  filibusterTimer: number;
  micFlash: number;
  bannerKind: BannerKind | null;
  bannerTimer: number;
  feed: FeedEntry[];
  knockoutCount: number;
  pads: Array<{ id: string; item: string | null; respawn: number }>;
  grenade: { active: boolean; flying: boolean; x: number; y: number; z: number; cloud: number };
  audio: AudioDebug;
  /** GLB fetches this session (key, duration, bytes, ok). */
  glbLoads: OperativeLoadRecord[];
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
  readonly sim: SimulationState;
  private readonly input: InputController;
  private readonly renderer: Renderer;
  private readonly callbacks: EngineCallbacks;

  private paused = false;
  private raf = 0;
  private lastTime = 0;
  private accumulator = 0;
  private hudAccumulator = HUD_INTERVAL;
  private destroying = false;
  private hadLock = false;
  private needsRender = true;
  private ambienceAccum = 0;

  private fpsFrames = 0;
  private fpsElapsed = 0;
  private fps = 0;
  private frameMs = 0;
  private hitCount = 0;
  private renderStats: RenderStats;

  constructor(
    canvas: HTMLCanvasElement,
    loadout: PoliticianLoadout,
    settings: GameSettings,
    callbacks: EngineCallbacks,
  ) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.sim = createSimulation(loadout, settings.fov);
    this.input = new InputController(canvas);
    // The arena starts unpaused, so input must start enabled before the first setPaused() call.
    this.input.setEnabled(true);
    this.renderer = new Renderer(canvas, loadout.politician, settings.quality);
    this.renderStats = this.renderer.getStats();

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
    this.input.setEnabled(!paused);
    this.accumulator = 0;
    this.hudAccumulator = HUD_INTERVAL;
    this.lastTime = performance.now();
    this.needsRender = true;
    if (!paused) {
      publishHud(snapshotFromSimulation(this.sim, this.viewSnapshot()));
    }
  }

  /** View state for the HUD (scope overlay, first-person overlays, crosshair gap). */
  private viewSnapshot(): { firstPerson: boolean; scoped: boolean } {
    return { firstPerson: this.renderer.isFirstPerson(), scoped: this.renderer.isScoped() };
  }

  isPaused(): boolean {
    return this.paused;
  }

  requestPointerLock(): void {
    if (document.pointerLockElement === this.canvas) return;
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
    if (locked) {
      this.hadLock = true;
      this.callbacks.onLockChange(true);
      return;
    }
    const shouldPause = this.hadLock && !this.paused && !this.destroying;
    this.hadLock = false;
    this.callbacks.onLockChange(false);
    if (shouldPause) this.callbacks.onPauseRequest();
  };

  private onPointerLockError = (): void => {
    if (!this.destroying) this.callbacks.onLockChange(false);
  };

  private onWindowBlur = (): void => {
    if (!this.paused && !this.destroying) this.callbacks.onPauseRequest();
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

    // First-person view: the simulation keeps the same movement, hitboxes, damage and spread,
    // and only starts hitscan rays at the operative's eye (see SimulationState.aimFromEye).
    this.sim.aimFromEye = this.renderer.isFirstPerson();

    this.accumulator += realDt;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < 5) {
      const stepInput = this.input.buildStepInput();
      stepSimulation(this.sim, stepInput, FIXED_DT);
      for (const event of this.sim.events) {
        if (event.type === "hitmarker") {
          this.hitCount++;
          pulseHit(event.kind);
          playSfx("hitTick", { gain: event.kind === "knockout" ? 1.3 : 1 });
          this.callbacks.onHit?.(event.kind);
        } else if (event.type === "sfx") {
          // World cues fade with distance from the player; player cues stay centred.
          if (event.x !== undefined && event.z !== undefined) {
            const pl = this.sim.player;
            playWorldSfx(event.name, event.x, event.z, pl.x, pl.z, { value: event.value });
          } else {
            playSfx(event.name, { value: event.value });
          }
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

    // B toggles first-person / third-person. Presentation only: the simulation never sees it.
    if (this.input.consumeViewToggle()) {
      this.renderer.toggleView();
      this.sim.aimFromEye = this.renderer.isFirstPerson();
      publishHud(snapshotFromSimulation(this.sim, this.viewSnapshot()));
      this.needsRender = true;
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

  getDebugStats(): EngineDebugStats {
    const p = this.sim.player;
    const cam = this.sim.camera;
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
      dummies: this.sim.dummies.map((d) => ({
        id: d.id,
        hp: Number(d.hp.toFixed(1)),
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
      laserTimer: Number(p.laserTimer.toFixed(2)),
      filibusterTimer: Number(p.filibusterTimer.toFixed(2)),
      micFlash: Number(p.micFlash.toFixed(2)),
      bannerKind: this.sim.banner ? this.sim.banner.kind : null,
      bannerTimer: this.sim.banner ? Number(this.sim.banner.timer.toFixed(2)) : 0,
      feed: this.sim.feed,
      knockoutCount: this.sim.knockoutCount,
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
      view: this.renderer.getViewDebug(),
    };
  }

  /** Presentation-only knockout preview (QA and M1 hook). Plays the clip once and holds it. */
  debugPlayKnockout(): boolean {
    return this.renderer.debugPlayKnockout();
  }

  /** Clears the knockout preview by resetting the mixer so the held confetti never blends back. */
  debugResetKnockout(): boolean {
    return this.renderer.debugResetKnockout();
  }

  /** QA only: set the camera mode and optionally hold the dolly at a blend for a still frame. */
  debugSetView(firstPerson: boolean, blend?: number): void {
    this.renderer.debugSetView(firstPerson, blend);
    this.sim.aimFromEye = this.renderer.isFirstPerson();
    publishHud(snapshotFromSimulation(this.sim, this.viewSnapshot()));
  }

  dispose(): void {
    this.destroying = true;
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
    this.renderer.dispose();
  }
}
