import cosmeticsRaw from "../game/cosmetics/cosmetics.json";
import type {
  CosmeticsData,
  SuitDef,
  TiePattern,
  WeaponSkinDef,
} from "../game/cosmetics/cosmetics";
import { EMOTES, emoteById, type EmoteDef } from "./emotes";
import type { Rarity } from "./rarity";
import { rarityFromName } from "./rarity";

export const COSMETICS = cosmeticsRaw as unknown as CosmeticsData;

export type ShopCategory =
  | "emotes"
  | "weapon-skins"
  | "suits"
  | "ties"
  | "hats"
  | "back-bling"
  | "banners"
  | "trails"
  | "ko";

export interface CategoryDef {
  id: ShopCategory;
  label: string;
  kicker: string;
}

export const SHOP_CATEGORIES: readonly CategoryDef[] = [
  { id: "emotes", label: "Emotes", kicker: "Taunt wheel · T + number" },
  { id: "weapon-skins", label: "Weapon Skins", kicker: "Finish only · no stat change" },
  { id: "suits", label: "Suits", kicker: "Wardrobe · team trim stays" },
  { id: "ties", label: "Ties", kicker: "Pattern on the centre line" },
  { id: "hats", label: "Hats", kicker: "Headwear · team colours" },
  { id: "back-bling", label: "Back Bling", kicker: "Back racks · team trim" },
  { id: "banners", label: "Banners", kicker: "Nameplate · KO feed flair" },
  { id: "trails", label: "Trails", kicker: "Sprint ribbon · cosmetic only" },
  { id: "ko", label: "KO Effects", kicker: "Knockout burst · cosmetic only" },
];

/** Category jump chips on the store nav: one per section heading, in page order. */
export const SHOP_SECTIONS: readonly { id: ShopCategory; label: string }[] = [
  { id: "emotes", label: "Emotes" },
  { id: "weapon-skins", label: "Weapon Skins" },
  { id: "suits", label: "Suits & Ties" },
  { id: "hats", label: "Hats & Bling" },
  { id: "banners", label: "Banners" },
  { id: "trails", label: "Trails" },
  { id: "ko", label: "KO Effects" },
];

/** Run 2.8 trail cosmetics: a ribbon behind a sprinting or sliding operative. */
export type TrailKind = "confetti" | "sparkler" | "stardust" | "rally-ribbon";
/** Run 2.8 knockout effects: the burst that plays on the player's knockouts. */
export type KoEffectKind = "starburst" | "gavel" | "fireworks" | "gold-burst";

/** Procedural hat models (src/game/cosmetics/accessories.ts). */
export type HatKind = "campaign-cap" | "hard-hat" | "ranger-hat" | "top-hat";
/** Procedural back-bling models (src/game/cosmetics/accessories.ts). */
export type BackBlingKind = "ballot-box" | "pennant" | "boombox" | "briefcase";

/** Rarity weights for random bot cosmetics: common goods show up far more often. */
export const RARITY_WEIGHT: Record<Rarity, number> = {
  starter: 1,
  common: 6,
  rare: 3,
  legendary: 1,
};

export interface BannerDef {
  slug: string;
  file: string;
}

export const BANNERS: Record<string, BannerDef> = {
  "banner-ballot-paper": { slug: "ballot_paper", file: "cosmetics/banners/ballot_paper.svg" },
  "banner-breaking-news": { slug: "breaking_news", file: "cosmetics/banners/breaking_news.svg" },
  "banner-rally-poster": { slug: "rally_poster", file: "cosmetics/banners/rally_poster.svg" },
  "banner-redacted-file": { slug: "redacted_file", file: "cosmetics/banners/redacted_file.svg" },
  "banner-confetti-burst": { slug: "confetti_burst", file: "cosmetics/banners/confetti_burst.svg" },
  "banner-marble-plaque": { slug: "marble_plaque", file: "cosmetics/banners/marble_plaque.svg" },
};

export type WeaponSkinKey = "newsprint" | "camo" | "glitter-confetti" | "gold-standard";

