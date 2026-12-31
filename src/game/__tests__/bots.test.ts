import { describe, expect, it } from "vitest";
import { getPolitician } from "../../data/roster";
import { MAPLE_MAP } from "../maps/maple";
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

function makeLoadout(): PoliticianLoadout {
  return { politician: getPolitician("ronald-grump"), classId: "hype", primary: "rifle", melee: "letter-opener", mode: "skirmish" };
}

/** A skirmish on Maple Heights with every bot and pickup parked and the player far off the lane. */
function quietSim(): SimulationState {
  const sim = createSimulation(makeLoadout(), 78, MAPLE_MAP);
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

  it("hops past an obstacle after being blocked for a moment and lands back on the ground", () => {
    const sim = quietSim();
    const bot = ally(sim);
    placeBot(bot, 12, LANE_Z, -Math.PI / 2);
    // Simulate 0.2 s of being blocked (over the 0.16 s threshold) while walking a patrol leg.
    bot.blockedTimer = 0.2;

    let maxY = 0;
    let maxUpSpeed = 0;
    for (let i = 0; i < 50; i++) {
      stepSimulation(sim, EMPTY_INPUT, DT);
      maxY = Math.max(maxY, bot.y);
      maxUpSpeed = Math.max(maxUpSpeed, bot.vy);
    }
    expect(maxUpSpeed).toBeGreaterThan(5);
    expect(maxY).toBeGreaterThan(0.7);
    // Gravity (-19.5 m/s^2, the player's) brings the bot back down within a second.
    expect(bot.grounded).toBe(true);
    expect(bot.y).toBe(0);
  });
});
