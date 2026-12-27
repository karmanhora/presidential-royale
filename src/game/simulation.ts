import type { CampaignClass, Politician } from "../data/roster";
import {
  CAMERA_OCCLUDERS,
  DECK,
  DUMMY_SPAWNS,
  PLAY_BOUNDS,
  SOLIDS,
  SPAWNS,
  rampHeightAt,
  supportHeightAt,
} from "./map";
import {
  circleOverlapsBox,
  clamp,
  damp,
  lerp,
  rayAABB,
  rayCylinder,
} from "./math";
import type {
  CameraPose,
  DummyState,
  PlayerState,
  PoliticianLoadout,
  SimulationInput,
  SimulationState,
} from "./types";
import { WEAPONS, type WeaponDef } from "./weapons";

export const FIXED_DT = 1 / 60;
export const PLAYER_RADIUS = 0.38;
export const PLAYER_HEIGHT_STAND = 1.8;
export const PLAYER_HEIGHT_CROUCH = 1.12;
export const STEP_UP = 0.55;
export const MATCH_START_SECONDS = 222;
const GRAVITY = -19.5;
const JUMP_SPEED = 6.55;
const WALK_SPEED = 5.1;
const SPRINT_SPEED = 7.8;
const CROUCH_SPEED = 2.9;
const AIM_SPEED = 3.2;
const COYOTE_TIME = 0.12;
const JUMP_BUFFER_TIME = 0.13;
const DUMMY_RADIUS = 0.55;
const DUMMY_RESPAWN = 2.2;
const DUMMY_MAX_HP = 100;
const SLIDE_DURATION = 0.78;

// The camera stops for solids and for thin visual blockers such as the HQ canopy columns.
// Player movement and weapon rays still use SOLIDS only.
const CAMERA_BLOCKERS = [...SOLIDS, ...CAMERA_OCCLUDERS];
const CAMERA_RAY_PAD = 0.16; // gap kept between the camera and a blocker
const BODY_HALF_WIDTH = 0.34; // operative body half-width for sight-line rays
const BODY_RADIUS = 0.42; // radius kept around the operative so the camera stays outside it

export const EMPTY_INPUT: SimulationInput = {
  moveX: 0,
  moveZ: 0,
  sprint: false,
  jumpHeld: false,
  crouchHeld: false,
  aimHeld: false,
  fireHeld: false,
  jumpPressed: false,
  crouchPressed: false,
  reloadPressed: false,
  firePressed: false,
  slotPressed: null,
  abilityPressed: false,
  lookDX: 0,
  lookDY: 0,
};

function makeCamera(): CameraPose {
  return { x: 0, y: 3, z: 0, dirX: 1, dirY: 0, dirZ: 0, fov: 78 };
}

function makeDummy(spawn: (typeof DUMMY_SPAWNS)[number]): DummyState {
  return {
    id: spawn.id,
    anchorX: spawn.x,
    anchorY: spawn.y,
    anchorZ: spawn.z,
    team: spawn.team,
    facing: spawn.facing,
    active: true,
    hp: DUMMY_MAX_HP,
    maxHp: DUMMY_MAX_HP,
    flashTimer: 0,
    respawnTimer: 0,
    spawnTimer: 0.3 + spawn.id * 0.035,
    recoilX: 0,
    recoilZ: 0,
    recoilVX: 0,
    recoilVZ: 0,
  };
}

