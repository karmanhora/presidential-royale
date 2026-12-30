import { QUALITY_SPEC, type Quality } from "../../state/settings";
import { mapleLightingFor, resolveMapleLightingPreset, type MapleLightingPreset } from "../maps/maple";
import type { GameMap, MapLighting } from "../maps/types";

/** The live arena look for one map: Maple Heights swaps between its day and dusk presets. */
export interface MapLook {
  lighting: MapLighting;
  lightingPreset: MapleLightingPreset | null;
}

/** Resolve the sky, light, exposure and fog settings shared by the live arena and the intro. */
export function resolveMapLook(map: GameMap): MapLook {
  const lightingPreset = map.id === "maple-heights" ? resolveMapleLightingPreset() : null;
  return {
    lighting: lightingPreset ? mapleLightingFor(lightingPreset) : map.lighting,
    lightingPreset,
  };
}

/** FogExp2 density for a map look at one quality level (0 = fog off). */
export function mapFogDensity(lighting: MapLighting, quality: Quality): number {
  return (QUALITY_SPEC[quality].fogDensity ?? 0) * (lighting.fogDensityScale ?? 1);
}
