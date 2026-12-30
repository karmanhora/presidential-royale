import { rayAABB } from "./math";
import type { GameMap } from "./maps/types";
import type { Solid } from "./map";

/**
 * Run 2.8 camera collision: one sphere-cast solver shared by the simulation (which sets
 * `PlayerState.cameraDist`) and the renderer (which re-checks the interpolated camera every
 * frame). A camera sphere of CAMERA_RADIUS sweeps from the shoulder pivot back along the view
 * direction against the map's camera blockers (inflated AABBs), plus sight-line casts from the
 * body so no blocker can sit between the operative and the lens. The camera is never placed
 * closer to a blocker than CAMERA_RADIUS, which keeps near-plane (0.08 m) see-through impossible.
 */

/** Sphere radius kept clear around the camera. */
export const CAMERA_RADIUS = 0.24;
/** Extra gap kept between the camera sphere and a blocker face. */
export const CAMERA_PAD = 0.03;
/** Gap kept under the ground plane. */
const GROUND_CLEAR = 0.28;
/** Half width of the operative body used for the sight-line casts. */
export const BODY_HALF_WIDTH = 0.34;
/** Radius kept around the operative so the camera stays outside the body. */
export const BODY_RADIUS = 0.42;

export interface CameraCollision {
  /** Safe camera distance along the view direction from the pivot (0..rawDist). */
  dist: number;
  /** True when a blocker (or the ground) cut the distance below rawDist. */
  clipped: boolean;
  /** Closest blocker touched by the sweep, or null. */
  blocker: Solid | null;
}

/** Ray vs an AABB inflated by `pad` on every side: exact conservative sphere cast against a box. */
function rayExpandedBox(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  s: Solid,
  pad: number,
  maxDist: number,
): number {
  const expanded: Solid = {
    minX: s.minX - pad,
    maxX: s.maxX + pad,
    minY: s.minY - pad,
    maxY: s.maxY + pad,
    minZ: s.minZ - pad,
    maxZ: s.maxZ + pad,
    tag: s.tag,
  };
  return rayAABB(ox, oy, oz, dx, dy, dz, expanded, maxDist);
}

/**
 * Resolve the camera pull-in.
 *
 * `pivot` is the shoulder point the camera orbits around; the camera sits at
 * pivot - dir * dist. Sweeps a CAMERA_RADIUS sphere from the pivot backward, then sweeps from
 * three points across the operative (left edge, centre, right edge) toward the candidate camera
 * position and shortens the distance until every sight line is clear. Also keeps the camera
 * sphere above the floor plane (`floorY`) when the view looks up. Runs up to three passes
 * because a shorter distance changes the sight lines.
 */
