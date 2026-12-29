/**
 * Run 2.10: visual-only Maple Heights set dressing (not collision solids). `buildArena.ts` draws
 * these same arrays; `pickupSpawns.ts` keeps random pickup spots clear of them so a pickup ring
 * never clips a lamp post, tree, bush, yard sign or Town Hall hedge.
 */

export type MapleTreeType = "pine" | "round";
export type MapleYardSign = [cell: number, x: number, z: number, ry: number];

/** Yard signs across lawns and HQ greens (fictional parody slogans only). */
export const MAPLE_YARD_SIGNS: readonly MapleYardSign[] = [
  [2, -12.6, 9.2, 0],
  [3, -8.1, 9.6, 0],
  [0, 8.2, 9.2, 0],
  [1, 12.9, 9.6, 0],
  [1, -9.3, 7.0, 0],
  [0, 9.5, 6.9, 0],
  [3, -36.6, 10.1, 0],
  [2, -45.8, 15.0, 0],
  [0, 36.0, 10.1, 0],
  [1, 45.4, 15.1, 0],
  [1, 13.4, -14.3, Math.PI],
  [2, -13.4, -14.3, Math.PI],
  [4, -7.6, 8.3, 0],
  [4, 7.6, 8.3, 0],
  [14, -33.0, 10.4, 0],
  [14, 33.0, 10.4, 0],
  // Meme-format signs (original text only).
  [18, -2.9, 9.0, 0],
  [17, 26.6, 15.5, 0],
  [16, -22.8, 15.5, 0],
  [17, -30.6, 14.3, 0],
  [16, 30.6, 14.3, 0],
  [18, 7.4, -14.6, Math.PI],
];

/** Trees around the perimeter and in the gaps between houses. */
export const MAPLE_TREES: readonly [x: number, z: number, h: number, type: MapleTreeType][] = [
  [-47, -28.5, 7.2, "pine"],
  [-42, 28.7, 6.4, "round"],
  [-20.5, -29.1, 7.8, "pine"],
  [-15.5, 29.2, 6.8, "pine"],
  [-1.5, -29.4, 7.0, "round"],
  [1.5, 29.3, 7.6, "pine"],
  [15.5, -29.2, 6.9, "round"],
  [20.5, 29.0, 7.5, "pine"],
  [42, -28.6, 6.4, "round"],
  [47, 28.7, 7.3, "pine"],
  [-49.2, -14, 7.0, "pine"],
  [-49.3, 15, 6.2, "round"],
  [49.2, -15, 6.8, "pine"],
  [49.2, 14, 7.2, "pine"],
  [-49.2, 25.5, 6.6, "pine"],
  [49.2, -25.5, 7.0, "round"],
  [-44.2, -26.6, 6.2, "round"],
  [43.8, 26.6, 6.6, "round"],
];

/** Street lamps along the lanes. */
export const MAPLE_LAMPS: readonly [x: number, z: number][] = [
  [-25, -4.9],
  [-9, 4.9],
  [9, -4.9],
  [25, 4.9],
  [-34, -14.7],
  [-14, -23.1],
  [14, -14.8],
  [34, -23.1],
  [-10, 23.1],
  [10, 14.9],
  [34, 14.9],
  [40, -23.1],
];

/** Bushes near the town hall and houses (x, z, size). */
export const MAPLE_BUSHES: readonly [x: number, z: number, s: number][] = [
  [-9.5, 7.6, 1.0],
  [9.5, 7.6, 1.0],
  [-9.8, -7.5, 0.9],
  [9.8, -7.5, 0.9],
  [-29.5, 21.8, 1.15],
  [29.5, 21.8, 1.15],
  [-29.5, -22.1, 1.05],
  [29.5, -22.1, 1.05],
  [-4.2, -29.4, 1.1],
  [4.2, -29.4, 1.1],
  [-41.5, -29.0, 1.0],
  [41.5, -29.0, 1.0],
];

/** Low hedges along the Town Hall front corners (x, z). */
export const MAPLE_TOWN_HALL_HEDGES: readonly [x: number, z: number][] = [
  [-24.4, 7.5],
  [-15.6, 7.5],
];

/** A visual-only obstacle as a keep-clear circle: pickup centres stay at least r metres from (x, z). */
export interface PickupDecorBlocker {
  x: number;
  z: number;
  r: number;
}

/** Every Maple decor keep-clear circle (the radii include the pickup ring radius). */
export const MAPLE_PICKUP_DECOR: readonly PickupDecorBlocker[] = [
  ...MAPLE_LAMPS.map(([x, z]) => ({ x, z, r: 1.35 })),
  ...MAPLE_TREES.map(([x, z]) => ({ x, z, r: 1.2 })),
  ...MAPLE_BUSHES.map(([x, z, s]) => ({ x, z, r: 1.2 * s + 0.75 })),
  ...MAPLE_YARD_SIGNS.map(([, x, z]) => ({ x, z, r: 1.0 })),
  ...MAPLE_TOWN_HALL_HEDGES.map(([x, z]) => ({ x, z, r: 2.25 })),
];
