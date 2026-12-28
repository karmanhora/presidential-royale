import type { Team } from "../data/roster";
import { locationAt } from "../game/map";
import {
  MEME_ITEMS,
  TAUNT_NAMES,
  type BannerKind,
  type MemeItemId,
  type TauntId,
} from "../game/meme";
import { OPINION, specialForPolitician, type SpecialKind } from "../game/specials";
import {
  RIFLE,
  SCATTERGUN,
  meleeSkinById,
  weaponDisplayName,
  type MeleeSkinId,
  type WeaponId,
} from "../game/weapons";
import { currentWeapon } from "../game/simulation";
import type { FeedEntry, SimulationState } from "../game/types";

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
  /** First-person view state (presentation only): scope overlay and dynamic crosshair gap. */
  firstPerson: boolean;
  scoped: boolean;
  crosshairGap: number;
  /** Meme layer. */
  heldItem: MemeItemId | null;
  heldItemName: string;
  heldItemCue: string;
  redactedTimer: number;
  shieldTimer: number;
  laserTimer: number;
  filibusterTimer: number;
  taunt: TauntId;
  tauntName: string;
  bannerSerial: number;
  bannerKind: BannerKind | null;
  bannerTimer: number;
  bannerMax: number;
  feed: FeedEntry[];
  knockoutCount: number;
  /** Arsenal additions: melee skin and Public Opinion special meter. */
  meleeSkin: MeleeSkinId;
  meleeName: string;
  opinion: number;
  opinionMax: number;
  specialReady: boolean;
  specialActive: boolean;
  specialTimer: number;
  specialDuration: number;
  specialSerial: number;
  specialKind: SpecialKind;
  specialName: string;
  specialBanner: string;
  specialRule: string;
}

export type HitKind = "hit" | "knockout";

export interface HitSnapshot {
  id: number;
  kind: HitKind;
}

export const MAX_HP = 100;

const INITIAL_FEED: FeedEntry[] = [
  { id: -1, line: "O'Bama ▸ Shrub", team: "blue" },
  { id: -2, line: "Grump ▸ Byden", team: "red" },
];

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
  firstPerson: false,
  scoped: false,
  crosshairGap: 7,
  heldItem: null,
  heldItemName: "",
  heldItemCue: "",
  redactedTimer: 0,
  shieldTimer: 0,
  laserTimer: 0,
  filibusterTimer: 0,
  taunt: 0,
  tauntName: "",
  bannerSerial: 0,
  bannerKind: null,
  bannerTimer: 0,
  bannerMax: 0,
  feed: INITIAL_FEED,
  knockoutCount: 0,
  meleeSkin: "letter-opener",
  meleeName: "Letter Opener",
  opinion: 0,
  opinionMax: OPINION.max,
  specialReady: false,
  specialActive: false,
  specialTimer: 0,
  specialDuration: 6,
  specialSerial: 0,
  specialKind: "rally",
  specialName: "The Rally King",
  specialBanner: "HUGE RALLY",
  specialRule: "",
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

/** Tenth-of-a-second steps keep HUD re-renders bounded while timers count down. */
function tenths(value: number): number {
  return Math.max(0, Math.ceil(value * 10) / 10);
}

export interface ViewSnapshot {
  firstPerson: boolean;
  scoped: boolean;
}

/**
 * Dynamic first-person crosshair gap in pixels: the weapon's hip or aim spread plus a movement
 * and airborne term, mapped to the existing tick crosshair. Third-person keeps its CSS gap.
 */
