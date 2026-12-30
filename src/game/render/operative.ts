import * as THREE from "three";
import type { Politician } from "../../data/roster";
import type { AppliedCosmetics } from "../cosmetics/apply";
import type { SimulationState } from "../types";
import type { MeleeSkinId, WeaponId } from "../weapons";
import { GlbOperative } from "./glbOperative";
import { loadOperativeTemplate } from "./glbLoader";
import { createNameplate, type NameplateHandle, type NameplateRole } from "./nameplate";
import { PrimitiveOperative } from "./operativePrimitive";
import type { CharacterDebugStats } from "./operativeTypes";

export type { CharacterDebugStats, HairStyle } from "./operativeTypes";

export interface OperativeOptions {
  /**
   * Build the primitive operative while the GLB loads (arena). It is removed as soon as the GLB
   * is in. The inspect stage sets this false so it never shows the primitive figure.
   */
  fallback?: boolean;
  /** Equipped suit, tie and weapon skin applied when the GLB rig is built. */
  cosmetics?: AppliedCosmetics | null;
  /** Run 2.12: how the nameplate reads (player, ally with ALLY tag, enemy with bright edge). */
  role?: NameplateRole;
  /** Run 2.12: bright team-colour inverted-hull outline on rivals only. */
  outline?: boolean;
  /** Bobblehead test model: use the restyled Grump meshes on the same skeleton and clips. */
  bobblehead?: boolean;
}

export type OperativeReadyState = "glb" | "fallback" | "failed";

const EMPTY_DEBUG: CharacterDebugStats = {
  pose: "idle",
  height: 0,
  topY: 0,
  feetMinY: 0,
  groundDelta: 0,
  heightFraction: 0,
  widthFraction: 0,
  centerXFraction: 0,
  centerYFraction: 0,
  bodyYaw: 0,
  weaponSlot: 0,
  activeWeapon: "rifle",
  reloadDip: 0,
  swapDip: 0,
  aimBlend: 0,
  sprintBlend: 0,
  crouchBlend: 0,
  slideBlend: 0,
  airBlend: 0,
  armReachError: 0,
  suitHex: "#262b3b",
  tieHex: "#b3232a",
  armbandHex: "#b3232a",
  hairStyle: "crop",
  skinHex: "#e4b696",
  hairHex: "#3a2a24",
  taunt: 0,
  redacted: false,
  alterEgo: false,
  emote: "",
  model: "primitive-fallback",
  clip: "",
  overlay: "",
  loaded: false,
};

/**
 * Operative facade. The selected president's GLB is fetched as soon as the rig is created.
 * In the arena the primitive operative covers the load and is removed when the GLB arrives;
 * the loadout inspect stage waits for the GLB and never shows the primitive.
 */
export class OperativeRig {
  /** Stable parent group: holds either the primitive fallback or the GLB operative. */
  readonly root = new THREE.Group();
  /** Stable nameplate sprite, shared by both backends (the caller adds it to the scene). */
  readonly nameplate: THREE.Sprite;
  /** Resolves when the first load attempt finishes. */
  readonly ready: Promise<OperativeReadyState>;

  private readonly plate: NameplateHandle;
  private fallback: PrimitiveOperative | null;
  private glb: GlbOperative | null = null;
  private disposed = false;
  private hidden = false;
  private fade = 1;

  constructor(politician: Politician, options: OperativeOptions = {}) {
    this.plate = createNameplate(politician, options.role ?? "player");
    this.nameplate = this.plate.sprite;
    this.root.name = "Operative";

    this.fallback = options.fallback === false ? null : new PrimitiveOperative(politician, this.plate);
    if (this.fallback) this.root.add(this.fallback.root);

    this.ready = new Promise<OperativeReadyState>((resolve) => {
      loadOperativeTemplate(politician)
        .then((template) => {
          if (this.disposed) {
            resolve("failed");
            return;
          }
          let rig: GlbOperative;
          try {
            rig = new GlbOperative(
              politician,
              template,
              this.plate,
              options.cosmetics ?? null,
              options.outline === true,
              options.bobblehead === true,
            );
          } catch (error) {
            console.warn("Operative GLB rig could not start; keeping the fallback.", error);
            resolve(this.fallback ? "fallback" : "failed");
            return;
          }
          this.glb = rig;
          if (this.fallback) {
            this.root.remove(this.fallback.root);
            this.fallback.dispose();
            this.fallback = null;
          }
          this.root.add(rig.root);
          resolve("glb");
        })
        .catch((error) => {
          console.warn("Operative GLB failed to load; keeping the primitive fallback.", error);
          resolve(this.fallback ? "fallback" : "failed");
        });
    });
  }

  get isGlb(): boolean {
    return this.glb !== null;
  }