export function createSimulation(
  loadout: PoliticianLoadout,
  baseFov: number,
): SimulationState {
  const team = loadout.politician.team;
  const spawn = SPAWNS[team];
  const player: PlayerState = {
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: spawn.yaw,
    pitch: 0,
    grounded: true,
    coyote: COYOTE_TIME,
    jumpBuffer: 0,
    crouching: false,
    crouchBlend: 0,
    sliding: false,
    slideTimer: 0,
    slideDirX: 0,
    slideDirZ: 0,
    slideSpeed: 0,
    sprinting: false,
    aiming: false,
    speed: 0,
    weaponSlot: 0,
    ammo: [WEAPONS[0].magSize, WEAPONS[1].magSize],
    reserve: [WEAPONS[0].reserveStart, WEAPONS[1].reserveStart],
    fireCooldown: 0,
    muzzleKick: 0,
    reloading: false,
    reloadTimer: 0,
    swapToSlot: null,
    swapTimer: 0,
    abilityTimer: 0,
    cameraDist: 6.0,
  };

  const sim: SimulationState = {
    time: 0,
    matchTimer: MATCH_START_SECONDS,
    team,
    politicianId: loadout.politician.id,
    classId: loadout.classId,
    baseFov,
    player,
    dummies: DUMMY_SPAWNS.map(makeDummy),
    camera: makeCamera(),
    prevCamera: makeCamera(),
    prevX: player.x,
    prevY: player.y,
    prevZ: player.z,
    prevYaw: player.yaw,
    abilitySerial: 0,
    rng: 0x9e3779b9,
    events: [],
    steps: 0,
  };

  sim.camera.fov = baseFov;
  updateCamera(sim, 1, true);
  Object.assign(sim.prevCamera, sim.camera);
  return sim;
}

/** Deterministic PRNG for spread and recoil. Keeps simulation reproducible. */
function rand(sim: SimulationState): number {
  let x = sim.rng | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  sim.rng = x | 0;
  return ((x >>> 0) % 100000) / 100000;
}

export function setBaseFov(sim: SimulationState, fov: number): void {
  sim.baseFov = clamp(fov, 60, 110);
}

export function currentWeapon(sim: SimulationState): WeaponDef {
  return WEAPONS[sim.player.weaponSlot];
}

