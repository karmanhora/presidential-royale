import { describe, expect, it } from "vitest";
import { getPolitician } from "../../data/roster";
import { MAPLE_MAP } from "../maps/maple";
import type { GameMap } from "../maps/types";
import { createSimulation, EMPTY_INPUT, stepSimulation } from "../simulation";
import type { BotState, PoliticianLoadout, SimulationState } from "../types";
import { weaponById } from "../weapons";

/**
 * Run 2.18: bots can sprint, jump and use pickups. These tests drive the real fixed-step
 * simulation on Maple Heights: an ally bot on the open lane at z = 22 m, every other bot and
 * pickup parked, and the player far away so no bot targets the player.
 */

const DT = 1 / 60;
const LANE_Z = 22;

function makeLoadout(mode: "skirmish" | "ctf" = "skirmish"): PoliticianLoadout {
  return { politician: getPolitician("ronald-grump"), classId: "hype", primary: "rifle", melee: "letter-opener", mode };
}

/** A match on Maple Heights (or a test variant of it) with every bot and pickup parked and the player far off the lane. */
function quietSim(map: GameMap = MAPLE_MAP, mode: "skirmish" | "ctf" = "skirmish"): SimulationState {
  const sim = createSimulation(makeLoadout(mode), 78, map);
  for (const bot of sim.bots) {
    bot.active = false;
    bot.respawnTimer = 1e9;
  }
  for (const pk of sim.pickups) {
    pk.active = false;
    pk.respawnTimer = 1e9;
  }
  const p = sim.player;
  p.x = -38;
  p.y = 0;
  p.z = -24;
  p.vx = 0;
  p.vy = 0;
  p.vz = 0;
  p.grounded = true;
  stepSimulation(sim, EMPTY_INPUT, DT);
  return sim;
}

function ally(sim: SimulationState): BotState {
  const bot = sim.bots.find((b) => b.team === sim.team);
  if (!bot) throw new Error("no ally bot");
  return bot;
}

function rival(sim: SimulationState): BotState {
  const bot = sim.bots.find((b) => b.team !== sim.team);
  if (!bot) throw new Error("no rival bot");
  return bot;
}

/** Put a bot on the ground at (x, z), awake, healthy and in patrol mode with no target. */
function placeBot(bot: BotState, x: number, z: number, yaw = 0): void {
  bot.active = true;
  bot.respawnTimer = 0;
  bot.spawnTimer = 0;
  bot.hp = bot.maxHp;
  bot.shield = 100;
  bot.shieldRegenTimer = 10;
  bot.sleepTimer = 0;
  bot.stunTimer = 0;
  bot.emote = null;
  bot.emoteTimer = 0;
  bot.slowTimer = 0;
  bot.alertTimer = 0;
  bot.hasTarget = false;
  bot.targetPlayer = false;
  bot.targetBotId = -1;
  bot.lostSightTimer = 0;
  bot.reactionTimer = 0;
  bot.mode = "patrol";
  bot.path = [];
  bot.pathIndex = 0;
  bot.pathGoal = -1;
  bot.stuckTimer = 0;
  bot.blockedTimer = 0;
  bot.sprinting = false;
  bot.x = x;
  bot.y = 0;
  bot.z = z;
  bot.prevX = x;
  bot.prevY = 0;
  bot.prevZ = z;
  bot.vx = 0;
  bot.vy = 0;
  bot.vz = 0;
  bot.yaw = yaw;
  bot.pitch = 0;
  bot.grounded = true;
  bot.knockVX = 0;
  bot.knockVZ = 0;
  bot.anchorX = x;
  bot.anchorY = 0;
  bot.anchorZ = z;
}

