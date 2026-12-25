// Pure scoring/rank math + async ScoreService (Phase 1 localStorage, Phase 2 D1-ready seam, DOM-free).

import { GRADE_ORDER, HERO_CLASSES, RANK_THRESHOLDS } from "./constants.js";

const STORAGE_PREFIX = "embervale_v1_";
const DEFAULT_SETTINGS = Object.freeze({
  tiltShiftEnabled: true,
  screenShakeEnabled: true,
  showTouchControls: "auto", // "auto" | "always" | "off"
  musicVolume: 0.45,
  sfxVolume: 0.72,
  muted: false,
  selectedHero: "vanguard",
});

function gradeForScore(score) {
  for (const t of RANK_THRESHOLDS) {
    if (score >= t.minScore) return t.grade;
  }
  return "C";
}

export function calculateStageScore({
  baseKillScore = 0,
  clearTimeSec = 60,
  parTimeSec = 100,
  noHit = false,
  secretsFound = 0,
  maxCombo = 0,
  mutatorBonus = 0,
} = {}) {
  const speedRatio = Math.max(0, Math.min(1, (parTimeSec - clearTimeSec) / Math.max(1, parTimeSec)));
  const speedBonus = Math.round(speedRatio * 1200);
  const noHitBonus = noHit ? 1000 : 0;
  const secretBonus = secretsFound * 500;
  const comboBonus = Math.min(900, Math.round(maxCombo * 28));
  const raw = baseKillScore + speedBonus + noHitBonus + secretBonus + comboBonus;
  const total = Math.round(raw * (1 + Math.max(0, mutatorBonus)));
  return {
    total,
    grade: gradeForScore(total),
    breakdown: {
      combat: Math.round(baseKillScore),
      speed: speedBonus,
      noHit: noHitBonus,
      secrets: secretBonus,
      combo: comboBonus,
      mutatorMult: Number((1 + Math.max(0, mutatorBonus)).toFixed(2)),
    },
  };
}

export function calculateRunGrade(stageGrades = [], totalScore = 0) {
  if (stageGrades.length === 0) return gradeForScore(totalScore);
  const avg = stageGrades.reduce((sum, g) => sum + (GRADE_ORDER[g] || 1), 0) / stageGrades.length;
  if (avg >= 3.6) return "S";
  if (avg >= 2.75) return "A";
  if (avg >= 1.85) return "B";
  return "C";
}

export class MemoryStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(k) {
    return this.map.has(k) ? this.map.get(k) : null;
  }
  setItem(k, v) {
    this.map.set(k, String(v));
  }
  removeItem(k) {
    this.map.delete(k);
  }
}

export class ScoreService {
  constructor(storage = null) {
    this.backend = "local";
    if (storage) {
      this.storage = storage;
    } else if (typeof globalThis.localStorage !== "undefined") {
      this.storage = globalThis.localStorage;
    } else {
      this.storage = new MemoryStorage();
    }
  }

  _readJson(key, fallback) {
    try {
      const raw = this.storage.getItem(STORAGE_PREFIX + key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  _writeJson(key, val) {
    try {
      this.storage.setItem(STORAGE_PREFIX + key, JSON.stringify(val));
    } catch {
      // Ignore quota/storage errors in private browsing
    }
  }

  async submitRun(entry) {
    const mode = entry.mode === "daily" ? "daily" : "campaign";
    const key = mode === "daily" ? "leaderboard_daily" : "leaderboard_campaign";
    const list = this._readJson(key, []);
    const clean = {
      id: entry.id || `${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
      tag: String(entry.tag || "WAYFARER").trim().toUpperCase().slice(0, 10) || "WAYFARER",
      score: Math.max(0, Math.round(Number(entry.score) || 0)),
      grade: ["S", "A", "B", "C"].includes(entry.grade) ? entry.grade : "C",
      stageReached: Math.max(1, Number(entry.stageReached) || 1),
      cleared: Boolean(entry.cleared),
      relics: Array.isArray(entry.relics) ? entry.relics.slice(0, 8) : [],
      date: entry.date || new Date().toISOString().slice(0, 10),
      mode,
      mutator: entry.mutator || null,
      heroId: HERO_CLASSES[entry.heroId] ? entry.heroId : "vanguard",
    };
    list.push(clean);
    list.sort((a, b) => b.score - a.score || b.stageReached - a.stageReached);
    const trimmed = list.slice(0, 15);
    this._writeJson(key, trimmed);
    const rank = trimmed.findIndex((r) => r.id === clean.id);
    return { saved: true, rank: rank >= 0 ? rank + 1 : null, entry: clean, backend: this.backend };
  }

  async getLeaderboard({ mode = "campaign", limit = 15 } = {}) {
    const key = mode === "daily" ? "leaderboard_daily" : "leaderboard_campaign";
    const list = this._readJson(key, []);
    return list.slice(0, limit);
  }

  async getStageMastery() {
    return this._readJson("stage_mastery", {});
  }

  async recordStageClear({ stageId, score, grade, timeSec, noHit = false, secret = false }) {
    const mastery = this._readJson("stage_mastery", {});
    const prev = mastery[stageId] || null;
    const prevOrder = prev ? GRADE_ORDER[prev.bestGrade] || 0 : 0;
    const newOrder = GRADE_ORDER[grade] || 1;
    mastery[stageId] = {
      cleared: true,
      bestScore: prev ? Math.max(prev.bestScore, score) : score,
      bestGrade: newOrder >= prevOrder ? grade : prev.bestGrade,
      bestTimeSec: prev ? Math.min(prev.bestTimeSec, timeSec) : timeSec,
      noHit: Boolean((prev && prev.noHit) || noHit),
      secretFound: Boolean((prev && prev.secretFound) || secret),
    };
    this._writeJson("stage_mastery", mastery);
    return mastery[stageId];
  }

  async getEndlessBest() {
    return Number(this._readJson("endless_best", 0)) || 0;
  }

  async recordEndlessFloor(floor) {
    const best = await this.getEndlessBest();
    if (floor > best) {
      this._writeJson("endless_best", floor);
      return floor;
    }
    return best;
  }

  async getDiscoveredRelics() {
    return this._readJson("discovered_relics", []);
  }

  async unlockRelic(id) {
    if (!id) return [];
    const list = new Set(this._readJson("discovered_relics", []));
    list.add(id);
    const out = Array.from(list);
    this._writeJson("discovered_relics", out);
    return out;
  }

  async getSettings() {
    return { ...DEFAULT_SETTINGS, ...this._readJson("settings", {}) };
  }

  async saveSettings(partial) {
    const merged = { ...(await this.getSettings()), ...partial };
    this._writeJson("settings", merged);
    return merged;
  }
}