export function stepSimulation(
  sim: SimulationState,
  input: SimulationInput,
  dt: number = FIXED_DT,
): void {
  const p = sim.player;

  Object.assign(sim.prevCamera, sim.camera);
  sim.prevX = p.x;
  sim.prevY = p.y;
  sim.prevZ = p.z;
  sim.prevYaw = p.yaw;
  sim.events.length = 0;
  sim.time += dt;
  sim.steps++;
  sim.matchTimer = Math.max(0, sim.matchTimer - dt);

  // Look.
  p.yaw -= input.lookDX;
  p.pitch = clamp(p.pitch - input.lookDY, -1.05, 1.02);

  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  const rx = Math.cos(p.yaw);
  const rz = -Math.sin(p.yaw);

  // Movement direction in the yaw frame.
  const moving = Math.hypot(input.moveX, input.moveZ) > 0.02;
  const normX = moving ? input.moveX / Math.max(1, Math.hypot(input.moveX, input.moveZ)) : 0;
  const normZ = moving ? input.moveZ / Math.max(1, Math.hypot(input.moveX, input.moveZ)) : 0;
  const wishX = fx * normZ + rx * normX;
  const wishZ = fz * normZ + rz * normX;

  // Slide, crouch, aim and sprint states.
  const canStartSlide =
    input.crouchPressed &&
    !p.sliding &&
    p.grounded &&
    input.sprint &&
    input.moveZ > 0.1 &&
    !input.aimHeld &&
    p.speed > 4.9;

  if (canStartSlide) {
    const speed = Math.max(p.speed, 0.1);
    const dirX = Math.abs(p.vx) + Math.abs(p.vz) > 0.2 ? p.vx / speed : fx;
    const dirZ = Math.abs(p.vx) + Math.abs(p.vz) > 0.2 ? p.vz / speed : fz;
    const dirLen = Math.hypot(dirX, dirZ) || 1;
    p.sliding = true;
    p.slideTimer = SLIDE_DURATION;
    p.slideDirX = dirX / dirLen;
    p.slideDirZ = dirZ / dirLen;
    p.slideSpeed = clamp(p.speed * 1.28, 9.6, 11.2);
    p.crouching = true;
    p.sprinting = false;
    p.aiming = false;
  }

  if (p.sliding) {
    p.slideTimer -= dt;
    p.crouching = true;
    p.aiming = false;
    p.sprinting = false;
    if (p.slideTimer <= 0) {
      p.sliding = false;
      p.slideTimer = 0;
      p.crouching = input.crouchHeld;
      p.vx *= 0.86;
      p.vz *= 0.86;
    }
  } else {
    p.crouching = input.crouchHeld;
    p.aiming = input.aimHeld && !p.sprinting;
    p.sprinting =
      input.sprint &&
      input.moveZ > 0.1 &&
      moving &&
      !p.aiming &&
      !p.crouching &&
      p.grounded;
  }

  const postureTarget = p.crouching || p.sliding ? 1 : 0;
  p.crouchBlend += (postureTarget - p.crouchBlend) * damp(p.sliding ? 19 : 13, dt);
  if (Math.abs(postureTarget - p.crouchBlend) < 0.002) p.crouchBlend = postureTarget;
  const playerHeight = lerp(PLAYER_HEIGHT_STAND, PLAYER_HEIGHT_CROUCH, p.crouchBlend);

  // Jump buffering and coyote time.
  p.coyote = p.grounded ? COYOTE_TIME : Math.max(0, p.coyote - dt);
  p.jumpBuffer = Math.max(0, p.jumpBuffer - dt);
  if (input.jumpPressed) p.jumpBuffer = JUMP_BUFFER_TIME;
  let jumped = false;
  if (p.jumpBuffer > 0 && (p.grounded || p.coyote > 0)) {
    p.vy = JUMP_SPEED;
    p.grounded = false;
    p.coyote = 0;
    p.jumpBuffer = 0;
    jumped = true;
    if (p.sliding) {
      p.sliding = false;
      p.slideTimer = 0;
      p.crouching = input.crouchHeld;
    }
  }

  // Horizontal velocity.
  if (p.sliding && !jumped) {
    p.slideSpeed = Math.max(3.4, p.slideSpeed * Math.exp(-1.35 * dt));
    p.vx = p.slideDirX * p.slideSpeed;
    p.vz = p.slideDirZ * p.slideSpeed;
  } else {
    const maxSpeed = p.aiming
      ? AIM_SPEED
      : p.crouching
        ? CROUCH_SPEED
        : p.sprinting
          ? SPRINT_SPEED
          : WALK_SPEED;
    const targetVX = moving ? wishX * maxSpeed : 0;
    const targetVZ = moving ? wishZ * maxSpeed : 0;
    if (p.grounded) {
      const accel = moving ? (p.sprinting ? 34 : 48) : 42;
      const dvx = targetVX - p.vx;
      const dvz = targetVZ - p.vz;
      const dvLen = Math.hypot(dvx, dvz);
      const maxDelta = accel * dt;
      if (dvLen <= maxDelta) {
        p.vx = targetVX;
        p.vz = targetVZ;
      } else {
        p.vx += (dvx / dvLen) * maxDelta;
        p.vz += (dvz / dvLen) * maxDelta;
      }
    } else if (moving) {
      // Air control is deliberately limited so jumps commit.
      const airAccel = 15;
      const dvx = targetVX - p.vx;
      const dvz = targetVZ - p.vz;
      const dvLen = Math.hypot(dvx, dvz);
      const maxDelta = airAccel * dt;
      if (dvLen <= maxDelta) {
        p.vx = targetVX;
        p.vz = targetVZ;
      } else {
        p.vx += (dvx / dvLen) * maxDelta;
        p.vz += (dvz / dvLen) * maxDelta;
      }
    }
  }

  // Horizontal collision against solids and ramps, one axis at a time.
  const moveX = p.vx * dt;
  const moveZ = p.vz * dt;
  if (Math.abs(moveX) > 1e-6) {
    let nx = p.x + moveX;
    for (const s of SOLIDS) {
      if (s.maxY <= p.y + STEP_UP || s.minY >= p.y + playerHeight - 0.04) continue;
      if (circleOverlapsBox(nx, p.z, PLAYER_RADIUS, s.minX, s.maxX, s.minZ, s.maxZ)) {
        nx = moveX > 0 ? s.minX - PLAYER_RADIUS : s.maxX + PLAYER_RADIUS;
        p.vx = 0;
      }
    }
    const ramp = rampHeightAt(nx, p.z);
    if (ramp !== null && ramp > p.y + STEP_UP) {
      nx = p.x;
      p.vx = 0;
    }
    if (nx < PLAY_BOUNDS.minX) {
      nx = PLAY_BOUNDS.minX;
      p.vx = Math.max(0, p.vx);
    } else if (nx > PLAY_BOUNDS.maxX) {
      nx = PLAY_BOUNDS.maxX;
      p.vx = Math.min(0, p.vx);
    }
    p.x = nx;
  }
  if (Math.abs(moveZ) > 1e-6) {
    let nz = p.z + moveZ;
    for (const s of SOLIDS) {
      if (s.maxY <= p.y + STEP_UP || s.minY >= p.y + playerHeight - 0.04) continue;
      if (circleOverlapsBox(p.x, nz, PLAYER_RADIUS, s.minX, s.maxX, s.minZ, s.maxZ)) {
        nz = moveZ > 0 ? s.minZ - PLAYER_RADIUS : s.maxZ + PLAYER_RADIUS;
        p.vz = 0;
      }
    }
    const ramp = rampHeightAt(p.x, nz);
    if (ramp !== null && ramp > p.y + STEP_UP) {
      nz = p.z;
      p.vz = 0;
    }
    if (nz < PLAY_BOUNDS.minZ) {
      nz = PLAY_BOUNDS.minZ;
      p.vz = Math.max(0, p.vz);
    } else if (nz > PLAY_BOUNDS.maxZ) {
      nz = PLAY_BOUNDS.maxZ;
      p.vz = Math.min(0, p.vz);
    }
    p.z = nz;
  }

  // Keep the capsule from walking through dummies on the same level.
  for (const d of sim.dummies) {
    if (!d.active) continue;
    if (d.anchorY > p.y + playerHeight - 0.1 || d.anchorY + 2.3 < p.y + 0.1) continue;
    const dx = p.x - d.anchorX;
    const dz = p.z - d.anchorZ;
    const dist = Math.hypot(dx, dz);
    const minDist = PLAYER_RADIUS + 0.36;
    if (dist < minDist) {
      const push = dist > 1e-4 ? minDist - dist : minDist;
      const ux = dist > 1e-4 ? dx / dist : 1;
      const uz = dist > 1e-4 ? dz / dist : 0;
      p.x += ux * push;
      p.z += uz * push;
    }
  }

  // Vertical motion and ground snapping.
  if (jumped) {
    p.grounded = false;
    p.y += p.vy * dt;
  } else if (p.grounded) {
    const support = supportHeightAt(p.x, p.z, p.y);
    const delta = support - p.y;
    if (delta > 0.02) {
      if (delta <= STEP_UP + 0.03) {
        p.y = support;
        p.vy = 0;
      } else {
        p.grounded = false;
      }
    } else if (delta < -0.02) {
      if (-delta <= STEP_UP + 0.03) {
        p.y = support;
        p.vy = 0;
      } else {
        p.grounded = false;
      }
    } else {
      p.y = support;
      p.vy = 0;
    }
  }

  if (!p.grounded) {
    const lowJumpCut = !input.jumpHeld && p.vy > 2.4;
    p.vy += GRAVITY * (lowJumpCut ? 2.15 : 1) * dt;
    if (p.vy < -32) p.vy = -32;
    const oldY = p.y;
    p.y += p.vy * dt;
    if (p.vy <= 0) {
      const landSupport = supportHeightAt(p.x, p.z, oldY);
      if (p.y <= landSupport) {
        p.y = landSupport;
        p.vy = 0;
        p.grounded = true;
        p.coyote = COYOTE_TIME;
      }
    }
  }

  p.speed = Math.hypot(p.vx, p.vz);
  p.x = clamp(p.x, PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX);
  p.z = clamp(p.z, PLAY_BOUNDS.minZ, PLAY_BOUNDS.maxZ);

  updateCamera(sim, dt, false);
  updateWeapon(sim, input, dt);
  updateDummies(sim, dt);
}

