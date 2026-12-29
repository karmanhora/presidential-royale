import type { WeaponId } from "../weapons";

export type HairStyle = "sweep" | "crop" | "white" | "neat";

/** Debug snapshot shared by the GLB operative and the primitive loading fallback. */
export interface CharacterDebugStats {
  pose: string;
  height: number;
  topY: number;
  feetMinY: number;
  groundDelta: number;
  heightFraction: number;
  widthFraction: number;
  centerXFraction: number;
  centerYFraction: number;
  bodyYaw: number;
  weaponSlot: number;
  activeWeapon: WeaponId;
  reloadDip: number;
  swapDip: number;
  aimBlend: number;
  sprintBlend: number;
  crouchBlend: number;
  slideBlend: number;
  airBlend: number;
  armReachError: number;
  suitHex: string;
  tieHex: string;
  armbandHex: string;
  hairStyle: HairStyle;
  skinHex: string;
  hairHex: string;
  /** Meme presentation state. */
  taunt: number;
  redacted: boolean;
  alterEgo: boolean;
  /** Active emote clip name ("emote_rally_dance" ...) or "" when no emote plays. */
  emote: string;
  /** Which character backend is drawing right now. */
  model: "glb" | "primitive-fallback";
  /** Active base animation clip on the GLB rig. */
  clip: string;
  /** Active upper-body overlay clip ("fire", "reload", "aim") or "". */
  overlay: string;
  /** True once the selected president's GLB is in the scene. */
  loaded: boolean;
}

/** What a single character backend reports. The facade adds the model and clip fields. */
export type BaseCharacterDebugStats = Omit<
  CharacterDebugStats,
  "model" | "clip" | "overlay" | "loaded"
>;
