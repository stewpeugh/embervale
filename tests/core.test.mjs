import test from "node:test";
import assert from "node:assert/strict";

import { HERO_CLASSES, HERO_ORDER, STAGE_ORDER, getHeroClass } from "../js/constants.js";
import { getDailyMutator, getDailySeed, getTodayDateKey, mulberry32 } from "../js/rng.js";
import { RELICS, computeBuildStats, draftRelics } from "../js/relics.js";
import { buildLevel, generateEndlessStage, isWalkable, resolveCircleTileCollision, validateLevel } from "../js/levels.js";
import { calculateRunGrade, calculateStageScore, MemoryStorage, ScoreService } from "../js/scores.js";
import { createPlayer, spawnEnemy, startPlayerAttack, stepCombat } from "../js/combat.js";

function makeMockAudio() {
  const noop = () => {};
  return {
    playSlash: noop,
    playHit: noop,
    playDash: noop,
    playPerfectDodge: noop,
    playBurst: noop,
    playTelegraph: noop,
    playHurt: noop,
    playShatter: noop,
    playChest: noop,
    playBowShot: noop,
    playFireCast: noop,
    playFireSplash: noop,
  };
}

function makeTestWorld(heroId = "vanguard", relics = []) {
  const level = buildLevel("ruins");
  const stats = computeBuildStats(relics, null, heroId);
  const spawn = { x: 432, y: 288 };
  const player = createPlayer(spawn, stats);
  player.aimAngle = 0; // face right (+X)
  return {
    phase: "playing",
    stats,
    level,
    player,
    enemies: [],
    projectiles: [],
    slashArcs: [],
    shockwaves: [],
    bolts: [],
    frostPatches: [],
    decoys: [],
    debris: [],
    dustRings: [],
    particles: [],
    popups: [],
    audio: makeMockAudio(),
    time: 0,
    shake: 0,
    hitStop: 0,
    focusTimer: 0,
    comboHits: 0,
    maxCombo: 0,
    comboMultiplier: 1.0,
    comboDecayTimer: 0,
    enemiesKilled: 0,
    baseKillScore: 0,
    liveScore: 0,
    hitsTakenStage: 0,
    secretsFound: 0,
    perfectDodges: 0,
    onPlayerDefeated() { this.phase = "run_over"; },
  };
}

test("mulberry32 and daily seed are deterministic", () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());

  const d = new Date("2026-12-24T12:00:00Z");
  const key = getTodayDateKey(d);
  assert.equal(key, "2026-12-24");
  assert.equal(getDailySeed(key), getDailySeed("2026-12-24"));
  assert.equal(getDailyMutator(key).id, getDailyMutator("2026-12-24").id);
});

test("relic drafting excludes owned relics and returns unique items", () => {
  const rng = mulberry32(1337);
  const owned = ["storm_edge", "ashen_pact"];
  const picked = draftRelics(owned, rng, 3);
  assert.equal(picked.length, 3);
  const ids = picked.map((r) => r.id);
  assert.equal(new Set(ids).size, 3);
  for (const id of owned) assert.ok(!ids.includes(id));

  const almostAll = RELICS.slice(0, RELICS.length - 2).map((r) => r.id);
  assert.equal(draftRelics(almostAll, rng, 3).length, 2);
});

test("computeBuildStats applies risk/reward relics and mutators", () => {
  const stats = computeBuildStats(["ashen_pact", "twin_zephyr", "aegis_ward"], {
    playerDmgMult: 1.1,
    scoreBonus: 0.25,
    maxHpDelta: -1,
  });
  assert.equal(stats.maxHp, 4); // 6 - 1 (ashen) - 1 (mutator)
  assert.ok(stats.damage > 20);
  assert.equal(stats.stageShield, 1);
  assert.ok(stats.scoreBonus >= 0.49);
  assert.ok(stats.dashCost < 28);
});

test("hero classes define distinct base stats for vanguard, archer, and mage", () => {
  assert.deepEqual(HERO_ORDER, ["vanguard", "archer", "mage"]);
  assert.equal(getHeroClass("unknown").id, "vanguard");
  assert.equal(HERO_CLASSES.archer.style, "ranged");
  assert.equal(HERO_CLASSES.mage.style, "ranged");

  const vanguard = computeBuildStats([], null, "vanguard");
  const archer = computeBuildStats([], null, "archer");
  const mage = computeBuildStats([], null, "mage");
  assert.equal(vanguard.maxHp, 6);
  assert.equal(archer.maxHp, 5);
  assert.equal(archer.moveSpeed, 118);
  assert.equal(archer.dashCost, 23);
  assert.equal(mage.maxHp, 5);
  assert.equal(mage.burstCooldown, 8.0);
});