export interface ShopItem {
  id: string;
  category: ShopCategory;
  name: string;
  rarity: Rarity;
  /** Campaign Cash price. Starter emotes are 0 and owned from the first launch. */
  price: number;
  blurb: string;
  /** Short note printed on the placard. */
  note: string;
  /** Emote items. */
  emote?: EmoteDef;
  /** Weapon-skin items. Camo resolves to the wearer's team variant. */
  skinKey?: WeaponSkinKey;
  /** Suit items (an entry of cosmetics.json suits). */
  suit?: SuitDef;
  /** Tie items. */
  tie?: TiePattern;
  /** Hat items (procedural headwear, painted in team colours). */
  hat?: HatKind;
  /** Back-bling items (procedural back racks, painted in team colours). */
  backBling?: BackBlingKind;
  /** Banner items. */
  banner?: BannerDef;
  /** Run 2.8 trail items. */
  trail?: TrailKind;
  /** Run 2.8 knockout effect items. */
  ko?: KoEffectKind;
  /** Short KO feed flair tag for banner items (shown on knockout feed lines the wearer scores). */
  flair?: string;
  /** Owned from the first launch even though the price is 0 (starter emotes, trail and KO). */
  starter?: boolean;
  /** Campaign Trail Pass premium preview only; never purchasable. */
  premiumOnly?: boolean;
}

function skinDef(id: string): WeaponSkinDef {
  const def = COSMETICS.weaponSkins.find((s) => s.id === id);
  if (!def) throw new Error(`cosmetics.json is missing weapon skin ${id}`);
  return def;
}

function suitDef(id: string): SuitDef {
  const def = COSMETICS.suits.find((s) => s.id === id);
  if (!def) throw new Error(`cosmetics.json is missing suit ${id}`);
  return def;
}

/** Shop copy and Campaign Cash prices for the wardrobe suits (keyed by cosmetics.json suit id).
 * Prices sit in the 200-600 band the shop spec asks for, independent of the source prices. */
const SUIT_COPY: Record<string, { blurb: string; note: string; price: number }> = {
  debate_night: { blurb: "Charcoal worsted for the podium lights.", note: "Team tie · no stat change", price: 250 },
  cream_linen: { blurb: "A summer on the trail, pressed.", note: "Team tie · no stat change", price: 300 },
  golf_club: { blurb: "Green jacket, khaki trousers, zero lobbyists.", note: "Team tie · no stat change", price: 350 },
  pinstripe_boss: { blurb: "Thin chalk stripes. Thick skin.", note: "Pinstripe · team tie", price: 450 },
  midnight_tux: { blurb: "For the inaugural ball, or a filibuster.", note: "Bow tie · team trim", price: 550 },
  velvet_rally: { blurb: "The lights go down. The velvet goes on.", note: "Legendary cut · bright tie", price: 600 },
};

const items: ShopItem[] = [];

for (const emote of EMOTES) {
  items.push({
    id: emote.id,
    category: "emotes",
    name: emote.name,
    rarity: emote.rarity,
    price: emote.price,
    blurb: emote.blurb,
    note: `${emote.duration.toFixed(1)} s · ${emote.twoHand ? "two hands, weapon away" : "one hand"}`,
    emote,
    ...(emote.price === 0 ? { starter: true } : {}),
  });
}

items.push(
  {
    id: "skin-newsprint",
    category: "weapon-skins",
    name: "Newsprint",
    rarity: rarityFromName(skinDef("newsprint").rarity),
    price: 500,
    blurb: "Extra, extra: your rifle reads like the morning edition.",
    note: "Finish only · no stat change",
    skinKey: "newsprint",
  },
  {
    id: "skin-camo",
    category: "weapon-skins",
    name: "Campaign Camo",
    rarity: rarityFromName(skinDef("camo_red").rarity),
    price: 600,
    blurb: "Camo in your party's colours. Forced to match your ticket.",
    note: "Team-colour camo · finish only",
    skinKey: "camo",
  },
  {
    id: "skin-glitter-confetti",
    category: "weapon-skins",
    name: "Glitter Confetti",
    rarity: rarityFromName(skinDef("glitter_confetti").rarity),
    price: 800,
    blurb: "Every shot leaves a little sparkle on the barrel.",
    note: "Finish only · no stat change",
    skinKey: "glitter-confetti",
  },
  {
    id: "skin-gold-standard",
    category: "weapon-skins",
    name: "Gold Standard",
    rarity: rarityFromName(skinDef("gold_standard").rarity),
    price: 1200,
    blurb: "Solid gold, like the standard you promised to return to.",
    note: "Legendary finish · no stat change",
    skinKey: "gold-standard",
  },
);

for (const suit of COSMETICS.suits) {
  const copy = SUIT_COPY[suit.id];
  if (!copy) continue; // suits without shop copy stay out of the table (Golden Era is Pass preview)
  items.push({
    id: `suit-${suit.id.replace(/_/g, "-")}`,
    category: "suits",
    name: suit.name,
    rarity: rarityFromName(suit.rarity),
    price: copy.price,
    blurb: copy.blurb,
    note: copy.note,
    suit: suitDef(suit.id),
  });
}

