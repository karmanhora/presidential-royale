import type { CampaignClass, Politician } from "../data/roster";
import { getPolitician, type Team } from "../data/roster";
import { EMOTE_COOLDOWN, emoteById } from "../data/emotes";
import type { SfxName } from "./audio/synth";
import {
  BOT_CAPTURE_EMOTE_CHANCE,
  BOT_EMOTE_COOLDOWN,
  BOT_KO_EMOTE_CHANCE,
  createBot,
  hasLineOfSight,
  onBotDamaged,
  resetBot,
  shoveBot,
  stepBots,
  type BotContext,
} from "./bot";
import { rollBotRecipes } from "./botLoadout";
import {
  FILIBUSTER_CONE_COS,
  FILIBUSTER_RANGE,
  ITEM_TIMERS,
  KNOCKOUT_BANNER_KINDS,
  MIC_CONE_COS,
  MIC_CONE_RANGE,
  PAD_PICKUP_RADIUS,
  PAD_RESPAWN_TIME,
  PAD_ROTATE_TIME,
  PAD_ROTATION,
  SLEEPY_NAP_TIME,
  SLEEPY_RADIUS,
  TAUNT_DURATION,
  type TauntId,
} from "./meme";
import { SPRINT_SPEED, eyeY, shotSpread } from "./aim";
import type { GameMap } from "./maps/types";
import {
  clamp,
  damp,
  lerp,
  rayAABB,
  rayCylinder,
  resolveCircleAgainstSolids,
} from "./math";
import { OPINION, SPECIAL_TUNING, specialForPolitician, type SpecialDef } from "./specials";
import type {
  BotState,
  CameraPose,
  PlayerState,
  PoliticianLoadout,
  SimulationInput,
  SimulationState,
  TapeZoneState,
} from "./types";
import {
  BARREL,
  MELEE,
  PRIMARY_WEAPON_IDS,
  RIFLE,
  SCATTERGUN,
  TAPE,
  meleeSkinById,
  reloadCuesFor,
  weaponById,
  type WeaponDef,
  type WeaponId,
} from "./weapons";

export const FIXED_DT = 1 / 60;
export const PLAYER_RADIUS = 0.38;
export const PLAYER_HEIGHT_STAND = 1.8;
export const PLAYER_HEIGHT_CROUCH = 1.12;
export const STEP_UP = 0.55;
export const MATCH_START_SECONDS = 222;
const GRAVITY = -19.5;
const JUMP_SPEED = 6.55;
const WALK_SPEED = 5.1;
const CROUCH_SPEED = 2.9;
const AIM_SPEED = 3.2;
/** First-person ADS look multipliers (1 = normal look; third-person aiming keeps 1). */
const FP_ADS_LOOK_SCALE = 0.62;
const FP_SCOPE_LOOK_SCALE = 0.42;
const COYOTE_TIME = 0.12;
const JUMP_BUFFER_TIME = 0.13;
/** Run 2.0: hit cylinder around the bot operative (radius, feet-relative bottom and top). */
const BOT_HIT_RADIUS = 0.45;
const BOT_HIT_BOTTOM = 0.15;
const BOT_HIT_TOP = 1.85;
/** Debate Mic vs the bot: shove speed (m/s) and stagger time (s). */
const MIC_BOT_KNOCK = 18;
const MIC_BOT_STUN = 0.55;
/** Filibuster Beam vs the bot: shove speed added per second while the cone holds it (m/s^2). */
const FILIBUSTER_BOT_SHOVE = 55;
/** Seconds a knocked-out player or bot stays out before respawning at its own HQ. */
export const RESPAWN_TIME = 3;
/** Match size: the player + 4 allied bots against 5 rival bots. */
export const SQUAD_SIZE = 5;
export const ALLY_BOT_COUNT = SQUAD_SIZE - 1;
export const RIVAL_BOT_COUNT = SQUAD_SIZE;
/** Electoral votes per knockout: 10 knockouts reach the 270 needed to win. */
export const KNOCKOUT_VOTES = 27;
/** Electoral votes needed to win the match (the first to 270 rule). */
export const SCORE_TARGET = 270;
const SLIDE_DURATION = 0.78;
/** Neutral district hold time (s) before the campaign captures it: one capture per district per match. */
const CAPTURE_HOLD_TIME = 2;
const CAPTURE_FLASH_TIME = 2.6;
const BOT_REACT_TIME = 2.2;
/** Deadpan bot lines when it watches the player's emote (original, parody only). */
const BOT_REACT_LINES = ["Noted.", "Bold move.", "I'll allow it.", "Cute routine.", "Focus, candidate."] as const;

// The camera stops for solids and for camera-only blockers (Maple Heights: HQ canopy columns;
// Capitol Hill Plaza: stair slices). Player movement and weapon rays use sim.map.solids only.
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
  useItemPressed: false,
  tauntPressed: false,
  emotePressed: null,
  meleePressed: false,
  specialPressed: false,
  lookDX: 0,
  lookDY: 0,
};

function makeCamera(): CameraPose {
  return { x: 0, y: 3, z: 0, dirX: 1, dirY: 0, dirZ: 0, fov: 78 };
}

/** Publish one sound cue. The audio layer alone decides how it sounds. */
function cue(sim: SimulationState, name: SfxName, x?: number, z?: number, value?: number): void {
  if (x !== undefined && z !== undefined) {
    sim.events.push({ type: "sfx", name, x, z, ...(value !== undefined ? { value } : {}) });
  } else {
    sim.events.push({ type: "sfx", name, ...(value !== undefined ? { value } : {}) });
  }
}