test("all 5 handcrafted realms pass validateLevel and have expected bosses", () => {
  for (const id of STAGE_ORDER) {
    const level = buildLevel(id);
    const check = validateLevel(level);
    assert.ok(check.valid, `Level ${id} invalid: ${check.errors.join("; ")}`);
    assert.ok(level.waves.length >= 1, `Level ${id} missing waves`);
  }
  const ruins = buildLevel("ruins");
  assert.ok(ruins.waves.some((w) => w.some((e) => e.type === "stone_warden" && e.isBoss)));
  const sanctum = buildLevel("sanctum");
  assert.ok(sanctum.waves.some((w) => w.some((e) => e.type === "astral_archon" && e.isBoss)));
  assert.equal(sanctum.conduits.length, 4);
});

test("collision prevents walking into walls and endless generator produces valid floors", () => {
  const ruins = buildLevel("ruins");
  assert.equal(isWalkable(ruins, 12, 12, 6), false); // border wall
  const clamped = resolveCircleTileCollision(ruins, 5, 5, 7);
  assert.ok(clamped.x >= 31 && clamped.y >= 31);

  const floor3 = generateEndlessStage(3, mulberry32(99));
  assert.ok(validateLevel(floor3).valid, "Endless floor 3 should be valid");
  assert.ok(floor3.waves.some((w) => w.some((e) => e.isBoss)), "Floor 3 should include a boss");
});

test("scoring formulas and grade thresholds behave correctly", () => {
  const perfect = calculateStageScore({
    baseKillScore: 2200,
    clearTimeSec: 40,
    parTimeSec: 100,
    noHit: true,
    secretsFound: 1,
    maxCombo: 22,
    mutatorBonus: 0,
  });
  assert.equal(perfect.grade, "S");
  assert.ok(perfect.total >= 4200);

  const rough = calculateStageScore({
    baseKillScore: 600,
    clearTimeSec: 140,
    parTimeSec: 100,
    noHit: false,
    secretsFound: 0,
    maxCombo: 2,
  });
  assert.equal(rough.grade, "C");
  assert.equal(calculateRunGrade(["S", "S", "A", "S", "A"], 20000), "S");
});

test("ScoreService persists leaderboards, heroId badges, stage mastery, endless best, and relic codex", async () => {
  const svc = new ScoreService(new MemoryStorage());
  for (let i = 0; i < 18; i++) {
    await svc.submitRun({ tag: `P${i}`, heroId: i === 17 ? "archer" : i === 16 ? "mage" : "invalid", score: 1000 + i * 250, grade: "B", stageReached: 3, mode: "campaign" });
  }
  const board = await svc.getLeaderboard({ mode: "campaign", limit: 15 });
  assert.equal(board.length, 15);
  assert.ok(board[0].score > board[1].score);
  assert.equal(board[0].tag, "P17");
  assert.equal(board[0].heroId, "archer");
  assert.equal(board[1].heroId, "mage");
  assert.equal(board[2].heroId, "vanguard");

  await svc.submitRun({ tag: "DAY1", score: 5000, grade: "S", stageReached: 5, cleared: true, mode: "daily" });
  const daily = await svc.getLeaderboard({ mode: "daily" });
  assert.equal(daily.length, 1);
  assert.equal(daily[0].heroId, "vanguard");

  await svc.recordStageClear({ stageId: "ruins", score: 3100, grade: "A", timeSec: 80, noHit: false, secret: false });
  await svc.recordStageClear({ stageId: "ruins", score: 4400, grade: "S", timeSec: 65, noHit: true, secret: true });
  const mastery = await svc.getStageMastery();
  assert.equal(mastery.ruins.bestGrade, "S");
  assert.equal(mastery.ruins.bestTimeSec, 65);
  assert.equal(mastery.ruins.noHit, true);

  assert.equal(await svc.recordEndlessFloor(4), 4);
  assert.equal(await svc.recordEndlessFloor(2), 4);

  await svc.unlockRelic("storm_edge");
  await svc.unlockRelic("storm_edge");
  assert.deepEqual(await svc.getDiscoveredRelics(), ["storm_edge"]);
});

