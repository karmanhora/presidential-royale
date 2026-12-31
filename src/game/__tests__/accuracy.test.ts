import { describe, expect, it } from "vitest";
import { getPolitician } from "../../data/roster";
import { eyeY } from "../aim";
import { MAPLE_MAP } from "../maps/maple";
import {
  accuracyBreakdown,
  accuracyPercent,
  matchHighlight,
  matchPlacing,
  matchResultSummary,
} from "../results";
import { createSimulation, EMPTY_INPUT, stepSimulation } from "../simulation";
import type { BotState, PoliticianLoadout, PlayerStats, SimulationInput, SimulationState } from "../types";
import { weaponById, type WeaponId } from "../weapons";

const DT = 1 / 60;
// Open lane on Maple Heights: a clear 28+ m lane along z = 22 m (north of the mailboxes and cars).
const LANE_Z = 22;
const PLAYER_X = 14;

function makeLoadout(primary: WeaponId, mode: "skirmish" | "ctf" = "skirmish"): PoliticianLoadout {
  return { politician: getPolitician("ronald-grump"), classId: "hype", primary, melee: "letter-opener", mode };
}

function padInput(partial: Partial<SimulationInput> = {}): SimulationInput {
  return { ...EMPTY_INPUT, ...partial };
}

/** A simulation on Maple Heights with every bot parked and off the board. */
function quietSim(primary: WeaponId = "rifle"): SimulationState {
  const sim = createSimulation(makeLoadout(primary), 78, MAPLE_MAP);
  for (const bot of sim.bots) {
    bot.active = false;
    bot.respawnTimer = 1e9;
  }
  const p = sim.player;
  p.x = PLAYER_X;
  p.y = 0;
  p.z = LANE_Z;
  p.vx = 0;
  p.vy = 0;
  p.vz = 0;
  p.yaw = Math.PI / 2;
  p.pitch = 0;
  p.grounded = true;
  // The random pickup layout (rollPickupSpawns uses Math.random) could refill a target's
  // shield or ammo in the middle of a test; deactivate every pickup and keep the respawn
  // timer out of reach so the tests stay deterministic.
  for (const pk of sim.pickups) {
    pk.active = false;
    pk.respawnTimer = 1e9;
  }
  stepSimulation(sim, padInput(), DT);
  return sim;
}

function rivals(sim: SimulationState): BotState[] {
  return sim.bots.filter((bot) => bot.team !== sim.team);
}

function allies(sim: SimulationState): BotState[] {
  return sim.bots.filter((bot) => bot.team === sim.team);
}

/** Put one rival standing on the lane at distance `dist` in front of the player. */
function placeRival(sim: SimulationState, dist: number, hp = 100, shield = 100, lateral = 0): BotState {
  for (const bot of rivals(sim)) {
    bot.active = false;
    bot.respawnTimer = 1e9;
  }
  const bot = rivals(sim)[0];
  bot.active = true;
  bot.respawnTimer = 0;
  bot.hp = hp;
  bot.shield = shield;
  bot.shieldRegenTimer = 0;
  bot.slowTimer = 0;
  bot.markTimer = 0;
  bot.spawnTimer = 0;
  // A sleeping bot holds still and never shoots back, so the target cannot knock the player
  // out (or patrol away from a lob) while a test sets up its shot.
  bot.sleepTimer = 1e9;
  bot.recoilX = 0;
  bot.recoilZ = 0;
  bot.recoilVX = 0;
  bot.recoilVZ = 0;
  bot.x = PLAYER_X - dist;
  bot.y = 0;
  bot.z = LANE_Z + lateral;
  bot.anchorX = bot.x;
  bot.anchorY = 0;
  bot.anchorZ = bot.z;
  return bot;
}

function placeAlly(sim: SimulationState, dist: number, lateral = 0): BotState {
  const bot = allies(sim)[0];
  bot.active = true;
  bot.hp = 100;
  bot.shield = 100;
  bot.x = PLAYER_X - dist;
  bot.y = 0;
  bot.z = LANE_Z + lateral;
  bot.anchorX = bot.x;
  bot.anchorY = 0;
  bot.anchorZ = bot.z;
  return bot;
}

