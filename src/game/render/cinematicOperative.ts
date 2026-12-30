import * as THREE from "three";
import type { Politician } from "../../data/roster";
import { applyOperativeCosmetics, type AppliedCosmetics } from "../cosmetics/apply";
import { instantiateOperative, loadOperativeTemplate } from "./glbLoader";

/**
 * Run 2.14 lightweight operative for cinematic scenes (match intro). Uses the same operative
 * GLB, the same suit / tie / hat / back-bling pass and the same team colours as the arena,
 * so an equipped look is identical on screen. There are no guns here: the story clips bake
 * the WeaponSocket scale to 0 and the hands stay free for the jump and the parachute.
 */
export class CinematicOperative {
  readonly root = new THREE.Group();
  readonly ready: Promise<boolean>;
  private scene: THREE.Object3D | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private readonly clips = new Map<string, THREE.AnimationClip>();
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private currentName: string | null = null;
  private pendingPlay: { name: string; loop: boolean; fade: number; startAt: number; speed: number } | null = null;
  private disposed = false;
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly boneMap = new Map<string, THREE.Bone>();

  constructor(
    readonly politician: Politician,
    cosmetics: AppliedCosmetics | null,
  ) {
    this.root.name = `CinematicOperative-${politician.id}`;
    this.ready = loadOperativeTemplate(politician)
      .then((template) => {
        if (this.disposed) return false;
        const instance = instantiateOperative(template);
        const scene = instance.scene;
        scene.traverse((object) => {
          // The GLB still carries its built-in blaster; story clips scale the weapon socket to
          // zero, so hide the blaster meshes for good and the rest pose never shows a gun.
          if (object.name && /blaster/i.test(object.name)) object.visible = false;
          if ((object as THREE.Bone).isBone && object.name) this.boneMap.set(object.name, object as THREE.Bone);
          const mesh = object as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.frustumCulled = false;
          mesh.castShadow = false;
          mesh.receiveShadow = false;
        });
        applyOperativeCosmetics(scene, cosmetics, politician.team);
        this.scene = scene;
        this.root.add(scene);
        this.mixer = new THREE.AnimationMixer(scene);
        for (const clip of instance.animations) this.clips.set(clip.name, clip);
        // A clip requested before the template arrived (first suite presenter) starts now.
        const pending = this.pendingPlay;
        this.pendingPlay = null;
        if (pending) this.play(pending.name, pending.loop, pending.fade, pending.startAt, pending.speed);
        return true;
      })
      .catch((error) => {
        console.warn(`Cinematic operative ${politician.id} failed to load.`, error);
        return false;
      });
  }

  hasClip(name: string): boolean {
    return this.clips.has(name);
  }

  /** Rig bone by name (null until the delivered GLB has loaded). Used by the intro motion layer. */
  getBone(name: string): THREE.Bone | null {
    return this.boneMap.get(name) ?? null;
  }

  /**
   * Start (or restart) a named clip. Looping clips play forever; one-shots hold the last pose.
   * `startAt` (seconds) skips the opening of a clip, and `speed` scales its playback rate (the
   * touchdown roll runs faster so it recovers before the handoff to gameplay).
   */
  play(name: string, loop = true, fade = 0.12, startAt = 0, speed = 1): boolean {
    if (!this.mixer) {
      // Template still loading: remember the request and start it as soon as the mixer exists.
      this.pendingPlay = { name, loop, fade, startAt, speed };
      return true;
    }
    let action = this.actions.get(name);
    if (!action) {
      const clip = this.clips.get(name);
      if (!clip) return false;
      action = this.mixer.clipAction(clip);
      action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      action.clampWhenFinished = !loop;
      this.actions.set(name, action);
    }
    action.setEffectiveTimeScale(speed);
    if (this.current === action) {
      if (!action.isRunning()) action.play();
      return true;
    }
    const prev = this.current;
    action.reset();
    action.setEffectiveTimeScale(speed);
    if (startAt > 0) action.time = startAt;
    action.setEffectiveWeight(1);
    action.play();
    if (prev && fade > 0) {
      action.crossFadeFrom(prev, fade, false);
    } else if (prev) {
      prev.stop();
    }
    this.current = action;
    this.currentName = name;
    return true;
  }

  /** Jump directly to a clip time (seconds), for deterministic QA stills. */
  seek(time: number): void {
    if (!this.mixer) return;
    this.mixer.setTime(Math.max(0, time));
  }

  update(dt: number): void {
    this.mixer?.update(Math.max(0, dt));
  }

  get clipName(): string | null {
    return this.currentName;
  }

  /** Seconds into the current clip (QA probe for landing pose timing). */
  get currentTime(): number {
    return this.current?.time ?? 0;
  }

  setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mixer?.stopAllAction();
    if (this.scene) {
      this.root.remove(this.scene);
      // Disposing cloned materials and geometries (the template keeps its own originals via
      // SkeletonUtils.clone + per-instance material clones; geometry is shared, so leave it).
      this.scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        const material = mesh.material;
        if (Array.isArray(material)) material.forEach((m) => m.dispose());
        else material?.dispose();
      });
      this.scene = null;
    }
    for (const geometry of this.ownedGeometries) geometry.dispose();
    this.ownedGeometries.length = 0;
    this.clips.clear();
    this.actions.clear();
    this.boneMap.clear();
    this.current = null;
  }
}