function cameraPivotBlocked(x: number, y: number, z: number): boolean {
  for (const s of CAMERA_BLOCKERS) {
    if (
      x > s.minX - 0.18 &&
      x < s.maxX + 0.18 &&
      z > s.minZ - 0.18 &&
      z < s.maxZ + 0.18 &&
      y > s.minY - 0.05 &&
      y < s.maxY + 0.2
    ) {
      return true;
    }
  }
  return false;
}

function updateCamera(sim: SimulationState, dt: number, snap: boolean): void {
  const p = sim.player;
  const cam = sim.camera;
  const cosPitch = Math.cos(p.pitch);
  const sinPitch = Math.sin(p.pitch);
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  const rx = Math.cos(p.yaw);
  const rz = -Math.sin(p.yaw);
  const dirX = fx * cosPitch;
  const dirY = sinPitch;
  const dirZ = fz * cosPitch;

  // Over-the-shoulder framing: the operative covers about 18-19% of screen height
  // at 16:9 while idle or aiming, and sits left of the crosshair, so targets stay clear.
  const eye = 1.56 - 0.5 * p.crouchBlend;
  const pivotY = p.y + eye + 0.08;
  const desiredShoulder = p.aiming ? 0.82 : p.sprinting ? 1.08 : 1.0;
  let shoulder = 0;
  for (const scale of [1, 0.65, 0.3, 0]) {
    const candidate = desiredShoulder * scale;
    if (!cameraPivotBlocked(p.x + rx * candidate, pivotY, p.z + rz * candidate)) {
      shoulder = candidate;
      break;
    }
  }
  // Keep the operative at 15-20% of screen height across the FOV slider. Aiming zooms
  // in, so its constant is smaller; sprint, crouch and slide have their own constants
  // (blended by crouchBlend) so every posture stays in the band.
  const halfBase = (sim.baseFov * Math.PI) / 360;
  const halfAim = (sim.baseFov * 0.8 * Math.PI) / 360;
  const standDist = p.aiming ? 5.35 : p.sprinting ? 5.15 : 5.51;
  const heightDist = lerp(standDist, p.sliding ? 5.3 : 5.0, p.crouchBlend);
  const rawDist = heightDist / Math.tan(p.aiming ? halfAim : halfBase);
  const pivotX = p.x + rx * shoulder;
  const pivotZ = p.z + rz * shoulder;

  let nearest = rawDist;
  for (const s of CAMERA_BLOCKERS) {
    const t = rayAABB(pivotX, pivotY, pivotZ, -dirX, -dirY, -dirZ, s, nearest);
    if (t < nearest) nearest = t;
  }
  // Do not let an upward look push the camera through the ground.
  if (dirY > 0.001) {
    const groundHit = (pivotY - 0.3) / (dirY * rawDist);
    if (groundHit < 1) nearest = Math.min(nearest, rawDist * Math.max(0.12, groundHit));
  }
  // Floor keeps the camera outside a 0.42 m body radius around the player. A shoulder
  // offset of 0.42 m or more clears the body, so the camera may then collapse onto the
  // pivot instead of stopping inside a blocker right behind it.
  const minDist =
    shoulder >= BODY_RADIUS ? 0.05 : Math.sqrt(BODY_RADIUS * BODY_RADIUS - shoulder * shoulder);
  let allowed = Math.max(minDist, nearest - CAMERA_RAY_PAD);
  // The pivot ray clears the right shoulder only. Also trace from the operative's
  // centre and both body edges to the camera: a thin column (or any blocker) on one
  // of those sight lines pulls the camera in front of it. Repeat because a shorter
  // distance changes the sight lines.
  for (let pass = 0; pass < 3; pass++) {
    const d = Math.min(rawDist, allowed);
    const cx = pivotX - dirX * d;
    const cy = pivotY - dirY * d;
    const cz = pivotZ - dirZ * d;
    let cut = allowed;
    for (const lateral of [-BODY_HALF_WIDTH, 0, BODY_HALF_WIDTH]) {
      const qx = p.x + rx * lateral;
      const qz = p.z + rz * lateral;
      const vx = cx - qx;
      const vy = cy - pivotY;
      const vz = cz - qz;
      const len = Math.hypot(vx, vy, vz);
      if (len < 1e-4) continue;
      for (const s of CAMERA_BLOCKERS) {
        const t = rayAABB(qx, pivotY, qz, vx / len, vy / len, vz / len, s, len);
        if (t >= len) continue;
        // Axial distance to the hit (lateral offsets do not change it), less the pad.
        cut = Math.min(cut, Math.max(minDist, (t * d) / len - CAMERA_RAY_PAD));
      }
    }
    if (cut >= allowed - 1e-4) break;
    allowed = cut;
  }
  if (snap) {
    p.cameraDist = Math.min(rawDist, allowed);
  } else if (allowed < p.cameraDist) {
    p.cameraDist = allowed;
  } else {
    p.cameraDist += (allowed - p.cameraDist) * damp(7, dt);
  }
  p.cameraDist = Math.min(p.cameraDist, rawDist);
  const dist = Math.min(p.cameraDist, rawDist);

  cam.x = pivotX - dirX * dist;
  cam.y = Math.max(0.26, pivotY - dirY * dist);
  cam.z = pivotZ - dirZ * dist;
  cam.dirX = dirX;
  cam.dirY = dirY;
  cam.dirZ = dirZ;

  const targetFov = clamp(
    p.aiming ? sim.baseFov * 0.8 : p.sprinting ? sim.baseFov + 8 : sim.baseFov,
    38,
    118,
  );
  if (snap) {
    cam.fov = targetFov;
  } else {
    const rate = p.aiming ? 12 : p.sprinting ? 9 : 10;
    cam.fov += (targetFov - cam.fov) * damp(rate, dt);
    if (Math.abs(cam.fov - targetFov) < 0.015) cam.fov = targetFov;
  }
}