/**
 * Point the view so the shot ray (camera ray in third person, eye ray in first person) goes
 * through (tx, ty, tz). Iterates because the third-person camera moves with the yaw.
 */
function aimAt(sim: SimulationState, tx: number, ty: number, tz: number, aiming: boolean): void {
  const p = sim.player;
  for (let i = 0; i < 10; i++) {
    stepSimulation(sim, padInput({ aimHeld: aiming }), DT);
    const ox = sim.aimFromEye ? p.x : sim.camera.x;
    const oy = sim.aimFromEye ? eyeY(p.y, p.crouchBlend) : sim.camera.y;
    const oz = sim.aimFromEye ? p.z : sim.camera.z;
    const dx = tx - ox;
    const dy = ty - oy;
    const dz = tz - oz;
    p.yaw = Math.atan2(-dx, -dz);
    p.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  }
  stepSimulation(sim, padInput({ aimHeld: aiming }), DT);
}

/** Fire one trigger pull (semi-auto: firePressed; auto: one step of fireHeld) and advance one step. */
function fireOnce(sim: SimulationState, aiming: boolean): void {
  const weapon = weaponById(sim.player.slot1Weapon);
  stepSimulation(
    sim,
    padInput(weapon.auto ? { fireHeld: true, aimHeld: aiming } : { firePressed: true, aimHeld: aiming }),
    DT,
  );
}

function run(sim: SimulationState, steps: number, partial: Partial<SimulationInput> = {}): void {
  for (let i = 0; i < steps; i++) stepSimulation(sim, padInput(partial), DT);
}

/** Advance with a target that stays where it was placed (patrol movement would dodge lobs). */
function runPinned(sim: SimulationState, bot: BotState, steps: number): void {
  const bx = bot.x;
  const bz = bot.z;
  for (let i = 0; i < steps; i++) {
    bot.x = bx;
    bot.z = bz;
    bot.y = 0;
    bot.anchorX = bx;
    bot.anchorY = 0;
    bot.anchorZ = bz;
    bot.recoilX = 0;
    bot.recoilZ = 0;
    bot.recoilVX = 0;
    bot.recoilVZ = 0;
    stepSimulation(sim, padInput(), DT);
  }
}

const ZERO_STATS: PlayerStats = {
  shotsFired: 0,
  shotsHit: 0,
  headshots: 0,
  damageDealt: 0,
  deaths: 0,
  cashPickups: 0,
  knockouts: 0,
  captures: 0,
  longestKo: 0,
};

