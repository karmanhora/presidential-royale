export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Smoothing factor for exponential interpolation. */
export function damp(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

export interface RayBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/** Ray vs axis-aligned box. Returns the entry distance, or Infinity. */
export function rayAABB(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  box: RayBox,
  maxDist: number,
): number {
  let tMin = 0;
  let tMax = maxDist;

  if (Math.abs(dx) < 1e-8) {
    if (ox < box.minX || ox > box.maxX) return Infinity;
  } else {
    const inv = 1 / dx;
    let t1 = (box.minX - ox) * inv;
    let t2 = (box.maxX - ox) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return Infinity;
  }

  if (Math.abs(dy) < 1e-8) {
    if (oy < box.minY || oy > box.maxY) return Infinity;
  } else {
    const inv = 1 / dy;
    let t1 = (box.minY - oy) * inv;
    let t2 = (box.maxY - oy) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return Infinity;
  }

  if (Math.abs(dz) < 1e-8) {
    if (oz < box.minZ || oz > box.maxZ) return Infinity;
  } else {
    const inv = 1 / dz;
    let t1 = (box.minZ - oz) * inv;
    let t2 = (box.maxZ - oz) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return Infinity;
  }

  return tMin >= 0 ? tMin : Infinity;
}

/** Ray vs upright cylinder with top cap. Returns entry distance or Infinity. */
export function rayCylinder(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cz: number,
  radius: number,
  yMin: number,
  yMax: number,
  maxDist: number,
): number {
  let best = Infinity;
  const a = dx * dx + dz * dz;
  if (a > 1e-9) {
    const fx = ox - cx;
    const fz = oz - cz;
    const b = 2 * (fx * dx + fz * dz);
    const c = fx * fx + fz * fz - radius * radius;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const s = Math.sqrt(disc);
      for (const t of [(-b - s) / (2 * a), (-b + s) / (2 * a)]) {
        if (t < 0 || t > maxDist) continue;
        const y = oy + dy * t;
        if (y >= yMin && y <= yMax) {
          best = Math.min(best, t);
          break;
        }
      }
    }
  }
  // Top cap.
  if (Math.abs(dy) > 1e-8) {
    const t = (yMax - oy) / dy;
    if (t >= 0 && t <= maxDist) {
      const px = ox + dx * t - cx;
      const pz = oz + dz * t - cz;
      if (px * px + pz * pz <= radius * radius) best = Math.min(best, t);
    }
  }
  return best;
}

/** Ray vs sphere. Returns entry distance or Infinity. */
export function raySphere(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  maxDist: number,
): number {
  const fx = ox - cx;
  const fy = oy - cy;
  const fz = oz - cz;
  const b = 2 * (fx * dx + fy * dy + fz * dz);
  const c = fx * fx + fy * fy + fz * fz - radius * radius;
  const disc = b * b - 4 * c;
  if (disc < 0) return Infinity;
  const s = Math.sqrt(disc);
  const t0 = (-b - s) / 2;
  const t1 = (-b + s) / 2;
  if (t0 >= 0 && t0 <= maxDist) return t0;
  if (t1 >= 0 && t1 <= maxDist) return t1;
  return Infinity;
}

/** Circle vs AABB distance test in the XZ plane. */
export function circleOverlapsBox(
  x: number,
  z: number,
  radius: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): boolean {
  const nx = clamp(x, minX, maxX);
  const nz = clamp(z, minZ, maxZ);
  const dx = x - nx;
  const dz = z - nz;
  return dx * dx + dz * dz < radius * radius;
}

/** XZ footprint and vertical span of a solid collider. */
export interface CircleBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/**
 * Push a circle at (x, z) out of an XZ box along the shortest exit. A circle that only touches a
 * face is returned unchanged; a center inside the box leaves through the nearest face, so a body
 * can never be thrown across to the far side of the box.
 */
function pushOutOfBox(x: number, z: number, radius: number, s: CircleBox): [number, number] {
  const nx = clamp(x, s.minX, s.maxX);
  const nz = clamp(z, s.minZ, s.maxZ);
  const dx = x - nx;
  const dz = z - nz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= radius * radius) return [x, z];
  const d = Math.sqrt(d2);
  if (d > 1e-6) {
    const push = radius - d;
    return [x + (dx / d) * push, z + (dz / d) * push];
  }
  // Center is inside the box: leave through the nearest face.
  const left = x - s.minX;
  const right = s.maxX - x;
  const back = z - s.minZ;
  const front = s.maxZ - z;
  const m = Math.min(left, right, back, front);
  if (m === left) return [s.minX - radius, z];
  if (m === right) return [s.maxX + radius, z];
  if (m === back) return [x, s.minZ - radius];
  return [x, s.maxZ + radius];
}