export function resolveCameraCollision(
  map: GameMap,
  pivotX: number,
  pivotY: number,
  pivotZ: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  rawDist: number,
  minDist: number,
  bodyX = pivotX,
  bodyZ = pivotZ,
  floorY = 0,
): CameraCollision {
  const blockers = map.cameraBlockers;
  const pad = CAMERA_RADIUS + CAMERA_PAD;
  let allowed = rawDist;
  let blocker: Solid | null = null;

  // Sweep from the shoulder pivot backward along the view direction.
  for (const s of blockers) {
    const t = rayExpandedBox(pivotX, pivotY, pivotZ, -dirX, -dirY, -dirZ, s, pad, allowed);
    if (t < allowed) {
      allowed = Math.max(0, t - CAMERA_PAD);
      blocker = s;
    }
  }

  // Keep the camera sphere above the floor when looking up pushes it downward.
  if (dirY > 0.001) {
    const cameraY = pivotY - dirY * allowed;
    if (cameraY < floorY + GROUND_CLEAR) {
      const maxDrop = Math.max(0, pivotY - (floorY + GROUND_CLEAR));
      const cut = maxDrop / dirY;
      if (cut < allowed) {
        allowed = Math.max(0, cut);
        blocker = blocker ?? null;
      }
    }
  }

  // The minDist floor keeps the camera off the operative's body, but it must never push the
  // camera into a blocker the sweep already found closer than minDist (a pivot squeezed
  // against a wall): in that case stay with the pulled-in hit distance.
  const keepOffBody = (v: number): number => (blocker !== null && v < minDist ? Math.max(0.02, v) : Math.max(minDist, v));
  allowed = keepOffBody(allowed);

  // Sight lines from the operative's centre and both body edges to the candidate camera.
  // Right vector in the XZ plane from the view direction.
  const rLen = Math.hypot(dirX, dirZ) || 1;
  const rx = -dirZ / rLen;
  const rz = dirX / rLen;
  for (let pass = 0; pass < 3; pass++) {
    const d = Math.min(rawDist, allowed);
    const cx = pivotX - dirX * d;
    const cy = pivotY - dirY * d;
    const cz = pivotZ - dirZ * d;
    let cut = allowed;
    let cutBlocker: Solid | null = null;
    for (const lateral of [-BODY_HALF_WIDTH, 0, BODY_HALF_WIDTH]) {
      const qx = bodyX + rx * lateral;
      const qz = bodyZ + rz * lateral;
      const vx = cx - qx;
      const vy = cy - pivotY;
      const vz = cz - qz;
      const len = Math.hypot(vx, vy, vz);
      if (len < 1e-4) continue;
      const ux = vx / len;
      const uy = vy / len;
      const uz = vz / len;
      for (const s of blockers) {
        const t = rayExpandedBox(qx, pivotY, qz, ux, uy, uz, s, pad * 0.75, len);
        if (t >= len) continue;
        // Axial distance to the hit point, less the pad.
        const axial = Math.max(minDist, (t * d) / len - CAMERA_PAD);
        if (axial < cut) {
          cut = axial;
          cutBlocker = s;
        }
      }
    }
    if (cut >= allowed - 1e-4) break;
    allowed = cut;
    if (cutBlocker) blocker = cutBlocker;
  }

  // A blocker closer than minDist (a pivot squeezed against a wall) already pulled `allowed`
  // down to the hit distance; the sight-line loop must not raise it back to minDist.
  const dist = Math.min(rawDist, keepOffBody(allowed));
  return { dist, clipped: dist < rawDist - 0.01, blocker };
}

/** True when any camera blocker crosses the segment between two points (no padding). */
function segmentBlocked(map: GameMap, ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return false;
  const ux = dx / len;
  const uy = dy / len;
  const uz = dz / len;
  for (const s of map.cameraBlockers) {
    if (rayAABB(ax, ay, az, ux, uy, uz, s, len) < len) return true;
  }
  return false;
}

/**
 * Shoulder offset from the operative to the camera pivot. Takes the widest candidate that is
 * clear of every blocker and whose straight line from the body centre does not cross one:
 * testing the endpoint alone let the 1 m shoulder jump across a thin wall hugged by the
 * operative, which put the camera - and with it the third-person shot origin - on the far
 * side of the wall.
 */
export function shoulderOffset(
  map: GameMap,
  x: number,
  y: number,
  z: number,
  rx: number,
  rz: number,
  desired: number,
): number {
  for (const scale of [1, 0.65, 0.3, 0]) {
    const candidate = desired * scale;
    const px = x + rx * candidate;
    const pz = z + rz * candidate;
    if (cameraPivotBlocked(map, px, y, pz)) continue;
    if (candidate > 0 && segmentBlocked(map, x, y, z, px, y, pz)) continue;
    return candidate;
  }
  return 0;
}

/**
 * Horizontal clearance a shoulder pivot keeps from a blocker: the camera sphere radius plus its
 * pad, so a pivot the shoulder test accepts always leaves the camera sphere clear of the wall.
 * A smaller pad let the sweep start inside the padded blocker, which pinned the camera to the
 * pivot closer to the wall than CAMERA_RADIUS.
 */
const PIVOT_PAD = CAMERA_RADIUS + CAMERA_PAD + 0.02;

/** True when a shoulder pivot point sits inside any camera blocker's padded volume. */
export function cameraPivotBlocked(map: GameMap, x: number, y: number, z: number): boolean {
  for (const s of map.cameraBlockers) {
    if (
      x > s.minX - PIVOT_PAD &&
      x < s.maxX + PIVOT_PAD &&
      z > s.minZ - PIVOT_PAD &&
      z < s.maxZ + PIVOT_PAD &&
      y > s.minY - 0.05 &&
      y < s.maxY + 0.2
    ) {
      return true;
    }
  }
  return false;
}

