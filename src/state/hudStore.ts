import type { Team } from "../data/roster";
import { emoteById, type EmoteId } from "../data/emotes";
import type { DistrictZone } from "../game/map";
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
import { crosshairGapForSpread, shotSpread } from "../game/aim";
import { currentWeapon } from "../game/simulation";
import { MATCH_START_SECONDS, SCORE_TARGET } from "../game/feel";
import type { FeedEntry, LastHit, MatchMode, PickupToastKind, PlayerState, PlayerStats, SimulationState } from "../game/types";

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  /** Run 2.8: 100 shield over 100 health. Shield absorbs first and regenerates 5 s after a hit. */
  shield: number;
  maxShield: number;
  shieldRegenTimer: number;
  shieldCrackTimer: number;
  crackSerial: number;
  lowHealth: boolean;
  /** Run 2.13 face-off intro: true while the pre-match overlay freezes the simulation. */
  introActive: boolean;
  /** Seconds left on the intro clock, rounded to tenths. */
  introSeconds: number;
  /** Full intro length in seconds. */
  introTotal: number;
  /** Run 2.13 Grump rally cinematic: true while the widescreen moment freezes the match. */
  cinematicActive: boolean;
  cinematicSeconds: number;
  cinematicTotal: number;
  /** Run 2.14: which president's ultimate shot is playing ("rally" | "banner" | "train" | "orator"). */
  cinematicKind: SpecialKind | null;
  mode: MatchMode;
  /** Capture the Flag scoreboard (zeroed in Skirmish). */
  ctfRed: number;
  ctfBlue: number;
  ctfTarget: number;
  ctfEvent: string;
  ctfEventSerial: number;
  ctfEventTeam: Team | null;
  ctfEventTimer: number;
  ctfRedFlag: string;
  ctfBlueFlag: string;
  /** Run 2.9 pickup toast (latest player pickup). */
  toastSerial: number;
  toastText: string;
  toastKind: PickupToastKind | null;
  toastTimer: number;
  /** Player match stats for the results screen. */
  stats: PlayerStats;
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
  /** Active arena name and its district list (pills and end-card text follow the map). */
  mapName: string;
  zones: readonly DistrictZone[];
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
  /** Run 2.12: seconds left on the one-shot "Special Ready" flash (0 = no flash). */
  specialReadyFlash: number;
  specialActive: boolean;
  specialTimer: number;
  specialDuration: number;
  specialSerial: number;
  specialKind: SpecialKind;
  specialName: string;
  specialBanner: string;
  specialRule: string;
  /** Run 2.0 1v1 match: real scores, match end state, damage direction and respawn countdown. */
  redScore: number;
  blueScore: number;
  targetScore: number;
  winner: Team | null;
  matchOver: boolean;
  suddenDeath: boolean;
  dead: boolean;
  respawnTimer: number;
  /** Seconds left on the hit indicator (0 = hidden). */
  hurtTimer: number;
  /** Screen-relative direction toward the attacker in degrees, 0 = ahead, +90 = right. */
  hurtAngle: number;
  /** Run 2.12 respawn card: who knocked the player out, with what, and the screen angle to them. */
  killedBy: string;
  killedWith: string;
  killerAngle: number;
  /** Emote wheel layer: active emote, district capture flash and the bot's reaction bubble. */
  emote: EmoteId | null;
  emoteName: string;
  emoteTimer: number;
  emoteCooldown: number;
  captureSerial: number;
  captureDistrict: string;
  captureTimer: number;
  botReactText: string;
  botReactTimer: number;
}

export type HitKind = "hit" | "knockout";

export interface HitSnapshot {
  id: number;
  kind: HitKind;
  /** Run 2.8: the hit was a headshot (headshot colour and ding). */
  headshot: boolean;
}

/** Run 2.13: one explosive knockout by the player, for the screen flash and comic word. */
export interface KnockoutPulseSnapshot {
  id: number;
  word: string;
  seconds: number;
}