function updateWeapon(sim: SimulationState, input: SimulationInput, dt: number): void {
  const p = sim.player;
  p.fireCooldown = Math.max(0, p.fireCooldown - dt);
  p.muzzleKick = Math.max(0, p.muzzleKick - dt * 10);
  if (p.abilityTimer > 0) p.abilityTimer = Math.max(0, p.abilityTimer - dt);

  if (input.abilityPressed && p.abilityTimer <= 0.3) {
    p.abilityTimer = 4.5;
    sim.abilitySerial++;
  }

  // Weapon swap.
  if (input.slotPressed !== null && p.swapToSlot === null && input.slotPressed !== p.weaponSlot) {
    p.swapToSlot = input.slotPressed;
    p.swapTimer = WEAPONS[input.slotPressed].swapTime;
    p.reloading = false;
    p.reloadTimer = 0;
  }
  if (p.swapToSlot !== null) {
    p.swapTimer -= dt;
    if (p.swapTimer <= 0) {
      p.weaponSlot = p.swapToSlot;
      p.swapToSlot = null;
      p.swapTimer = 0;
      p.fireCooldown = Math.max(p.fireCooldown, 0.07);
    }
  }

  const weapon = currentWeapon(sim);

  // Reload.
  if (input.reloadPressed && !p.reloading && p.swapToSlot === null) {
    if (p.ammo[p.weaponSlot] < weapon.magSize && p.reserve[p.weaponSlot] > 0) {
      p.reloading = true;
      p.reloadTimer = weapon.reloadTime;
    }
  }
  if (p.reloading) {
    p.reloadTimer -= dt;
    if (p.reloadTimer <= 0) {
      const need = weapon.magSize - p.ammo[p.weaponSlot];
      const take = Math.min(need, p.reserve[p.weaponSlot]);
      p.ammo[p.weaponSlot] += take;
      p.reserve[p.weaponSlot] -= take;
      p.reloading = false;
      p.reloadTimer = 0;
    }
  }

  if (p.swapToSlot !== null) return;
  const wantFire = weapon.auto ? input.fireHeld : input.firePressed;
  if (!wantFire || p.fireCooldown > 0 || p.reloading || p.ammo[p.weaponSlot] <= 0) return;

  fireWeapon(sim, weapon);
}