test("Archer fires arrows, piercing Starshot on charge, and point-blank Snap Strike", () => {
  const world = makeTestWorld("archer");
  const farEnemy = spawnEnemy({ type: "sentinel", x: 560, y: 288 }, world.stats);
  world.enemies.push(farEnemy);

  startPlayerAttack(world, false);
  assert.equal(world.projectiles.length, 1);
  assert.equal(world.projectiles[0].kind, "arrow");
  assert.equal(world.projectiles[0].friendly, true);

  // Charged Starshot pierces multiple enemies
  world.player.atkTimer = 0;
  startPlayerAttack(world, true);
  const starshot = world.projectiles.find((p) => p.kind === "starshot");
  assert.ok(starshot, "Expected charged starshot projectile");
  assert.ok(starshot.pierce > 1);

  // Point-blank enemy triggers Gauntlet auto-melee (slashArc, no arrow spawned)
  const meleeWorld = makeTestWorld("archer");
  const closeEnemy = spawnEnemy({ type: "sentinel", x: 454, y: 288 }, meleeWorld.stats);
  meleeWorld.enemies.push(closeEnemy);
  startPlayerAttack(meleeWorld, false);
  assert.equal(meleeWorld.projectiles.length, 0);
  assert.equal(meleeWorld.slashArcs.length, 1);
  assert.equal(meleeWorld.player.atkConfig.name, "Snap Strike");
});

test("Mage fires splash fireballs and 3-orb charged fan", () => {
  const world = makeTestWorld("mage");
  const primary = spawnEnemy({ type: "golem", x: 500, y: 288 }, world.stats);
  const neighbor = spawnEnemy({ type: "sentinel", x: 514, y: 294 }, world.stats);
  const neighborHpBefore = neighbor.hp;
  world.enemies.push(primary, neighbor);

  startPlayerAttack(world, false);
  assert.equal(world.projectiles.length, 1);
  assert.equal(world.projectiles[0].kind, "fireball");
  assert.ok(world.projectiles[0].splashRadius > 0);

  // Advance until fireball detonates on primary — neighbor must take splash damage
  for (let i = 0; i < 40; i++) {
    stepCombat(world, 1 / 60, { mx: 0, my: 0, attackHeld: false });
  }
  assert.ok(neighbor.hp < neighborHpBefore, "Expected clustered neighbor to take fireball splash damage");

  // Charged Tri-Comet fan spawns 3 fireballs
  const fanWorld = makeTestWorld("mage");
  startPlayerAttack(fanWorld, true);
  assert.equal(fanWorld.projectiles.filter((p) => p.kind === "fireball").length, 3);
});

test("friendly projectiles trigger crystals, damage conduits, and smash urns; Vanguard Finisher launches crescent", () => {
  const world = makeTestWorld("archer");
  world.level.crystals = [{ x: 472, y: 282, radius: 12, alive: true, armed: false, fuse: 0 }];
  world.level.conduits = [{ x: 520, y: 282, hp: 50, active: true, alive: true }];
  world.level.destructibles = [{ x: 455, y: 282, hp: 1 }];
  world.player.aimAngle = 0;

  // Charged piercing starshot passes through urn -> crystal -> conduit
  startPlayerAttack(world, true);
  for (let i = 0; i < 40; i++) {
    stepCombat(world, 1 / 60, { mx: 0, my: 0, attackHeld: false });
  }
  assert.equal(world.level.destructibles[0].hp, 0, "Expected projectile to smash urn");
  assert.equal(world.level.crystals[0].alive, false, "Expected projectile to detonate crystal");
  assert.ok(world.level.conduits[0].hp < 50, "Expected projectile to damage active conduit");

  // Vanguard 3rd combo hit (Finisher) spawns a crescent projectile
  const vw = makeTestWorld("vanguard");
  vw.player.comboStep = 2;
  startPlayerAttack(vw, false);
  const crescent = vw.projectiles.find((p) => p.kind === "crescent");
  assert.ok(crescent, "Expected Vanguard Finisher to launch a crescent wave");
});
