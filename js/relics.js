// 12 build-defining relics, drafting logic, and stat aggregation (DOM-free).

import { PLAYER_BASE, getHeroClass } from "./constants.js";

export const RELICS = Object.freeze([
  {
    id: "storm_edge",
    name: "Storm Edge",
    tagline: "3rd combo/shot or charged hit arcs chain lightning to 3 foes.",
    color: "#57E4FF",
    symbol: "⚡",
    category: "offense",
    effects: { chainLightning: true },
  },
  {
    id: "phantom_step",
    name: "Phantom Step",
    tagline: "Perfect Dodge drops an astral decoy that detonates.",
    color: "#C48AFF",
    symbol: "✦",
    category: "agility",
    effects: { decoyOnPerfectDodge: true },
  },
  {
    id: "frost_wake",
    name: "Frost Wake",
    tagline: "Dashing leaves frost patches that chill foes 45%.",
    color: "#7CEBFF",
    symbol: "❄",
    category: "control",
    effects: { frostTrail: true },
  },
  {
    id: "siphon_fang",
    name: "Siphon Fang",
    tagline: "Every 14-hit combo restores 1 heart vessel.",
    color: "#FF6B8A",
    symbol: "♥",
    category: "sustain",
    effects: { siphonCombo: 14 },
  },
  {
    id: "shatter_lens",
    name: "Shatter Lens",
    tagline: "Charged attack +35% reach/size & deflects enemy projectiles.",
    color: "#82FFF0",
    symbol: "◈",
    category: "offense",
    effects: { chargeRangeMult: 1.35, deflectProjectiles: true },
  },
  {
    id: "ashen_pact",
    name: "Ashen Pact",
    tagline: "+45% damage & +25% score multiplier. -1 max heart.",
    color: "#FF6A3D",
    symbol: "◆",
    category: "risk",
    effects: { dmgMult: 1.45, scoreMultBonus: 0.25, maxHpDelta: -1 },
  },
  {
    id: "chrono_spark",
    name: "Chrono Spark",
    tagline: "Focus Slow-Mo lasts +60% longer & grants +18% Burst energy.",
    color: "#FFE066",
    symbol: "◷",
    category: "agility",
    effects: { focusMult: 1.6, dodgeBurstGain: 18 },
  },
  {
    id: "aegis_ward",
    name: "Aegis Ward",
    tagline: "Shield absorbs 1 hit each realm without losing No-Hit.",
    color: "#78FFA8",
    symbol: "⛨",
    category: "defense",
    effects: { stageShield: 1 },
  },
  {
    id: "ember_brand",
    name: "Ember Brand",
    tagline: "Strikes and projectiles ignite foes with burning ember DoT.",
    color: "#FF9F43",
    symbol: "♨",
    category: "offense",
    effects: { igniteDps: 9, igniteDuration: 2.6 },
  },
  {
    id: "twin_zephyr",
    name: "Twin Zephyr",
    tagline: "+18% move speed and -25% Dash stamina cost.",
    color: "#A8FFD1",
    symbol: "»",
    category: "agility",
    effects: { moveSpeedMult: 1.18, dashCostMult: 0.75 },
  },
  {
    id: "nova_core",
    name: "Nova Core",
    tagline: "Relic Burst +40% radius, -25% cooldown & 4 star shards.",
    color: "#B49BFF",
    symbol: "✸",
    category: "arcane",
    effects: { burstRadiusMult: 1.4, burstCdMult: 0.75, burstShards: 4 },
  },
  {
    id: "executioner",
    name: "Executioner",
    tagline: "+55% damage vs foes under 40% HP and Phase 2+ bosses.",
    color: "#FF4D5E",
    symbol: "⚔",
    category: "offense",
    effects: { executeMult: 1.55 },
  },
]);

export const RELIC_MAP = Object.freeze(
  Object.fromEntries(RELICS.map((r) => [r.id, r]))
);

export function getRelic(id) {
  return RELIC_MAP[id] || null;
}

export function draftRelics(ownedIds = [], rng = Math.random, count = 3) {
  const owned = new Set(ownedIds);
  const pool = RELICS.filter((r) => !owned.has(r.id));
  const copy = pool.slice();
  const picked = [];
  while (picked.length < count && copy.length > 0) {
    const idx = Math.floor(rng() * copy.length);
    picked.push(copy.splice(idx, 1)[0]);
  }
  return picked;
}

