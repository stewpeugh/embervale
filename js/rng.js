// Deterministic seeded PRNG and daily challenge generator (DOM-free).

export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getTodayDateKey(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getDailySeed(dateKey = getTodayDateKey()) {
  return hashString(`embervale-daily-v1:${dateKey}`);
}

export const DAILY_MUTATORS = Object.freeze([
  {
    id: "glass_blade",
    name: "Glass Blade",
    desc: "+40% DMG · -1 Max Heart",
    scoreBonus: 0.25,
    playerDmgMult: 1.4,
    enemyDmgBonus: 0,
    enemyHpMult: 1.0,
    enemySpeedMult: 1.0,
    maxHpDelta: -1,
    burstCdMult: 1.0,
  },
  {
    id: "relentless_tide",
    name: "Relentless Tide",
    desc: "Enemies +22% HP & +15% Speed",
    scoreBonus: 0.30,
    playerDmgMult: 1.0,
    enemyDmgBonus: 0,
    enemyHpMult: 1.22,
    enemySpeedMult: 1.15,
    maxHpDelta: 0,
    burstCdMult: 1.0,
  },
  {
    id: "storm_surge",
    name: "Storm Surge",
    desc: "Burst CD -40% · Faster Foes",
    scoreBonus: 0.20,
    playerDmgMult: 1.05,
    enemyDmgBonus: 0,
    enemyHpMult: 1.1,
    enemySpeedMult: 1.12,
    maxHpDelta: 0,
    burstCdMult: 0.6,
  },
  {
    id: "swift_trials",
    name: "Swift Trials",
    desc: "Hero +20% Speed · Brittle Foes",
    scoreBonus: 0.20,
    playerDmgMult: 1.15,
    enemyDmgBonus: 0,
    enemyHpMult: 0.9,
    enemySpeedMult: 1.18,
    maxHpDelta: 0,
    burstCdMult: 0.9,
    moveSpeedMult: 1.2,
  },
  {
    id: "cursed_bounty",
    name: "Cursed Bounty",
    desc: "+45% Score · Hard-Hitting Foes",
    scoreBonus: 0.45,
    playerDmgMult: 1.1,
    enemyDmgBonus: 1,
    enemyHpMult: 1.15,
    enemySpeedMult: 1.08,
    maxHpDelta: 0,
    burstCdMult: 1.0,
  },
]);

export function getDailyMutator(dateKey = getTodayDateKey()) {
  const seed = getDailySeed(dateKey);
  return DAILY_MUTATORS[seed % DAILY_MUTATORS.length];
}
