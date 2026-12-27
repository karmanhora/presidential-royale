import type { Team } from "../data/roster";
import { locationAt } from "../game/map";
import { RIFLE, SCATTERGUN, scattergunName, type WeaponId } from "../game/weapons";
import { currentWeapon } from "../game/simulation";
import type { SimulationState } from "../game/types";

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  ammo: number;
  reserve: number;
  weaponId: WeaponId;
  weaponName: string;
  weaponKicker: string;
  reloading: boolean;
  reloadProgress: number;
  slot: number;
  team: Team;
  location: string;
  timer: string;
  timerSeconds: number;
  aiming: boolean;
  sliding: boolean;
  abilityActive: boolean;
}

export type HitKind = "hit" | "knockout";

export interface HitSnapshot {
  id: number;
  kind: HitKind;
}

export const MAX_HP = 100;

const INITIAL_HUD: HudSnapshot = {
  hp: MAX_HP,
  maxHp: MAX_HP,
  ammo: RIFLE.magSize,
  reserve: RIFLE.reserveStart,
  weaponId: "rifle",
  weaponName: RIFLE.name,
  weaponKicker: RIFLE.kicker,
  reloading: false,
  reloadProgress: 0,
  slot: 1,
  team: "blue",
  location: "Blue HQ",
  timer: "3:42",
  timerSeconds: 222,
  aiming: false,
  sliding: false,
  abilityActive: false,
};

const INITIAL_HIT: HitSnapshot = { id: 0, kind: "hit" };

type Listener = () => void;

let hudSnapshot: HudSnapshot = INITIAL_HUD;
let hitSnapshot: HitSnapshot = INITIAL_HIT;
const hudListeners = new Set<Listener>();
const hitListeners = new Set<Listener>();

export function formatMatchTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds + 0.0001));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function snapshotFromSimulation(sim: SimulationState): HudSnapshot {
  const p = sim.player;
  const weapon = currentWeapon(sim);
  const name = weapon.id === "scattergun" ? scattergunName(sim.team) : RIFLE.name;
  const kicker =
    weapon.id === "scattergun"
      ? `${SCATTERGUN.pellets} pellets · close range`
      : weapon.kicker;
  const reloadProgress = p.reloading ? 1 - Math.max(0, p.reloadTimer) / weapon.reloadTime : 0;
  return {
    hp: MAX_HP,
    maxHp: MAX_HP,
    ammo: p.ammo[p.weaponSlot],
    reserve: p.reserve[p.weaponSlot],
    weaponId: weapon.id,
    weaponName: name,
    weaponKicker: kicker,
    reloading: p.reloading,
    reloadProgress: Math.min(1, Math.max(0, reloadProgress)),
    slot: weapon.slot,
    team: sim.team,
    location: locationAt(p.x, p.y, p.z),
    timer: formatMatchTime(sim.matchTimer),
    timerSeconds: Math.ceil(sim.matchTimer),
    aiming: p.aiming,
    sliding: p.sliding,
    abilityActive: p.abilityTimer > 0,
  };
}

function hudEqual(a: HudSnapshot, b: HudSnapshot): boolean {
  return (
    a.hp === b.hp &&
    a.maxHp === b.maxHp &&
    a.ammo === b.ammo &&
    a.reserve === b.reserve &&
    a.weaponId === b.weaponId &&
    a.weaponName === b.weaponName &&
    a.weaponKicker === b.weaponKicker &&
    a.reloading === b.reloading &&
    Math.abs(a.reloadProgress - b.reloadProgress) < 0.035 &&
    a.slot === b.slot &&
    a.team === b.team &&
    a.location === b.location &&
    a.timer === b.timer &&
    a.timerSeconds === b.timerSeconds &&
    a.aiming === b.aiming &&
    a.sliding === b.sliding &&
    a.abilityActive === b.abilityActive
  );
}

/** Called by the engine at 20 Hz, never per frame. */
export function publishHud(next: HudSnapshot): void {
  if (hudEqual(hudSnapshot, next)) return;
  hudSnapshot = next;
  for (const listener of hudListeners) listener();
}

export function resetHud(initial?: Partial<HudSnapshot>): void {
  hudSnapshot = { ...INITIAL_HUD, ...initial };
  for (const listener of hudListeners) listener();
}

export function subscribeHud(listener: Listener): () => void {
  hudListeners.add(listener);
  return () => hudListeners.delete(listener);
}

export function getHudSnapshot(): HudSnapshot {
  return hudSnapshot;
}

/** Hitmarkers are event-driven, so they can appear immediately without per-frame renders. */
export function pulseHit(kind: HitKind): void {
  hitSnapshot = { id: hitSnapshot.id + 1, kind };
  for (const listener of hitListeners) listener();
}

export function resetHits(): void {
  hitSnapshot = { id: 0, kind: "hit" };
  for (const listener of hitListeners) listener();
}

export function subscribeHits(listener: Listener): () => void {
  hitListeners.add(listener);
  return () => hitListeners.delete(listener);
}

export function getHitSnapshot(): HitSnapshot {
  return hitSnapshot;
}