const TIE_ITEMS: Array<{ pattern: TiePattern; id: string; name: string; price: number; blurb: string }> = [
  { pattern: "stripes", id: "tie-stripes", name: "Striped Tie", price: 200, blurb: "Diagonal stripes in campaign cream." },
  { pattern: "stars", id: "tie-stars", name: "Star Tie", price: 250, blurb: "A five-point star in every square." },
  { pattern: "polka", id: "tie-polka", name: "Polka Tie", price: 300, blurb: "Polka dots for the press scrum." },
];
for (const tie of TIE_ITEMS) {
  items.push({
    id: tie.id,
    category: "ties",
    name: tie.name,
    rarity: "common",
    price: tie.price,
    blurb: tie.blurb,
    note: "Centre-line pattern · armband stays team",
    tie: tie.pattern,
  });
}

const HAT_ITEMS: Array<{
  hat: HatKind;
  id: string;
  name: string;
  price: number;
  rarity: Rarity;
  blurb: string;
}> = [
  { hat: "campaign-cap", id: "hat-campaign-cap", name: "Campaign Cap", price: 200, rarity: "common", blurb: "A cap in party colours. The brim keeps the press out of your eyes." },
  { hat: "hard-hat", id: "hat-hard-hat", name: "Campaign Hard Hat", price: 250, rarity: "common", blurb: "For unplanned construction of a landslide." },
  { hat: "ranger-hat", id: "hat-ranger-hat", name: "Ranger Hat", price: 450, rarity: "rare", blurb: "Wide brim, party band. Ready for any town hall." },
  { hat: "top-hat", id: "hat-top-hat", name: "Top Hat", price: 700, rarity: "legendary", blurb: "Black silk with a party band. For the inaugural ball or a filibuster." },
];
for (const h of HAT_ITEMS) {
  items.push({
    id: h.id,
    category: "hats",
    name: h.name,
    rarity: h.rarity,
    price: h.price,
    blurb: h.blurb,
    note: "Team colours · no stat change",
    hat: h.hat,
  });
}

const BACK_BLING_ITEMS: Array<{
  backBling: BackBlingKind;
  id: string;
  name: string;
  price: number;
  rarity: Rarity;
  blurb: string;
  note: string;
}> = [
  { backBling: "ballot-box", id: "back-ballot-box", name: "Ballot Box", price: 200, rarity: "common", blurb: "Carry the ballot box with you. It is, somehow, always full.", note: "Back bling · team trim" },
  { backBling: "pennant", id: "back-pennant", name: "Rally Pennant", price: 250, rarity: "common", blurb: "A party pennant over one shoulder. Waves without using a hand.", note: "Back bling · team colours" },
  { backBling: "boombox", id: "back-boombox", name: "Boombox", price: 450, rarity: "rare", blurb: "Two speakers and a handle. Plays nothing, looks loud.", note: "Back bling · team trim" },
  { backBling: "briefcase", id: "back-briefcase", name: "Leather Briefcase", price: 700, rarity: "legendary", blurb: "Brown leather with gold trim. The donor list is inside.", note: "Back bling · gold trim" },
];
for (const b of BACK_BLING_ITEMS) {
  items.push({
    id: b.id,
    category: "back-bling",
    name: b.name,
    rarity: b.rarity,
    price: b.price,
    blurb: b.blurb,
    note: b.note,
    backBling: b.backBling,
  });
}

const BANNER_ITEMS: Array<{
  id: string;
  name: string;
  price: number;
  rarity: Rarity;
  blurb: string;
  flair: string;
}> = [
  { id: "banner-ballot-paper", name: "Ballot Paper", price: 250, rarity: "common", blurb: "Hanging-chad chic, printed on real paper stock.", flair: "POLLED" },
  { id: "banner-breaking-news", name: "Breaking News", price: 350, rarity: "common", blurb: "A lower-third ticker that follows you around.", flair: "BREAKING" },
  { id: "banner-rally-poster", name: "Rally Poster", price: 450, rarity: "rare", blurb: "Plum and cream, with a sunburst for the faithful.", flair: "RALLY!" },
  { id: "banner-redacted-file", name: "Redacted File", price: 500, rarity: "rare", blurb: "Black bars where the scandals would be.", flair: "REDACTED" },
  { id: "banner-confetti-burst", name: "Confetti Burst", price: 550, rarity: "rare", blurb: "A rally's worth of confetti on one plate.", flair: "CONFETTI" },
  { id: "banner-marble-plaque", name: "Marble Plaque", price: 750, rarity: "legendary", blurb: "Carved by the finest lobbyists in marble.", flair: "ON RECORD" },
];
for (const b of BANNER_ITEMS) {
  items.push({
    id: b.id,
    category: "banners",
    name: b.name,
    rarity: b.rarity,
    price: b.price,
    blurb: b.blurb,
    note: "Nameplate banner · KO feed flair",
    banner: BANNERS[b.id],
    flair: b.flair,
  });
}

