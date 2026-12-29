import type { MapPickupKind } from "./maps/types";

/**
 * Run 2.8 map pickups and Capture the Flag tuning. Pure data, shared by the simulation,
 * the bots, the HUD and the renderer so every owner agrees on one set of numbers.
 */
export const PICKUPS = {
  /** Health restored by a health pickup (capped at 100). */
  health: 50,
  /** Shield restored by a shield pickup (capped at 100). */
  shield: 50,
  /** Campaign Cash in one cash drop (paid out in the match payout). */
  cash: 25,
  /** XP that rides along with one cash drop. */
  cashXp: 10,
  /** Base reserve top-up in magazines for an ammo pickup (one magazine per slot). */
  ammoMags: 1,
  /** Player pickup radius (m). */
  radius: 1.35,
  /** Bot pickup radius (m). */
  botRadius: 1.2,
  /** Vertical reach above or below the pad (m). */
  height: 1.6,
  /** Seconds until a collected pickup comes back. */
  respawn: 25,
  /** Reserve cap as a multiple of the weapon's starting reserve. */
  reserveCapMult: 2,
  /** How far a bot will detour for a pickup it needs (m). */
  botSeekRange: 24,
} as const;

export type PickupKind = MapPickupKind;

/** Capture the Flag (Maple Heights). */
export const CTF = {
  /** First team to this many captures wins. */
  target: 3,
  /** Seconds a dropped flag waits before it returns to its HQ. */
  returnTime: 15,
  /** Carrier speed multiplier (player and bots). */
  carrierSpeedMult: 0.82,
  /** Horizontal distance that picks up or returns a flag (m). */
  pickupRadius: 1.6,
  /** Distance from the team's HQ spawn that scores a carried flag (m). */
  hqRadius: 4.8,
  /** Seconds the HUD flag ticker stays up after a flag event. */
  eventTime: 3.2,
} as const;

/** Which pickup does this bot need right now? Null when it would waste the pickup. */
export function botNeedsPickup(
  kind: PickupKind,
  hp: number,
  shield: number,
  ammo: number,
  reserve: number,
  magSize: number,
): boolean {
  if (kind === "health") return hp < 100;
  if (kind === "shield") return shield < 100;
  if (kind === "ammo") return ammo + reserve < magSize * 2;
  return false;
}
