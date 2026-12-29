/** Cosmetic rarity tiers. Purely presentational: every item has a fixed Campaign Cash price. */
export type Rarity = "starter" | "common" | "rare" | "legendary";

export const RARITY_LABEL: Record<Rarity, string> = {
  starter: "Starter",
  common: "Common",
  rare: "Rare",
  legendary: "Legendary",
};

/** Ink colour used for the rarity ribbon. Common/Rare read on cream; Legendary is gold. */
export const RARITY_INK: Record<Rarity, string> = {
  starter: "#1d4e9e",
  common: "#6b5c43",
  rare: "#43203f",
  legendary: "#a57a12",
};

export function rarityFromName(name: string | undefined): Rarity {
  const lower = (name ?? "").toLowerCase();
  if (lower === "legendary") return "legendary";
  if (lower === "rare") return "rare";
  return "common";
}
