import type { PlayerState } from "./types";
import type { WeaponDef } from "./weapons";

/**
 * Shared aim and spread maths for the simulation, the renderer and the HUD. Keeping one source
 * here means the first-person eye camera, the hitscan origin and the dynamic crosshair gap
 * cannot drift apart. This module has no runtime dependencies, so the HUD can import it
 * without pulling in the renderer.
 */

/** Eye height above the player's feet when standing (m). */
export const EYE_HEIGHT_STANDING = 1.66;
/** How far the eye drops at a full crouch or slide (m). */
export const EYE_HEIGHT_CROUCH_DROP = 0.5;

/** Forward speed at which the movement spread term reaches its cap (m/s). */
export const SPRINT_SPEED = 7.8;

/** First-person eye height above the feet for a crouch blend in 0..1. */
export function eyeHeight(crouchBlend: number): number {
  const blend = Math.min(1, Math.max(0, crouchBlend));
  return EYE_HEIGHT_STANDING - EYE_HEIGHT_CROUCH_DROP * blend;
}

/** Absolute position of the first-person eye: feet plus the crouch-adjusted eye height. */
export function eyeY(y: number, crouchBlend: number): number {
  return y + eyeHeight(crouchBlend);
}

/** The player fields that decide shot spread. */
export type SpreadState = Pick<PlayerState, "aiming" | "speed" | "grounded" | "crouching" | "sliding">;

/** The weapon fields that decide shot spread. */
export type SpreadWeapon = Pick<WeaponDef, "spreadHip" | "spreadAim" | "spreadMoveMax">;

/**
 * Angular spread of one shot in radians for the current player state and weapon. Used by the
 * simulation's fireWeapon for the real pellet cone and by the HUD for the crosshair gap.
 */
export function shotSpread(p: SpreadState, weapon: SpreadWeapon): number {
  let spread = p.aiming ? weapon.spreadAim : weapon.spreadHip;
  spread += Math.min(1, p.speed / SPRINT_SPEED) * weapon.spreadMoveMax * (p.aiming ? 0.35 : 1);
  if (!p.grounded) spread += 0.014;
  if (p.crouching && !p.sliding && !p.aiming) spread *= 0.72;
  return Math.max(0.0012, spread);
}

/** First-person crosshair tick gap in pixels for a shot spread: 4 px base, 190 px per radian, clamped 4–38. */
export function crosshairGapForSpread(spread: number): number {
  return Math.round(Math.max(4, Math.min(38, 4 + spread * 190)) * 10) / 10;
}
