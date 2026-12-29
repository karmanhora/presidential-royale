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
    tagline: "Three-lane suburb",
    blurb: "Suburb lanes, a rooftop deck and Town Hall.",
    howtoIntro:
      "Maple Heights is a three-lane suburb. One rival candidate patrols it with a Talking Point Rifle.",
    padNames: "Library, Town Hall or Diner",
  },
  {
    id: "capitol-hill",
    name: "Capitol Hill Plaza",
    shortName: "Capitol Hill",
    tagline: "Capitol plaza",
    blurb: "Steps, Pool lane, Garden, bus roofs and overlooks.",
    howtoIntro:
      "Capitol Hill Plaza is a capitol square. The Steps climb to a terrace; the Pool lane runs north and the Garden south.",
    padNames: "Pool, Steps or Garden",
  },
];

export function mapOption(id: MapId): MapOption {
  return MAP_OPTIONS.find((m) => m.id === id) ?? MAP_OPTIONS[0];
}
