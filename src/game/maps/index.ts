import { loadMapPack } from "../render/arenaPack";
import { loadCapitolMap } from "./capitol";
import { MAPLE_MAP } from "./maple";
import { loadRedactedMap } from "./redacted";
import type { GameMap, MapId } from "./types";

export { MAP_OPTIONS, mapOption } from "./options";
export type { GameMap, MapId, MapOption } from "./types";

let maplePromise: Promise<GameMap> | null = null;
let capitolPromise: Promise<GameMap> | null = null;
let redactedPromise: Promise<GameMap> | null = null;

/** Load (or reuse) a map. Maple Heights is built in memory; the GLB arenas fetch their files. */
export function loadMap(id: MapId): Promise<GameMap> {
  const cached = id === "maple-heights" ? maplePromise : id === "capitol-hill" ? capitolPromise : redactedPromise;
  if (cached) return cached;
  const base = id === "maple-heights" ? Promise.resolve(MAPLE_MAP) : id === "capitol-hill" ? loadCapitolMap() : loadRedactedMap();
  // The map loads its Fab texture pack with it (only the materials it uses; see arenaPack.ts).
  const pending = base.then((map) => loadMapPack(id, map));
  if (id === "maple-heights") maplePromise = pending;
  else if (id === "capitol-hill") capitolPromise = pending;
  else redactedPromise = pending;
  pending.catch(() => {
    // Let a later attempt retry a failed fetch or parse.
    if (id === "maple-heights") maplePromise = null;
    else if (id === "capitol-hill") capitolPromise = null;
    else redactedPromise = null;
  });
  return pending;
}