// Run 2.8: trail and knockout-effect cosmetics (shown in the Locker and the Lobby 3D preview).
const TRAIL_ITEMS: Array<{
  trail: TrailKind;
  id: string;
  name: string;
  price: number;
  rarity: Rarity;
  blurb: string;
  starter?: boolean;
}> = [
  { trail: "confetti", id: "trail-confetti", name: "Confetti Trail", price: 0, rarity: "common", blurb: "A thin ribbon of paper scraps behind every sprint.", starter: true },
  { trail: "sparkler", id: "trail-sparkler", name: "Sparkler Trail", price: 300, rarity: "common", blurb: "A warm gold spark trail that pops against any tarmac." },
  { trail: "stardust", id: "trail-stardust", name: "Stardust Trail", price: 500, rarity: "rare", blurb: "Blue-white star dust that hangs in the air behind a slide." },
  { trail: "rally-ribbon", id: "trail-rally-ribbon", name: "Rally Ribbon", price: 800, rarity: "legendary", blurb: "A long party-colour ribbon for the front-runner's sprint." },
];
for (const t of TRAIL_ITEMS) {
  items.push({
    id: t.id,
    category: "trails",
    name: t.name,
    rarity: t.rarity,
    price: t.price,
    blurb: t.blurb,
    note: "Sprint trail · cosmetic only",
    trail: t.trail,
    ...(t.starter ? { starter: true } : {}),
  });
}

const KO_ITEMS: Array<{
  ko: KoEffectKind;
  id: string;
  name: string;
  price: number;
  rarity: Rarity;
  blurb: string;
  starter?: boolean;
}> = [
  { ko: "starburst", id: "ko-starburst", name: "Starburst KO", price: 0, rarity: "common", blurb: "A quick cream star burst on every knockout you score.", starter: true },
  { ko: "gavel", id: "ko-gavel", name: "Gavel Drop", price: 350, rarity: "rare", blurb: "An oversized gavel stamp lands with the knockout." },
  { ko: "fireworks", id: "ko-fireworks", name: "Fireworks Finale", price: 600, rarity: "rare", blurb: "Party-colour fireworks for the big finish." },
  { ko: "gold-burst", id: "ko-gold-burst", name: "Gold Standard KO", price: 900, rarity: "legendary", blurb: "Solid gold rays and a shower of flakes." },
];
for (const k of KO_ITEMS) {
  items.push({
    id: k.id,
    category: "ko",
    name: k.name,
    rarity: k.rarity,
    price: k.price,
    blurb: k.blurb,
    note: "Knockout effect · cosmetic only",
    ko: k.ko,
    ...(k.starter ? { starter: true } : {}),
  });
}

export const SHOP_ITEMS: readonly ShopItem[] = items;

/** Items every profile owns from the first launch (starter emotes, starter trail, starter KO). */
export const STARTER_ITEMS: readonly string[] = SHOP_ITEMS.filter(
  (item) => item.starter === true || (item.category === "emotes" && item.price === 0),
).map((item) => item.id);

/** Items that are only previewed on the locked premium pass lane. */
export const PREMIUM_PREVIEW_ITEMS: Record<string, ShopItem> = {
  "premium-golden-era": {
    id: "premium-golden-era",
    category: "suits",
    name: "Golden Era",
    rarity: "legendary",
    price: 0,
    blurb: "Head to toe in campaign gold. Premium pass preview.",
    note: "Premium tier 12 reward",
    suit: suitDef("golden_era"),
    premiumOnly: true,
  },
  "premium-telephone": {
    id: "premium-telephone",
    category: "emotes",
    name: "Telephone Town Hall",
    rarity: "legendary",
    price: 0,
    blurb: "A rotary handset and a very long town hall. Premium pass exclusive.",
    note: "Premium tier 24 reward · clip emote_telephone",
    premiumOnly: true,
  },
};

const ITEM_BY_ID = new Map<string, ShopItem>(
  [...SHOP_ITEMS, ...Object.values(PREMIUM_PREVIEW_ITEMS)].map((item) => [item.id, item]),
);

