/**
 * Campaign economy: earn rates, XP/levels, the Campaign Trail Pass track and the daily rotation.
 * Everything here is pure data and pure functions so the profile store, the UI and the probes
 * all agree on one set of numbers.
 */
import { PICKUPS } from "../game/pickups";

/** Earn table (Campaign Cash / XP). Every match is settled once, when it ends. */
export const EARN = {
  matchComplete: { cash: 100, xp: 200 },
  win: { cash: 100, xp: 150 },
  ko: { cash: 10, xp: 25 },
  memeKo: { cash: 20, xp: 40 },
  districtCapture: { cash: 25, xp: 50 },
  dailyFirstMatch: { cash: 150, xp: 0 },
} as const;

export interface PayoutLine {
  key: string;
  label: string;
  detail: string;
  cash: number;
  xp: number;
}

export interface PayoutInput {
  won: boolean;
  kos: number;
  memeKos: number;
  captures: number;
  /** Run 2.8: Campaign Cash drops collected on the map this match. */
  cashDrops?: number;
  dailyFirst: boolean;
}

export interface PayoutResult {
  lines: PayoutLine[];
  cash: number;
  xp: number;
}

export function computePayout(input: PayoutInput): PayoutResult {
  const lines: PayoutLine[] = [
    {
      key: "complete",
      label: "Match complete",
      detail: "Both candidates finished the round",
      cash: EARN.matchComplete.cash,
      xp: EARN.matchComplete.xp,
    },
  ];
  if (input.won) {
    lines.push({ key: "win", label: "Victory bonus", detail: "You took the map", cash: EARN.win.cash, xp: EARN.win.xp });
  }
  if (input.kos > 0) {
    lines.push({
      key: "ko",
      label: `Knockouts × ${input.kos}`,
      detail: `${EARN.ko.cash} CC · ${EARN.ko.xp} XP each`,
      cash: input.kos * EARN.ko.cash,
      xp: input.kos * EARN.ko.xp,
    });
  }
  if (input.memeKos > 0) {
    lines.push({
      key: "memeko",
      label: `Meme knockouts × ${input.memeKos}`,
      detail: `${EARN.memeKo.cash} CC · ${EARN.memeKo.xp} XP each`,
      cash: input.memeKos * EARN.memeKo.cash,
      xp: input.memeKos * EARN.memeKo.xp,
    });
  }
  if (input.captures > 0) {
    lines.push({
      key: "capture",
      label: `District captures × ${input.captures}`,
      detail: `${EARN.districtCapture.cash} CC · ${EARN.districtCapture.xp} XP each`,
      cash: input.captures * EARN.districtCapture.cash,
      xp: input.captures * EARN.districtCapture.xp,
    });
  }
  const cashDrops = input.cashDrops ?? 0;
  if (cashDrops > 0) {
    lines.push({
      key: "cashdrop",
      label: `Cash drops × ${cashDrops}`,
      detail: `${PICKUPS.cash} CC · ${PICKUPS.cashXp} XP each`,
      cash: cashDrops * PICKUPS.cash,
      xp: cashDrops * PICKUPS.cashXp,
    });
  }
  if (input.dailyFirst) {
    lines.push({
      key: "daily",
      label: "First match of the day",
      detail: "Daily rally bonus",
      cash: EARN.dailyFirstMatch.cash,
      xp: EARN.dailyFirstMatch.xp,
    });
  }
  let cash = 0;
  let xp = 0;
  for (const line of lines) {
    cash += line.cash;
    xp += line.xp;
  }
  return { lines, cash, xp };
}

// ---------------------------------------------------------------------------
// XP and levels
// ---------------------------------------------------------------------------

export const LEVEL_CAP = 50;

/** XP needed to advance from `level` to `level + 1`. Level N needs 500 + (N - 1) * 250. */
export function xpToNext(level: number): number {
  return 500 + (Math.max(1, level) - 1) * 250;
}

export interface LevelInfo {
  level: number;
  /** XP earned inside the current level. */
  into: number;
  /** XP the current level needs in total (equals into at the cap). */
  need: number;
  /** Total XP where the current level starts. */
  floor: number;
  /** True once the display cap (50) is reached. */
  capped: boolean;
  title: string;
}

