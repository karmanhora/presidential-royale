import { applyGltfPack } from "../render/arenaPack";
import { loadPackForMap } from "../render/packTextures";
import { loadCapitolMap } from "./capitol";
import { MAPLE_MAP } from "./maple";
import { loadRedactedMap } from "./redacted";
import type { GameMap, MapId } from "./types";

export { MAP_OPTIONS, mapOption } from "./options";
export type { GameMap, MapId, MapOption } from "./types";

let maplePromise: Promise<GameMap> | null = null;
let capitolPromise: Promise<GameMap> | null = null;
let redactedPromise: Promise<GameMap> | null = null;

/**
 * Load the map's Fab texture pack (only the materials the map uses) and hand it to the map.
 * A missing file leaves the map without that surface: the canvas or flat look stays.
 */
async function withPack(id: MapId, base: GameMap): Promise<GameMap> {
  const pack = await loadPackForMap(id);
  if (Object.keys(pack).length === 0) return base;
  if (base.world.kind === "gltf") applyGltfPack(id, base.world.scene, pack);
  return { ...base, pack };
}

/** Load (or reuse) a map. Maple Heights is built in memory; the GLB arenas fetch their files. */
export function loadMap(id: MapId): Promise<GameMap> {
  const cached = id === "maple-heights" ? maplePromise : id === "capitol-hill" ? capitolPromise : redactedPromise;
  if (cached) return cached;
  const base = id === "maple-heights" ? Promise.resolve(MAPLE_MAP) : id === "capitol-hill" ? loadCapitolMap() : loadRedactedMap();
  const pending = base.then((map) => withPack(id, map));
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