function fireWeapon(sim: SimulationState, weapon: WeaponDef): void {
  const p = sim.player;
  const cam = sim.camera;

  p.ammo[p.weaponSlot]--;
  p.fireCooldown = weapon.fireInterval;
  p.muzzleKick = 1;

  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  const rx = Math.cos(p.yaw);
  const rz = -Math.sin(p.yaw);
  const muzzleX = p.x + rx * 0.38 + fx * 0.6;
  const muzzleY = p.y + 1.24 - 0.46 * p.crouchBlend;
  const muzzleZ = p.z + rz * 0.38 + fz * 0.6;

  const dirLen = Math.hypot(cam.dirX, cam.dirY, cam.dirZ) || 1;
  const vdx = cam.dirX / dirLen;
  const vdy = cam.dirY / dirLen;
  const vdz = cam.dirZ / dirLen;
  // Camera up, derived from right x view direction.
  const upX = -rz * vdy;
  const upY = rz * vdx - rx * vdz;
  const upZ = rx * vdy;

  let spread = p.aiming ? weapon.spreadAim : weapon.spreadHip;
  spread += Math.min(1, p.speed / SPRINT_SPEED) * weapon.spreadMoveMax * (p.aiming ? 0.35 : 1);
  if (!p.grounded) spread += 0.014;
  if (p.crouching && !p.sliding && !p.aiming) spread *= 0.72;
  spread = Math.max(0.0012, spread);

  type Aggregate = {
    dummy: DummyState;
    damage: number;
    pellets: number;
    dirX: number;
    dirZ: number;
  };
  const aggregates = new Map<number, Aggregate>();

  sim.events.push({
    type: "muzzle",
    x: muzzleX,
    y: muzzleY,
    z: muzzleZ,
    weapon: weapon.id,
  });

  for (let i = 0; i < weapon.pellets; i++) {
    const angle = rand(sim) * Math.PI * 2;
    const radius = Math.sqrt(rand(sim)) * spread;
    const ox = Math.cos(angle) * radius;
    const oy = Math.sin(angle) * radius;
    let dx = vdx + rx * ox + upX * oy;
    let dy = vdy + upY * oy;
    let dz = vdz + rz * ox + upZ * oy;
    const len = Math.hypot(dx, dy, dz) || 1;
    dx /= len;
    dy /= len;
    dz /= len;

    let bestT = weapon.range;
    for (const s of SOLIDS) {
      const t = rayAABB(cam.x, cam.y, cam.z, dx, dy, dz, s, bestT);
      if (t < bestT) bestT = t;
    }
    if (dy < -1e-6) {
      const groundT = -cam.y / dy;
      if (groundT > 0 && groundT < bestT) bestT = groundT;
    }

    let hitDummy: DummyState | null = null;
    let dummyT = bestT;
    for (const d of sim.dummies) {
      if (!d.active) continue;
      const t = rayCylinder(
        cam.x,
        cam.y,
        cam.z,
        dx,
        dy,
        dz,
        d.anchorX,
        d.anchorZ,
        DUMMY_RADIUS,
        d.anchorY + 0.55,
        d.anchorY + 2.35,
        dummyT,
      );
      if (t < dummyT) {
        dummyT = t;
        hitDummy = d;
      }
    }

    const endT = hitDummy ? dummyT : bestT;
    sim.events.push({
      type: "tracer",
      fromX: muzzleX,
      fromY: muzzleY,
      fromZ: muzzleZ,
      toX: cam.x + dx * endT,
      toY: cam.y + dy * endT,
      toZ: cam.z + dz * endT,
      color: weapon.tracer,
      width: weapon.pellets > 1 ? 0.85 : 1.35,
    });

    if (hitDummy) {
      const horiz = Math.hypot(dx, dz) || 1;
      const falloffT = clamp(
        (endT - weapon.falloffStart) / (weapon.falloffEnd - weapon.falloffStart),
        0,
        1,
      );
      const damage = weapon.damage * lerp(1, weapon.minDamageMult, falloffT);
      const existing = aggregates.get(hitDummy.id);
      if (existing) {
        existing.damage += damage;
        existing.pellets += 1;
        existing.dirX += dx / horiz;
        existing.dirZ += dz / horiz;
      } else {
        aggregates.set(hitDummy.id, {
          dummy: hitDummy,
          damage,
          pellets: 1,
          dirX: dx / horiz,
          dirZ: dz / horiz,
        });
      }
    }
  }

  // Recoil is applied to aim for a small, manageable kick.
  const aimDamp = p.aiming ? 0.72 : 1;
  p.pitch = clamp(p.pitch + weapon.recoilPitch * aimDamp, -1.05, 1.02);
  p.yaw += (rand(sim) * 2 - 1) * weapon.recoilYaw * aimDamp;

  let hitAny = false;
  let knockoutAny = false;

  for (const agg of aggregates.values()) {
    const d = agg.dummy;
    const len = Math.hypot(agg.dirX, agg.dirZ) || 1;
    const push = weapon.knockback * agg.pellets * 3.0;
    d.recoilVX += (agg.dirX / len) * push;
    d.recoilVZ += (agg.dirZ / len) * push;
    d.recoilVX = clamp(d.recoilVX, -10, 10);
    d.recoilVZ = clamp(d.recoilVZ, -10, 10);
    d.hp -= agg.damage;
    d.flashTimer = 0.1;
    hitAny = true;

    let knockout = false;
    if (d.hp <= 0) {
      d.hp = 0;
      d.active = false;
      d.respawnTimer = DUMMY_RESPAWN;
      knockout = true;
      knockoutAny = true;
    }

    sim.events.push({
      type: "burst",
      x: d.anchorX,
      y: d.anchorY + 1.5,
      z: d.anchorZ,
      dirX: agg.dirX / len,
      dirY: 0.35,
      dirZ: agg.dirZ / len,
      count: knockout ? weapon.burstCount + 18 : weapon.burstCount,
      team: d.team,
      knockout,
    });
  }

  if (hitAny) {
    sim.events.push({ type: "hitmarker", kind: knockoutAny ? "knockout" : "hit" });
  }
}