export const LEVEL_TITLES: readonly { from: number; title: string; line: string }[] = [
  { from: 1, title: "Intern", line: "First to the coffee run." },
  { from: 5, title: "Staffer", line: "Knows where the clipboards live." },
  { from: 10, title: "Mayor", line: "Runs the town. Mostly." },
  { from: 15, title: "Governor", line: "The state is listening." },
  { from: 20, title: "Senator", line: "The floor is yours." },
  { from: 25, title: "President", line: "Hail to the chief." },
];

export function titleForLevel(level: number): string {
  let title = LEVEL_TITLES[0].title;
  for (const entry of LEVEL_TITLES) {
    if (level >= entry.from) title = entry.title;
  }
  return title;
}

/** Next title unlock (level) or null at the top. */
export function nextTitleAt(level: number): { level: number; title: string } | null {
  for (const entry of LEVEL_TITLES) {
    if (entry.from > level) return { level: entry.from, title: entry.title };
  }
  return null;
}

/** Walk the curve: level starts at 1 with 0 XP, advances while `xp` covers the level need. */
export function levelFromXp(xp: number): LevelInfo {
  const total = Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0));
  let level = 1;
  let floor = 0;
  while (level < LEVEL_CAP) {
    const need = xpToNext(level);
    if (total < floor + need) {
      return { level, into: total - floor, need, floor, capped: false, title: titleForLevel(level) };
    }
    floor += need;
    level++;
  }
  return { level: LEVEL_CAP, into: 1, need: 1, floor, capped: true, title: titleForLevel(LEVEL_CAP) };
}

/** Total XP needed to reach a level (level 1 = 0). */
export function xpForLevel(level: number): number {
  let floor = 0;
  for (let l = 1; l < Math.min(LEVEL_CAP, Math.max(1, level)); l++) floor += xpToNext(l);
  return floor;
}

// ---------------------------------------------------------------------------
// Campaign Trail Pass
// ---------------------------------------------------------------------------

export const PASS_TIERS = 30;
export const PASS_XP_PER_TIER = 1000;
/** One tier is worth 9 electoral votes: tier 30 completes the Road to 270. */
export const PASS_EV_PER_TIER = 9;
export const PASS_EV_TOTAL = PASS_TIERS * PASS_EV_PER_TIER;

export type PassReward =
  | { kind: "cash"; amount: number }
  | { kind: "item"; itemId: string }
  | { kind: "dd"; amount: number }
  | { kind: "preview"; itemId: string; label: string };

export interface PassStop {
  tier: number;
  name: string;
  ev: number;
  free: PassReward;
  premium: PassReward;
}

const STOPS: readonly string[] = [
  "Des Moines, IA",
  "Manchester, NH",
  "Columbia, SC",
  "Reno, NV",
  "Austin, TX",
  "Columbus, OH",
  "Miami, FL",
  "Denver, CO",
  "Raleigh, NC",
  "Milwaukee, WI",
  "Tampa, FL",
  "Phoenix, AZ",
  "Pittsburgh, PA",
  "Duluth, MN",
  "Omaha, NE",
  "Boise, ID",
  "Little Rock, AR",
  "Frankfort, KY",
  "Charleston, WV",
  "Wichita, KS",
  "Portland, OR",
  "Albuquerque, NM",
  "Sioux Falls, SD",
  "Providence, RI",
  "Billings, MT",
  "Concord, VT",
  "Wilmington, DE",
  "Anchorage, AK",
  "Cheyenne, WY",
  "Washington, D.C.",
];

const FREE_CASH: Record<number, number> = {
  1: 50, 2: 50, 3: 75, 4: 75, 5: 100, 6: 75, 7: 75, 9: 100, 10: 150, 11: 75,
  12: 100, 13: 100, 14: 125, 15: 150, 17: 125, 18: 125, 19: 150, 20: 150, 21: 100,
  22: 150, 23: 150, 24: 125, 25: 200, 26: 150, 27: 175, 28: 200, 29: 250,
};