  /**
   * First-person mode: the whole operative root (body, gun, attachments, world meme props) and
   * the nameplate are not drawn, so the camera at eye height never sees its own body. The soft
   * contact-shadow disc under the player stays in the arena. Drawing and motion pause while
   * hidden; the first update after unhiding catches the rig up in one step.
   */
  setHidden(hidden: boolean): void {
    if (this.hidden === hidden) return;
    this.hidden = hidden;
    this.root.visible = !hidden;
    this.nameplate.visible = !hidden;
  }

  /**
   * Presentation fade for the first-person camera dolly (1 = solid, 0 = gone). Fades the GLB
   * body materials (including the held weapon) and the nameplate sprite so the dolly never
   * pops the operative out mid-flight; the caller hides the rig with setHidden() at 0.
   */
  setFade(alpha: number): void {
    const a = Math.max(0, Math.min(1, alpha));
    if (a === this.fade) return;
    this.fade = a;
    if (this.glb) this.glb.setDollyFade(a);
    (this.nameplate.material as THREE.SpriteMaterial).opacity = a;
  }

  update(
    sim: SimulationState,
    px: number,
    py: number,
    pz: number,
    renderYaw: number,
    dt: number,
  ): void {
    if (this.glb) this.glb.update(sim, px, py, pz, renderYaw, dt);
    else if (this.fallback) this.fallback.update(sim, px, py, pz, renderYaw, dt);
  }

  updateInspect(yaw: number, pitch: number, time: number): void {
    if (this.glb) this.glb.updateInspect(yaw, pitch, time);
    else if (this.fallback) this.fallback.updateInspect(yaw, pitch, time);
  }

  /** Loadout inspect stage: show the chosen primary gun and remember the melee skin. */
  setInspectArsenal(primary: WeaponId, melee: MeleeSkinId): void {
    if (this.glb) this.glb.setInspectArsenal(primary, melee);
  }

  flashMuzzle(weapon: WeaponId): void {
    if (this.glb) this.glb.flashMuzzle(weapon);
    else if (this.fallback) this.fallback.flashMuzzle(weapon);
  }

  /** Run 2.12: grow the enemy outline with camera distance (no-op without an outline). */
  setOutlineDistance(distance: number): void {
    this.glb?.setOutlineDistance(distance);
  }

  /** Run 2.12: white hit flash pulse (0..1) and quick flinch on a damaged rig. */
  setHitFlash(value: number): void {
    this.glb?.setHitFlash(value);
  }

  /**
   * World position of the active barrel tip (rifle or scattergun). Returns false when the GLB is
   * not in yet, so callers keep their own muzzle estimate during the brief fallback window.
   */
  getMuzzleWorld(target: THREE.Vector3): boolean {
    if (!this.glb) return false;
    this.glb.getMuzzleWorld(target);
    return true;
  }

  /** Player: active emote name above the nameplate. Bot: a deadpan reaction line. */
  setCallout(text: string | null): void {
    this.glb?.setCallout(text);
  }

  /** Nameplate banner (SVG data URL from the item shop), or null for the classic plate. */
  setBanner(url: string | null): void {
    this.plate.setBanner(url);
  }

  /** True once a banner image is loaded on this rig's nameplate (bots and the player use banners). */
  hasBanner(): boolean {
    return this.plate.hasBanner();
  }

  /** Run 2.14: true when the loaded GLB carries this clip (ultimate shot availability check). */
  hasClip(name: string): boolean {
    return this.glb ? this.glb.hasClip(name) : false;
  }

  /** Run 2.14: play a president's ultimate clip on the live rig (returns false when missing). */
  startUltCinematicClip(name: string): boolean {
    return this.glb ? this.glb.startUltCinematicClip(name) : false;
  }

  /** Run 2.14: end the ultimate shot and restore the normal pose machine. */
  stopUltCinematicClip(): void {
    this.glb?.stopUltCinematicClip();
  }

  /** Presentation-only knockout preview (QA and M1 hook): plays the knockout clip once and holds it. */
  playKnockout(): boolean {
    return this.glb ? this.glb.playKnockout() : false;
  }

  /** Clears the knockout preview by resetting the mixer, so the held confetti never blends back. */
  resetKnockout(): boolean {
    return this.glb ? this.glb.resetKnockout() : false;
  }

  getDebug(camera: THREE.PerspectiveCamera): CharacterDebugStats {
    if (this.glb) {
      return { ...this.glb.getDebug(camera), model: "glb", clip: this.glb.clipName, overlay: this.glb.overlayName, loaded: true };
    }
    if (this.fallback) {
      return { ...this.fallback.getDebug(camera), model: "primitive-fallback", clip: "", overlay: "", loaded: false };
    }
    return { ...EMPTY_DEBUG };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.glb) {
      this.root.remove(this.glb.root);
      this.glb.dispose();
      this.glb = null;
    }
    if (this.fallback) {
      this.root.remove(this.fallback.root);
      this.fallback.dispose();
      this.fallback = null;
    }
    this.plate.dispose();
  }
}