describe("bot pickups", () => {
  it("a hurt bot runs to a health pickup, sprints, and collects it", () => {
    const sim = quietSim();
    const bot = ally(sim);
    placeBot(bot, 12, LANE_Z);
    bot.hp = 40;
    const pk = sim.pickups[0];
    pk.kind = "health";
    pk.x = 20;
    pk.y = 0;
    pk.z = LANE_Z;
    pk.active = true;
    pk.respawnTimer = 0;

    let maxSpeed = 0;
    let sprinted = false;
    let steps = 0;
    while (bot.hp < 90 && steps < 360) {
      stepSimulation(sim, EMPTY_INPUT, DT);
      maxSpeed = Math.max(maxSpeed, bot.speed);
      if (bot.sprinting) sprinted = true;
      steps++;
    }
    expect(bot.hp).toBe(90);
    expect(pk.active).toBe(false);
    expect(sprinted).toBe(true);
    expect(maxSpeed).toBeGreaterThan(6.5);
    // 8 m from the pickup: stopped at its edge, not at a walk.
    expect(bot.x).toBeGreaterThan(17.5);
    expect(steps).toBeLessThan(180);
  });

  it("a bot takes shield and ammo pickups it needs, and leaves a full-health pickup alone", () => {
    const sim = quietSim();
    const bot = ally(sim);
    placeBot(bot, 14, LANE_Z);
    const pk = sim.pickups[0];
    pk.kind = "health";
    pk.x = bot.x;
    pk.y = 0;
    pk.z = bot.z;
    pk.active = true;
    pk.respawnTimer = 0;

    // Full health: the pickup is not wasted.
    stepSimulation(sim, EMPTY_INPUT, DT);
    expect(pk.active).toBe(true);

    // Hurt shield: +50 shield and the pickup goes on its respawn timer.
    bot.shield = 30;
    bot.shieldRegenTimer = 10;
    pk.kind = "shield";
    pk.x = bot.x;
    pk.z = bot.z;
    stepSimulation(sim, EMPTY_INPUT, DT);
    expect(bot.shield).toBeCloseTo(80, 1);
    expect(pk.active).toBe(false);

    // Empty magazine and reserve: the ammo pickup adds one magazine to the reserve.
    const mag = weaponById(bot.weaponId).magSize;
    bot.ammo = 0;
    bot.reserve = 0;
    pk.kind = "ammo";
    pk.active = true;
    pk.respawnTimer = 0;
    pk.x = bot.x;
    pk.z = bot.z;
    pk.y = 0;
    stepSimulation(sim, EMPTY_INPUT, DT);
    expect(bot.reserve).toBe(mag);
    expect(pk.active).toBe(false);
  });

  it("a bot with no ammo left sprints to an ammo pickup while it is chasing", () => {
    const sim = quietSim();
    const bot = ally(sim);
    placeBot(bot, 12, LANE_Z, -Math.PI / 2);
    bot.ammo = 0;
    bot.reserve = 0;
    bot.hasTarget = true;
    bot.targetPlayer = true;
    bot.lastSeenX = 40;
    bot.lastSeenY = 0;
    bot.lastSeenZ = LANE_Z;
    const pk = sim.pickups[0];
    pk.kind = "ammo";
    pk.x = 20;
    pk.y = 0;
    pk.z = LANE_Z;
    pk.active = true;
    pk.respawnTimer = 0;

    const mag = weaponById(bot.weaponId).magSize;
    let maxSpeed = 0;
    let sprinted = false;
    for (let i = 0; i < 180 && pk.active; i++) {
      stepSimulation(sim, EMPTY_INPUT, DT);
      maxSpeed = Math.max(maxSpeed, bot.speed);
      if (bot.sprinting) sprinted = true;
    }
    expect(pk.active).toBe(false);
    expect(bot.reserve).toBe(mag);
    expect(bot.mode).toBe("chase");
    expect(sprinted).toBe(true);
    expect(maxSpeed).toBeGreaterThan(6.5);
  });
});