function updateDummies(sim: SimulationState, dt: number): void {
  for (const d of sim.dummies) {
    if (d.flashTimer > 0) d.flashTimer = Math.max(0, d.flashTimer - dt);
    if (d.spawnTimer > 0) d.spawnTimer = Math.max(0, d.spawnTimer - dt);

    if (!d.active) {
      d.respawnTimer -= dt;
      if (d.respawnTimer <= 0) {
        d.active = true;
        d.hp = d.maxHp;
        d.flashTimer = 0.09;
        d.spawnTimer = 0.28;
        d.recoilX = 0;
        d.recoilZ = 0;
        d.recoilVX = 0;
        d.recoilVZ = 0;
      }
    }

    // Weighted-base wobble: dummies never leave their posts.
    const spring = 140;
    const damping = 12;
    const ax = -spring * d.recoilX - damping * d.recoilVX;
    const az = -spring * d.recoilZ - damping * d.recoilVZ;
    d.recoilVX += ax * dt;
    d.recoilVZ += az * dt;
    d.recoilX = clamp(d.recoilX + d.recoilVX * dt, -0.42, 0.42);
    d.recoilZ = clamp(d.recoilZ + d.recoilVZ * dt, -0.42, 0.42);
    if (Math.abs(d.recoilX) < 1e-4 && Math.abs(d.recoilVX) < 1e-3) {
      d.recoilX = 0;
      d.recoilVX = 0;
    }
    if (Math.abs(d.recoilZ) < 1e-4 && Math.abs(d.recoilVZ) < 1e-3) {
      d.recoilZ = 0;
      d.recoilVZ = 0;
    }
  }
}

export function dummyShotHeight(d: DummyState): number {
  return d.anchorY + 1.5;
}

export function playerClassLine(
  politician: Politician,
  classDef: CampaignClass,
): string {
  return `${politician.name} · ${classDef.name}`;
}

export function zoneDeckHeight(): number {
  return DECK.y;
}
