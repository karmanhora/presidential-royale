import { loadCapitolMap } from "./capitol";
import { MAPLE_MAP } from "./maple";
import { loadRedactedMap } from "./redacted";
import type { GameMap, MapId } from "./types";

export { MAP_OPTIONS, mapOption } from "./options";
export type { GameMap, MapId, MapOption } from "./types";

let capitolPromise: Promise<GameMap> | null = null;
let redactedPromise: Promise<GameMap> | null = null;

/** Load (or reuse) a map. Maple Heights is built in memory; the GLB arenas fetch their files. */
export function loadMap(id: MapId): Promise<GameMap> {
  if (id === "maple-heights") return Promise.resolve(MAPLE_MAP);
  if (id === "capitol-hill") {
    if (!capitolPromise) {
      capitolPromise = loadCapitolMap();
      capitolPromise.catch(() => {
        // Let a later attempt retry a failed fetch or parse.
        capitolPromise = null;
      });
    }
    return capitolPromise;
  }
  if (!redactedPromise) {
    redactedPromise = loadRedactedMap();
    redactedPromise.catch(() => {
      // Let a later attempt retry a failed fetch or parse.
      redactedPromise = null;
    });
  }
  return redactedPromise;
}