describe("shots land on the crosshair", () => {
  const CHEST_Y = 1.0;
  const cases: Array<{ view: "third" | "first"; name: string }> = [
    { view: "third", name: "third person" },
    { view: "first", name: "first person" },
  ];

  for (const { view, name } of cases) {
    for (const weaponId of ["rifle", "smg", "marksman"] as const) {
      it(`${weaponId}: hip near (5 m) and ADS far (24 m) hit a rival at the crosshair, ${name}`, () => {
        // Hip, near.
        const hip = quietSim(weaponId);
        hip.aimFromEye = view === "first";
        const nearDist = 5;
        aimAt(hip, PLAYER_X - nearDist, CHEST_Y, LANE_Z, false);
        const nearBot = placeRival(hip, nearDist);
        fireOnce(hip, false);
        expect(nearBot.shield + nearBot.hp).toBeLessThan(200);
        expect(hip.stats.shotsFired).toBe(1);
        expect(hip.stats.shotsHit).toBe(1);

        // Aiming down sights, far.
        const ads = quietSim(weaponId);
        ads.aimFromEye = view === "first";
        const farDist = 24;
        aimAt(ads, PLAYER_X - farDist, CHEST_Y, LANE_Z, true);
        const farBot = placeRival(ads, farDist);
        fireOnce(ads, true);
        expect(farBot.shield + farBot.hp).toBeLessThan(200);
        expect(ads.stats.shotsFired).toBe(1);
        expect(ads.stats.shotsHit).toBe(1);
      });
    }

    it(`scattergun: one trigger pull is one shot, pellets spread around the crosshair, ${name}`, () => {
      const sim = quietSim("scattergun");
      sim.aimFromEye = view === "first";
      aimAt(sim, PLAYER_X - 5, CHEST_Y, LANE_Z, false);
      const bot = placeRival(sim, 5);
      fireOnce(sim, false);
      expect(bot.shield + bot.hp).toBeLessThan(200);
      expect(sim.stats.shotsFired).toBe(1);
      expect(sim.stats.shotsHit).toBe(1);
    });
  }

  it("a shot aimed clearly over the target misses: one shot fired, no hit", () => {
    for (const view of ["third", "first"] as const) {
      const sim = quietSim("rifle");
      sim.aimFromEye = view === "first";
      // 3.4 m high at 6 m passes well over the head hitbox (top 1.85 m).
      aimAt(sim, PLAYER_X - 6, 3.4, LANE_Z, false);
      const bot = placeRival(sim, 6);
      fireOnce(sim, false);
      expect(sim.stats.shotsFired).toBe(1);
      expect(sim.stats.shotsHit).toBe(0);
      expect(bot.shield + bot.hp).toBe(200);
    }
  });

  it("ads and hip agree on the crosshair at the same target point", () => {
    const results: Array<{ hit: number; fired: number }> = [];
    for (const aiming of [false, true]) {
      const sim = quietSim("rifle");
      aimAt(sim, PLAYER_X - 8, CHEST_Y, LANE_Z, aiming);
      const bot = placeRival(sim, 8);
      fireOnce(sim, aiming);
      results.push({ hit: sim.stats.shotsHit, fired: sim.stats.shotsFired });
      expect(bot.shield + bot.hp).toBeLessThan(200);
    }
    expect(results).toEqual([
      { hit: 1, fired: 1 },
      { hit: 1, fired: 1 },
    ]);
  });
});