/** One damage event on the player, for the split shield / health floating numbers. */
export interface DamageSnapshot {
  id: number;
  shield: number;
  health: number;
  headshot: boolean;
  fatal: boolean;
}

export const MAX_HP = 100;
export const MAX_SHIELD = 100;
const EMPTY_STATS: PlayerStats = { shotsFired: 0, shotsHit: 0, headshots: 0, damageDealt: 0, deaths: 0, cashPickups: 0, knockouts: 0, captures: 0, longestKo: 0 };

const INITIAL_FEED: FeedEntry[] = [
  { id: -1, line: "O'Bama ▸ Shrub", team: "blue" },
  { id: -2, line: "Grump ▸ Byden", team: "red" },
];

const INITIAL_HUD: HudSnapshot = {
  hp: MAX_HP,
  maxHp: MAX_HP,
  shield: MAX_SHIELD,
  maxShield: MAX_SHIELD,
  shieldRegenTimer: 0,
  shieldCrackTimer: 0,
  crackSerial: 0,
  lowHealth: false,
  introActive: false,
  introSeconds: 0,
  introTotal: 0,
  cinematicActive: false,
  cinematicSeconds: 0,
  cinematicTotal: 0,
  cinematicKind: null,
  mode: "skirmish",
  ctfRed: 0,
  ctfBlue: 0,
  ctfTarget: 3,
  ctfEvent: "",
  ctfEventSerial: 0,
  ctfEventTeam: null,
  ctfEventTimer: 0,
  ctfRedFlag: "home",
  ctfBlueFlag: "home",
  toastSerial: 0,
  toastText: "",
  toastKind: null,
  toastTimer: 0,
  stats: EMPTY_STATS,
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
  mapName: "Maple Heights",
  zones: [],
  timer: `${Math.floor(MATCH_START_SECONDS / 60)}:${String(MATCH_START_SECONDS % 60).padStart(2, "0")}`,
  timerSeconds: MATCH_START_SECONDS,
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
  specialReadyFlash: 0,
  specialActive: false,
  specialTimer: 0,
  specialDuration: 6,
  specialSerial: 0,
  specialKind: "rally",
  specialName: "The Rally King",
  specialBanner: "HUGE RALLY",
  specialRule: "",
  redScore: 0,
  blueScore: 0,
  targetScore: SCORE_TARGET,
  winner: null,
  matchOver: false,
  suddenDeath: false,
  dead: false,
  respawnTimer: 0,
  hurtTimer: 0,
  hurtAngle: 0,
  killedBy: "",
  killedWith: "",
  killerAngle: 0,
  emote: null,
  emoteName: "",
  emoteTimer: 0,
  emoteCooldown: 0,
  captureSerial: 0,
  captureDistrict: "",
  captureTimer: 0,
  botReactText: "",
  botReactTimer: 0,
};

const INITIAL_HIT: HitSnapshot = { id: 0, kind: "hit", headshot: false };
const INITIAL_DAMAGE: DamageSnapshot = { id: 0, shield: 0, health: 0, headshot: false, fatal: false };

type Listener = () => void;

let hudSnapshot: HudSnapshot = INITIAL_HUD;
let hitSnapshot: HitSnapshot = INITIAL_HIT;
let damageSnapshot: DamageSnapshot = INITIAL_DAMAGE;
const hudListeners = new Set<Listener>();
const hitListeners = new Set<Listener>();
const damageListeners = new Set<Listener>();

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
  /** Run 2.13 face-off intro clock (remaining seconds and full length). */
  introActive?: boolean;
  introSeconds?: number;
  introTotal?: number;
  /** Run 2.13 Grump rally cinematic clock (remaining seconds and full length). */
  cinematicActive?: boolean;
  cinematicSeconds?: number;
  cinematicTotal?: number;
  cinematicKind?: SpecialKind | null;
}