/**
 * True when the circle at (x, z) overlaps any solid across the capsule's vertical span.
 * `feetLimit` and `headLimit` are the same cut-offs the resolver uses.
 */
function overlapsActiveSolid(
  x: number,
  z: number,
  radius: number,
  feetLimit: number,
  headLimit: number,
  solids: readonly CircleBox[],
): boolean {
  for (const s of solids) {
    if (s.maxY <= feetLimit || s.minY >= headLimit) continue;
    if (circleOverlapsBox(x, z, radius, s.minX, s.maxX, s.minZ, s.maxZ)) return true;
  }
  return false;
}

/** Two standard push passes: nearest exit for every solid that overlaps the circle. */
function pushPasses(
  x: number,
  z: number,
  radius: number,
  feetLimit: number,
  headLimit: number,
  solids: readonly CircleBox[],
): [number, number] {
  let cx = x;
  let cz = z;
  for (let pass = 0; pass < 2; pass++) {
    for (const s of solids) {
      if (s.maxY <= feetLimit || s.minY >= headLimit) continue;
      const nx = clamp(cx, s.minX, s.maxX);
      const nz = clamp(cz, s.minZ, s.maxZ);
      const dx = cx - nx;
      const dz = cz - nz;
      if (dx * dx + dz * dz >= radius * radius) continue;
      const out = pushOutOfBox(cx, cz, radius, s);
      cx = out[0];
      cz = out[1];
    }
  }
  return [cx, cz];
}

/**
 * Push a capsule circle at (x, z) out of every solid that overlaps its vertical span (feet at
 * `feetY`, capsule `height` tall, `stepUp` lets low tops pass under it). Two passes settle corner
 * and wall-plus-wall contacts. Returns a fresh [x, z] pair; a body that overlaps nothing comes
 * back unchanged. This is the single resolver shared by the player, the bots and the melee lunge.
 *
 * A body can end a pass with its centre inside a solid when the nearest face of one box leads
 * straight into another (a cover block flush against a crate, or a landing inside two boxes that
 * stand closer together than the capsule is wide): the passes then bounce it back and forth in
 * the seam. For that case only, every face and corner exit of the solids in contact is tried and
 * the nearest one that clears all solids is taken. A shallow overlap with the centre still outside
 * the box is left as it was, so ordinary corner contact behaves as before.
 */
export function resolveCircleAgainstSolids(
  x: number,
  z: number,
  radius: number,
  feetY: number,
  height: number,
  stepUp: number,
  solids: readonly CircleBox[],
): [number, number] {
  const feetLimit = feetY + stepUp;
  const headLimit = feetY + height - 0.04;
  const [cx, cz] = pushPasses(x, z, radius, feetLimit, headLimit, solids);
  if (!overlapsActiveSolid(cx, cz, radius, feetLimit, headLimit, solids)) return [cx, cz];
  // Shallow corner bounces (the centre is still outside every solid) settle on the next step as
  // they always did; only a body whose centre ended up inside a solid is treated as wedged.
  let centreInside = false;
  for (const s of solids) {
    if (s.maxY <= feetLimit || s.minY >= headLimit) continue;
    if (cx > s.minX && cx < s.maxX && cz > s.minZ && cz < s.maxZ) {
      centreInside = true;
      break;
    }
  }
  if (!centreInside) return [cx, cz];

  let bestX = cx;
  let bestZ = cz;
  let bestDist = Infinity;
  for (const s of solids) {
    if (s.maxY <= feetLimit || s.minY >= headLimit) continue;
    if (!circleOverlapsBox(cx, cz, radius, s.minX, s.maxX, s.minZ, s.maxZ)) continue;
    const exits: readonly (readonly [number, number])[] = [
      [s.minX - radius, cz],
      [s.maxX + radius, cz],
      [cx, s.minZ - radius],
      [cx, s.maxZ + radius],
      [s.minX - radius, s.minZ - radius],
      [s.minX - radius, s.maxZ + radius],
      [s.maxX + radius, s.minZ - radius],
      [s.maxX + radius, s.maxZ + radius],
    ];
    for (const [ex, ez] of exits) {
      const [tx, tz] = pushPasses(ex, ez, radius, feetLimit, headLimit, solids);
      if (overlapsActiveSolid(tx, tz, radius, feetLimit, headLimit, solids)) continue;
      const d = Math.hypot(tx - cx, tz - cz);
      if (d < bestDist) {
        bestDist = d;
        bestX = tx;
        bestZ = tz;
      }
    }
  }
  return bestDist < Infinity ? [bestX, bestZ] : [cx, cz];
}