describe("bot pickups in a fight", () => {
  it("a hurt bot breaks off the fight, sprints to a health pickup and takes it", () => {
    const sim = quietSim();
    const bot = ally(sim);
    const enemy = rival(sim);
    placeBot(bot, 12, LANE_Z, -Math.PI / 2);
    bot.hp = 40;
    placeBot(enemy, 20, LANE_Z, Math.PI / 2);
    enemy.sleepTimer = 1e9;
    const pk = sim.pickups[0];
    pk.kind = "health";
    pk.x = 12;
    pk.y = 0;
    pk.z = LANE_Z - 5;
    pk.active = true;
    pk.respawnTimer = 0;

    let maxSpeed = 0;
    let steps = 0;
    while (bot.hp < 90 && steps < 240) {
      stepSimulation(sim, EMPTY_INPUT, DT);
      maxSpeed = Math.max(maxSpeed, bot.speed);
      steps++;
    }
    expect(bot.hp).toBe(90);
    expect(pk.active).toBe(false);
    expect(maxSpeed).toBeGreaterThan(6.5);
    expect(steps).toBeLessThan(150);
    // After the pickup the bot turns back on the rival and fights again.
    for (let i = 0; i < 120 && bot.mode !== "attack"; i++) stepSimulation(sim, EMPTY_INPUT, DT);
    expect(bot.mode).toBe("attack");
  });
});

describe("bot movement", () => {
  it("sprints when chasing a target it can no longer see", () => {
    const sim = quietSim();
    const bot = ally(sim);
    placeBot(bot, 12, LANE_Z, -Math.PI / 2);
    bot.hasTarget = true;
    bot.targetPlayer = true;
    bot.lastSeenX = 40;
    bot.lastSeenY = 0;
    bot.lastSeenZ = LANE_Z;

    let maxSpeed = 0;
    let sprinted = false;
    for (let i = 0; i < 60; i++) {
      stepSimulation(sim, EMPTY_INPUT, DT);
      maxSpeed = Math.max(maxSpeed, bot.speed);
      if (bot.sprinting) sprinted = true;
    }
    expect(bot.mode).toBe("chase");
    expect(sprinted).toBe(true);
    expect(maxSpeed).toBeGreaterThan(6.5);
    // The waypoint route may start with a step back onto the graph, but the bot is moving fast.
    expect(Math.hypot(bot.x - 12, bot.z - LANE_Z)).toBeGreaterThan(2);
  });

  it("hops while fighting at close range", () => {
    const sim = quietSim();
    const bot = ally(sim);
    const enemy = rival(sim);
    placeBot(bot, 12, LANE_Z, -Math.PI / 2);
    // A light SMG keeps the sleeping rival alive through the whole hop timer window.
    bot.weaponId = "smg";
    bot.ammo = 40;
    bot.reserve = 120;
    placeBot(enemy, 20, LANE_Z, Math.PI / 2);
    enemy.sleepTimer = 1e9;

    let maxY = 0;
    let airborne = false;
    let fought = false;
    for (let i = 0; i < 240; i++) {
      stepSimulation(sim, EMPTY_INPUT, DT);
      if (bot.mode === "attack") fought = true;
      maxY = Math.max(maxY, bot.y);
      if (!bot.grounded) airborne = true;
    }
    expect(fought).toBe(true);
    expect(airborne).toBe(true);
    // Jump take-off speed is the player's 6.55 m/s: the apex is about 1.1 m.
    expect(maxY).toBeGreaterThan(0.7);
  });

  it("hops after it is really blocked (pushing against the map edge) and lands back on the ground", () => {
    const sim = quietSim();
    const bot = ally(sim);
    // A hurt bot runs for a health pickup that sits 2.6 m past the east map edge. It sprints
    // toward it, is stopped by the edge clamp, and must detect the block by itself (no timer
    // is set here) before the 0.16 s threshold fires the vault hop.
    placeBot(bot, MAPLE_MAP.bounds.maxX - 3, LANE_Z);
    bot.hp = 40;
    const pk = sim.pickups[0];
    pk.kind = "health";
    pk.x = MAPLE_MAP.bounds.maxX + 2.6;
    pk.y = 0;
    pk.z = LANE_Z;
    pk.active = true;
    pk.respawnTimer = 0;

    let maxY = 0;
    let maxUpSpeed = 0;
    let hoppedAt = -1;
    for (let i = 0; i < 90; i++) {
      stepSimulation(sim, EMPTY_INPUT, DT);
      if (hoppedAt < 0 && bot.vy > 1) hoppedAt = i;
      maxY = Math.max(maxY, bot.y);
      maxUpSpeed = Math.max(maxUpSpeed, bot.vy);
    }
    // Blocked at the edge within ~0.1 s of reaching it, then the hop takes off at 6.55 m/s.
    expect(hoppedAt).toBeGreaterThan(0);
    expect(hoppedAt).toBeLessThan(45);
    expect(maxUpSpeed).toBeGreaterThan(5);
    expect(maxY).toBeGreaterThan(0.7);
    // Gravity (-19.5 m/s^2, the player's) brings the bot back down within a second.
    expect(bot.grounded).toBe(true);
    expect(bot.y).toBe(0);
    // The hop does not carry it past the edge, and it never reaches the pickup beyond it.
    expect(bot.x).toBeLessThanOrEqual(MAPLE_MAP.bounds.maxX + 1e-6);
    expect(pk.active).toBe(true);
  });

  it("a hop that ends over a low solid lands on its top instead of dropping inside it", () => {
    // A low pad (0.88 m, like a planter top): bots share the player's solid-top landing on
    // Maple Heights, so a hop across it ends on the top and the bot walks off, never inside.
    const pad = { minX: -36, maxX: -30, minY: 0, maxY: 0.88, minZ: 6, maxZ: 11, tag: "test-pad" };
    const sim = quietSim({ ...MAPLE_MAP, solids: [...MAPLE_MAP.solids, pad] });
    const bot = ally(sim);
    placeBot(bot, -33, 8.5, Math.PI / 2);
    // Airborne over the pad, falling, as at the end of a hop.
    bot.y = 1.15;
    bot.prevY = 1.15;
    bot.vy = 0.5;
    bot.grounded = false;

    let landedY = -1;
    let landedOnPad = false;
    for (let i = 0; i < 90 && landedY < 0; i++) {
      stepSimulation(sim, EMPTY_INPUT, DT);
      if (bot.grounded) {
        landedY = bot.y;
        landedOnPad = bot.x > pad.minX && bot.x < pad.maxX && bot.z > pad.minZ && bot.z < pad.maxZ;
      }
    }
    expect(landedY).toBeCloseTo(0.88, 2);
    expect(landedOnPad).toBe(true);
  });
});