function freeReward(tier: number): PassReward {
  if (tier === 8) return { kind: "item", itemId: "banner-rally-poster" };
  if (tier === 16) return { kind: "item", itemId: "concession-speech" };
  if (tier === PASS_TIERS) return { kind: "item", itemId: "skin-newsprint" };
  return { kind: "cash", amount: FREE_CASH[tier] ?? 100 };
}

function premiumReward(tier: number): PassReward {
  if (tier === 12) return { kind: "preview", itemId: "premium-golden-era", label: "Golden Era suit" };
  if (tier === 24) return { kind: "preview", itemId: "premium-telephone", label: "Telephone Town Hall emote" };
  const amount = tier === PASS_TIERS ? 150 : tier > 20 ? 75 : tier > 10 ? 50 : 25;
  return { kind: "dd", amount };
}

export const PASS_TRACK: readonly PassStop[] = STOPS.map((name, index) => {
  const tier = index + 1;
  return { tier, name, ev: tier * PASS_EV_PER_TIER, free: freeReward(tier), premium: premiumReward(tier) };
});

/** Tier reached from pass XP: 1..30; tier n starts at (n - 1) * 1000 XP. */
export function passTierFromXp(passXp: number): number {
  const total = Math.max(0, Math.floor(Number.isFinite(passXp) ? passXp : 0));
  return Math.min(PASS_TIERS, Math.floor(total / PASS_XP_PER_TIER) + 1);
}

export interface PassProgress {
  tier: number;
  /** XP inside the current tier (0..1000). */
  into: number;
  need: number;
  /** True when all 30 tiers are reached. */
  complete: boolean;
  /** Electoral votes earned so far (tier × 9, 270 at the top). */
  ev: number;
}

export function passProgress(passXp: number): PassProgress {
  const total = Math.max(0, Math.floor(Number.isFinite(passXp) ? passXp : 0));
  const tier = passTierFromXp(total);
  // Stop 30 is reached at 29,000 XP (tier n starts at (n - 1) * 1000), so reaching tier 30 also
  // completes the Road to 270: the claim gate and the 270 EV total share one threshold.
  const complete = tier >= PASS_TIERS;
  return {
    tier,
    into: complete ? PASS_XP_PER_TIER : total % PASS_XP_PER_TIER,
    need: PASS_XP_PER_TIER,
    complete,
    ev: complete ? PASS_EV_TOTAL : Math.min(PASS_EV_TOTAL, (tier - 1) * PASS_EV_PER_TIER + Math.floor(((total % PASS_XP_PER_TIER) / PASS_XP_PER_TIER) * PASS_EV_PER_TIER)),
  };
}

// ---------------------------------------------------------------------------
// Daily rotation ("TODAY'S RALLY"): 3 items, seeded by the calendar date
// ---------------------------------------------------------------------------

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, "0");
  const d = `${date.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function lcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Pick 3 featured items for the day: one item from each of three different categories, chosen
 * by a PRNG seeded with the date string (same day = same row on every device). Never includes
 * the free starter emotes and never repeats an item inside the row.
 */
export function dailyRotation(day: string, pool: readonly { id: string; category: string; price: number }[]): string[] {
  const rnd = lcg(hashSeed(`rally|${day}`));
  const sellable = pool.filter((item) => item.price > 0);
  const byCategory = new Map<string, string[]>();
  for (const item of sellable) {
    const list = byCategory.get(item.category) ?? [];
    list.push(item.id);
    byCategory.set(item.category, list);
  }
  const categories = [...byCategory.keys()];
  // Rotate which categories appear first so the row changes shape across days too.
  const offset = Math.floor(rnd() * categories.length);
  const ordered = [...categories.slice(offset), ...categories.slice(0, offset)];
  const picked: string[] = [];
  for (const category of ordered) {
    if (picked.length >= 3) break;
    const list = byCategory.get(category) ?? [];
    if (list.length === 0) continue;
    picked.push(list[Math.floor(rnd() * list.length)]);
  }
  // Shuffle the row order with the same seed.
  for (let i = picked.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [picked[i], picked[j]] = [picked[j], picked[i]];
  }
  return picked;
}
