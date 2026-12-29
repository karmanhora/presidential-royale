import { loadCapitolMap } from "./capitol";
import { MAPLE_MAP } from "./maple";
import type { GameMap, MapId } from "./types";

export { MAP_OPTIONS, mapOption } from "./options";
export type { GameMap, MapId, MapOption } from "./types";

let capitolPromise: Promise<GameMap> | null = null;

/** Load (or reuse) a map. Maple Heights is already built in memory; Capitol Hill fetches its GLBs. */
export function loadMap(id: MapId): Promise<GameMap> {
  if (id === "maple-heights") return Promise.resolve(MAPLE_MAP);
  if (!capitolPromise) {
    capitolPromise = loadCapitolMap();
    capitolPromise.catch(() => {
      // Let a later attempt retry a failed fetch or parse.
      capitolPromise = null;
    });
  }
  return capitolPromise;
}