function crosshairGapFor(sim: SimulationState, weapon = currentWeapon(sim)): number {
  const p = sim.player;
  const move = p.grounded ? weapon.spreadMoveMax * clamp01(p.speed / 5.1) : 0.03;
  const spread = (p.aiming ? weapon.spreadAim : weapon.spreadHip) + move;
  return Math.round(Math.max(4, Math.min(38, 4 + spread * 190)) * 10) / 10;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

export function snapshotFromSimulation(sim: SimulationState, view?: ViewSnapshot): HudSnapshot {
  const p = sim.player;
  const weapon = currentWeapon(sim);
  const name = weaponDisplayName(weapon, sim.team);
  const kicker =
    weapon.id === "scattergun"
      ? `${SCATTERGUN.pellets} pellets · close range`
      : weapon.kicker;
  const reloadProgress = p.reloading ? 1 - Math.max(0, p.reloadTimer) / weapon.reloadTime : 0;
  const item = p.heldItem;
  const skin = meleeSkinById(p.meleeSkin);
  const special = specialForPolitician(sim.politicianId);
  return {
    hp: Math.round(p.hp * 10) / 10,
    maxHp: MAX_HP,
    ammo: p.ammo[p.weaponSlot],
    reserve: p.reserve[p.weaponSlot],
    weaponId: weapon.id,
    weaponName: name,
    weaponKicker: kicker,
    reloading: p.reloading,
    reloadProgress: Math.min(1, Math.max(0, reloadProgress)),
    slot: p.weaponSlot + 1,
    team: sim.team,
    location: locationAt(p.x, p.y, p.z),
    timer: formatMatchTime(sim.matchTimer),
    timerSeconds: Math.ceil(sim.matchTimer),
    aiming: p.aiming,
    sliding: p.sliding,
    abilityActive: p.abilityTimer > 0,
    firstPerson: view?.firstPerson ?? false,
    scoped: view?.scoped ?? false,
    crosshairGap: crosshairGapFor(sim, weapon),
    heldItem: item,
    heldItemName: item ? MEME_ITEMS[item].name : "",
    heldItemCue: item ? MEME_ITEMS[item].cue : "",
    redactedTimer: tenths(p.redactedTimer),
    shieldTimer: tenths(p.shieldTimer),
    laserTimer: tenths(p.laserTimer),
    filibusterTimer: tenths(p.filibusterTimer),
    taunt: p.taunt,
    tauntName: p.taunt ? TAUNT_NAMES[p.taunt as 1 | 2 | 3 | 4] : "",
    bannerSerial: sim.banner ? sim.banner.serial : 0,
    bannerKind: sim.banner ? sim.banner.kind : null,
    bannerTimer: sim.banner ? tenths(sim.banner.timer) : 0,
    bannerMax: sim.banner ? sim.banner.maxTimer : 0,
    // Copy the feed: the simulation mutates its array in place, and a shared reference
    // would hide new knockout lines from the snapshot comparison.
    feed: sim.feed.slice(),
    knockoutCount: sim.knockoutCount,
    meleeSkin: p.meleeSkin,
    meleeName: skin.name,
    opinion: Math.round(p.opinion * 10) / 10,
    opinionMax: OPINION.max,
    specialReady: p.opinion >= OPINION.max && p.specialTimer <= 0,
    specialActive: p.specialTimer > 0,
    specialTimer: tenths(p.specialTimer),
    specialDuration: special.duration,
    specialSerial: p.specialSerial,
    specialKind: special.kind,
    specialName: special.name,
    specialBanner: special.banner,
    specialRule: special.rule,
  };
}

function feedEqual(a: FeedEntry[], b: FeedEntry[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].id !== b[i].id || a[i].line !== b[i].line || a[i].team !== b[i].team) return false;
  }
  return true;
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
    a.abilityActive === b.abilityActive &&
    a.firstPerson === b.firstPerson &&
    a.scoped === b.scoped &&
    Math.abs(a.crosshairGap - b.crosshairGap) < 0.05 &&
    a.heldItem === b.heldItem &&
    a.redactedTimer === b.redactedTimer &&
    a.shieldTimer === b.shieldTimer &&
    a.laserTimer === b.laserTimer &&
    a.filibusterTimer === b.filibusterTimer &&
    a.taunt === b.taunt &&
    a.bannerSerial === b.bannerSerial &&
    a.bannerKind === b.bannerKind &&
    a.bannerTimer === b.bannerTimer &&
    a.bannerMax === b.bannerMax &&
    a.knockoutCount === b.knockoutCount &&
    a.meleeSkin === b.meleeSkin &&
    Math.abs(a.opinion - b.opinion) < 0.05 &&
    a.specialReady === b.specialReady &&
    a.specialActive === b.specialActive &&
    a.specialTimer === b.specialTimer &&
    a.specialSerial === b.specialSerial &&
    feedEqual(a.feed, b.feed)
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