/**
 * Dynamic first-person crosshair gap in pixels. It maps the same shot-spread value the
 * simulation fires with (src/game/aim.ts) to the existing tick crosshair, so the reticle
 * always matches the real cone. Third-person keeps its CSS gap.
 */
function crosshairGapFor(sim: SimulationState, weapon = currentWeapon(sim)): number {
  return crosshairGapForSpread(shotSpread(sim.player, weapon));
}

/** Run 2.12 respawn card fields: filled only while the player is dead, from the fatal hit. */
function killerFields(p: PlayerState, lastHit: LastHit | null): { killedBy: string; killedWith: string; killerAngle: number } {
  if (!p.dead || !lastHit) return { killedBy: "", killedWith: "", killerAngle: 90 };
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  const rx = Math.cos(p.yaw);
  const rz = -Math.sin(p.yaw);
  const dx = lastHit.x - p.x;
  const dz = lastHit.z - p.z;
  const len = Math.hypot(dx, dz) || 1;
  const relRight = (dx / len) * rx + (dz / len) * rz;
  const relFwd = (dx / len) * fx + (dz / len) * fz;
  return {
    killedBy: lastHit.name,
    killedWith: lastHit.weapon,
    killerAngle: Math.round((Math.atan2(relRight, relFwd) * 180) / Math.PI),
  };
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
  // Damage direction in the player's yaw frame: 0 degrees is ahead, +90 is to the right.
  let hurtAngle = 0;
  if (p.hurtTimer > 0) {
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    const rx = Math.cos(p.yaw);
    const rz = -Math.sin(p.yaw);
    const relRight = p.hurtDirX * rx + p.hurtDirZ * rz;
    const relFwd = p.hurtDirX * fx + p.hurtDirZ * fz;
    hurtAngle = Math.round((Math.atan2(relRight, relFwd) * 180) / Math.PI);
  }
  const ctf = sim.ctf;
  return {
    hp: Math.round(p.hp * 10) / 10,
    maxHp: MAX_HP,
    shield: Math.round(p.shield * 10) / 10,
    maxShield: MAX_SHIELD,
    shieldRegenTimer: tenths(p.shieldRegenTimer),
    shieldCrackTimer: Math.round(p.shieldCrackTimer * 20) / 20,
    crackSerial: p.crackSerial,
    lowHealth: !p.dead && !sim.matchOver && p.hp > 0 && p.hp <= 35,
    introActive: view?.introActive ?? false,
    introSeconds: tenths(view?.introSeconds ?? 0),
    introTotal: view?.introTotal ?? 0,
    cinematicActive: view?.cinematicActive ?? false,
    cinematicSeconds: tenths(view?.cinematicSeconds ?? 0),
    cinematicTotal: view?.cinematicTotal ?? 0,
    cinematicKind: view?.cinematicKind ?? null,
    mode: sim.mode,
    ctfRed: ctf ? ctf.captures.red : 0,
    ctfBlue: ctf ? ctf.captures.blue : 0,
    ctfTarget: ctf ? ctf.target : 3,
    ctfEvent: ctf ? ctf.eventText : "",
    ctfEventSerial: ctf ? ctf.eventSerial : 0,
    ctfEventTeam: ctf ? ctf.eventTeam : null,
    ctfEventTimer: ctf && !sim.matchOver ? tenths(ctf.eventTimer) : 0,
    ctfRedFlag: ctf ? ctf.flags.red.state : "home",
    ctfBlueFlag: ctf ? ctf.flags.blue.state : "home",
    toastSerial: sim.toastSerial,
    toastText: sim.toast ? sim.toast.text : "",
    toastKind: sim.toast ? sim.toast.kind : null,
    toastTimer: sim.toast && !sim.matchOver ? tenths(sim.toast.timer) : 0,
    stats: { ...sim.stats },
    ammo: p.ammo[p.weaponSlot],
    reserve: p.reserve[p.weaponSlot],
    weaponId: weapon.id,
    weaponName: name,
    weaponKicker: kicker,
    reloading: p.reloading,
    reloadProgress: Math.min(1, Math.max(0, reloadProgress)),
    slot: p.weaponSlot + 1,
    team: sim.team,
    location: sim.map.locationAt(p.x, p.y, p.z),
    mapName: sim.map.name,
    zones: sim.map.zones,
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
    specialReadyFlash: p.specialTimer <= 0 ? tenths(p.readyFlash ?? 0) : 0,
    specialActive: p.specialTimer > 0,
    specialTimer: tenths(p.specialTimer),
    specialDuration: special.duration,
    specialSerial: p.specialSerial,
    specialKind: special.kind,
    specialName: special.name,
    specialBanner: special.banner,
    specialRule: special.rule,
    redScore: sim.score.red,
    blueScore: sim.score.blue,
    targetScore: sim.targetScore,
    winner: sim.winner,
    matchOver: sim.matchOver,
    suddenDeath: sim.suddenDeath,
    dead: p.dead,
    respawnTimer: p.dead ? tenths(p.respawnTimer) : 0,
    hurtTimer: p.dead || sim.matchOver ? 0 : Math.round(p.hurtTimer * 20) / 20,
    hurtAngle,
    ...killerFields(p, sim.lastHit),
    emote: p.emote,
    emoteName: p.emote ? emoteById(p.emote)?.name ?? "" : "",
    emoteTimer: p.emote ? tenths(p.emoteTimer) : 0,
    emoteCooldown: tenths(p.emoteCooldown),
    captureSerial: sim.captureFlash ? sim.captureFlash.serial : 0,
    captureDistrict: sim.captureFlash ? sim.captureFlash.label : "",
    captureTimer: sim.captureFlash ? tenths(sim.captureFlash.timer) : 0,
    botReactText: sim.botReact ? sim.botReact.text : "",
    botReactTimer: sim.botReact ? tenths(sim.botReact.timer) : 0,
  };
}