export function createSimulation(
  loadout: PoliticianLoadout,
  baseFov: number,
  map: GameMap,
): SimulationState {
  const team = loadout.politician.team;
  const spawn = map.spawns[team];
  const botTeam: Team = team === "red" ? "blue" : "red";
  // 5v5 squads: ids 0-3 are allied bots, ids 4-8 are rival bots. Every bot rolls a random
  // president (team-correct), class, weapon and shop cosmetics weighted by rarity.
  const recipes = rollBotRecipes(team, ALLY_BOT_COUNT, RIVAL_BOT_COUNT);
  const bots: BotState[] = recipes.map((recipe, index) => {
    const ally = index < ALLY_BOT_COUNT;
    const side: Team = ally ? team : botTeam;
    const slot = ally ? index : index - ALLY_BOT_COUNT;
    return createBot(side, map, {
      id: index,
      slot,
      politicianId: recipe.politicianId,
      classId: recipe.classId,
      weaponId: recipe.weaponId,
      equipped: recipe.equipped,
      flair: recipe.flair,
      emoteId: recipe.emoteId,
    });
  });
  const firstRival = bots[ALLY_BOT_COUNT];
  const opponent = getPolitician(firstRival.politicianId);
  const primaryId: WeaponId = PRIMARY_WEAPON_IDS.includes(loadout.primary) ? loadout.primary : RIFLE.id;
  const primaryDef = weaponById(primaryId);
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
    hp: 100,
    weaponSlot: 0,
    primaryWeapon: primaryId,
    slot1Weapon: primaryId,
    savedPrimaryAmmo: primaryDef.magSize,
    savedPrimaryReserve: primaryDef.reserveStart,
    ammo: [primaryDef.magSize, SCATTERGUN.magSize],
    reserve: [primaryDef.reserveStart, SCATTERGUN.reserveStart],
    meleeSkin: loadout.melee ?? "letter-opener",
    meleeTimer: 0,
    meleeCooldown: 0,
    meleeHitDone: false,
    meleeSerial: 0,
    fireStreak: 0,
    opinion: 0,
    specialTimer: 0,
    specialLoop: 0,
    specialSerial: 0,
    fireCooldown: 0,
    muzzleKick: 0,
    reloading: false,
    reloadTimer: 0,
    reloadCuesSent: 0,
    swapToSlot: null,
    swapTimer: 0,
    abilityTimer: 0,
    cameraDist: 6.0,
    heldItem: null,
    taunt: 0,
    tauntTimer: 0,
    redactedTimer: 0,
    shieldTimer: 0,
    shieldFlash: 0,
    laserTimer: 0,
    filibusterTimer: 0,
    micFlash: 0,
    emote: null,
    emoteTimer: 0,
    emoteCooldown: 0,
    emoteSerial: 0,
    dead: false,
    respawnTimer: 0,
    spawnProtect: 0,
    hurtTimer: 0,
    hurtDirX: 0,
    hurtDirZ: 0,
  };

  const sim: SimulationState = {
    time: 0,
    matchTimer: MATCH_START_SECONDS,
    map,
    team,
    politicianId: loadout.politician.id,
    classId: loadout.classId,
    baseFov,
    player,
    bots,
    botTeam,
    botPoliticianId: opponent.id,
    score: { red: 0, blue: 0 },
    targetScore: SCORE_TARGET,
    playerKos: 0,
    playerFlair: null,
    botEmoteCooldown: 0,
    winner: null,
    matchOver: false,
    suddenDeath: false,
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
    pads: map.pads.map((spot) => {
      const first = PAD_ROTATION.indexOf(spot.first);
      return {
        id: spot.id,
        label: spot.label,
        x: spot.x,
        y: spot.y,
        z: spot.z,
        item: spot.first,
        nextIndex: (first + 1) % PAD_ROTATION.length,
        respawnTimer: 0,
        itemTimer: PAD_ROTATE_TIME,
      };
    }),
    feed: [
      { id: -1, line: `${opponent.lastName} \u25b8 ${loadout.politician.lastName}`, team: botTeam },
      { id: -2, line: `${loadout.politician.lastName} \u25b8 ${opponent.lastName}`, team },
    ],
    banner: null,
    bannerSerial: 0,
    knockoutCount: 0,
    grenade: {
      active: false,
      flying: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      fuse: 0,
      cloudTimer: 0,
      cloudX: 0,
      cloudZ: 0,
    },
    powerPad: {
      x: map.powerPad.x,
      y: map.powerPad.y,
      z: map.powerPad.z,
      active: true,
      respawnTimer: 0,
    },
    projectiles: [],
    tapeZones: [],
    tapeSerial: 0,
    specialSerial: 0,
    specialX: 0,
    specialZ: 0,
    captures: 0,
    memeKos: 0,
    captureSerial: 0,
    captureFlash: null,
    captureHold: map.zones
      .filter((zone) => !zone.team)
      .map((zone) => ({ id: zone.id, label: zone.label, hold: 0, captured: false })),
    botReact: null,
    stepAccum: 0,
    stepFoot: 0,
    aimFromEye: false,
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

/** Weapon held in a slot: slot 1 carries the loadout primary or the power weapon, slot 2 the Wave Scattergun. */
export function slotWeaponId(p: PlayerState, slot: 0 | 1): WeaponId {
  return slot === 0 ? p.slot1Weapon : "scattergun";
}

export function currentWeapon(sim: SimulationState): WeaponDef {
  return weaponById(slotWeaponId(sim.player, sim.player.weaponSlot));
}

/**
 * Ground height under the player: the map's own support (ground, ramps, raised decks and
 * platforms), plus on maps with `standOnSolidTops` (Maple Heights) the flat top of any solid the
 * player's feet are already close to, so a jump onto a cover block, planter, crate or roof
 * parapet lands on it instead of dropping inside it. The map's supportHeightAt is left untouched
 * for bots and navigation, and Capitol Hill keeps its own platforms only (no new perches there).
 */
function playerSupportAt(sim: SimulationState, x: number, z: number, feetY: number): number {
  const height = sim.map.supportHeightAt(x, z, feetY);
  if (!sim.map.standOnSolidTops) return height;
  let top = height;
  for (const s of sim.map.solids) {
    if (s.maxY <= top + 0.001) continue;
    if (s.maxY > feetY + STEP_UP + 0.03) continue;
    // Stand while the body center is over the top; a small ledge overhang is allowed.
    if (x < s.minX - 0.12 || x > s.maxX + 0.12 || z < s.minZ - 0.12 || z > s.maxZ + 0.12) continue;
    top = s.maxY;
  }
  return top;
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

  // Match over: gameplay freezes on the final frame (time keeps running for idle animation).
  if (sim.matchOver) return;
  if (sim.botEmoteCooldown > 0) sim.botEmoteCooldown = Math.max(0, sim.botEmoteCooldown - dt);

  // Match clock: first to SCORE_TARGET electoral votes, or the leader when time runs out; a tie goes to sudden death.
  if (sim.matchTimer > 0) {
    sim.matchTimer = Math.max(0, sim.matchTimer - dt);
    if (sim.matchTimer <= 0 && !sim.suddenDeath) {
      const rival = sim.botTeam;
      if (sim.score[sim.team] > sim.score[rival]) endMatch(sim, sim.team);
      else if (sim.score[rival] > sim.score[sim.team]) endMatch(sim, rival);
      else {
        sim.suddenDeath = true;
        cue(sim, "crowdGasp");
      }
      if (sim.matchOver) return;
    }
  }

  // Knocked-out player: the camera holds at HQ while the respawn timer runs and the squads play on.
  if (p.dead) {
    if (p.hurtTimer > 0) p.hurtTimer = Math.max(0, p.hurtTimer - dt);
    p.respawnTimer -= dt;
    p.vx = 0;
    p.vz = 0;
    p.speed = 0;
    p.aiming = false;
    p.sprinting = false;
    p.sliding = false;
    updateCamera(sim, dt, false);
    updateProjectiles(sim, dt);
    updateTapeZones(sim, dt);
    updateDummies(sim, dt);
    stepBots(sim, dt, makeBotCtx(sim));
    if (p.dead && p.respawnTimer <= 0) respawnPlayer(sim);
    return;
  }
  if (p.spawnProtect > 0) p.spawnProtect = Math.max(0, p.spawnProtect - dt);
  if (p.hurtTimer > 0) p.hurtTimer = Math.max(0, p.hurtTimer - dt);

  // Look. First-person ADS slows the view (the scope more) so the sight picture stays steady;
  // third-person aiming is unchanged. The gate matches the aim state below: a held RMB does not
  // aim while sprinting or sliding, so the look stays at full speed there too.
  const adsLook =
    sim.aimFromEye && input.aimHeld && !p.sprinting && !p.sliding
      ? currentWeapon(sim).id === "marksman"
        ? FP_SCOPE_LOOK_SCALE
        : FP_ADS_LOOK_SCALE
      : 1;
  p.yaw -= input.lookDX * adsLook;
  p.pitch = clamp(p.pitch - input.lookDY * adsLook, -1.05, 1.02);

  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  const rx = Math.cos(p.yaw);
  const rz = -Math.sin(p.yaw);

  const moving = Math.hypot(input.moveX, input.moveZ) > 0.02;

  // Emote wheel: stand still and play a full-body clip. Movement, fire, ADS or any other action
  // cancels at once (no input lock, no cooldown penalty beyond the 1 s gate); damage does not
  // cancel. The camera is handled by the renderer: it dollies out of first person and back.
  if (p.emoteCooldown > 0) p.emoteCooldown = Math.max(0, p.emoteCooldown - dt);
  const emoteAction =
    moving ||
    input.fireHeld ||
    input.firePressed ||
    input.aimHeld ||
    input.jumpPressed ||
    input.crouchPressed ||
    input.reloadPressed ||
    input.meleePressed ||
    input.slotPressed !== null ||
    input.specialPressed ||
    input.useItemPressed ||
    input.abilityPressed;
  if (p.emote !== null) {
    if (emoteAction) {
      p.emote = null;
      p.emoteTimer = 0;
      p.emoteCooldown = EMOTE_COOLDOWN;
    } else {
      p.emoteTimer -= dt;
      if (p.emoteTimer <= 0) {
        p.emote = null;
        p.emoteTimer = 0;
        p.emoteCooldown = EMOTE_COOLDOWN;
      }
    }
  }
  if (input.emotePressed !== null) {
    const def = emoteById(input.emotePressed);
    if (def && p.emote === null && p.emoteCooldown <= 0 && p.grounded && !p.sliding) {
      // Emote while sprinting: stop first, then play. Zero the velocity so the clip starts still.
      p.emote = def.id;
      p.emoteTimer = def.duration;
      p.emoteCooldown = 0;
      p.emoteSerial++;
      p.vx = 0;
      p.vz = 0;
      p.speed = 0;
      p.sprinting = false;
      p.aiming = false;
      p.taunt = 0;
      p.tauntTimer = 0;
      sim.events.push({ type: "emote", id: def.id, name: def.name, x: p.x, y: p.y, z: p.z });
      reactToEmote(sim, def.name);
    }
  }
  if (p.emote !== null) {
    // Stand still with the weapon lowered for this step: neutralise every action input.
    input = {
      ...input,
      moveX: 0,
      moveZ: 0,
      sprint: false,
      jumpHeld: false,
      jumpPressed: false,
      crouchHeld: false,
      crouchPressed: false,
      aimHeld: false,
      fireHeld: false,
      firePressed: false,
      reloadPressed: false,
      slotPressed: null,
      meleePressed: false,
      specialPressed: false,
      abilityPressed: false,
      useItemPressed: false,
      emotePressed: null,
    };
  }

  // Movement direction in the yaw frame.
  const normX = moving ? input.moveX / Math.max(1, Math.hypot(input.moveX, input.moveZ)) : 0;
  const normZ = moving ? input.moveZ / Math.max(1, Math.hypot(input.moveX, input.moveZ)) : 0;
  const wishX = fx * normZ + rx * normX;
  const wishZ = fz * normZ + rz * normX;

  // Slide, crouch, aim and sprint states.
  const wasCrouching = p.crouching;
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
    cue(sim, "slide");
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
  if (p.crouching && !p.sliding && !wasCrouching) cue(sim, "crouch");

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
    cue(sim, "jump");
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
    let maxSpeed = p.aiming
      ? AIM_SPEED
      : p.crouching
        ? CROUCH_SPEED
        : p.sprinting
          ? SPRINT_SPEED
          : WALK_SPEED;
    // Character specials: Amtrak Joel dash speed, The Rally King aura speed for the caster.
    if (p.specialTimer > 0) {
      const kind = specialForPolitician(sim.politicianId).kind;
      if (kind === "train") {
        maxSpeed *= SPECIAL_TUNING.trainSpeedMult;
      } else if (
        kind === "rally" &&
        Math.hypot(p.x - sim.specialX, p.z - sim.specialZ) <= SPECIAL_TUNING.rallyRadius
      ) {
        maxSpeed *= SPECIAL_TUNING.rallySpeedMult;
      }
    }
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

  // Horizontal collision against solids and ramps. The capsule moves freely on both axes and is
  // then pushed out of every solid it overlaps along the shortest exit. That slides along walls
  // and around corners and can never snap the player to the far face of a box. The old per-axis
  // clamp did exactly that when a wall was touched flush or a bot shoved the capsule into a wall,
  // which read as a random teleport.
  const solids = sim.map.solids;
  const bounds = sim.map.bounds;
  const moveX = p.vx * dt;
  const moveZ = p.vz * dt;
  const bodyBottom = p.y;
  let nx = p.x + moveX;
  let nz = p.z + moveZ;
  if (Math.abs(moveX) > 1e-6) {
    const ramp = sim.map.rampHeightAt(nx, p.z);
    if (ramp !== null && ramp > p.y + STEP_UP) {
      nx = p.x;
      p.vx = 0;
    }
  }
  if (Math.abs(moveZ) > 1e-6) {
    const ramp = sim.map.rampHeightAt(nx, nz);
    if (ramp !== null && ramp > p.y + STEP_UP) {
      nz = p.z;
      p.vz = 0;
    }
  }
  const freeX = nx;
  const freeZ = nz;
  const pushed = resolveCircleAgainstSolids(nx, nz, PLAYER_RADIUS, bodyBottom, playerHeight, STEP_UP, solids);
  nx = pushed[0];
  nz = pushed[1];
  // Drop the velocity that points into the wall so speed, bob and footsteps stay honest.
  const pushX = nx - freeX;
  const pushZ = nz - freeZ;
  const pushLen = Math.hypot(pushX, pushZ);
  if (pushLen > 1e-6) {
    const nxn = pushX / pushLen;
    const nzn = pushZ / pushLen;
    const into = p.vx * nxn + p.vz * nzn;
    if (into < 0) {
      p.vx -= nxn * into;
      p.vz -= nzn * into;
    }
  }
  if (nx < bounds.minX) {
    nx = bounds.minX;
    p.vx = Math.max(0, p.vx);
  } else if (nx > bounds.maxX) {
    nx = bounds.maxX;
    p.vx = Math.min(0, p.vx);
  }
  if (nz < bounds.minZ) {
    nz = bounds.minZ;
    p.vz = Math.max(0, p.vz);
  } else if (nz > bounds.maxZ) {
    nz = bounds.maxZ;
    p.vz = Math.min(0, p.vz);
  }
  p.x = nx;
  p.z = nz;

  // Keep the capsule from walking through bots on the same level. Any shove from a bot is
  // resolved against solids again, so a bot can never push the player into (or through) a wall.
  for (const bot of sim.bots) {
    if (!bot.active) continue;
    if (bot.anchorY > p.y + playerHeight - 0.1 || bot.anchorY + 2.3 < p.y + 0.1) continue;
    const dx = p.x - bot.anchorX;
    const dz = p.z - bot.anchorZ;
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
  const settled = resolveCircleAgainstSolids(p.x, p.z, PLAYER_RADIUS, bodyBottom, playerHeight, STEP_UP, solids);
  p.x = settled[0];
  p.z = settled[1];

  // Vertical motion and ground snapping.
  if (jumped) {
    p.grounded = false;
    p.y += p.vy * dt;
  } else if (p.grounded) {
    const support = playerSupportAt(sim, p.x, p.z, p.y);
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
      const landSupport = playerSupportAt(sim, p.x, p.z, oldY);
      if (p.y <= landSupport) {
        const impact = -p.vy;
        p.y = landSupport;
        p.vy = 0;
        p.grounded = true;
        p.coyote = COYOTE_TIME;
        cue(sim, "land", undefined, undefined, impact);
      }
    }
  }

  p.speed = Math.hypot(p.vx, p.vz);
  p.x = clamp(p.x, bounds.minX, bounds.maxX);
  p.z = clamp(p.z, bounds.minZ, bounds.maxZ);

  // Soft footsteps follow ground distance so they stay in step with planted feet.
  if (p.grounded && !p.sliding && p.speed > 0.9) {
    sim.stepAccum += p.speed * dt;
    const stride = p.sprinting ? 2.3 : 1.85;
    if (sim.stepAccum >= stride) {
      sim.stepAccum -= stride;
      sim.stepFoot = sim.stepFoot === 0 ? 1 : 0;
      cue(
        sim,
        sim.map.surfaceAt(p.x, p.y, p.z) === "grass" ? "stepGrass" : "stepHard",
        undefined,
        undefined,
        p.sprinting ? 1.25 : 1,
      );
    }
  } else if (p.grounded) {
    sim.stepAccum = Math.min(sim.stepAccum, 1.2);
  } else {
    sim.stepAccum = 0;
  }

  updateCamera(sim, dt, false);
  updateSpecials(sim, input, dt);
  updateWeapon(sim, input, dt);
  updateMelee(sim, input, dt);
  updateMeme(sim, input, dt);
  updateCaptures(sim, dt);
  updateProjectiles(sim, dt);
  updateTapeZones(sim, dt);
  updateDummies(sim, dt);
  stepBots(sim, dt, makeBotCtx(sim));
}

function cameraPivotBlocked(sim: SimulationState, x: number, y: number, z: number): boolean {
  for (const s of sim.map.cameraBlockers) {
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
    if (!cameraPivotBlocked(sim, p.x + rx * candidate, pivotY, p.z + rz * candidate)) {
      shoulder = candidate;
      break;
    }
  }
  // Keep the operative at 15-20% of screen height across the FOV slider. Aiming zooms
  // in, so its constant is smaller; sprint, crouch and slide have their own constants
  // (blended by crouchBlend) so every posture stays in the band.
  const halfBase = (sim.baseFov * Math.PI) / 360;
  const halfAim = (sim.baseFov * currentWeapon(sim).aimFovMult * Math.PI) / 360;
  // Re-tuned for the 1.80 m GLB operative (the 1.86 m primitive used 5.35/5.15/5.51 and 5.3/5.0).
  const standDist = p.aiming ? 5.1 : p.sprinting ? 4.95 : 5.24;
  const heightDist = lerp(standDist, p.sliding ? 5.3 : 4.75, p.crouchBlend);
  const rawDist = heightDist / Math.tan(p.aiming ? halfAim : halfBase);
  const pivotX = p.x + rx * shoulder;
  const pivotZ = p.z + rz * shoulder;

  let nearest = rawDist;
  for (const s of sim.map.cameraBlockers) {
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
      for (const s of sim.map.cameraBlockers) {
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
    p.aiming ? sim.baseFov * currentWeapon(sim).aimFovMult : p.sprinting ? sim.baseFov + 8 : sim.baseFov,
    30,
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
    cue(sim, "rallyHorn");
  }

  // Weapon swap.
  if (
    input.slotPressed !== null &&
    p.swapToSlot === null &&
    input.slotPressed !== p.weaponSlot &&
    p.meleeTimer <= 0
  ) {
    p.swapToSlot = input.slotPressed;
    p.swapTimer = weaponById(slotWeaponId(p, input.slotPressed)).swapTime;
    p.reloading = false;
    p.reloadTimer = 0;
    cue(sim, "swap");
  }
  if (p.swapToSlot !== null) {
    p.swapTimer -= dt;
    if (p.swapTimer <= 0) {
      p.weaponSlot = p.swapToSlot;
      p.swapToSlot = null;
      p.swapTimer = 0;
      p.fireCooldown = Math.max(p.fireCooldown, 0.07);
      p.fireStreak = 0;
    }
  }

  const weapon = currentWeapon(sim);
  if (!input.fireHeld) p.fireStreak = 0;

  // Reload.
  if (input.reloadPressed && !p.reloading && p.swapToSlot === null && p.meleeTimer <= 0) {
    if (p.ammo[p.weaponSlot] < weapon.magSize && p.reserve[p.weaponSlot] > 0) {
      p.reloading = true;
      p.reloadTimer = weapon.reloadTime;
      p.reloadCuesSent = 0;
    }
  }
  if (p.reloading) {
    const progress = 1 - p.reloadTimer / weapon.reloadTime;
    // Fire each reload cue once, the frame the animation reaches its sync point.
    const reloadCues = reloadCuesFor(weapon.id);
    while (p.reloadCuesSent < reloadCues.length && progress >= reloadCues[p.reloadCuesSent].at) {
      cue(sim, reloadCues[p.reloadCuesSent].sfx);
      p.reloadCuesSent++;
    }
    p.reloadTimer -= dt;
    if (p.reloadTimer <= 0) finishReload(sim, weapon);
  }

  if (p.swapToSlot !== null || p.meleeTimer > 0) return;
  const wantFire = weapon.auto ? input.fireHeld : input.firePressed;
  if (!wantFire || p.fireCooldown > 0 || p.reloading) return;
  if (p.ammo[p.weaponSlot] <= 0) {
    p.fireCooldown = 0.24;
    cue(sim, "dryFire");
    return;
  }

  fireWeapon(sim, weapon);
}

/** Move the loaded rounds from reserve into the magazine of whichever slot holds this weapon. */
function finishReload(sim: SimulationState, weapon: WeaponDef): void {
  const p = sim.player;
  const slot = p.weaponSlot;
  const need = weapon.magSize - p.ammo[slot];
  const take = Math.min(need, p.reserve[slot]);
  p.ammo[slot] += take;
  p.reserve[slot] -= take;
  p.reloading = false;
  p.reloadTimer = 0;
}

/** The Rally King: fire cooldown multiplier for the caster inside the rally aura. */
function fireRateMult(sim: SimulationState): number {
  const p = sim.player;
  if (p.specialTimer <= 0) return 1;
  if (specialForPolitician(sim.politicianId).kind !== "rally") return 1;
  return Math.hypot(p.x - sim.specialX, p.z - sim.specialZ) <= SPECIAL_TUNING.rallyRadius
    ? SPECIAL_TUNING.rallyFireRateMult
    : 1;
}

function addOpinion(sim: SimulationState, amount: number): void {
  const before = sim.player.opinion;
  const after = Math.min(OPINION.max, before + amount);
  sim.player.opinion = after;
  if (before < OPINION.max && after >= OPINION.max) cue(sim, "specialReady");
}

/** True while The Orator's 4 s fact-check window is running. */
function factCheckActive(sim: SimulationState): boolean {
  return sim.player.specialTimer > 0 && specialForPolitician(sim.politicianId).kind === "orator";
}

function fireWeapon(sim: SimulationState, weapon: WeaponDef): void {
  const p = sim.player;
  const cam = sim.camera;

  p.ammo[p.weaponSlot]--;
  p.fireCooldown = weapon.fireInterval * fireRateMult(sim);
  p.muzzleKick = 1;
  p.taunt = 0;
  p.tauntTimer = 0;
  p.fireStreak = Math.min(24, p.fireStreak + 1);
  // The Filibuster SMG pitch rises with the streak (value feeds the synth's pitch factor).
  cue(
    sim,
    weapon.fireSfx,
    undefined,
    undefined,
    weapon.fireSfx === "filibusterSmg" ? p.fireStreak : undefined,
  );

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

  // First-person view: hitscan starts at the operative's eye so shots follow the first-person
  // reticle. Third-person keeps the existing over-the-shoulder camera origin. The ray
  // direction, spread, falloff, hitboxes and damage are the same in both views.
  const aimX = sim.aimFromEye ? p.x : cam.x;
  const aimY = sim.aimFromEye ? eyeY(p.y, p.crouchBlend) : cam.y;
  const aimZ = sim.aimFromEye ? p.z : cam.z;

  sim.events.push({
    type: "muzzle",
    x: muzzleX,
    y: muzzleY,
    z: muzzleZ,
    weapon: weapon.id,
  });

  // Lobbed projectiles (Red Tape glob, Pork Barrel) skip the hitscan path.
  if (weapon.projectile !== "none") {
    launchProjectile(sim, weapon, muzzleX, muzzleY, muzzleZ, vdx, vdy, vdz);
    applyRecoil(sim, weapon);
    return;
  }

  // Marksman tracer is a thin line in the shooter's team colour; other guns keep their warm trace.
  const tracerColor: [number, number, number] =
    weapon.id === "marksman"
      ? sim.team === "red"
        ? [1.0, 0.28, 0.26]
        : [0.32, 0.55, 1.0]
      : weapon.tracer;
  // Camera up, derived from right x view direction.
  const upX = -rz * vdy;
  const upY = rz * vdx - rx * vdz;
  const upZ = rx * vdy;

  // Shared with the HUD crosshair gap (src/game/aim.ts), so reticle and cone always match.
  const spread = shotSpread(p, weapon);

  type Aggregate = {
    dummy: BotState;
    damage: number;
    pellets: number;
    dirX: number;
    dirZ: number;
  };
  const aggregates = new Map<number, Aggregate>();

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
    for (const s of sim.map.solids) {
      const t = rayAABB(aimX, aimY, aimZ, dx, dy, dz, s, bestT);
      if (t < bestT) bestT = t;
    }
    if (dy < -1e-6) {
      const groundT = -aimY / dy;
      if (groundT > 0 && groundT < bestT) bestT = groundT;
    }

    let hitDummy: BotState | null = null;
    let dummyT = bestT;
    for (const d of sim.bots) {
      if (!d.active || d.team === sim.team) continue;
      const t = rayCylinder(
        aimX,
        aimY,
        aimZ,
        dx,
        dy,
        dz,
        d.anchorX,
        d.anchorZ,
        BOT_HIT_RADIUS,
        d.anchorY + BOT_HIT_BOTTOM,
        d.anchorY + BOT_HIT_TOP,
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
      toX: aimX + dx * endT,
      toY: aimY + dy * endT,
      toZ: aimZ + dz * endT,
      color: tracerColor,
      width: weapon.tracerWidth,
      hit: hitDummy ? "bot" : endT < weapon.range - 0.01 ? "world" : "miss",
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
  applyRecoil(sim, weapon);

  let hitAny = false;
  let knockoutAny = false;

  for (const agg of aggregates.values()) {
    const len = Math.hypot(agg.dirX, agg.dirZ) || 1;
    const push = weapon.knockback * agg.pellets * 3.0;
    const ko = damageDummy(sim, agg.dummy, agg.damage, agg.dirX / len, agg.dirZ / len, push, weapon.burstCount, {
      mark: true,
    });
    hitAny = true;
    if (ko) knockoutAny = true;
  }

  if (hitAny) {
    sim.events.push({ type: "hitmarker", kind: knockoutAny ? "knockout" : "hit" });
    cue(sim, "confettiPop", undefined, undefined, knockoutAny ? 1.5 : 1);
  }
}

function applyRecoil(sim: SimulationState, weapon: WeaponDef): void {
  const p = sim.player;
  const aimDamp = p.aiming ? 0.72 : 1;
  p.pitch = clamp(p.pitch + weapon.recoilPitch * aimDamp, -1.05, 1.02);
  p.yaw += (rand(sim) * 2 - 1) * weapon.recoilYaw * aimDamp;
}

function playerLastName(sim: SimulationState): string {
  return getPolitician(sim.politicianId).lastName;
}

function botLastName(sim: SimulationState): string {
  return getPolitician(sim.botPoliticianId).lastName;
}

/** Run 2.0: freeze the match on the winning knockout or at the final whistle. */
function endMatch(sim: SimulationState, winner: Team): void {
  if (sim.matchOver) return;
  sim.matchOver = true;
  sim.winner = winner;
  sim.player.aiming = false;
  sim.player.sprinting = false;
  sim.player.reloading = false;
}

/** Knockout bookkeeping: rotating feed line, rotating banner gag and their sound cues. */
function registerKnockout(sim: SimulationState, team: Team, line: string, flair: string | null = null): void {
  sim.knockoutCount++;
  sim.feed.unshift({ id: sim.knockoutCount, line, team, flair });
  if (sim.feed.length > 3) sim.feed.pop();
  sim.bannerSerial++;
  const kind = KNOCKOUT_BANNER_KINDS[(sim.knockoutCount - 1) % KNOCKOUT_BANNER_KINDS.length];
  sim.banner = {
    serial: sim.bannerSerial,
    kind,
    timer: ITEM_TIMERS.banner,
    maxTimer: ITEM_TIMERS.banner,
  };
  cue(sim, "knockoutPop");
  cue(sim, "feedPop");
  cue(sim, kind === "phone" ? "gagPhone" : kind === "split" ? "gagSplit" : "gagCards");
}

/** Who scored a knockout: the player squad, or one bot. Drives score, feed line and flair. */
interface KnockoutCredit {
  team: Team;
  name: string;
  flair: string | null;
  byPlayer: boolean;
  bot: BotState | null;
}

function playerCredit(sim: SimulationState): KnockoutCredit {
  return { team: sim.team, name: playerLastName(sim), flair: sim.playerFlair, byPlayer: true, bot: null };
}

function botCredit(bot: BotState): KnockoutCredit {
  return {
    team: bot.team,
    name: getPolitician(bot.politicianId).lastName,
    flair: bot.flair,
    byPlayer: false,
    bot,
  };
}

function victimName(bot: BotState): string {
  return getPolitician(bot.politicianId).lastName;
}

/**
 * Start a bot's celebration emote after a knockout or capture. The chance roll and the global
 * BOT_EMOTE_COOLDOWN rate cap keep bot emotes occasional: at most one bot starts one every 6 s.
 */
function tryBotEmote(sim: SimulationState, bot: BotState | null, chance: number): boolean {
  if (!bot || !bot.active || sim.matchOver || bot.emote !== null) return false;
  if (sim.botEmoteCooldown > 0 || !bot.emoteId) return false;
  if (rand(sim) > chance) return false;
  const def = emoteById(bot.emoteId);
  if (!def) return false;
  bot.emote = def.id;
  bot.emoteTimer = def.duration;
  bot.emoteSerial++;
  bot.vx = 0;
  bot.vz = 0;
  bot.speed = 0;
  bot.burstLeft = 0;
  bot.aiming = false;
  bot.reloading = false;
  bot.mode = "patrol";
  sim.botEmoteCooldown = BOT_EMOTE_COOLDOWN;
  sim.events.push({ type: "emote", id: def.id, name: def.name, x: bot.x, y: bot.y, z: bot.z, bot: true, botId: bot.id });
  return true;
}

/** One allied bot celebrates a team knockout or district capture (rate capped, chance roll). */
function allyCelebration(sim: SimulationState, chance: number): void {
  if (sim.botEmoteCooldown > 0 || sim.matchOver) return;
  const allies = sim.bots.filter(
    (b) =>
      b.team === sim.team &&
      b.active &&
      b.emote === null &&
      b.emoteId !== null &&
      b.sleepTimer <= 0 &&
      b.stunTimer <= 0,
  );
  if (allies.length === 0) return;
  const pick = allies[Math.floor(rand(sim) * allies.length) % allies.length];
  tryBotEmote(sim, pick, chance);
}

/** Add a knockout to the team score (KNOCKOUT_VOTES each) and end the match at 270. */
function creditKnockout(sim: SimulationState, credit: KnockoutCredit, victim: string, lineOverride?: string): void {
  sim.score[credit.team] += KNOCKOUT_VOTES;
  registerKnockout(sim, credit.team, lineOverride ?? `${credit.name} \u25b8 ${victim}`, credit.flair);
  if (credit.byPlayer) sim.playerKos += 1;
  // Bots occasionally emote after a knockout: the scorer if a bot, else one allied bot.
  if (credit.bot) tryBotEmote(sim, credit.bot, BOT_KO_EMOTE_CHANCE);
  else if (credit.byPlayer) allyCelebration(sim, BOT_KO_EMOTE_CHANCE * 0.6);
  if (sim.score[credit.team] >= sim.targetScore || sim.suddenDeath) endMatch(sim, credit.team);
}

/**
 * A bot's round hit the player. A raised Fact-Check Shield absorbs the hit (the bubble flashes
 * and the TRUE ding rings). Otherwise Approval drops, the HUD shows where the shot came from, a
 * hit sound plays, and at 0 the player is knocked out for RESPAWN_TIME seconds.
 */
function damagePlayer(sim: SimulationState, damage: number, fromX: number, fromZ: number, shooter: BotState | null = null): void {
  const p = sim.player;
  if (p.dead || sim.matchOver || p.spawnProtect > 0) return;
  // Fact-Check Shield: every hit is absorbed while the bubble is up. No HP loss, no hurt cue.
  if (p.shieldTimer > 0) {
    p.shieldFlash = ITEM_TIMERS.shieldFlash;
    cue(sim, "shieldOn");
    return;
  }
  p.hp -= damage;
  const dx = fromX - p.x;
  const dz = fromZ - p.z;
  const len = Math.hypot(dx, dz) || 1;
  p.hurtDirX = dx / len;
  p.hurtDirZ = dz / len;
  p.hurtTimer = 1.15;
  cue(sim, "hurt");
  if (p.hp > 0) return;

  p.hp = 0;
  p.dead = true;
  p.respawnTimer = RESPAWN_TIME;
  p.vx = 0;
  p.vz = 0;
  p.vy = 0;
  p.speed = 0;
  p.aiming = false;
  p.sprinting = false;
  p.sliding = false;
  p.reloading = false;
  p.reloadTimer = 0;
  p.spawnProtect = 0;
  const credit: KnockoutCredit = shooter
    ? botCredit(shooter)
    : { team: sim.botTeam, name: botLastName(sim), flair: null, byPlayer: false, bot: null };
  creditKnockout(sim, credit, playerLastName(sim));
}

/** Put the player back on their HQ pad with full approval, ammo and a short spawn shield. */
function respawnPlayer(sim: SimulationState): void {
  const p = sim.player;
  const spawn = sim.map.spawns[sim.team];
  p.dead = false;
  p.respawnTimer = 0;
  p.spawnProtect = 1.5;
  p.hp = 100;
  p.x = spawn.x;
  p.y = spawn.y;
  p.z = spawn.z;
  p.vx = 0;
  p.vy = 0;
  p.vz = 0;
  p.yaw = spawn.yaw;
  p.pitch = 0;
  p.grounded = true;
  p.coyote = COYOTE_TIME;
  p.jumpBuffer = 0;
  p.crouching = false;
  p.crouchBlend = 0;
  p.sliding = false;
  p.slideTimer = 0;
  p.sprinting = false;
  p.aiming = false;
  p.speed = 0;
  const primary = weaponById(p.primaryWeapon);
  p.slot1Weapon = p.primaryWeapon;
  p.savedPrimaryAmmo = primary.magSize;
  p.savedPrimaryReserve = primary.reserveStart;
  p.weaponSlot = 0;
  p.ammo = [primary.magSize, SCATTERGUN.magSize];
  p.reserve = [primary.reserveStart, SCATTERGUN.reserveStart];
  p.reloading = false;
  p.reloadTimer = 0;
  p.reloadCuesSent = 0;
  p.swapToSlot = null;
  p.swapTimer = 0;
  p.meleeTimer = 0;
  p.meleeCooldown = 0;
  p.meleeHitDone = false;
  p.fireCooldown = 0;
  p.fireStreak = 0;
  p.muzzleKick = 0;
  p.heldItem = null;
  p.taunt = 0;
  p.tauntTimer = 0;
  p.redactedTimer = 0;
  p.shieldTimer = 0;
  p.shieldFlash = 0;
  p.laserTimer = 0;
  p.filibusterTimer = 0;
  p.micFlash = 0;
  p.emote = null;
  p.emoteTimer = 0;
  p.emoteCooldown = 0;
  p.specialTimer = 0;
  p.specialLoop = 0;
  p.abilityTimer = 0;
  p.hurtTimer = 0;
  p.hurtDirX = 0;
  p.hurtDirZ = 0;
  sim.prevX = p.x;
  sim.prevY = p.y;
  sim.prevZ = p.z;
  sim.prevYaw = p.yaw;
  sim.stepAccum = 0;
  sim.projectiles.length = 0;
  sim.grenade.active = false;
  sim.grenade.flying = false;
  sim.grenade.cloudTimer = 0;
  updateCamera(sim, 1, true);
  Object.assign(sim.prevCamera, sim.camera);
  cue(sim, "respawnBlip");
}

function makeBotCtx(sim: SimulationState): BotContext {
  return {
    rand: () => rand(sim),
    cue: (name, x, z, value) => cue(sim, name, x, z, value),
    damagePlayer: (damage, fromX, fromZ, shooter) => damagePlayer(sim, damage, fromX, fromZ, shooter),
    damageBot: (shooter, victimId, damage, dirX, dirZ, weapon) => {
      const victim = sim.bots[victimId];
      if (!victim || !victim.active) return;
      damageDummy(sim, victim, damage, dirX, dirZ, weapon.knockback * 3, 8, {
        credit: botCredit(shooter),
        opinion: false,
        burstDy: 0.35,
      });
    },
  };
}

/**
 * Shared hit resolution for every damage source (hitscan, lobbed glob, blast, melee, specials).
 * Returns true when the hit was a knockout.
 */
function damageDummy(
  sim: SimulationState,
  d: BotState,
  damage: number,
  dirX: number,
  dirZ: number,
  push: number,
  burstCount: number,
  opts: { feedLine?: string; burstDy?: number; mark?: boolean; opinion?: boolean; credit?: KnockoutCredit } = {},
): boolean {
  const len = Math.hypot(dirX, dirZ) || 1;
  const ux = dirX / len;
  const uz = dirZ / len;
  d.recoilVX = clamp(d.recoilVX + ux * push, -12, 12);
  d.recoilVZ = clamp(d.recoilVZ + uz * push, -12, 12);
  d.hp -= damage;
  d.flashTimer = 0.1;
  // A bot taking a hit drops any celebration emote at once.
  const victim = d;
  if (victim.emote) {
    victim.emote = null;
    victim.emoteTimer = 0;
  }
  // The Orator: hits inside the 4 s window mark the target as fact-checked.
  if (opts.mark && factCheckActive(sim)) d.markTimer = SPECIAL_TUNING.markTime;
  // Only the player's own hits feed the Public Opinion meter.
  if (!opts.credit && opts.opinion !== false) addOpinion(sim, OPINION.gainHit);

  let knockout = false;
  if (d.hp <= 0) {
    d.hp = 0;
    d.active = false;
    d.respawnTimer = RESPAWN_TIME;
    knockout = true;
    const credit = opts.credit ?? playerCredit(sim);
    if (credit.byPlayer) {
      addOpinion(sim, OPINION.gainKnockout);
      // Economy: a knockout landed while one of the player's meme effects runs is a meme knockout.
      if (memeActive(sim)) sim.memeKos += 1;
    }
    creditKnockout(sim, credit, victimName(d), opts.feedLine);
  } else if (!opts.credit) {
    // Shot by the player: the bot turns toward the player and hunts, even from outside the view cone.
    onBotDamaged(sim, d);
  }

  sim.events.push({
    type: "burst",
    x: d.anchorX,
    y: d.anchorY + 1.5,
    z: d.anchorZ,
    dirX: ux,
    dirY: opts.burstDy ?? 0.35,
    dirZ: uz,
    count: knockout ? burstCount + 18 : burstCount,
    team: d.team,
    knockout,
  });
  return knockout;
}

function updateDummies(sim: SimulationState, dt: number): void {
  for (const d of sim.bots) {
    if (d.flashTimer > 0) d.flashTimer = Math.max(0, d.flashTimer - dt);
    if (d.spawnTimer > 0) d.spawnTimer = Math.max(0, d.spawnTimer - dt);
    if (d.sleepTimer > 0) d.sleepTimer = Math.max(0, d.sleepTimer - dt);
    if (d.slowTimer > 0) d.slowTimer = Math.max(0, d.slowTimer - dt);
    if (d.markTimer > 0) d.markTimer = Math.max(0, d.markTimer - dt);
    if (d.bumpTimer > 0) d.bumpTimer = Math.max(0, d.bumpTimer - dt);

    if (!d.active) {
      d.respawnTimer -= dt;
      if (d.respawnTimer <= 0) {
        // Bot respawn: back at its own HQ with full approval, ammo and a fresh patrol.
        resetBot(sim, d);
        d.flashTimer = 0.09;
        d.spawnTimer = 0.28;
        d.recoilX = 0;
        d.recoilZ = 0;
        d.recoilVX = 0;
        d.recoilVZ = 0;
        cue(sim, "respawnBlip", d.anchorX, d.anchorZ);
      }
    }

    // Weighted-base wobble: dummies never leave their posts. Red Tape slow softens the spring.
    const slowed = d.slowTimer > 0;
    const spring = slowed ? 52 : 140;
    const damping = slowed ? 8 : 12;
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

/**
 * Meme cones stop at walls: true when the shared line-of-sight test fails between the player's
 * chest and a point, so the Debate Mic and Filibuster Beam cannot reach the bot through cover.
 */
function coneBlocked(sim: SimulationState, tx: number, ty: number, tz: number): boolean {
  const p = sim.player;
  return !hasLineOfSight(sim.map, p.x, p.y + 1.3, p.z, tx, ty, tz);
}

/**
 * Meme layer: pickup pads, held items, paired effects, taunt cycle, knockout banners and the
 * Sleepy Grenade. Presentation (meshes, banners, sound) only reads these fields and events.
 */
/** True while a meme-layer effect runs on the player (laser eyes, filibuster, redacted, shield, mic). */
function memeActive(sim: SimulationState): boolean {
  const p = sim.player;
  return (
    p.laserTimer > 0 ||
    p.filibusterTimer > 0 ||
    p.redactedTimer > 0 ||
    p.shieldTimer > 0 ||
    p.micFlash > 0
  );
}

/** The nearest rival bot that can see the player's emote reacts: deadpan bubble, no gameplay change. */
function reactToEmote(sim: SimulationState, name: string): void {
  void name;
  const p = sim.player;
  let best: BotState | null = null;
  let bestDist = Infinity;
  for (const bot of sim.bots) {
    if (!bot.active || bot.emote !== null || bot.team === sim.team) continue;
    const dist = Math.hypot(bot.x - p.x, bot.z - p.z);
    if (dist > 24 || dist >= bestDist) continue;
    if (coneBlocked(sim, bot.x, bot.y + 1.3, bot.z)) continue;
    bestDist = dist;
    best = bot;
  }
  if (!best) return;
  sim.botReact = {
    serial: p.emoteSerial,
    text: BOT_REACT_LINES[(p.emoteSerial - 1) % BOT_REACT_LINES.length],
    timer: BOT_REACT_TIME,
    maxTimer: BOT_REACT_TIME,
    botId: best.id,
  };
}

/**
 * District capture: hold a neutral district (no spawn HQ) for 2 s while no rival bot is inside it.
 * Each neutral district flips once per match. Captures feed the end-of-match payout (+25 CC, +50 XP)
 * and an allied bot may celebrate the capture with its emote.
 */
function updateCaptures(sim: SimulationState, dt: number): void {
  const p = sim.player;
  for (const slot of sim.captureHold) {
    if (slot.captured) continue;
    const zone = sim.map.zones.find((z) => z.id === slot.id);
    if (!zone) continue;
    // A raised district (Redacted Island's Vault helipad) only counts bodies in its height band.
    const inBand = (y: number): boolean =>
      (zone.minY === undefined || y >= zone.minY) && (zone.maxY === undefined || y <= zone.maxY);
    const inZone = Math.hypot(p.x - zone.x, p.z - zone.z) <= zone.radius && inBand(p.y);
    // Any active rival bot inside the district contests the hold.
    const contested = sim.bots.some(
      (b) =>
        b.active &&
        b.team !== sim.team &&
        Math.hypot(b.x - zone.x, b.z - zone.z) <= zone.radius &&
        inBand(b.y),
    );
    if (inZone && !contested) {
      slot.hold += dt;
      if (slot.hold >= CAPTURE_HOLD_TIME) {
        slot.hold = CAPTURE_HOLD_TIME;
        slot.captured = true;
        sim.captures += 1;
        sim.captureSerial += 1;
        sim.captureFlash = {
          serial: sim.captureSerial,
          label: slot.label,
          timer: CAPTURE_FLASH_TIME,
          maxTimer: CAPTURE_FLASH_TIME,
        };
        sim.events.push({ type: "capture", district: slot.label, x: zone.x, z: zone.z, serial: sim.captureSerial });
        cue(sim, "capture");
        allyCelebration(sim, BOT_CAPTURE_EMOTE_CHANCE);
      }
    } else if (slot.hold > 0) {
      slot.hold = Math.max(0, slot.hold - dt * 2);
    }
  }
  if (sim.captureFlash) {
    sim.captureFlash.timer -= dt;
    if (sim.captureFlash.timer <= 0) sim.captureFlash = null;
  }
}

function updateMeme(sim: SimulationState, input: SimulationInput, dt: number): void {
  const p = sim.player;

  // The Library crate gives one stamp thunk shortly after the arena opens.
  if (sim.steps === 30) {
    const library = sim.pads.find((pad) => pad.id === "library");
    if (library) cue(sim, "crateStamp", library.x, library.z);
  }

  if (sim.banner) {
    sim.banner.timer -= dt;
    if (sim.banner.timer <= 0) sim.banner = null;
  }
  if (sim.botReact) {
    sim.botReact.timer -= dt;
    if (sim.botReact.timer <= 0) sim.botReact = null;
  }

  // Taunt cycle (T): point and laugh, wave, rally dance, deadpan reading.
  if (input.tauntPressed) {
    const next = ((p.taunt % 4) + 1) as TauntId;
    p.taunt = next;
    p.tauntTimer = TAUNT_DURATION[next as 1 | 2 | 3 | 4];
    cue(
      sim,
      next === 1 ? "tauntLaugh" : next === 2 ? "tauntCheer" : next === 3 ? "tauntDance" : "tauntRead",
    );
  }
  if (p.taunt !== 0) {
    p.tauntTimer -= dt;
    if (p.tauntTimer <= 0) {
      p.taunt = 0;
      p.tauntTimer = 0;
    }
  }

  // Effect timers.
  if (p.redactedTimer > 0) {
    p.redactedTimer = Math.max(0, p.redactedTimer - dt);
    if (p.redactedTimer === 0) cue(sim, "redactedOff");
  }
  if (p.shieldTimer > 0) {
    p.shieldTimer = Math.max(0, p.shieldTimer - dt);
    if (p.shieldTimer === 0) p.shieldFlash = 0;
  }
  if (p.shieldFlash > 0) p.shieldFlash = Math.max(0, p.shieldFlash - dt);
  if (p.laserTimer > 0) p.laserTimer = Math.max(0, p.laserTimer - dt);
  if (p.micFlash > 0) p.micFlash = Math.max(0, p.micFlash - dt);

  // Filibuster Beam: a 2 s cone of speech bubbles that leans every rival bot in front of it.
  if (p.filibusterTimer > 0) {
    p.filibusterTimer = Math.max(0, p.filibusterTimer - dt);
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    for (const bot of sim.bots) {
      if (!bot.active || bot.team === sim.team) continue;
      const dx = bot.x - p.x;
      const dz = bot.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.4 || dist > FILIBUSTER_RANGE) continue;
      if ((dx * fx + dz * fz) / dist < FILIBUSTER_CONE_COS) continue;
      // Bots have bodies: shove them down the cone and hold their fire while the beam is on them.
      if (!coneBlocked(sim, bot.x, bot.y + 1.15, bot.z)) {
        shoveBot(sim, bot, dx / dist, dz / dist, FILIBUSTER_BOT_SHOVE * dt);
        bot.stunTimer = Math.max(bot.stunTimer, 0.12);
      }
    }
  }

  // Sleepy Grenade: short lob, soft landing, 3 s Zzz cloud. Lands on ramps and raised floors.
  const g = sim.grenade;
  if (g.flying) {
    g.fuse -= dt;
    g.vy -= 14 * dt;
    g.x += g.vx * dt;
    g.y += g.vy * dt;
    g.z += g.vz * dt;
    const floorY = sim.map.supportHeightAt(g.x, g.z, g.y) + 0.22;
    if (g.y <= floorY || g.fuse <= 0) {
      g.y = Math.max(floorY, 0.22);
      g.flying = false;
      g.cloudTimer = SLEEPY_NAP_TIME;
      g.cloudX = g.x;
      g.cloudZ = g.z;
      cue(sim, "sleepyPoof", g.x, g.z);
      for (const d of sim.bots) {
        if (!d.active || d.team === sim.team) continue;
        if (Math.hypot(d.anchorX - g.x, d.anchorZ - g.z) <= SLEEPY_RADIUS) {
          d.sleepTimer = SLEEPY_NAP_TIME;
        }
      }
    }
  } else if (g.active) {
    g.cloudTimer -= dt;
    // Rival bots that step into the cloud while it lasts are lulled for the time left.
    if (g.cloudTimer > 0) {
      for (const cloudBot of sim.bots) {
        if (!cloudBot.active || cloudBot.team === sim.team) continue;
        if (Math.hypot(cloudBot.x - g.cloudX, cloudBot.z - g.cloudZ) <= SLEEPY_RADIUS) {
          cloudBot.sleepTimer = Math.max(cloudBot.sleepTimer, Math.min(g.cloudTimer, SLEEPY_NAP_TIME));
        }
      }
    }
    if (g.cloudTimer <= 0) {
      g.cloudTimer = 0;
      g.active = false;
      cue(sim, "sleepyEnd", g.cloudX, g.cloudZ);
    }
  }

  // Pickup pads: load on walk-over, rotate on a timer, respawn after a pickup.
  for (const pad of sim.pads) {
    if (pad.item === null) {
      pad.respawnTimer -= dt;
      if (pad.respawnTimer <= 0) {
        pad.respawnTimer = 0;
        pad.item = PAD_ROTATION[pad.nextIndex];
        pad.nextIndex = (pad.nextIndex + 1) % PAD_ROTATION.length;
        pad.itemTimer = PAD_ROTATE_TIME;
        cue(sim, "padSpawn", pad.x, pad.z);
        if (pad.item === "redacted-files") cue(sim, "crateStamp", pad.x, pad.z);
      }
      continue;
    }
    pad.itemTimer -= dt;
    if (pad.itemTimer <= 0) {
      pad.item = PAD_ROTATION[pad.nextIndex];
      pad.nextIndex = (pad.nextIndex + 1) % PAD_ROTATION.length;
      pad.itemTimer = PAD_ROTATE_TIME;
      cue(sim, "padSpawn", pad.x, pad.z);
      if (pad.item === "redacted-files") cue(sim, "crateStamp", pad.x, pad.z);
    }
    if (
      p.heldItem === null &&
      Math.abs(p.y - pad.y) <= 1.6 &&
      Math.hypot(p.x - pad.x, p.z - pad.z) <= PAD_PICKUP_RADIUS
    ) {
      p.heldItem = pad.item;
      pad.item = null;
      pad.respawnTimer = PAD_RESPAWN_TIME;
      cue(sim, "pickup", pad.x, pad.z);
    }
  }

  // Use the held item (F). Each item changes the match: it naps, shoves, staggers, hides or protects.
  if (input.useItemPressed) {
    const item = p.heldItem;
    if (item === null) {
      cue(sim, "itemEmpty");
      return;
    }
    p.heldItem = null;
    addOpinion(sim, OPINION.gainMemeItem);
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    switch (item) {
      case "debate-mic": {
        p.micFlash = ITEM_TIMERS.micFlash;
        sim.bannerSerial++;
        sim.banner = {
          serial: sim.bannerSerial,
          kind: "mic-drop",
          timer: ITEM_TIMERS.micBanner,
          maxTimer: ITEM_TIMERS.micBanner,
        };
        // Rival bots are movable bodies: the blast shoves each one back and staggers it.
        for (const micBot of sim.bots) {
          if (!micBot.active || micBot.team === sim.team) continue;
          const dx = micBot.x - p.x;
          const dz = micBot.z - p.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.4 || dist > MIC_CONE_RANGE) continue;
          if ((dx * fx + dz * fz) / dist < MIC_CONE_COS) continue;
          if (coneBlocked(sim, micBot.x, micBot.y + 1.15, micBot.z)) continue;
          shoveBot(sim, micBot, dx / dist, dz / dist, MIC_BOT_KNOCK);
          micBot.stunTimer = Math.max(micBot.stunTimer, MIC_BOT_STUN);
          micBot.flashTimer = Math.max(micBot.flashTimer, 0.12);
          micBot.sleepTimer = Math.max(0, micBot.sleepTimer - 0.6);
        }
        cue(sim, "micDrop");
        break;
      }
      case "redacted-files":
        p.redactedTimer = ITEM_TIMERS.redacted;
        cue(sim, "redactedOn");
        break;
      case "sleepy-grenade": {
        g.active = true;
        g.flying = true;
        g.x = p.x + fx * 0.7;
        g.y = p.y + 1.35;
        g.z = p.z + fz * 0.7;
        g.vx = fx * 11.5;
        g.vy = 4.6;
        g.vz = fz * 11.5;
        g.fuse = 1.2;
        g.cloudTimer = 0;
        g.cloudX = p.x;
        g.cloudZ = p.z;
        cue(sim, "sleepyThrow");
        break;
      }
      case "fact-check-shield":
        p.shieldTimer = ITEM_TIMERS.shield;
        p.shieldFlash = 0;
        cue(sim, "shieldOn");
        break;
      case "filibuster-beam":
        p.filibusterTimer = ITEM_TIMERS.filibuster;
        cue(sim, "filibuster");
        break;
      case "laser-eyes":
        p.laserTimer = ITEM_TIMERS.laser;
        cue(sim, "alterEgo");
        break;
    }
  }
}

// ---------------------------------------------------------------------------
// Red Tape Launcher globs and Pork Barrel Launcher barrels
// ---------------------------------------------------------------------------

function launchProjectile(
  sim: SimulationState,
  weapon: WeaponDef,
  x: number,
  y: number,
  z: number,
  vdx: number,
  vdy: number,
  vdz: number,
): void {
  const barrel = weapon.projectile === "barrel";
  const cfg = barrel ? BARREL : TAPE;
  sim.projectiles.push({
    id: ++sim.tapeSerial,
    kind: barrel ? "barrel" : "tape",
    x,
    y,
    z,
    vx: vdx * cfg.speed,
    vy: vdy * cfg.speed + cfg.lift,
    vz: vdz * cfg.speed,
    fuse: cfg.fuse,
    spin: rand(sim) * 6,
  });
  if (barrel) cue(sim, "porkWhistle", x, z);
}

function updateProjectiles(sim: SimulationState, dt: number): void {
  const list = sim.projectiles;
  for (let i = list.length - 1; i >= 0; i--) {
    const pr = list[i];
    const barrel = pr.kind === "barrel";
    pr.fuse -= dt;
    pr.spin += dt * 7;
    pr.vy -= (barrel ? BARREL.gravity : TAPE.gravity) * dt;

    const stepX = pr.vx * dt;
    const stepY = pr.vy * dt;
    const stepZ = pr.vz * dt;
    const step = Math.hypot(stepX, stepY, stepZ);
    let consumed = false;

    if (step > 1e-6) {
      const dx = stepX / step;
      const dy = stepY / step;
      const dz = stepZ / step;
      let tBest = step;
      let hitDummy: BotState | null = null;

      // Point-blank: the glob may already overlap a rival bot at the start of the step.
      for (const d of sim.bots) {
        if (!d.active || d.team === sim.team) continue;
        if (
          Math.hypot(pr.x - d.anchorX, pr.z - d.anchorZ) < BOT_HIT_RADIUS + 0.15 &&
          pr.y > d.anchorY + 0.2 &&
          pr.y < d.anchorY + BOT_HIT_TOP
        ) {
          tBest = 0;
          hitDummy = d;
          break;
        }
      }
      if (tBest > 0) {
        for (const s of sim.map.solids) {
          const t = rayAABB(pr.x, pr.y, pr.z, dx, dy, dz, s, tBest);
          if (t < tBest) {
            tBest = t;
            hitDummy = null;
          }
        }
        for (const d of sim.bots) {
          if (!d.active || d.team === sim.team) continue;
          const t = rayCylinder(
            pr.x,
            pr.y,
            pr.z,
            dx,
            dy,
            dz,
            d.anchorX,
            d.anchorZ,
            BOT_HIT_RADIUS + 0.12,
            d.anchorY + BOT_HIT_BOTTOM,
            d.anchorY + BOT_HIT_TOP,
            tBest,
          );
          if (t < tBest) {
            tBest = t;
            hitDummy = d;
          }
        }
        if (dy < -1e-6 && pr.y > 0.12) {
          const groundT = (pr.y - 0.12) / -dy;
          if (groundT < tBest) {
            tBest = groundT;
            hitDummy = null;
          }
        }
      }

      if (tBest < step - 1e-5) {
        const ix = pr.x + dx * tBest;
        const iy = pr.y + dy * tBest;
        const iz = pr.z + dz * tBest;
        impactProjectile(sim, pr, barrel, ix, iy, iz, dx, dy, dz, hitDummy);
        consumed = true;
      } else {
        pr.x += stepX;
        pr.y += stepY;
        pr.z += stepZ;
      }
    }

    if (!consumed && pr.fuse <= 0) {
      impactProjectile(sim, pr, barrel, pr.x, Math.max(0.12, pr.y), pr.z, pr.vx, pr.vy, pr.vz, null);
      consumed = true;
    }
    if (consumed) list.splice(i, 1);
  }
}

function impactProjectile(
  sim: SimulationState,
  pr: SimulationState["projectiles"][number],
  barrel: boolean,
  x: number,
  y: number,
  z: number,
  dx: number,
  _dy: number,
  dz: number,
  hitDummy: BotState | null,
): void {
  if (barrel) {
    explodeBarrel(sim, x, Math.max(0.3, y), z);
    return;
  }
  // Red Tape glob: sticks to a dummy, the ground or a wall and leaves a slow patch.
  const zone: TapeZoneState = {
    id: pr.id,
    x,
    y: hitDummy ? y : Math.min(y, 0.03),
    z,
    timer: TAPE.patchTime,
    maxTimer: TAPE.patchTime,
    dummyId: hitDummy ? hitDummy.id : -1,
  };
  sim.tapeZones.push(zone);
  cue(sim, "tapeStick", x, z);
  if (hitDummy) {
    const def = weaponById("redtape");
    const hlen = Math.hypot(dx, dz) || 1;
    hitDummy.slowTimer = Math.max(hitDummy.slowTimer, TAPE.slowTime);
    const ko = damageDummy(sim, hitDummy, def.damage, dx / hlen, dz / hlen, def.knockback * 3, 10, {
      mark: true,
    });
    sim.events.push({ type: "hitmarker", kind: ko ? "knockout" : "hit" });
    cue(sim, "confettiPop", undefined, undefined, ko ? 1.5 : 1);
  }
}

function updateTapeZones(sim: SimulationState, dt: number): void {
  const zones = sim.tapeZones;
  for (let i = zones.length - 1; i >= 0; i--) {
    const z = zones[i];
    z.timer -= dt;
    if (z.dummyId >= 0) {
      const d = sim.bots[z.dummyId];
      if (d) {
        z.x = d.anchorX + d.recoilX;
        z.z = d.anchorZ + d.recoilZ;
        if (d.active) d.slowTimer = Math.max(d.slowTimer, Math.min(TAPE.slowTime, z.timer + 0.02));
      }
    } else {
      for (const d of sim.bots) {
        if (!d.active || d.team === sim.team) continue;
        if (Math.hypot(d.anchorX - z.x, d.anchorZ - z.z) <= TAPE.radius) {
          d.slowTimer = Math.max(d.slowTimer, 0.14);
        }
      }
    }
    if (z.timer <= 0) {
      zones.splice(i, 1);
      cue(sim, "tapeRip", z.x, z.z);
    }
  }
}

function explodeBarrel(sim: SimulationState, x: number, y: number, z: number): void {
  sim.events.push({ type: "explosion", x, y, z, radius: BARREL.radius });
  cue(sim, "porkBoom", x, z);
  cue(sim, "crowdGasp", x, z);
  let hitAny = false;
  let knockoutAny = false;
  for (const d of sim.bots) {
    if (!d.active || d.team === sim.team) continue;
    const dx = d.anchorX - x;
    const dz = d.anchorZ - z;
    const distH = Math.hypot(dx, dz);
    const dist = Math.hypot(distH, d.anchorY + 1.2 - y);
    if (dist > BARREL.radius) continue;
    let dmg: number;
    if (dist <= BARREL.directRadius) {
      dmg = BARREL.directDamage;
    } else if (dist <= BARREL.innerRadius) {
      dmg = BARREL.innerDamage;
    } else {
      dmg = lerp(
        BARREL.innerDamage,
        BARREL.outerDamage,
        clamp((dist - BARREL.innerRadius) / (BARREL.radius - BARREL.innerRadius), 0, 1),
      );
    }
    const hlen = distH || 1;
    const ux = distH > 1e-3 ? dx / hlen : -Math.sin(sim.player.yaw);
    const uz = distH > 1e-3 ? dz / hlen : -Math.cos(sim.player.yaw);
    const push = BARREL.knockback * (1 - 0.55 * clamp(dist / BARREL.radius, 0, 1));
    const ko = damageDummy(sim, d, dmg, ux, uz, push, 30, { mark: true, burstDy: 0.5 });
    hitAny = true;
    if (ko) knockoutAny = true;
  }
  if (hitAny) sim.events.push({ type: "hitmarker", kind: knockoutAny ? "knockout" : "hit" });
}

// ---------------------------------------------------------------------------
// Melee: quick swing, short lunge, blindside bonus, three prop skins
// ---------------------------------------------------------------------------

function lungePlayer(sim: SimulationState, dx: number, dz: number): void {
  const p = sim.player;
  const bounds = sim.map.bounds;
  // Same push-out resolver as walking, so a lunge slides along a wall instead of sticking.
  const out = resolveCircleAgainstSolids(
    clamp(p.x + dx, bounds.minX, bounds.maxX),
    clamp(p.z + dz, bounds.minZ, bounds.maxZ),
    PLAYER_RADIUS,
    p.y,
    PLAYER_HEIGHT_STAND,
    STEP_UP,
    sim.map.solids,
  );
  p.x = out[0];
  p.z = out[1];
}

function updateMelee(sim: SimulationState, input: SimulationInput, dt: number): void {
  const p = sim.player;
  if (p.meleeCooldown > 0) p.meleeCooldown = Math.max(0, p.meleeCooldown - dt);
  if (input.meleePressed && p.meleeCooldown <= 0 && p.meleeTimer <= 0 && p.swapToSlot === null) {
    p.meleeTimer = MELEE.duration;
    p.meleeCooldown = MELEE.cooldown;
    p.meleeHitDone = false;
    p.meleeSerial++;
    p.reloading = false;
    p.reloadTimer = 0;
    p.taunt = 0;
    p.tauntTimer = 0;
    p.fireStreak = 0;
    cue(sim, "meleeWhoosh");
  }
  if (p.meleeTimer <= 0) return;

  const lungeTime = 0.2;
  const elapsed = MELEE.duration - p.meleeTimer;
  if (elapsed < lungeTime && p.grounded) {
    const speed = (1 - elapsed / lungeTime) * MELEE.lunge;
    let lx = -Math.sin(p.yaw);
    let lz = -Math.cos(p.yaw);
    // Soft aim: when a dummy is already inside the swing cone, the lunge steers toward it.
    // The camera sits 1 m to the right of the body, so a crosshair-centred target at close
    // range sits off the body's facing line; steering keeps it inside the cone after the lunge.
    let nearest = Infinity;
    for (const bot of sim.bots) {
      if (!bot.active || bot.team === sim.team) continue;
      if (Math.abs(bot.anchorY - p.y) > 1.6) continue;
      const dx = bot.anchorX - p.x;
      const dz = bot.anchorZ - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > MELEE.range + 0.45 || dist < 1e-3) continue;
      if ((dx * lx + dz * lz) / dist < MELEE.coneCos) continue;
      if (dist < nearest) {
        nearest = dist;
        lx = dx / dist;
        lz = dz / dist;
      }
    }
    // Do not lunge when the target is already next to the operative.
    if (nearest > 1.0) lungePlayer(sim, lx * speed * dt, lz * speed * dt);
  }
  p.meleeTimer -= dt;
  const now = MELEE.duration - Math.max(0, p.meleeTimer);
  if (!p.meleeHitDone && now >= MELEE.hitTime) {
    p.meleeHitDone = true;
    resolveMelee(sim);
  }
  if (p.meleeTimer <= 0) p.meleeTimer = 0;
}

function resolveMelee(sim: SimulationState): void {
  const p = sim.player;
  const skin = meleeSkinById(p.meleeSkin);
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  // Prop sound per skin at the contact moment: metallic ting, scissor snip or pen scratch.
  cue(sim, skin.id === "golden-scissors" ? "meleeSnip" : skin.id === "executive-pen" ? "meleeScratch" : "meleeTing");

  let target: BotState | null = null;
  let bestScore = Infinity;
  let tx = 0;
  let tz = 0;
  for (const d of sim.bots) {
    if (!d.active || d.team === sim.team) continue;
    if (Math.abs(d.anchorY - p.y) > 1.6) continue;
    const dx = d.anchorX - p.x;
    const dz = d.anchorZ - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist > MELEE.range + 0.45) continue;
    const dot = dist > 1e-4 ? (dx * fx + dz * fz) / dist : 1;
    if (dot < MELEE.coneCos) continue;
    const score = dist - dot * 0.9;
    if (score < bestScore) {
      bestScore = score;
      target = d;
      tx = dx;
      tz = dz;
    }
  }

  if (!target) {
    sim.events.push({
      type: "melee",
      skin: skin.id,
      x: p.x,
      y: p.y + 1.25 - 0.4 * p.crouchBlend,
      z: p.z,
      dirX: fx,
      dirZ: fz,
      hit: false,
      blindside: false,
      knockout: false,
    });
    return;
  }

  const dist = Math.hypot(tx, tz) || 1;
  // Blindside: the attacker stands behind the target's facing plane.
  const behindX = p.x - target.anchorX;
  const behindZ = p.z - target.anchorZ;
  const blen = Math.hypot(behindX, behindZ) || 1;
  const dummyFx = Math.sin(target.facing);
  const dummyFz = Math.cos(target.facing);
  const blindside = (behindX * dummyFx + behindZ * dummyFz) / blen < MELEE.blindsideDot;
  const feedLine =
    skin.id === "executive-pen"
      ? "Executive Pen \u25b8 signed into law"
      : blindside
        ? `${skin.name} \u25b8 blindsided`
        : undefined;
  const ko = damageDummy(
    sim,
    target,
    blindside ? MELEE.blindsideDamage : MELEE.damage,
    tx / dist,
    tz / dist,
    MELEE.knockback,
    blindside ? 28 : 14,
    { feedLine, burstDy: 0.4, mark: true },
  );
  // damageDummy already added the flat hit gain; top up to the melee rate (blindside pays more).
  addOpinion(sim, (blindside ? OPINION.gainMeleeBlindside : OPINION.gainMeleeHit) - OPINION.gainHit);
  sim.events.push({
    type: "melee",
    skin: skin.id,
    x: p.x,
    y: p.y + 1.25 - 0.4 * p.crouchBlend,
    z: p.z,
    dirX: fx,
    dirZ: fz,
    hit: true,
    blindside,
    knockout: ko,
  });
  sim.events.push({ type: "hitmarker", kind: ko ? "knockout" : "hit" });
  cue(sim, "confettiPop", undefined, undefined, ko ? 1.5 : 1);
}

// ---------------------------------------------------------------------------
// Character specials (Public Opinion meter) and the Town Hall power pad
// ---------------------------------------------------------------------------

function updateSpecials(sim: SimulationState, input: SimulationInput, dt: number): void {
  const p = sim.player;
  const def: SpecialDef = specialForPolitician(sim.politicianId);

  // Power weapon pad: the Pork Barrel Launcher replaces slot 1 until its 3 barrels are gone.
  const pad = sim.powerPad;
  const powerPad = sim.map.powerPad;
  if (pad.active) {
    if (
      p.slot1Weapon === p.primaryWeapon &&
      p.meleeTimer <= 0 &&
      Math.abs(p.y - pad.y) <= 1.5 &&
      Math.hypot(p.x - pad.x, p.z - pad.z) <= powerPad.radius
    ) {
      pad.active = false;
      pad.respawnTimer = powerPad.respawn;
      p.savedPrimaryAmmo = p.ammo[0];
      p.savedPrimaryReserve = p.reserve[0];
      p.slot1Weapon = "porkbarrel";
      p.ammo[0] = weaponById("porkbarrel").magSize;
      p.reserve[0] = 0;
      p.reloading = false;
      p.reloadTimer = 0;
      p.weaponSlot = 0;
      p.swapToSlot = null;
      p.swapTimer = 0;
      p.fireCooldown = Math.max(p.fireCooldown, 0.35);
      p.fireStreak = 0;
      cue(sim, "powerPickup");
    }
  } else {
    pad.respawnTimer -= dt;
    if (pad.respawnTimer <= 0) {
      pad.respawnTimer = 0;
      pad.active = true;
      cue(sim, "padSpawn", pad.x, pad.z);
    }
  }
  // Out of barrels: hand the stowed primary back.
  if (p.slot1Weapon === "porkbarrel" && p.ammo[0] <= 0 && p.reserve[0] <= 0 && !p.reloading) {
    if (p.weaponSlot === 1) {
      p.weaponSlot = 0;
      p.swapToSlot = null;
      p.swapTimer = 0;
    }
    p.slot1Weapon = p.primaryWeapon;
    p.ammo[0] = p.savedPrimaryAmmo;
    p.reserve[0] = p.savedPrimaryReserve;
    p.fireCooldown = Math.max(p.fireCooldown, 0.3);
    cue(sim, "swap");
  }

  // Timer and looping cues for the running special.
  if (p.specialTimer > 0) {
    p.specialTimer = Math.max(0, p.specialTimer - dt);
    if (def.kind === "train" || def.kind === "rally") {
      // The train trail and the Rally King aura both follow the caster.
      sim.specialX = p.x;
      sim.specialZ = p.z;
    }
    if (def.kind === "train") {
      // Shoulder-check: rival bots within reach are knocked aside and take a light hit.
      for (const d of sim.bots) {
        if (!d.active || d.team === sim.team || d.bumpTimer > 0) continue;
        const dx = d.anchorX - p.x;
        const dz = d.anchorZ - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist > SPECIAL_TUNING.trainBumpRadius + PLAYER_RADIUS) continue;
        d.bumpTimer = 0.5;
        const hlen = dist || 1;
        const ux = dist > 1e-3 ? dx / hlen : -Math.sin(p.yaw);
        const uz = dist > 1e-3 ? dz / hlen : -Math.cos(p.yaw);
        const ko = damageDummy(sim, d, SPECIAL_TUNING.trainBumpDamage, ux, uz, SPECIAL_TUNING.trainBumpPush, 18, {
          burstDy: 0.25,
          mark: true,
        });
        sim.events.push({ type: "hitmarker", kind: ko ? "knockout" : "hit" });
        cue(sim, "confettiPop", undefined, undefined, ko ? 1.5 : 1);
      }
    } else if (def.kind === "banner") {
      if (Math.hypot(p.x - sim.specialX, p.z - sim.specialZ) <= SPECIAL_TUNING.bannerRadius) {
        p.hp = Math.min(100, p.hp + SPECIAL_TUNING.bannerRegenPerSec * dt);
        // Reload instantly inside the banner zone.
        if (p.reloading) p.reloadTimer = Math.min(p.reloadTimer, 0.001);
      }
    }
    if (p.specialTimer <= 0) {
      p.specialTimer = 0;
      p.specialLoop = 0;
    } else if (def.loopSfx) {
      p.specialLoop -= dt;
      if (p.specialLoop <= 0) {
        p.specialLoop = def.loopInterval ?? 0.6;
        cue(sim, def.loopSfx);
      }
    }
  }

  // Activate with X at a full meter.
  if (input.specialPressed && p.specialTimer <= 0 && p.opinion >= OPINION.max) {
    p.opinion = 0;
    p.specialTimer = def.duration;
    p.specialLoop = 0.02;
    p.specialSerial++;
    sim.specialSerial++;
    sim.specialX = p.x;
    sim.specialZ = p.z;
    sim.events.push({ type: "special", kind: def.kind, x: p.x, y: p.y, z: p.z });
    cue(sim, def.sfx);

    if (def.kind === "orator") {
      // Mic-drop shockwave: damages, slows and pushes every rival bot in the ring.
      let hitAny = false;
      let knockoutAny = false;
      for (const d of sim.bots) {
        if (!d.active || d.team === sim.team) continue;
        const dx = d.anchorX - p.x;
        const dz = d.anchorZ - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist > SPECIAL_TUNING.shockRadius) continue;
        const hlen = dist || 1;
        const ux = dist > 1e-3 ? dx / hlen : -Math.sin(p.yaw);
        const uz = dist > 1e-3 ? dz / hlen : -Math.cos(p.yaw);
        const push = SPECIAL_TUNING.shockPush * (1 - 0.5 * clamp(dist / SPECIAL_TUNING.shockRadius, 0, 1));
        d.slowTimer = Math.max(d.slowTimer, SPECIAL_TUNING.shockSlowTime);
        const ko = damageDummy(sim, d, SPECIAL_TUNING.shockDamage, ux, uz, push, 18, {
          burstDy: 0.45,
          mark: true,
        });
        hitAny = true;
        if (ko) knockoutAny = true;
      }
      if (hitAny) sim.events.push({ type: "hitmarker", kind: knockoutAny ? "knockout" : "hit" });
      cue(sim, "crowdOoh", p.x, p.z);
    }
  }
}

export function dummyShotHeight(d: BotState): number {
  return d.anchorY + 1.5;
}

export function playerClassLine(
  politician: Politician,
  classDef: CampaignClass,
): string {
  return `${politician.name} · ${classDef.name}`;
}

/** QA hook: hurt the player from a fixed side (checks that damage never cancels an emote). */
export function debugDamagePlayer(sim: SimulationState, amount: number): void {
  damagePlayer(sim, amount, sim.player.x + 2, sim.player.z);
}

/** QA hook: land a hit on the first active rival bot through the normal damageDummy path. */
export function debugDamageBot(sim: SimulationState, amount: number): void {
  const target = sim.bots.find((b) => b.team !== sim.team && b.active);
  if (!target) return;
  damageDummy(sim, target, amount, 0, 1, 0, 6);
}

