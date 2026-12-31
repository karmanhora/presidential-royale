import { describe, expect, it } from "vitest";
import packReadme from "../../../public/textures/README.md?raw";
import { MAPLE_PACK_BUCKETS, loadMapPack, packMaterialsFor } from "../render/arenaPack";
import { MAPLE_MAP } from "../maps/maple";
import { PACK_NORMAL_SCALE, PACK_TILE_METRES } from "../render/packTextures";

const MATERIALS = ["asphalt", "concrete", "red_brick", "sand"] as const;
// Only these four pack materials ship (terrazzo, titanium_hull, gold_foil, cyan_panel are not used).
const FILES = ["basecolor.webp", "normal.webp", "roughness.webp", "ao.webp"];
const shipped = Object.keys(import.meta.glob("/public/textures/*/*.webp")).map((path) => path.replace("/public/textures/", ""));

describe("Fab texture pack", () => {
  it("ships only the four requested materials, each with basecolor, normal, roughness and ao", () => {
    for (const material of MATERIALS) {
      for (const file of FILES) {
        expect(shipped, `${material}/${file}`).toContain(`${material}/${file}`);
      }
    }
    for (const absent of ["terrazzo", "titanium_hull", "gold_foil", "cyan_panel"]) {
      expect(shipped.some((path) => path.startsWith(`${absent}/`)), absent).toBe(false);
    }
    // The pack license note stays with the assets.
    expect(packReadme).toContain("Fab Standard License");
  });

  it("each map loads only the materials it uses, derived from the target tables", () => {
    expect(packMaterialsFor("maple-heights")).toEqual(["asphalt", "concrete", "red_brick"]);
    expect(packMaterialsFor("capitol-hill")).toEqual(["concrete", "red_brick"]);
    expect(packMaterialsFor("redacted-island")).toEqual(["sand", "concrete"]);
    for (const id of ["maple-heights", "capitol-hill", "redacted-island"] as const) {
      for (const material of packMaterialsFor(id)) expect(MATERIALS).toContain(material);
    }
  });

  it("stays in the cartoon band: gentle normals (0.5–0.8) and tile sizes from the pack notes", () => {
    for (const material of MATERIALS) {
      expect(PACK_NORMAL_SCALE[material]).toBeGreaterThanOrEqual(0.5);
      expect(PACK_NORMAL_SCALE[material]).toBeLessThanOrEqual(0.8);
    }
    expect(PACK_TILE_METRES.asphalt).toBeGreaterThanOrEqual(6);
    expect(PACK_TILE_METRES.asphalt).toBeLessThanOrEqual(8);
    expect(PACK_TILE_METRES.concrete).toBeGreaterThanOrEqual(4);
    expect(PACK_TILE_METRES.concrete).toBeLessThanOrEqual(6);
    expect(PACK_TILE_METRES.sand).toBeGreaterThanOrEqual(8);
    expect(PACK_TILE_METRES.sand).toBeLessThanOrEqual(10);
    // red_brick has 12 courses per tile; a ~1 m tile puts one course near 8 cm.
    expect(PACK_TILE_METRES.red_brick / 12).toBeGreaterThan(0.07);
    expect(PACK_TILE_METRES.red_brick / 12).toBeLessThan(0.1);
  });

  it("Maple Heights maps only its road, concrete trim and brick buckets to the pack", () => {
    expect(Object.keys(MAPLE_PACK_BUCKETS).sort()).toEqual(["asphalt", "brick", "concrete"]);
    expect(MAPLE_PACK_BUCKETS.asphalt?.pack).toBe("asphalt");
    expect(MAPLE_PACK_BUCKETS.concrete?.pack).toBe("concrete");
    expect(MAPLE_PACK_BUCKETS.brick?.pack).toBe("red_brick");
  });

  it("missing files never fail a map load (the canvas or flat look stays)", async () => {
    // Node has no DOM image loader, so every texture request fails here: the map comes back as-is.
    await expect(loadMapPack("maple-heights", MAPLE_MAP)).resolves.toBe(MAPLE_MAP);
    await expect(loadMapPack("capitol-hill", MAPLE_MAP)).resolves.toBe(MAPLE_MAP);
  });
});