/**
 * Run 2.19: bots play Capture the Flag. On Maple Heights the red home is at x = +37 and the blue
 * home at x = -37 on z = 0. Before this run the whole squad fought the first enemy in sight, flags
 * stayed home and no capture happened in 40 s and 60 s live probes.
 */
describe("Capture the Flag bots", () => {
  function ctfSetup(mode: "ctf" = "ctf"): { sim: SimulationState; bot: BotState } {
    const sim = quietSim(MAPLE_MAP, mode);
    return { sim, bot: ally(sim) };
  }

  type CtfFlag = NonNullable<SimulationState["ctf"]>["flags"]["red"];

  /** The enemy flag for a team's bot (the ally bot is slot 0, an attacker). */
  function enemyFlag(sim: SimulationState, bot: BotState): CtfFlag {
    return sim.ctf!.flags[bot.team === "red" ? "blue" : "red"];
  }

  /** Put the enemy flag in a bot's hands mid-match. */
  function handFlag(bot: BotState, flag: CtfFlag): void {
    flag.state = "carried";
    flag.carrier = bot.id;
    flag.returnTimer = 0;
    flag.x = bot.x;
    flag.y = bot.y;
    flag.z = bot.z;
  }

  it("an attacker runs to the enemy flag, takes it and carries it home to score", () => {
    const { sim, bot } = ctfSetup();
    const ctf = sim.ctf!;
    const flag = enemyFlag(sim, bot);
    expect(Math.abs(flag.x)).toBe(37); // home flag on z = 0
    // 8 m from the enemy flag, on the open plaza in front of the enemy HQ.
    placeBot(bot, flag.x + Math.sign(flag.x) * -8, 0);
    let carried = false;
    let steps = 0;
    while (ctf.captures[bot.team] < 1 && steps < 60 * 35) {
      stepSimulation(sim, EMPTY_INPUT, DT);
      if (flag.state === "carried" && flag.carrier === bot.id) carried = true;
      steps++;
    }
    expect(carried).toBe(true);
    expect(ctf.captures[bot.team]).toBe(1);
    expect(flag.state).toBe("home");
  });

  it("a flag runner ignores a distant enemy and keeps running for the flag", () => {
    const { sim, bot } = ctfSetup();
    const ctf = sim.ctf!;
    const flag = enemyFlag(sim, bot);
    // Runner 8 m in front of the enemy flag, facing a rival 9 m away (in view, but beyond the
    // 3 m flag-run fight range) with no ammo. The runner must not stop to chase or fight it.
    const sign = Math.sign(flag.x);
    placeBot(bot, flag.x - sign * 8, 0, (sign * Math.PI) / 2);
    const foe = rival(sim);
    placeBot(foe, flag.x - sign * 17, 0);
    foe.ammo = 0;
    foe.reserve = 0;
    foe.reloading = false;
    let sawEnemy = false;
    let fought = false;
    let steps = 0;
    while (ctf.captures[bot.team] < 1 && steps < 60 * 35) {
      stepSimulation(sim, EMPTY_INPUT, DT);
      if (flag.state === "home") {
        if (bot.hasTarget) sawEnemy = true;
        if (bot.mode === "attack" || bot.mode === "chase") fought = true;
      }
      steps++;
    }
    expect(sawEnemy).toBe(true);
    expect(fought).toBe(false);
    expect(ctf.captures[bot.team]).toBe(1);
  });

  it("a flag carrier keeps running home past an enemy and ignores a needed pickup", () => {
    const { sim, bot } = ctfSetup();
    const ctf = sim.ctf!;
    const flag = enemyFlag(sim, bot);
    // Mid-map in the open lane, hurt, carrying the enemy flag, with a health pickup behind it
    // and a rival 3 m ahead (no ammo). It must run home, score, never stop to fight, and never
    // turn back for the pickup.
    placeBot(bot, 0, LANE_Z);
    bot.hp = 50;
    handFlag(bot, flag);
    const pk = sim.pickups[0];
    pk.kind = "health";
    pk.x = -6;
    pk.y = 0;
    pk.z = LANE_Z;
    pk.active = true;
    pk.respawnTimer = 0;
    const foe = rival(sim);
    placeBot(foe, 3, LANE_Z);
    foe.ammo = 0;
    foe.reserve = 0;
    foe.reloading = false;
    let sawEnemyClose = false;
    let stopped = false;
    let steps = 0;
    while (ctf.captures[bot.team] < 1 && steps < 60 * 20) {
      stepSimulation(sim, EMPTY_INPUT, DT);
      if (ctf.captures[bot.team] < 1) {
        if (bot.hasTarget && Math.hypot(foe.x - bot.x, foe.z - bot.z) < 6) sawEnemyClose = true;
        if (bot.mode === "attack" || bot.mode === "chase" || bot.mode === "retreat") stopped = true;
      }
      steps++;
    }
    expect(ctf.captures[bot.team]).toBe(1);
    expect(sawEnemyClose).toBe(true);
    expect(stopped).toBe(false);
    expect(pk.active).toBe(true);
  });

  it("a runner fights an enemy within 3 m and goes back to the flag run once it is gone", () => {
    const { sim, bot } = ctfSetup();
    const flag = enemyFlag(sim, bot);
    // On the open lane, facing a rival 2 m ahead (no ammo): inside the 3 m fight range.
    placeBot(bot, 12, LANE_Z, Math.PI);
    const foe = rival(sim);
    placeBot(foe, 12, LANE_Z + 2);
    foe.ammo = 0;
    foe.reserve = 0;
    foe.reloading = false;
    for (let i = 0; i < 3; i++) stepSimulation(sim, EMPTY_INPUT, DT);
    expect(bot.hasTarget).toBe(true);
    expect(bot.mode).toBe("attack");
    // The rival is knocked out: the bot drops the fight, runs the flag and takes it.
    foe.active = false;
    foe.respawnTimer = 1e9;
    stepSimulation(sim, EMPTY_INPUT, DT);
    expect(bot.mode).toBe("patrol");
    let steps = 0;
    while (!(flag.state === "carried" && flag.carrier === bot.id) && steps < 60 * 20) {
      stepSimulation(sim, EMPTY_INPUT, DT);
      steps++;
    }
    expect(flag.state).toBe("carried");
    expect(flag.carrier).toBe(bot.id);
  });

  it("a flag runner fires at an enemy in weapon range while it keeps running for the flag", () => {
    const { sim, bot } = ctfSetup();
    const flag = enemyFlag(sim, bot);
    // On the corridor that leads to the blue flag (z = -16), facing west toward it. The route
    // runs straight west; a stunned rival stands 10 m ahead and 6 m to the side: inside the view
    // cone and weapon range, but off the route (it never comes within the 3 m fight range).
    placeBot(bot, 0, -16, Math.PI / 2);
    const foe = rival(sim);
    placeBot(foe, -8, -22);
    foe.stunTimer = 1e9;
    const startGap = Math.hypot(flag.x - bot.x, flag.z - bot.z);
    const startX = bot.x;
    let aimedWhileRunning = false;
    let fired = false;
    let maxBurstLeft = 0;
    let fought = false;
    for (let i = 0; i < 150; i++) {
      const ammoBefore = bot.ammo;
      stepSimulation(sim, EMPTY_INPUT, DT);
      if (bot.ammo < ammoBefore) {
        fired = true;
        maxBurstLeft = Math.max(maxBurstLeft, bot.burstLeft);
      }
      if (bot.aiming && bot.mode === "patrol") aimedWhileRunning = true;
      if (bot.mode === "attack" || bot.mode === "chase") fought = true;
    }
    expect(fired).toBe(true); // it shot while on the run
    // On-run fire is a short burst (1-2 rounds): after a shot at most one round is left in it.
    expect(maxBurstLeft).toBeLessThanOrEqual(1);
    expect(foe.hp + foe.shield).toBeLessThan(200); // and the rival took fire
    expect(aimedWhileRunning).toBe(true); // aimed at the rival while in the run state
    expect(fought).toBe(false); // never stopped to fight
    expect(Math.abs(bot.x - startX)).toBeGreaterThan(4); // kept running, not standing
    expect(Math.hypot(flag.x - bot.x, flag.z - bot.z)).toBeLessThan(startGap);
  });

  it("a flag runner shoots the player while it keeps running for the flag", () => {
    const sim = quietSim(MAPLE_MAP, "ctf");
    const runner = rival(sim); // blue slot 0, an attacker: the player is its enemy
    const p = sim.player;
    const flag = enemyFlag(sim, runner);
    // The player is red, so the player is an enemy only for blue bots. The blue runner (rival,
    // slot 0, attacker) stands on the corridor (z = -16) facing east toward the red flag. The
    // player stands in the open 10 m away, 6 m off the route: in view and weapon range, never
    // within the 3 m fight range, and idle.
    placeBot(runner, 0, -16, -Math.PI / 2);
    p.x = 8;
    p.y = 0;
    p.z = -22;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.grounded = true;
    p.crouching = false;
    p.crouchBlend = 0;
    p.hp = 100;
    p.shield = 100;
    p.dead = false;
    p.spawnProtect = 0;
    p.redactedTimer = 0;
    p.shieldTimer = 0;
    const startGap = Math.hypot(flag.x - runner.x, flag.z - runner.z);
    const startX = runner.x;
    const startVital = p.hp + p.shield;
    let aimedWhileRunning = false;
    let fired = false;
    let shotAtPlayerOnRun = false;
    let hurtWhileRunning = false;
    let fought = false;
    let lastVital = startVital;
    for (let i = 0; i < 150; i++) {
      const ammoBefore = runner.ammo;
      stepSimulation(sim, EMPTY_INPUT, DT);
      const vital = p.hp + p.shield;
      if (runner.ammo < ammoBefore) {
        fired = true;
        // Every shot leaves the barrel in a sprinting step, aimed at the player, on the flag goal.
        if (runner.sprinting && runner.aiming && runner.targetPlayer && runner.mode === "patrol") shotAtPlayerOnRun = true;
      }
      if (runner.aiming && runner.mode === "patrol") aimedWhileRunning = true;
      if (vital < lastVital && runner.mode === "patrol" && runner.aiming && runner.targetPlayer) hurtWhileRunning = true;
      if (runner.mode === "attack" || runner.mode === "chase" || runner.mode === "retreat") fought = true;
      lastVital = vital;
    }
    expect(runner.ctfRole).toBe("attack"); // a flag runner, not a defender
    expect(fired).toBe(true); // it shot while on the run
    expect(shotAtPlayerOnRun).toBe(true); // a shot left the barrel sprinting, aimed at the player, in the run state
    expect(p.hp + p.shield).toBeLessThan(startVital); // the player took fire
    expect(hurtWhileRunning).toBe(true); // and the hit landed while the runner was still in the run state
    expect(aimedWhileRunning).toBe(true); // aimed at the player while in the run state
    expect(fought).toBe(false); // never stopped to fight
    expect(runner.x - startX).toBeGreaterThan(4); // kept running east, not standing
    expect(Math.hypot(flag.x - runner.x, flag.z - runner.z)).toBeLessThan(startGap);
  });

  it("a flag carrier fires at an enemy in weapon range while it keeps running home", () => {
    const { sim, bot } = ctfSetup();
    const flag = enemyFlag(sim, bot);
    const home = sim.ctf!.home[bot.team];
    // Mid-corridor with the enemy flag in hand, facing east toward home. The route runs straight
    // east; a stunned rival stands 10 m ahead and 6 m off the route, in view and in weapon range
    // but never within the 3 m fight range.
    placeBot(bot, 0, -16, -Math.PI / 2);
    handFlag(bot, flag);
    const foe = rival(sim);
    placeBot(foe, 8, -22);
    foe.stunTimer = 1e9;
    const startGap = Math.hypot(home.x - bot.x, home.z - bot.z);
    const startX = bot.x;
    let aimedWhileRunning = false;
    let fired = false;
    let stopped = false;
    for (let i = 0; i < 150; i++) {
      const ammoBefore = bot.ammo;
      stepSimulation(sim, EMPTY_INPUT, DT);
      if (bot.ammo < ammoBefore) fired = true;
      if (bot.aiming && bot.mode === "patrol") aimedWhileRunning = true;
      if (bot.mode === "attack" || bot.mode === "chase" || bot.mode === "retreat") stopped = true;
    }
    expect(fired).toBe(true);
    expect(foe.hp + foe.shield).toBeLessThan(200);
    expect(aimedWhileRunning).toBe(true);
    expect(stopped).toBe(false);
    expect(bot.x - startX).toBeGreaterThan(3); // kept running home (carrier speed 5.9 m/s)
    expect(Math.hypot(home.x - bot.x, home.z - bot.z)).toBeLessThan(startGap);
    expect(flag.state).toBe("carried");
    expect(flag.carrier).toBe(bot.id);
  });

  it("a defender keeps the normal rules and attacks an enemy 10 m away", () => {
    const sim = quietSim(MAPLE_MAP, "ctf");
    const defender = sim.bots.find((b) => b.team === sim.team && b.slot === 1);
    if (!defender) throw new Error("no defender bot");
    // Facing a rival 10 m along the lane (no ammo): a runner ignores it (beyond 3 m), a defender
    // enters the fight.
    placeBot(defender, 12, LANE_Z, -Math.PI / 2);
    const foe = rival(sim);
    placeBot(foe, 22, LANE_Z);
    foe.ammo = 0;
    foe.reserve = 0;
    foe.reloading = false;
    for (let i = 0; i < 3; i++) stepSimulation(sim, EMPTY_INPUT, DT);
    expect(defender.ctfRole).toBe("defend");
    expect(defender.hasTarget).toBe(true);
    expect(defender.mode === "attack" || defender.mode === "chase").toBe(true);
  });
});
