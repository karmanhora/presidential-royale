import { useSyncExternalStore } from "react";
import {
  computePayout,
  dayKey,
  dailyRotation,
  levelFromXp,
  passTierFromXp,
  PASS_TRACK,
  type PayoutInput,
  type PayoutLine,
  type PayoutResult,
  type PassReward,
} from "../data/economy";
import { DEFAULT_EMOTE, STARTER_EMOTES, type EmoteId } from "../data/emotes";
import { shopItem, SHOP_ITEMS, STARTER_ITEMS, type ShopCategory, type ShopItem } from "../data/shop";

/**
 * Player campaign profile: Campaign Cash, XP/level, owned cosmetics, equipped slots, Campaign
 * Trail Pass progress and the daily first-match stamp. Persisted in localStorage under a
 * versioned key; every read is sanitised so older or hand-edited saves migrate safely.
 */

export const PROFILE_STORAGE_KEY = "rvd.profile.v1";
export const PROFILE_VERSION = 1;

export interface EquippedCosmetics {
  emote: EmoteId;
  weaponSkin: string | null;
  suit: string | null;
  tie: string | null;
  hat: string | null;
  backBling: string | null;
  banner: string | null;
  /** Run 2.8: sprint/slide trail and knockout burst (owned starter items by default). */
  trail: string | null;
  ko: string | null;
}

export interface ProfileState {
  version: number;
  xp: number;
  cash: number;
  /** Premium currency. Display only in this build: no purchase flow exists. */
  donorDollars: number;
  owned: string[];
  equipped: EquippedCosmetics;
  /** Campaign Trail Pass XP: equals lifetime match XP. */
  passXp: number;
  /** Claimed free-track tiers (1..30). */
  passClaimed: number[];
  /** YYYY-MM-DD of the last daily first-match bonus, or null. */
  lastDaily: string | null;
  matches: number;
  wins: number;
  lifetime: { cash: number; xp: number };
  createdAt: number;
}

export interface MatchSummary {
  won: boolean;
  lines: PayoutLine[];
  cash: number;
  xp: number;
  levelBefore: number;
  levelAfter: number;
  titleBefore: string;
  titleAfter: string;
  /** True when the payout crossed a new title threshold (every 5 levels). */
  titleUnlocked: boolean;
  passTierBefore: number;
  passTierAfter: number;
  passXp: number;
  tierProgress: number;
  dailyFirst: boolean;
  totals: { cash: number; xp: number };
  at: number;
}

export type BuyResult =
  | { ok: true; item: ShopItem; balance: number }
  | { ok: false; reason: "unknown" | "owned" | "poor" | "premium"; item?: ShopItem };

export type ClaimResult =
  | { ok: true; tier: number; reward: PassReward; label: string }
  | { ok: false; reason: "tier" | "locked" | "claimed" };

const EQUIP_SLOT: Record<ShopCategory, keyof EquippedCosmetics> = {
  emotes: "emote",
  "weapon-skins": "weaponSkin",
  suits: "suit",
  ties: "tie",
  hats: "hat",
  "back-bling": "backBling",
  banners: "banner",
  trails: "trail",
  ko: "ko",
};

/** Run 2.8 starter items (emotes, trail, KO effect) are owned even though their price is 0. */
const STARTER_ITEM_SET: ReadonlySet<string> = new Set(STARTER_ITEMS);
const STARTER_EMOTE_SET: ReadonlySet<string> = new Set(STARTER_EMOTES);

function defaultProfile(): ProfileState {
  return {
    version: PROFILE_VERSION,
    xp: 0,
    cash: 0,
    donorDollars: 0,
    owned: [...STARTER_ITEMS],
    equipped: {
      emote: DEFAULT_EMOTE,
      weaponSkin: null,
      suit: null,
      tie: null,
      hat: null,
      backBling: null,
      banner: null,
      trail: STARTER_ITEMS.includes("trail-confetti") ? "trail-confetti" : null,
      ko: STARTER_ITEMS.includes("ko-starburst") ? "ko-starburst" : null,
    },
    passXp: 0,
    passClaimed: [],
    lastDaily: null,
    matches: 0,
    wins: 0,
    lifetime: { cash: 0, xp: 0 },
    createdAt: Date.now(),
  };
}

