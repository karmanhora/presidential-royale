import type { MapId, MapOption } from "./types";

/**
 * Loadout map picker entries (static text only). Kept apart from maps/index.ts so the loadout
 * screen never pulls Three.js or the GLB loader into the entry chunk.
 */
export const MAP_OPTIONS: readonly MapOption[] = [
  {
    id: "maple-heights",
    name: "Maple Heights",
    shortName: "Maple Heights",
    blurb: "Suburb lanes, a rooftop deck and Town Hall.",
    // The pause card appends the rival-candidate sentence, so the intro stops after the layout line.
    howtoIntro: "Maple Heights is a three-lane suburb.",
    padNames: "Library, Town Hall or Diner",
  },
  {
    id: "capitol-hill",
    name: "Capitol Hill Plaza",
    shortName: "Capitol Hill",
    blurb: "Steps, Pool lane, Garden, bus roofs and overlooks.",
    howtoIntro:
      "Capitol Hill Plaza is a capitol square. The Steps climb to a terrace; the Pool lane runs north and the Garden south.",
    padNames: "Pool, Steps or Garden",
  },
  {
    id: "redacted-island",
    name: "Redacted Island",
    shortName: "Redacted",
    blurb: "A helipad vault, pool deck, dock and two villas.",
    howtoIntro:
      "Redacted Island is a fictional island. West is Red, east is Blue; the Pool deck is north, the Dock is south, and the Vault helipad is 3.6 m up the centre ramps.",
    padNames: "Pool, Vault or Dock",
  },
];

export function mapOption(id: MapId): MapOption {
  return MAP_OPTIONS.find((m) => m.id === id) ?? MAP_OPTIONS[0];
}