describe("accuracy counting: shots that hit an enemy / shots actually fired", () => {
  it("counts a hit shot once and a clean miss once", () => {
    const sim = quietSim("rifle");
    aimAt(sim, PLAYER_X - 5, 1.0, LANE_Z, false);
    placeRival(sim, 5);
    fireOnce(sim, false);
    expect(sim.stats).toMatchObject({ shotsFired: 1, shotsHit: 1 });

    // Second shot aimed 4 m to the left of the target.
    aimAt(sim, PLAYER_X - 5, 1.0, LANE_Z + 4, false);
    run(sim, 8); // let the fire cooldown clear while keeping the target still
    placeRival(sim, 5);
    fireOnce(sim, false);
    expect(sim.stats.shotsFired).toBe(2);
    expect(sim.stats.shotsHit).toBe(1);
    expect(accuracyPercent(sim.stats)).toBe(50);
  });

  it("does not count a dry fire or a reload as shots; a shot after the reload counts once", () => {
    const sim = quietSim("rifle");
    const p = sim.player;
    p.ammo[0] = 0;
    placeRival(sim, 5);
    aimAt(sim, PLAYER_X - 5, 1.0, LANE_Z, false);
    run(sim, 30); // clear the cooldown from the aim steps
    fireOnce(sim, false);
    expect(sim.stats.shotsFired).toBe(0);
    expect(sim.stats.shotsHit).toBe(0);
    expect(p.ammo[0]).toBe(0);

    // Start a reload and try to fire during it: nothing fires and nothing is counted.
    stepSimulation(sim, padInput({ reloadPressed: true }), DT);
    expect(p.reloading).toBe(true);
    for (let i = 0; i < 20; i++) stepSimulation(sim, padInput({ firePressed: true, fireHeld: true }), DT);
    expect(sim.stats.shotsFired).toBe(0);

    // Finish the reload; the next trigger pull fires exactly one round.
    const weapon = weaponById("rifle");
    for (let i = 0; i < Math.ceil(weapon.reloadTime / DT) + 4 && p.reloading; i++) {
      stepSimulation(sim, padInput(), DT);
    }
    expect(p.reloading).toBe(false);
    expect(p.ammo[0]).toBeGreaterThan(0);
    aimAt(sim, PLAYER_X - 5, 1.0, LANE_Z, false);
    run(sim, 10);
    placeRival(sim, 5);
    fireOnce(sim, false);
    expect(sim.stats.shotsFired).toBe(1);
    expect(sim.stats.shotsHit).toBe(1);
  });

  it("melee is not a shot: it deals damage and scores knockouts without touching shots fired", () => {
    const sim = quietSim("rifle");
    const bot = placeRival(sim, 1.2, 20, 0);
    stepSimulation(sim, padInput({ meleePressed: true }), DT);
    run(sim, 30);
    expect(sim.stats.shotsFired).toBe(0);
    expect(sim.stats.shotsHit).toBe(0);
    expect(sim.stats.damageDealt).toBeGreaterThan(0);
    expect(bot.active).toBe(false);
    expect(sim.stats.knockouts).toBe(1);
    expect(sim.playerKos).toBe(1);
    expect(sim.stats.longestKo).toBeGreaterThan(0.5);
    expect(sim.stats.longestKo).toBeLessThan(1.3);
  });

  it("bot fire never counts in the player's accuracy", () => {
    const sim = quietSim("rifle");
    // Park the rival 8 m in front and let it fight while the player holds fire. placeRival
    // puts the target to sleep, so wake it here: this test needs the bot to shoot back.
    const bot = placeRival(sim, 8);
    bot.sleepTimer = 0;
    bot.facing = Math.PI / 2; // looking toward the player (+x -> toward PLAYER_X)
    bot.reactionTimer = 0;
    bot.weaponId = "rifle";
    bot.ammo = 24;
    bot.reserve = 24;
    const before = sim.player.hp + sim.player.shield;
    for (let i = 0; i < 300 && sim.player.hp + sim.player.shield >= before; i++) stepSimulation(sim, padInput(), DT);
    // The rival really did shoot and hit the player; none of it touches the player's stats.
    expect(sim.player.hp + sim.player.shield).toBeLessThan(before);
    expect(sim.stats.shotsFired).toBe(0);
    expect(sim.stats.shotsHit).toBe(0);
    expect(sim.stats.damageDealt).toBe(0);
    expect(sim.stats.knockouts).toBe(0);
  });

  it("an ally in the line of fire is not an enemy hit", () => {
    const sim = quietSim("rifle");
    for (const bot of allies(sim)) {
      bot.active = false;
    }
    const ally = placeAlly(sim, 4);
    aimAt(sim, PLAYER_X - 4, 1.0, LANE_Z, false);
    fireOnce(sim, false);
    expect(sim.stats.shotsFired).toBe(1);
    expect(sim.stats.shotsHit).toBe(0);
    expect(ally.hp + ally.shield).toBe(200);
  });

  it("a shot through an ally still counts when it hits a rival behind", () => {
    const sim = quietSim("rifle");
    for (const bot of allies(sim)) bot.active = false;
    aimAt(sim, PLAYER_X - 6, 1.0, LANE_Z, false);
    const ally = placeAlly(sim, 3);
    const rival = placeRival(sim, 6);
    fireOnce(sim, false);
    expect(ally.hp + ally.shield).toBe(200);
    expect(rival.hp + rival.shield).toBeLessThan(200);
    expect(sim.stats.shotsFired).toBe(1);
    expect(sim.stats.shotsHit).toBe(1);
  });

  it("a knocked-out rival cannot be hit: the shot is a miss", () => {
    const sim = quietSim("rifle");
    aimAt(sim, PLAYER_X - 5, 1.0, LANE_Z, false);
    const bot = placeRival(sim, 5);
    bot.active = false;
    bot.respawnTimer = 1e9;
    bot.hp = 0;
    fireOnce(sim, false);
    expect(sim.stats.shotsFired).toBe(1);
    expect(sim.stats.shotsHit).toBe(0);
    expect(bot.hp).toBe(0);
  });

  it("Red Tape Launcher: a glob that hits a rival counts as one shot and one hit; a miss counts only the shot", () => {
    for (const view of ["third", "first"] as const) {
      const hit = quietSim("redtape");
      hit.aimFromEye = view === "first";
      aimAt(hit, PLAYER_X - 6, 1.0, LANE_Z, false);
      const target = placeRival(hit, 6);
      fireOnce(hit, false);
      expect(hit.stats.shotsFired).toBe(1);
      expect(hit.stats.shotsHit).toBe(0); // travel time
      runPinned(hit, target, 90);
      expect(hit.stats.shotsFired).toBe(1);
      expect(hit.stats.shotsHit).toBe(1);
      expect(target.shield + target.hp).toBeLessThan(200);
      expect(target.slowTimer).toBeGreaterThan(0);
    }

    const miss = quietSim("redtape");
    aimAt(miss, PLAYER_X - 6, 1.0, LANE_Z + 6, false);
    const bystander = placeRival(miss, 6);
    fireOnce(miss, false);
    runPinned(miss, bystander, 120);
    expect(miss.stats.shotsFired).toBe(1);
    expect(miss.stats.shotsHit).toBe(0);
  });

  it("Pork Barrel Launcher: a blast that hits a rival counts one hit; a far miss counts none", () => {
    for (const view of ["third", "first"] as const) {
      const hit = quietSim("rifle");
      hit.aimFromEye = view === "first";
      const p = hit.player;
      p.slot1Weapon = "porkbarrel";
      p.ammo[0] = 3;
      // The Pork Barrel is a heavy mortar: it arcs over a close target and bursts just past it.
      aimAt(hit, PLAYER_X - 14, 1.0, LANE_Z, false);
      const target = placeRival(hit, 14);
      fireOnce(hit, false);
      expect(hit.stats.shotsFired).toBe(1);
      runPinned(hit, target, 170);
      expect(hit.stats.shotsHit).toBe(1);
      expect(target.shield + target.hp).toBeLessThan(200);
    }

    const miss = quietSim("rifle");
    const mp = miss.player;
    mp.slot1Weapon = "porkbarrel";
    mp.ammo[0] = 3;
    aimAt(miss, PLAYER_X - 4, 1.0, LANE_Z + 34, false);
    const bystander = placeRival(miss, 4);
    fireOnce(miss, false);
    runPinned(miss, bystander, 200);
    expect(miss.stats.shotsFired).toBe(1);
    expect(miss.stats.shotsHit).toBe(0);
  });

  it("Pork Barrel knockout distance is measured from the player, not from the blast centre", () => {
    const sim = quietSim("rifle");
    const p = sim.player;
    p.slot1Weapon = "porkbarrel";
    p.ammo[0] = 3;
    aimAt(sim, PLAYER_X - 16, 1.0, LANE_Z, false);
    const target = placeRival(sim, 16);
    target.shield = 0;
    target.hp = 40; // any blast band knocks this rival out
    fireOnce(sim, false);
    runPinned(sim, target, 200);
    expect(target.active).toBe(false);
    expect(sim.stats.knockouts).toBe(1);
    // The blast bursts beside the target (under 3 m from it), so a blast-centre distance would
    // read under 3 m; the player-to-target distance is 16 m.
    expect(sim.stats.longestKo).toBeGreaterThan(13.5);
    expect(sim.stats.longestKo).toBeLessThan(20);
  });

  it("melee, projectiles and a headshot all feed knockouts/headshots/longest knockout stats", () => {
    const sim = quietSim("marksman");
    aimAt(sim, PLAYER_X - 22, 1.68, LANE_Z, true); // head height of a bot (1.50-1.85 m)
    const bot = placeRival(sim, 22);
    fireOnce(sim, true);
    expect(bot.active).toBe(false);
    expect(sim.stats.knockouts).toBe(1);
    expect(sim.stats.headshots).toBe(1);
    expect(sim.stats.longestKo).toBeGreaterThan(20);
    expect(sim.stats.longestKo).toBeLessThan(25);
  });

  it("a fresh match (Play Again) starts from zero stats and carries nothing over", () => {
    const first = quietSim("rifle");
    aimAt(first, PLAYER_X - 5, 1.0, LANE_Z, false);
    placeRival(first, 5);
    fireOnce(first, false);
    expect(first.stats.shotsFired).toBe(1);

    // GameEngine.restartMatch() builds a new simulation with createSimulation; its stats start at 0.
    const again = quietSim("rifle");
    expect(again.stats).toEqual(ZERO_STATS);
  });
});