export function shopItem(id: string): ShopItem | undefined {
  return ITEM_BY_ID.get(id);
}

/** Display name for a premium preview or shop item id (falls back to the raw id). */
export function premiumItemLabel(itemId: string): string {
  return ITEM_BY_ID.get(itemId)?.name ?? itemId;
}

export function itemsInCategory(category: ShopCategory): readonly ShopItem[] {
  return SHOP_ITEMS.filter((item) => item.category === category);
}

/** Resolve a weapon-skin item to the cosmetics.json skin for the wearer's team (camo is forced). */
export function resolveWeaponSkin(itemId: string | null | undefined, team: "red" | "blue"): WeaponSkinDef | null {
  if (!itemId) return null;
  const item = shopItem(itemId);
  switch (item?.skinKey) {
    case "newsprint":
      return skinDef("newsprint");
    case "camo":
      return skinDef(team === "red" ? "camo_red" : "camo_blue");
    case "glitter-confetti":
      return skinDef("glitter_confetti");
    case "gold-standard":
      return skinDef("gold_standard");
    default:
      return null;
  }
}

export function resolveSuit(itemId: string | null | undefined): SuitDef | null {
  if (!itemId) return null;
  return shopItem(itemId)?.suit ?? null;
}

export function resolveTie(itemId: string | null | undefined): TiePattern | null {
  if (!itemId) return null;
  return shopItem(itemId)?.tie ?? null;
}

export function resolveBanner(itemId: string | null | undefined): BannerDef | null {
  if (!itemId) return null;
  return shopItem(itemId)?.banner ?? null;
}

export function resolveHat(itemId: string | null | undefined): HatKind | null {
  if (!itemId) return null;
  return shopItem(itemId)?.hat ?? null;
}

export function resolveBackBling(itemId: string | null | undefined): BackBlingKind | null {
  if (!itemId) return null;
  return shopItem(itemId)?.backBling ?? null;
}

/** Run 2.8: equipped trail and knockout-effect kinds. */
export function resolveTrail(itemId: string | null | undefined): TrailKind | null {
  if (!itemId) return null;
  return shopItem(itemId)?.trail ?? null;
}

export function resolveKoEffect(itemId: string | null | undefined): KoEffectKind | null {
  if (!itemId) return null;
  return shopItem(itemId)?.ko ?? null;
}

export function tieBaseFor(suit: SuitDef | null, team: "red" | "blue"): string | null {
  return suit?.tieBase?.[team] ?? null;
}

/** KO feed flair tag for the equipped banner item, or null when no banner is equipped. */
export function bannerFlair(itemId: string | null | undefined): string | null {
  if (!itemId) return null;
  return shopItem(itemId)?.flair ?? null;
}

export { emoteById };

/** Public URL for a delivered asset under public/. */
export function publicAsset(path: string): string {
  const base = (import.meta.env.BASE_URL || "/") as string;
  return `${base.endsWith("/") ? base : `${base}/`}${path.replace(/^\/+/, "")}`;
}

// ---------------------------------------------------------------------------
// Banner SVG text: replace {PLAYER} / {TITLE}, escaped
// ---------------------------------------------------------------------------

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const svgCache = new Map<string, Promise<string>>();

export function loadBannerSvg(banner: BannerDef): Promise<string> {
  let pending = svgCache.get(banner.slug);
  if (!pending) {
    pending = fetch(publicAsset(banner.file))
      .then((res) => {
        if (!res.ok) throw new Error(`banner ${banner.slug}: HTTP ${res.status}`);
        return res.text();
      })
      .catch((error) => {
        svgCache.delete(banner.slug);
        throw error;
      });
    svgCache.set(banner.slug, pending);
  }
  return pending;
}

export function fillBannerSvg(svg: string, player: string, title: string): string {
  return svg.replace(/\{PLAYER\}/g, escapeXml(player)).replace(/\{TITLE\}/g, escapeXml(title));
}

const bannerUrlCache = new Map<string, Promise<string>>();

/** SVG data URL with the player name and title filled in (for <img> and canvas drawing). */
export function bannerDataUrl(banner: BannerDef, player: string, title: string): Promise<string> {
  const key = `${banner.slug}|${player}|${title}`;
  let pending = bannerUrlCache.get(key);
  if (!pending) {
    pending = loadBannerSvg(banner)
      .then((svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(fillBannerSvg(svg, player, title))}`)
      .catch(() => "");
    bannerUrlCache.set(key, pending);
  }
  return pending;
}