export interface CameraPivot {
  pivotX: number;
  pivotY: number;
  pivotZ: number;
  shoulder: number;
  minDist: number;
}

/**
 * Shoulder pivot and body-clearance floor, shared by the simulation camera (`updateCamera`) and
 * the renderer's frame clamp so both orbit the same point. The pivot sits 0.08 m above eye
 * height (1.56 m standing, 1.06 m crouched/sliding), offset by the widest clear shoulder
 * (aiming 0.82 m, sprinting 1.08 m, idle 1.0 m). minDist keeps the camera outside a
 * BODY_RADIUS sphere around the operative unless the shoulder alone already clears it.
 */
export function cameraPivot(
  map: GameMap,
  x: number,
  y: number,
  z: number,
  yaw: number,
  crouchBlend: number,
  aiming: boolean,
  sprinting: boolean,
): CameraPivot {
  const eye = 1.56 - 0.5 * crouchBlend;
  const pivotY = y + eye + 0.08;
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  const desired = aiming ? 0.82 : sprinting ? 1.08 : 1.0;
  const shoulder = shoulderOffset(map, x, pivotY, z, rx, rz, desired);
  const minDist = shoulder >= BODY_RADIUS ? 0.05 : Math.sqrt(BODY_RADIUS * BODY_RADIUS - shoulder * shoulder);
  return { pivotX: x + rx * shoulder, pivotY, pivotZ: z + rz * shoulder, shoulder, minDist };
}

/**
 * Renderer-side wall-clip guard: clamps one frame's third-person camera candidate (after
 * interpolation, the first-person dolly mix, the emote pull-back and the opening push-in) with
 * the same shoulder pivot, shoulder fallback and sphere sweep the simulation uses. The
 * candidate is returned unchanged when the line from the pivot to it is clear (`clipped` false).
 */
export function clampRenderCamera(
  map: GameMap,
  px: number,
  py: number,
  pz: number,
  yaw: number,
  aiming: boolean,
  sprinting: boolean,
  crouchBlend: number,
  candX: number,
  candY: number,
  candZ: number,
): { x: number; y: number; z: number; dist: number; clipped: boolean } {
  const { pivotX, pivotY, pivotZ, minDist } = cameraPivot(map, px, py, pz, yaw, crouchBlend, aiming, sprinting);
  const vx = candX - pivotX;
  const vy = candY - pivotY;
  const vz = candZ - pivotZ;
  const rawDist = Math.hypot(vx, vy, vz);
  if (rawDist < 1e-4) return { x: candX, y: candY, z: candZ, dist: 0, clipped: false };
  // View direction is opposite the pivot-to-camera vector (camera = pivot - dir * dist).
  const dirX = -vx / rawDist;
  const dirY = -vy / rawDist;
  const dirZ = -vz / rawDist;
  const hit = resolveCameraCollision(map, pivotX, pivotY, pivotZ, dirX, dirY, dirZ, rawDist, minDist, px, pz, py);
  if (!hit.clipped) return { x: candX, y: candY, z: candZ, dist: rawDist, clipped: false };
  const d = Math.min(rawDist, hit.dist);
  return {
    x: pivotX - dirX * d,
    y: Math.max(py + GROUND_CLEAR, pivotY - dirY * d),
    z: pivotZ - dirZ * d,
    dist: d,
    clipped: true,
  };
}

/**
 * QA: clearance from a point to the nearest camera blocker. Negative when the point is inside
 * a blocker. Used by probes to prove the camera never slips behind or into walls.
 */
export function cameraClearanceAt(map: GameMap, x: number, y: number, z: number): number {
  let best = Infinity;
  for (const s of map.cameraBlockers) {
    const nx = Math.min(s.maxX, Math.max(s.minX, x));
    const ny = Math.min(s.maxY, Math.max(s.minY, y));
    const nz = Math.min(s.maxZ, Math.max(s.minZ, z));
    const inside = x > s.minX && x < s.maxX && y > s.minY && y < s.maxY && z > s.minZ && z < s.maxZ;
    const d = inside ? -Math.min(x - s.minX, s.maxX - x, y - s.minY, s.maxY - y, z - s.minZ, s.maxZ - z) : Math.hypot(x - nx, y - ny, z - nz);
    if (d < best) best = d;
  }
  return best;
}
