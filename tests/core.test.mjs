import test from "node:test";
import assert from "node:assert/strict";

import { STAGE_ORDER } from "../js/constants.js";
import { getDailyMutator, getDailySeed, getTodayDateKey, mulberry32 } from "../js/rng.js";
import { RELICS, computeBuildStats, draftRelics } from "../js/relics.js";
import { buildLevel, generateEndlessStage, isWalkable, resolveCircleTileCollision, validateLevel } from "../js/levels.js";
import { calculateRunGrade, calculateStageScore, MemoryStorage, ScoreService } from "../js/scores.js";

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

test("ScoreService persists leaderboards, stage mastery, endless best, and relic codex", async () => {
  const svc = new ScoreService(new MemoryStorage());
  for (let i = 0; i < 18; i++) {
    await svc.submitRun({ tag: `P${i}`, score: 1000 + i * 250, grade: "B", stageReached: 3, mode: "campaign" });
  }
  const board = await svc.getLeaderboard({ mode: "campaign", limit: 15 });
  assert.equal(board.length, 15);
  assert.ok(board[0].score > board[1].score);
  assert.equal(board[0].tag, "P17");

  await svc.submitRun({ tag: "DAY1", score: 5000, grade: "S", stageReached: 5, cleared: true, mode: "daily" });
  assert.equal((await svc.getLeaderboard({ mode: "daily" })).length, 1);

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