describe("results card model", () => {
  const base: PlayerStats = { ...ZERO_STATS };

  it("accuracy is hits / fired, counted once per trigger pull, 0 with no shots", () => {
    expect(accuracyPercent(base)).toBe(0);
    expect(accuracyPercent({ shotsHit: 5, shotsFired: 5 })).toBe(100);
    expect(accuracyPercent({ shotsHit: 13, shotsFired: 21 })).toBe(62);
    expect(accuracyPercent({ shotsHit: 0, shotsFired: 4 })).toBe(0);
    // A bad snapshot can never print more than 100 %.
    expect(accuracyPercent({ shotsHit: 9, shotsFired: 4 })).toBe(100);
    expect(accuracyBreakdown({ shotsHit: 13, shotsFired: 21 })).toBe("13 of 21 shots");
    expect(accuracyBreakdown({ shotsHit: 1, shotsFired: 1 })).toBe("1 of 1 shot");
  });

  it("placing is 1st of 2 for a win and 2nd of 2 for a loss", () => {
    expect(matchPlacing(true)).toEqual({ place: 1, label: "1st of 2" });
    expect(matchPlacing(false)).toEqual({ place: 2, label: "2nd of 2" });
  });

  it("highlight picks one clear moment in a fixed order", () => {
    expect(matchHighlight({ ...base, captures: 2, knockouts: 5 }, "ctf", true)).toBe("Flag runner — 2 flag captures");
    expect(matchHighlight({ ...base, captures: 1 }, "ctf", true)).toBe("Flag runner — 1 flag capture");
    expect(matchHighlight({ ...base, captures: 3 }, "skirmish", false)).toBe("District sweep — 3 district captures");
    expect(matchHighlight({ ...base, longestKo: 31.6, knockouts: 2 }, "skirmish", true)).toBe("Long shot — knockout from 32 m");
    expect(matchHighlight({ ...base, headshots: 4, knockouts: 1 }, "skirmish", false)).toBe("Deadeye — 4 headshots");
    expect(matchHighlight({ ...base, knockouts: 1 }, "skirmish", true)).toBe("Closer — 1 knockout");
    expect(matchHighlight({ ...base, knockouts: 3, longestKo: 10 }, "skirmish", true)).toBe("Closer — 3 knockouts");
    expect(matchHighlight(base, "skirmish", true)).toBe("Untouchable — no deaths");
    expect(matchHighlight({ ...base, deaths: 2 }, "skirmish", false)).toBe("Quiet ticket — no knockouts");
    expect(matchHighlight({ ...base, deaths: 2 }, "skirmish", true)).toBe("Scrappy win — no knockouts, but the ticket took it");
  });

  it("summary carries placing, accuracy, knockouts, captures and the highlight", () => {
    const stats: PlayerStats = { ...base, shotsFired: 20, shotsHit: 11, knockouts: 2, captures: 1, longestKo: 12 };
    const summary = matchResultSummary(stats, "ctf", true);
    expect(summary).toEqual({
      placing: { place: 1, label: "1st of 2" },
      accuracy: 55,
      accuracyDetail: "11 of 20 shots",
      knockouts: 2,
      captures: 1,
      highlight: "Flag runner — 1 flag capture",
    });
  });
});