export function computeBuildStats(ownedIds = [], mutator = null, heroId = "vanguard") {
  const hero = getHeroClass(heroId);
  const stats = {
    heroId: hero.id,
    maxHp: hero.maxHp,
    damage: hero.baseDamage,
    dmgMult: 1.0,
    moveSpeed: hero.moveSpeed,
    dashCost: hero.dashStaminaCost,
    chargeRangeMult: 1.0,
    deflectProjectiles: false,
    chainLightning: false,
    decoyOnPerfectDodge: false,
    frostTrail: false,
    siphonCombo: 0,
    focusDuration: PLAYER_BASE.focusSlowMoDuration,
    dodgeBurstGain: 10,
    stageShield: 0,
    igniteDps: 0,
    igniteDuration: 0,
    burstRadius: hero.burstRadius,
    burstCooldown: hero.burstCooldown,
    burstShards: 0,
    executeMult: 1.0,
    scoreBonus: 0,
    enemyHpMult: 1.0,
    enemySpeedMult: 1.0,
    enemyDmgBonus: 0,
  };

  for (const id of ownedIds) {
    const r = RELIC_MAP[id];
    if (!r) continue;
    const e = r.effects;
    if (e.chainLightning) stats.chainLightning = true;
    if (e.decoyOnPerfectDodge) stats.decoyOnPerfectDodge = true;
    if (e.frostTrail) stats.frostTrail = true;
    if (e.siphonCombo) stats.siphonCombo = e.siphonCombo;
    if (e.chargeRangeMult) stats.chargeRangeMult *= e.chargeRangeMult;
    if (e.deflectProjectiles) stats.deflectProjectiles = true;
    if (e.dmgMult) stats.dmgMult *= e.dmgMult;
    if (e.scoreMultBonus) stats.scoreBonus += e.scoreMultBonus;
    if (e.maxHpDelta) stats.maxHp += e.maxHpDelta;
    if (e.focusMult) stats.focusDuration *= e.focusMult;
    if (e.dodgeBurstGain) stats.dodgeBurstGain += e.dodgeBurstGain;
    if (e.stageShield) stats.stageShield += e.stageShield;
    if (e.igniteDps) stats.igniteDps += e.igniteDps;
    if (e.igniteDuration) stats.igniteDuration = Math.max(stats.igniteDuration, e.igniteDuration);
    if (e.moveSpeedMult) stats.moveSpeed *= e.moveSpeedMult;
    if (e.dashCostMult) stats.dashCost *= e.dashCostMult;
    if (e.burstRadiusMult) stats.burstRadius *= e.burstRadiusMult;
    if (e.burstCdMult) stats.burstCooldown *= e.burstCdMult;
    if (e.burstShards) stats.burstShards += e.burstShards;
    if (e.executeMult) stats.executeMult = Math.max(stats.executeMult, e.executeMult);
  }

  if (mutator) {
    if (mutator.playerDmgMult) stats.dmgMult *= mutator.playerDmgMult;
    if (mutator.maxHpDelta) stats.maxHp += mutator.maxHpDelta;
    if (mutator.moveSpeedMult) stats.moveSpeed *= mutator.moveSpeedMult;
    if (mutator.burstCdMult) stats.burstCooldown *= mutator.burstCdMult;
    if (mutator.enemyHpMult) stats.enemyHpMult *= mutator.enemyHpMult;
    if (mutator.enemySpeedMult) stats.enemySpeedMult *= mutator.enemySpeedMult;
    if (mutator.enemyDmgBonus) stats.enemyDmgBonus += mutator.enemyDmgBonus;
    if (mutator.scoreBonus) stats.scoreBonus += mutator.scoreBonus;
  }

  stats.maxHp = Math.max(2, Math.round(stats.maxHp));
  stats.damage = Math.round(hero.baseDamage * stats.dmgMult);
  stats.dashCost = Math.max(10, Math.round(stats.dashCost));
  stats.burstCooldown = Math.max(3.5, Number(stats.burstCooldown.toFixed(2)));
  return stats;
}