function wholeNumber(value: unknown, fallback = 0, max = 100_000_000): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(0, Math.floor(n)));
}

function ownedItem(id: string): ShopItem | undefined {
  const item = shopItem(id);
  if (!item || item.premiumOnly) return undefined;
  // Free items are ownable only when they are starters (starter emotes, trail confetti, starburst KO).
  return item.price > 0 || item.starter === true || STARTER_ITEM_SET.has(id) || STARTER_EMOTE_SET.has(id) ? item : undefined;
}

/** Field-by-field migration from any stored shape (older version, missing fields, bad types). */
function sanitize(raw: unknown): ProfileState {
  const base = defaultProfile();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Record<string, unknown>;

  // Unknown future versions keep every field they share with v1 and fall back per field.
  const owned = new Set<string>(STARTER_ITEMS);
  if (Array.isArray(r.owned)) {
    for (const id of r.owned) {
      if (typeof id === "string" && ownedItem(id)) owned.add(id);
    }
  }

  const eqRaw = (r.equipped && typeof r.equipped === "object" ? r.equipped : {}) as Record<string, unknown>;
  const pickEquipped = (slot: keyof EquippedCosmetics, value: unknown): string | null => {
    if (typeof value !== "string") return null;
    const item = ownedItem(value);
    if (!item || !owned.has(value)) return null;
    if (EQUIP_SLOT[item.category] !== slot) return null;
    return value;
  };
  const emote = pickEquipped("emote", eqRaw.emote);
  const equipped: EquippedCosmetics = {
    emote: (emote as EmoteId | null) ?? DEFAULT_EMOTE,
    weaponSkin: pickEquipped("weaponSkin", eqRaw.weaponSkin),
    suit: pickEquipped("suit", eqRaw.suit),
    tie: pickEquipped("tie", eqRaw.tie),
    hat: pickEquipped("hat", eqRaw.hat),
    backBling: pickEquipped("backBling", eqRaw.backBling),
    banner: pickEquipped("banner", eqRaw.banner),
    trail: pickEquipped("trail", eqRaw.trail) ?? (owned.has("trail-confetti") ? "trail-confetti" : null),
    ko: pickEquipped("ko", eqRaw.ko) ?? (owned.has("ko-starburst") ? "ko-starburst" : null),
  };

  const claimed = new Set<number>();
  if (Array.isArray(r.passClaimed)) {
    for (const t of r.passClaimed) {
      const n = Number(t);
      if (Number.isInteger(n) && n >= 1 && n <= PASS_TRACK.length) claimed.add(n);
    }
  }

  const lifetimeRaw = (r.lifetime && typeof r.lifetime === "object" ? r.lifetime : {}) as Record<string, unknown>;
  const lastDaily = typeof r.lastDaily === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.lastDaily) ? r.lastDaily : null;

  return {
    version: PROFILE_VERSION,
    xp: wholeNumber(r.xp),
    cash: wholeNumber(r.cash),
    donorDollars: wholeNumber(r.donorDollars, 0, 1_000_000),
    owned: [...owned],
    equipped,
    passXp: wholeNumber(r.passXp ?? r.xp),
    passClaimed: [...claimed].sort((a, b) => a - b),
    lastDaily,
    matches: wholeNumber(r.matches),
    wins: wholeNumber(r.wins),
    lifetime: {
      cash: wholeNumber(lifetimeRaw.cash),
      xp: wholeNumber(lifetimeRaw.xp),
    },
    createdAt: wholeNumber(r.createdAt, Date.now(), Number.MAX_SAFE_INTEGER) || Date.now(),
  };
}

function readStored(): ProfileState {
  try {
    const stored = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!stored) return defaultProfile();
    return sanitize(JSON.parse(stored));
  } catch {
    return defaultProfile();
  }
}

let state: ProfileState = typeof window === "undefined" ? defaultProfile() : readStored();
let lastMatch: MatchSummary | null = null;
const listeners = new Set<() => void>();

function persist(): void {
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage can be blocked (private mode, quota). The session still plays with live state.
  }
}

function emit(): void {
  for (const listener of listeners) listener();
}

