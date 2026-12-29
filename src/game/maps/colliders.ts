import type { Solid } from "../map";
import type { Slope } from "./types";

/** Capsule diameter is 0.76 m. Gaps narrower than this are closed so nothing can wedge. */
const GAP_BLOCK = 0.8;

/**
 * Closes every horizontal gap narrower than GAP_BLOCK between two colliders (capsule diameter
 * 0.76 m, so nothing can pass or wedge there). A gap between overlapping faces becomes a box
 * spanning the two faces; a diagonal corner gap becomes a box across the corner. Only the
 * vertical range where both colliders block is filled.
 */
export function blockSmallGaps(solids: readonly Solid[]): Solid[] {
  const fillers: Solid[] = [];
  for (let i = 0; i < solids.length; i++) {
    const a = solids[i];
    for (let j = i + 1; j < solids.length; j++) {
      const b = solids[j];
      const minY = Math.max(a.minY, b.minY);
      const maxY = Math.min(a.maxY, b.maxY);
      if (maxY - minY < 0.3) continue;
      const gapX = Math.max(a.minX - b.maxX, b.minX - a.maxX);
      const gapZ = Math.max(a.minZ - b.maxZ, b.minZ - a.maxZ);
      if (gapX <= 0.001 && gapZ <= 0.001) continue;
      const dx = Math.max(gapX, 0);
      const dz = Math.max(gapZ, 0);
      if (Math.hypot(dx, dz) >= GAP_BLOCK) continue;
      let minX: number;
      let maxX: number;
      let minZ: number;
      let maxZ: number;
      if (dx > 0 && dz > 0) {
        // Diagonal corner gap: fill the rectangle between the two corners.
        minX = Math.min(a.maxX, b.maxX);
        maxX = Math.max(a.minX, b.minX);
        minZ = Math.min(a.maxZ, b.maxZ);
        maxZ = Math.max(a.minZ, b.minZ);
      } else if (dx > 0) {
        // Faces overlap along Z, gap along X.
        minX = Math.min(a.maxX, b.maxX);
        maxX = Math.max(a.minX, b.minX);
        minZ = Math.max(a.minZ, b.minZ);
        maxZ = Math.min(a.maxZ, b.maxZ);
      } else {
        // Faces overlap along X, gap along Z.
        minX = Math.max(a.minX, b.minX);
        maxX = Math.min(a.maxX, b.maxX);
        minZ = Math.max(a.maxZ, b.maxZ);
        maxZ = Math.min(a.minZ, b.minZ);
      }
      if (maxX - minX < 0.02 || maxZ - minZ < 0.02) continue;
      fillers.push({ minX, maxX, minY, maxY, minZ, maxZ, tag: "gap-fill" });
    }
  }
  return fillers;
}

/** Stair-sliced boxes for camera occlusion only: the prisms themselves stay walkable ramps. */
export function rampCameraSlices(slopes: readonly Slope[]): Solid[] {
  const slices: Solid[] = [];
  const SLICES = 6;
  for (const s of slopes) {
    const lo = s.axis === "x" ? s.minX : s.minZ;
    const hi = s.axis === "x" ? s.maxX : s.maxZ;
    const heightAt = (c: number): number => {
      const t = Math.min(1, Math.max(0, (c - s.low) / (s.high - s.low)));
      return s.yLow + t * (s.yHigh - s.yLow);
    };
    for (let i = 0; i < SLICES; i++) {
      const a = lo + ((hi - lo) * i) / SLICES;
      const b = lo + ((hi - lo) * (i + 1)) / SLICES;
      const top = Math.max(heightAt(a), heightAt(b));
      if (top - s.yLow < 0.05) continue;
      slices.push({
        minX: s.axis === "x" ? a : s.minX,
        maxX: s.axis === "x" ? b : s.maxX,
        minZ: s.axis === "z" ? a : s.minZ,
        maxZ: s.axis === "z" ? b : s.maxZ,
        minY: s.yLow,
        maxY: top,
        tag: "ramp-cam",
      });
    }
  }
  return slices;
}
