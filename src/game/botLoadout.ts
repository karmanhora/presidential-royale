import { CAMPAIGN_CLASSES, POLITICIANS, type ClassId, type Team } from "../data/roster";
import type { EmoteId } from "../data/emotes";
import { RARITY_WEIGHT, bannerFlair, itemsInCategory, type ShopItem } from "../data/shop";
import type { BotEquipped } from "./types";
import type { WeaponId } from "./weapons";

/**
 * Run 2.4: random bot loadouts for the 5v5 squads. Every bot picks a president from its own
 * party (team-correct), a random class, a random hitscan primary, and random cosmetics from the
 * shop catalog (weapon skin, suit, tie, hat, back bling, banner and celebration emote) weighted
 * by rarity. Team-coloured goods follow the bot's team: Campaign Camo resolves to the team
 * variant, team trim and armbands stay team colours, and hats/back bling paint team colours.
 */
export interface BotRecipe {
  politicianId: string;
  classId: ClassId;
  weaponId: WeaponId;
  equipped: BotEquipped;
  /** Celebration emote played after a knockout or capture. */
  emoteId: EmoteId | null;
  /** KO feed flair tag from the equipped banner. */
  flair: string | null;
}

/** Weapons bots can carry: the hitscan primaries (the lobbed launchers stay player-only). */
export const BOT_WEAPON_POOL: readonly WeaponId[] = ["rifle", "scattergun", "smg", "marksman"];

function shuffle<T>(list: readonly T[], rng: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Pick one shop item with weight by rarity (common > rare > legendary > starter). */
export function pickWeighted(items: readonly ShopItem[], rng: () => number = Math.random): ShopItem {
  if (items.length === 0) throw new Error("pickWeighted: empty pool");
  let total = 0;
  for (const item of items) total += RARITY_WEIGHT[item.rarity];
  let roll = rng() * total;
  for (const item of items) {
    roll -= RARITY_WEIGHT[item.rarity];
    if (roll < 0) return item;
  }
  return items[items.length - 1];
}

function pool(category: ShopItem["category"]): readonly ShopItem[] {
  return itemsInCategory(category).filter((item) => !item.premiumOnly);
}

/**
 * Roll `allyCount + rivalCount` bot recipes. Indices 0..allyCount-1 are allies of `team`;
 * the rest are rivals. Weapons and classes are dealt from shuffled bags so every match shows
 * the full variety; cosmetics are independent rarity-weighted picks per bot and slot.
 */
export function rollBotRecipes(
  team: Team,
  allyCount: number,
  rivalCount: number,
  rng: () => number = Math.random,
): BotRecipe[] {
  const rivalTeam: Team = team === "red" ? "blue" : "red";
  const skins = pool("weapon-skins");
  const suits = pool("suits");
  const ties = pool("ties");
  const hats = pool("hats");
  const backBlings = pool("back-bling");
  const banners = pool("banners");
  const emotes = pool("emotes");
  const count = allyCount + rivalCount;
  const weaponBag = shuffle(BOT_WEAPON_POOL, rng);
  const classBag = shuffle(
    CAMPAIGN_CLASSES.map((c) => c.id),
    rng,
  );
  const recipes: BotRecipe[] = [];

  for (let i = 0; i < count; i++) {
    const isAlly = i < allyCount;
    const side: Team = isAlly ? team : rivalTeam;
    // Presidents are team-correct: allies come from the player's party, rivals from the other.
    const roster = POLITICIANS.filter((p) => p.team === side);
    const politician = roster[Math.floor(rng() * roster.length) % roster.length];
    const weaponId = weaponBag[i % weaponBag.length];
    const classId = classBag[i % classBag.length];
    const skin = pickWeighted(skins, rng);
    const suit = pickWeighted(suits, rng);
    const tie = rng() < 0.75 ? pickWeighted(ties, rng) : null;
    const hat = rng() < 0.8 ? pickWeighted(hats, rng) : null;
    const backBling = rng() < 0.75 ? pickWeighted(backBlings, rng) : null;
    const banner = pickWeighted(banners, rng);
    const emote = pickWeighted(emotes, rng);
    const equipped: BotEquipped = {
      emote: emote.id,
      weaponSkin: skin.id,
      suit: suit.id,
      tie: tie?.id ?? null,
      banner: banner.id,
      hat: hat?.id ?? null,
      backBling: backBling?.id ?? null,
    };
    recipes.push({
      politicianId: politician.id,
      classId,
      weaponId,
      equipped,
      emoteId: emote.id as EmoteId,
      flair: bannerFlair(banner.id),
    });
  }
  return recipes;
}