function feedEqual(a: FeedEntry[], b: FeedEntry[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].id !== b[i].id ||
      a[i].line !== b[i].line ||
      a[i].team !== b[i].team ||
      a[i].flair !== b[i].flair ||
      Boolean(a[i].headshot) !== Boolean(b[i].headshot)
    ) {
      return false;
    }
  }
  return true;
}

function hudEqual(a: HudSnapshot, b: HudSnapshot): boolean {
  return (
    a.hp === b.hp &&
    a.maxHp === b.maxHp &&
    a.shield === b.shield &&
    a.maxShield === b.maxShield &&
    a.shieldRegenTimer === b.shieldRegenTimer &&
    a.shieldCrackTimer === b.shieldCrackTimer &&
    a.crackSerial === b.crackSerial &&
    a.lowHealth === b.lowHealth &&
    a.introActive === b.introActive &&
    a.introSeconds === b.introSeconds &&
    a.introTotal === b.introTotal &&
    a.cinematicActive === b.cinematicActive &&
    a.cinematicSeconds === b.cinematicSeconds &&
    a.cinematicTotal === b.cinematicTotal &&
    a.cinematicKind === b.cinematicKind &&
    a.mode === b.mode &&
    a.ctfRed === b.ctfRed &&
    a.ctfBlue === b.ctfBlue &&
    a.ctfTarget === b.ctfTarget &&
    a.ctfEvent === b.ctfEvent &&
    a.ctfEventSerial === b.ctfEventSerial &&
    a.ctfEventTeam === b.ctfEventTeam &&
    a.ctfEventTimer === b.ctfEventTimer &&
    a.ctfRedFlag === b.ctfRedFlag &&
    a.ctfBlueFlag === b.ctfBlueFlag &&
    a.toastSerial === b.toastSerial &&
    a.toastText === b.toastText &&
    a.toastKind === b.toastKind &&
    (a.toastTimer > 0) === (b.toastTimer > 0) &&
    a.stats.shotsFired === b.stats.shotsFired &&
    a.stats.shotsHit === b.stats.shotsHit &&
    a.stats.headshots === b.stats.headshots &&
    a.stats.damageDealt === b.stats.damageDealt &&
    a.stats.deaths === b.stats.deaths &&
    a.stats.cashPickups === b.stats.cashPickups &&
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
    a.mapName === b.mapName &&
    a.zones === b.zones &&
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
    a.specialReadyFlash === b.specialReadyFlash &&
    a.specialActive === b.specialActive &&
    a.specialTimer === b.specialTimer &&
    a.specialSerial === b.specialSerial &&
    a.redScore === b.redScore &&
    a.blueScore === b.blueScore &&
    a.targetScore === b.targetScore &&
    a.winner === b.winner &&
    a.matchOver === b.matchOver &&
    a.suddenDeath === b.suddenDeath &&
    a.dead === b.dead &&
    a.respawnTimer === b.respawnTimer &&
    a.hurtTimer === b.hurtTimer &&
    a.hurtAngle === b.hurtAngle &&
    a.killedBy === b.killedBy &&
    a.killedWith === b.killedWith &&
    a.killerAngle === b.killerAngle &&
    a.emote === b.emote &&
    a.emoteName === b.emoteName &&
    a.emoteTimer === b.emoteTimer &&
    a.emoteCooldown === b.emoteCooldown &&
    a.captureSerial === b.captureSerial &&
    a.captureDistrict === b.captureDistrict &&
    a.captureTimer === b.captureTimer &&
    a.botReactText === b.botReactText &&
    a.botReactTimer === b.botReactTimer &&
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
export function pulseHit(kind: HitKind, headshot = false): void {
  hitSnapshot = { id: hitSnapshot.id + 1, kind, headshot };
  for (const listener of hitListeners) listener();
}

export function resetHits(): void {
  hitSnapshot = { id: 0, kind: "hit", headshot: false };
  damageSnapshot = INITIAL_DAMAGE;
  knockoutPulse = INITIAL_KNOCKOUT_PULSE;
  for (const listener of hitListeners) listener();
  for (const listener of damageListeners) listener();
  for (const listener of knockoutPulseListeners) listener();
}

/** Run 2.13: event-driven comic word + screen flash for the player's own knockouts. */
let knockoutPulse: KnockoutPulseSnapshot = { id: 0, word: "", seconds: 0 };
const INITIAL_KNOCKOUT_PULSE: KnockoutPulseSnapshot = { id: 0, word: "", seconds: 0 };
const knockoutPulseListeners = new Set<Listener>();

export function pulseKnockoutPulse(word: string, seconds: number): void {
  knockoutPulse = { id: knockoutPulse.id + 1, word, seconds };
  for (const listener of knockoutPulseListeners) listener();
}

export function subscribeKnockoutPulse(listener: Listener): () => void {
  knockoutPulseListeners.add(listener);
  return () => knockoutPulseListeners.delete(listener);
}

export function getKnockoutPulse(): KnockoutPulseSnapshot {
  return knockoutPulse;
}

export function subscribeHits(listener: Listener): () => void {
  hitListeners.add(listener);
  return () => hitListeners.delete(listener);
}

export function getHitSnapshot(): HitSnapshot {
  return hitSnapshot;
}

/** Damage events on the player (split shield / health numbers, shield crack, red vignette). */
export function pulseDamage(d: { shield: number; health: number; headshot: boolean; fatal: boolean }): void {
  damageSnapshot = { id: damageSnapshot.id + 1, shield: d.shield, health: d.health, headshot: d.headshot, fatal: d.fatal };
  for (const listener of damageListeners) listener();
}

export function subscribeDamage(listener: Listener): () => void {
  damageListeners.add(listener);
  return () => damageListeners.delete(listener);
}

export function getDamageSnapshot(): DamageSnapshot {
  return damageSnapshot;
}

