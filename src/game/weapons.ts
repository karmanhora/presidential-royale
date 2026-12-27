import type { Team } from "../data/roster";

export type WeaponId = "rifle" | "scattergun";

export interface WeaponDef {
  id: WeaponId;
  slot: 1 | 2;
  name: string;
  shortName: string;
  kicker: string;
  auto: boolean;
  magSize: number;
  reserveStart: number;
  fireInterval: number;
  reloadTime: number;
  swapTime: number;
  damage: number;
  pellets: number;
  spreadHip: number;
  spreadAim: number;
  spreadMoveMax: number;
  range: number;
  falloffStart: number;
  falloffEnd: number;
  minDamageMult: number;
  /** Impulse applied to a dummy, per pellet. */
  knockback: number;
  recoilPitch: number;
  recoilYaw: number;
  burstCount: number;
  tracer: [number, number, number];
}

export const RIFLE: WeaponDef = {
  id: "rifle",
  slot: 1,
  name: "Talking Point Rifle",
  shortName: "Rifle",
  kicker: "Automatic · 24-round mag",
  auto: true,
  magSize: 24,
  reserveStart: 96,
  fireInterval: 0.105,
  reloadTime: 1.35,
  swapTime: 0.34,
  damage: 19,
  pellets: 1,
  spreadHip: 0.014,
  spreadAim: 0.0032,
  spreadMoveMax: 0.014,
  range: 95,
  falloffStart: 24,
  falloffEnd: 55,
  minDamageMult: 0.65,
  knockback: 0.24,
  recoilPitch: 0.006,
  recoilYaw: 0.0026,
  burstCount: 10,
  tracer: [1.0, 0.9, 0.72],
};

export const SCATTERGUN: WeaponDef = {
  id: "scattergun",
  slot: 2,
  name: "Wave Scattergun",
  shortName: "Scattergun",
  kicker: "Semi-auto · 9 pellets · close-range knockback",
  auto: false,
  magSize: 6,
  reserveStart: 30,
  fireInterval: 0.72,
  reloadTime: 1.65,
  swapTime: 0.38,
  damage: 8.6,
  pellets: 9,
  spreadHip: 0.098,
  spreadAim: 0.064,
  spreadMoveMax: 0.022,
  range: 28,
  falloffStart: 7,
  falloffEnd: 21,
  minDamageMult: 0.3,
  knockback: 0.22,
  recoilPitch: 0.03,
  recoilYaw: 0.012,
  burstCount: 18,
  tracer: [1.0, 0.8, 0.64],
};

export const WEAPONS: readonly WeaponDef[] = [RIFLE, SCATTERGUN];

export function weaponForSlot(slot: 0 | 1): WeaponDef {
  return WEAPONS[slot];
}

export function scattergunName(team: Team): string {
  return team === "red" ? "Red Wave Scattergun" : "Blue Wave Scattergun";
}