function commit(next: ProfileState): void {
  state = next;
  persist();
  emit();
}

export function getProfile(): ProfileState {
  return state;
}

export function getLastMatch(): MatchSummary | null {
  return lastMatch;
}

export function subscribeProfile(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** React hook: re-renders when the profile changes. */
export function useProfile(): ProfileState {
  return useSyncExternalStore(subscribeProfile, getProfile, getProfile);
}

export function todayKey(now = new Date()): string {
  return dayKey(now);
}

/** Today's "TODAY'S RALLY" row: 3 featured items seeded by the local calendar date. */
export function dailyRow(now = new Date()): ShopItem[] {
  const ids = dailyRotation(dayKey(now), SHOP_ITEMS);
  return ids.map((id) => shopItem(id)).filter((item): item is ShopItem => item !== undefined);
}

export function ownsItem(profile: ProfileState, itemId: string): boolean {
  return profile.owned.includes(itemId);
}

export function isEquipped(profile: ProfileState, itemId: string): boolean {
  const item = shopItem(itemId);
  if (!item) return false;
  return profile.equipped[EQUIP_SLOT[item.category]] === itemId;
}

export function equippedSlotFor(category: ShopCategory): keyof EquippedCosmetics {
  return EQUIP_SLOT[category];
}

/** Buy one item with Campaign Cash. Nothing is deducted unless the purchase succeeds. */
export function buyItem(itemId: string): BuyResult {
  const item = shopItem(itemId);
  if (!item) return { ok: false, reason: "unknown" };
  if (item.premiumOnly) return { ok: false, reason: "premium", item };
  if (state.owned.includes(itemId)) return { ok: false, reason: "owned", item };
  if (state.cash < item.price) return { ok: false, reason: "poor", item };
  const balance = state.cash - item.price;
  commit({ ...state, cash: balance, owned: [...state.owned, itemId] });
  return { ok: true, item, balance };
}

/** Equip an owned item. A second call on an equipped non-emote slot unequips it. */
export function equipItem(itemId: string): boolean {
  const item = ownedItem(itemId);
  if (!item || !state.owned.includes(itemId)) return false;
  const slot = EQUIP_SLOT[item.category];
  if (slot === "emote") {
    commit({ ...state, equipped: { ...state.equipped, emote: itemId as EmoteId } });
    return true;
  }
  const next = state.equipped[slot] === itemId ? null : itemId;
  commit({ ...state, equipped: { ...state.equipped, [slot]: next } });
  return true;
}

/** Run 2.8 Locker: take one item off a slot (emotes fall back to the default emote). */
export function clearSlot(category: ShopCategory): boolean {
  const slot = EQUIP_SLOT[category];
  if (slot === "emote") {
    if (state.equipped.emote === DEFAULT_EMOTE) return false;
    commit({ ...state, equipped: { ...state.equipped, emote: DEFAULT_EMOTE } });
    return true;
  }
  if (state.equipped[slot] === null) return false;
  commit({ ...state, equipped: { ...state.equipped, [slot]: null } });
  return true;
}

/** Claim a reached free-track pass tier. */
export function claimPassTier(tier: number): ClaimResult {
  const stop = PASS_TRACK.find((entry) => entry.tier === tier);
  if (!stop) return { ok: false, reason: "tier" };
  if (state.passClaimed.includes(tier)) return { ok: false, reason: "claimed" };
  if (passTierFromXp(state.passXp) < tier) return { ok: false, reason: "locked" };
  const reward = stop.free;
  const next: ProfileState = {
    ...state,
    passClaimed: [...state.passClaimed, tier].sort((a, b) => a - b),
  };
  if (reward.kind === "cash") {
    next.cash = state.cash + reward.amount;
    next.lifetime = { ...state.lifetime, cash: state.lifetime.cash + reward.amount };
  } else if (reward.kind === "item") {
    if (!state.owned.includes(reward.itemId)) next.owned = [...state.owned, reward.itemId];
  }
  commit(next);
  const item = reward.kind === "item" ? shopItem(reward.itemId) : undefined;
  const label =
    reward.kind === "cash"
      ? `${reward.amount} Campaign Cash`
      : reward.kind === "item"
        ? `${item?.name ?? reward.itemId} unlocked`
        : reward.kind === "dd"
          ? `${reward.amount} Donor Dollars`
          : reward.label;
  return { ok: true, tier, reward, label };
}

/**
 * Settle a finished match: Campaign Cash, XP, level-ups and pass XP in one atomic update.
 * The daily first-match bonus is decided here from the local calendar date.
 */
export function recordMatch(input: PayoutInput, now = new Date()): MatchSummary {
  const today = dayKey(now);
  const dailyFirst = input.dailyFirst && state.lastDaily !== today;
  const payout: PayoutResult = computePayout({ ...input, dailyFirst });
  const levelBefore = levelFromXp(state.xp);
  const levelAfter = levelFromXp(state.xp + payout.xp);
  const titleBefore = levelBefore.title;
  const titleAfter = levelAfter.title;
  const passXp = state.passXp + payout.xp;
  const summary: MatchSummary = {
    won: input.won,
    lines: payout.lines,
    cash: payout.cash,
    xp: payout.xp,
    levelBefore: levelBefore.level,
    levelAfter: levelAfter.level,
    titleBefore,
    titleAfter,
    titleUnlocked: levelAfter.level > levelBefore.level && titleAfter !== titleBefore,
    passTierBefore: passTierFromXp(state.passXp),
    passTierAfter: passTierFromXp(passXp),
    passXp,
    tierProgress: passXp >= PASS_TRACK.length * 1000 ? 1000 : passXp % 1000,
    dailyFirst,
    totals: { cash: state.cash + payout.cash, xp: state.xp + payout.xp },
    at: Date.now(),
  };
  lastMatch = summary;
  commit({
    ...state,
    xp: state.xp + payout.xp,
    cash: state.cash + payout.cash,
    passXp,
    lastDaily: dailyFirst ? today : state.lastDaily,
    matches: state.matches + 1,
    wins: state.wins + (input.won ? 1 : 0),
    lifetime: { cash: state.lifetime.cash + payout.cash, xp: state.lifetime.xp + payout.xp },
  });
  return summary;
}

// ---------------------------------------------------------------------------
// QA / debug hooks (window.__RVD_PROFILE__)
// ---------------------------------------------------------------------------

export interface ProfileDebugApi {
  get(): ProfileState;
  lastMatch(): MatchSummary | null;
  /** Replace fields for screenshots and probes (persists immediately). */
  seed(partial: Partial<ProfileState>): ProfileState;
  grant(cash: number, xp: number): ProfileState;
  setCash(cash: number): ProfileState;
  setXp(xp: number): ProfileState;
  setPassXp(passXp: number): ProfileState;
  buy(itemId: string): BuyResult;
  equip(itemId: string): boolean;
  claim(tier: number): ClaimResult;
  recordMatch(input: PayoutInput): MatchSummary;
  reset(): ProfileState;
  dailyRow(): string[];
}

export const profileDebug: ProfileDebugApi = {
  get: () => state,
  lastMatch: () => lastMatch,
  seed(partial) {
    const merged = sanitize({ ...state, ...partial });
    commit(merged);
    return state;
  },
  grant(cash, xp) {
    commit({ ...state, cash: state.cash + Math.max(0, Math.floor(cash)), xp: state.xp + Math.max(0, Math.floor(xp)) });
    return state;
  },
  setCash(cash) {
    commit({ ...state, cash: Math.max(0, Math.floor(cash)) });
    return state;
  },
  setXp(xp) {
    const value = Math.max(0, Math.floor(xp));
    commit({ ...state, xp: value, passXp: value });
    return state;
  },
  setPassXp(passXp) {
    commit({ ...state, passXp: Math.max(0, Math.floor(passXp)) });
    return state;
  },
  buy: buyItem,
  equip: equipItem,
  claim: claimPassTier,
  recordMatch,
  reset() {
    lastMatch = null;
    commit(defaultProfile());
    return state;
  },
  dailyRow: () => dailyRow().map((item) => item.id),
};

if (typeof window !== "undefined") {
  (window as unknown as { __RVD_PROFILE__?: ProfileDebugApi }).__RVD_PROFILE__ = profileDebug;
}
