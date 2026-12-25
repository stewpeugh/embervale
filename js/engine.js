// Fixed-timestep simulation loop, stage/wave orchestration, camera, and QA bridge.

import { FIXED_DT, MAX_FRAME_DT, PLAYER_BASE, STAGE_ORDER, VIEW_H, VIEW_W, WORLD_H, WORLD_W, getHeroClass } from "./constants.js";
import { AudioEngine } from "./audio.js";
import {
  createPlayer,
  spawnEnemy,
  spawnParticles,
  stepCombat,
  startPlayerAttack,
  triggerRelicBurst,
  tryStartDash,
} from "./combat.js";
import { HD2DPostProcessor } from "./hd2d-shader.js";
import { buildLevel, generateEndlessStage } from "./levels.js";
import { computeBuildStats, draftRelics, getRelic } from "./relics.js";
import { DioramaRenderer } from "./renderer.js";
import { getDailyMutator, getDailySeed, getTodayDateKey, mulberry32 } from "./rng.js";
import { calculateRunGrade, calculateStageScore, ScoreService } from "./scores.js";
import { createSpriteAtlas } from "./sprites.js";

export class GameEngine {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.cb = callbacks;
    this.scores = new ScoreService();
    this.audio = new AudioEngine();
    this.atlas = createSpriteAtlas();
    this.renderer = new DioramaRenderer(this.atlas);
    this.post = new HD2DPostProcessor(canvas, this.renderer.sceneCanvas, this.renderer.emissiveCanvas);

    this.settings = {
      tiltShiftEnabled: true,
      screenShakeEnabled: true,
      showTouchControls: "auto",
      musicVolume: 0.45,
      sfxVolume: 0.72,
      muted: false,
    };

    this.phase = "title"; // "title" | "playing" | "paused" | "relic_draft" | "stage_clear" | "run_over"
    this.mode = "campaign"; // "campaign" | "daily" | "endless" | "practice"
    this.dateKey = getTodayDateKey();
    this.mutator = null;
    this.rng = mulberry32(Date.now() & 0xffffffff);

    this.stageIdx = 0;
    this.endlessFloor = 1;
    this.ownedRelics = [];
    this.stageGrades = [];
    this.runTotalScore = 0;
    this.stageClearTime = 0;
    this.waveIdx = 0;
    this.waveDelay = 0;

    this.selectedHero = "vanguard";
    this.stats = computeBuildStats([], null, this.selectedHero);
    this.level = buildLevel("ruins");
    this.player = createPlayer(this.level.playerSpawn, this.stats);

    this.enemies = [];
    this.projectiles = [];
    this.slashArcs = [];
    this.shockwaves = [];
    this.bolts = [];
    this.frostPatches = [];
    this.decoys = [];
    this.debris = [];
    this.dustRings = [];
    this.particles = [];
    this.popups = [];

    this.time = 0;
    this.stageTime = 0;
    this.hitStop = 0;
    this.focusTimer = 0;
    this.shake = 0;
    this.camX = this.player.x;
    this.camY = this.player.y;

    this.baseKillScore = 0;
    this.liveScore = 0;
    this.hitsTakenStage = 0;
    this.secretsFound = 0;
    this.comboHits = 0;
    this.maxCombo = 0;
    this.comboMultiplier = 1.0;
    this.comboDecayTimer = 0;
    this.enemiesKilled = 0;
    this.perfectDodges = 0;

    this.input = { mx: 0, my: 0, attackHeld: false };
    this._acc = 0;
    this._lastTs = 0;
    this._rafId = 0;
    this._hudThrottle = 0;

    this._initSettings();
    this._spawnWave(0);
    this._attachQaBridge();
  }

  async _initSettings() {
    this.settings = await this.scores.getSettings();
    this.selectedHero = getHeroClass(this.settings.selectedHero).id;
    if (this.phase === "title") {
      this.stats = computeBuildStats([], null, this.selectedHero);
      this.player = createPlayer(this.level.playerSpawn, this.stats);
    }
    this.audio.setSettings(this.settings);
    this.cb.onSettingsLoaded?.(this.settings);
    this.cb.onHeroChange?.(this.selectedHero);
  }

  async updateSettings(partial) {
    this.settings = await this.scores.saveSettings(partial);
    this.audio.setSettings(this.settings);
    return this.settings;
  }

  selectHero(heroId) {
    const hero = getHeroClass(heroId);
    this.selectedHero = hero.id;
    this.updateSettings({ selectedHero: hero.id });
    if (this.phase === "title") {
      this.stats = computeBuildStats([], null, this.selectedHero);
      this.player = createPlayer(this.level.playerSpawn, this.stats);
    }
    this.cb.onHeroChange?.(this.selectedHero);
    return this.selectedHero;
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(VIEW_W, Math.round(rect.width * dpr));
    const h = Math.max(VIEW_H, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  startLoop() {
    this._lastTs = performance.now();
    const tick = (now) => {
      const rawDt = Math.min(MAX_FRAME_DT, Math.max(0.001, (now - this._lastTs) / 1000));
      this._lastTs = now;
      this._frame(rawDt);
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  stopLoop() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
    this._rafId = 0;
    this.audio.stop();
  }

  startCampaign() {
    this.audio.unlock();
    this.mode = "campaign";
    this.mutator = null;
    this.rng = mulberry32((Date.now() ^ 0x51a7b3) >>> 0);
    this.ownedRelics = [];
    this.stageGrades = [];
    this.runTotalScore = 0;
    this.stageIdx = 0;
    this._loadStage(STAGE_ORDER[0]);
  }

  startDailyRun() {
    this.audio.unlock();
    this.mode = "daily";
    this.dateKey = getTodayDateKey();
    this.mutator = getDailyMutator(this.dateKey);
    this.rng = mulberry32(getDailySeed(this.dateKey));
    this.ownedRelics = [];
    this.stageGrades = [];
    this.runTotalScore = 0;
    this.stageIdx = 0;
    this._loadStage(STAGE_ORDER[0]);
  }

  startEndless() {
    this.audio.unlock();
    this.mode = "endless";
    this.mutator = null;
    this.rng = mulberry32((Date.now() ^ 0x9e3779) >>> 0);
    this.ownedRelics = [];
    this.stageGrades = [];
    this.runTotalScore = 0;
    this.endlessFloor = 1;
    this._loadEndlessFloor(1);
  }

  startSingleStage(stageId) {
    this.audio.unlock();
    this.mode = "practice";
    this.mutator = null;
    this.rng = mulberry32((Date.now() ^ 0x2c1b3c) >>> 0);
    this.ownedRelics = [];
    this.stageGrades = [];
    this.runTotalScore = 0;
    this.stageIdx = Math.max(0, STAGE_ORDER.indexOf(stageId));
    this._loadStage(stageId);
  }

  _loadStage(stageId) {
    this.stats = computeBuildStats(this.ownedRelics, this.mutator, this.selectedHero);
    this.level = buildLevel(stageId);
    this._resetStageState();
  }

  _loadEndlessFloor(floor) {
    this.stats = computeBuildStats(this.ownedRelics, this.mutator, this.selectedHero);
    this.level = generateEndlessStage(floor, this.rng);
    this._resetStageState();
  }

  _resetStageState() {
    const prevHp = this.player && this.stageIdx > 0 ? Math.min(this.stats.maxHp, Math.max(2, this.player.hp + 1)) : this.stats.maxHp;
    this.player = createPlayer(this.level.playerSpawn, this.stats);
    this.player.hp = prevHp;
    this.enemies = [];
    this.projectiles = [];
    this.slashArcs = [];
    this.shockwaves = [];
    this.bolts = [];
    this.frostPatches = [];
    this.decoys = [];
    this.debris = [];
    this.dustRings = [];
    this.particles = [];
    this.popups = [];
    this.waveIdx = 0;
    this.waveDelay = 0;
    this.stageTime = 0;
    this.hitStop = 0;
    this.focusTimer = 0;
    this.shake = 0;
    this.baseKillScore = 0;
    this.liveScore = this.runTotalScore;
    this.hitsTakenStage = 0;
    this.secretsFound = 0;
    this.comboHits = 0;
    this.maxCombo = 0;
    this.comboMultiplier = 1.0;
    this.comboDecayTimer = 0;
    this.camX = this.player.x;
    this.camY = this.player.y;
    this._spawnWave(0);
    this.phase = "playing";
    this.audio.setContext(this.level.id, 0.15);
    this.cb.onPhaseChange?.("playing", this.getHudSnapshot());
  }

  _spawnWave(idx) {
    const wave = this.level.waves[idx];
    if (!wave) return;
    for (const spec of wave) {
      const e = spawnEnemy(spec, this.stats);
      this.enemies.push(e);
      spawnParticles(this, e.x, e.y - 6, 12, e.isBoss ? "#FFE066" : "#A08CFF", 75, true, 2.2);
    }
  }

  screenToWorldAngle(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const vx = ((clientX - rect.left) / rect.width) * VIEW_W;
    const vy = ((clientY - rect.top) / rect.height) * VIEW_H;
    const wx = vx + (this.camX - VIEW_W / 2);
    const wy = vy + (this.camY - VIEW_H / 2);
    return Math.atan2(wy - (this.player.y - 6), wx - this.player.x);
  }

  onAttackPress(aimAngle = null) {
    this.audio.unlock();
    if (this.phase !== "playing") return;
    this.input.attackHeld = true;
    startPlayerAttack(this, false, aimAngle);
  }

  onAttackRelease() {
    this.input.attackHeld = false;
  }

  onDashPress() {
    this.audio.unlock();
    if (this.phase !== "playing") return;
    tryStartDash(this, this.input.mx, this.input.my);
  }

  onBurstPress() {
    this.audio.unlock();
    if (this.phase !== "playing") return;
    triggerRelicBurst(this);
  }

  setMoveVector(x, y) {
    const m = Math.hypot(x, y);
    if (m > 1) {
      this.input.mx = x / m;
      this.input.my = y / m;
    } else {
      this.input.mx = x;
      this.input.my = y;
    }
  }

  togglePause() {
    if (this.phase === "playing") {
      this.phase = "paused";
      this.cb.onPhaseChange?.("paused", this.getHudSnapshot());
    } else if (this.phase === "paused") {
      this.phase = "playing";
      this.cb.onPhaseChange?.("playing", this.getHudSnapshot());
    }
  }

  returnToTitle() {
    this.phase = "title";
    this.input.attackHeld = false;
    this.cb.onPhaseChange?.("title", this.getHudSnapshot());
  }

  onPlayerDefeated() {
    this.phase = "run_over";
    this.input.attackHeld = false;
    this.runTotalScore = Math.max(this.runTotalScore, this.liveScore);
    const grade = calculateRunGrade(this.stageGrades, this.runTotalScore);
    this.cb.onRunOver?.({
      cleared: false,
      mode: this.mode,
      score: this.runTotalScore,
      grade,
      stageReached: this.mode === "endless" ? this.endlessFloor : this.stageIdx + 1,
      relics: this.ownedRelics.slice(),
      mutator: this.mutator,
      heroId: this.selectedHero,
      date: this.dateKey,
      kills: this.enemiesKilled,
      perfectDodges: this.perfectDodges,
    });
  }

  async _onStageCleared() {
    this.phase = "stage_clear";
    this.audio.playRankFanfare();
    const res = calculateStageScore({
      baseKillScore: this.baseKillScore,
      clearTimeSec: this.stageTime,
      parTimeSec: this.level.biome.parTimeSec,
      noHit: this.hitsTakenStage === 0,
      secretsFound: this.secretsFound,
      maxCombo: this.maxCombo,
      mutatorBonus: this.stats.scoreBonus,
    });
    this.runTotalScore += res.total;
    this.liveScore = this.runTotalScore;
    this.stageGrades.push(res.grade);

    if (this.mode !== "endless") {
      await this.scores.recordStageClear({
        stageId: this.level.id,
        score: res.total,
        grade: res.grade,
        timeSec: Math.round(this.stageTime),
        noHit: this.hitsTakenStage === 0,
        secret: this.secretsFound > 0,
      });
    } else {
      await this.scores.recordEndlessFloor(this.endlessFloor);
    }

    const isFinalCampaign = (this.mode === "campaign" || this.mode === "daily") && this.stageIdx >= STAGE_ORDER.length - 1;
    const isPractice = this.mode === "practice";

    this.cb.onStageClear?.({
      stageName: this.level.biome.name,
      stageId: this.level.id,
      timeSec: this.stageTime,
      noHit: this.hitsTakenStage === 0,
      secret: this.secretsFound > 0,
      maxCombo: this.maxCombo,
      scoreResult: res,
      runTotal: this.runTotalScore,
      isFinal: isFinalCampaign || isPractice,
      isPractice,
    });
  }

  advanceAfterStageClear() {
    if (this.mode === "practice") {
      this.returnToTitle();
      return;
    }
    if ((this.mode === "campaign" || this.mode === "daily") && this.stageIdx >= STAGE_ORDER.length - 1) {
      this.phase = "run_over";
      const grade = calculateRunGrade(this.stageGrades, this.runTotalScore);
      this.cb.onRunOver?.({
        cleared: true,
        mode: this.mode,
        score: this.runTotalScore,
        grade,
        stageReached: STAGE_ORDER.length,
        relics: this.ownedRelics.slice(),
        mutator: this.mutator,
        heroId: this.selectedHero,
        date: this.dateKey,
        kills: this.enemiesKilled,
        perfectDodges: this.perfectDodges,
      });
      return;
    }

    // Draft 1 of 3 relics before entering the next realm!
    const choices = draftRelics(this.ownedRelics, this.rng, 3);
    if (choices.length === 0) {
      this._proceedToNextStage();
      return;
    }
    this.phase = "relic_draft";
    this.cb.onRelicDraft?.(choices, this.ownedRelics.map(getRelic).filter(Boolean));
  }

  async chooseRelic(relicId) {
    if (relicId && !this.ownedRelics.includes(relicId)) {
      this.ownedRelics.push(relicId);
      await this.scores.unlockRelic(relicId);
    }
    this._proceedToNextStage();
  }

  _proceedToNextStage() {
    if (this.mode === "endless") {
      this.endlessFloor += 1;
      this._loadEndlessFloor(this.endlessFloor);
      return;
    }
    this.stageIdx += 1;
    this._loadStage(STAGE_ORDER[this.stageIdx]);
  }

  _frame(rawDt) {
    this.resize();
    this.time += rawDt;

    if (this.phase === "playing") {
      if (this.hitStop > 0) {
        this.hitStop = Math.max(0, this.hitStop - rawDt);
      } else {
        const ts = this.focusTimer > 0 ? PLAYER_BASE.focusTimeScale : 1.0;
        if (this.focusTimer > 0) this.focusTimer = Math.max(0, this.focusTimer - rawDt);
        this._acc += rawDt * ts;
        while (this._acc >= FIXED_DT) {
          this._acc -= FIXED_DT;
          this.stageTime += FIXED_DT;
          stepCombat(this, FIXED_DT, this.input);
          this._checkWaveProgress(FIXED_DT);
        }
      }
      this.shake = Math.max(0, this.shake - rawDt * 22);
      const hasBoss = this.enemies.some((e) => e.isBoss);
      const intensity = hasBoss ? 0.95 : Math.min(0.85, (this.comboMultiplier - 1) * 0.35 + 0.15);
      this.audio.setContext(this.level.id, intensity);
    }

    // Smooth camera biased slightly toward active boss/nearest enemy so combat always frames crisply
    const halfW = VIEW_W / 2;
    const halfH = VIEW_H / 2;
    let focusX = this.player.x;
    let focusY = this.player.y;
    const boss = this.enemies.find((e) => e.isBoss);
    if (boss) {
      focusX = this.player.x * 0.5 + boss.x * 0.5;
      focusY = this.player.y * 0.36 + boss.y * 0.64 - 14;
    } else if (this.enemies.length > 0 && this.phase === "playing") {
      let nearest = this.enemies[0];
      let bd = Math.hypot(nearest.x - this.player.x, nearest.y - this.player.y);
      for (const e of this.enemies) {
        const d = Math.hypot(e.x - this.player.x, e.y - this.player.y);
        if (d < bd) { bd = d; nearest = e; }
      }
      if (bd < 240) {
        focusX = this.player.x * 0.8 + nearest.x * 0.2;
        focusY = this.player.y * 0.78 + nearest.y * 0.22;
      }
    }
    const targetX = Math.max(halfW, Math.min(WORLD_W - halfW, focusX));
    const targetY = Math.max(halfH, Math.min(WORLD_H - halfH, focusY));
    this.camX += (targetX - this.camX) * Math.min(1, rawDt * 9);
    this.camY += (targetY - this.camY) * Math.min(1, rawDt * 9);

    const shakeMag = this.settings.screenShakeEnabled ? this.shake : 0;
    const sx = (Math.random() - 0.5) * 2 * shakeMag;
    const sy = (Math.random() - 0.5) * 2 * shakeMag;

    this.renderer.render(this, this.camX, this.camY, sx, sy);
    this.post.present({
      time: this.time,
      tiltShift: Boolean(this.settings.tiltShiftEnabled),
      bloomStrength: this.level.biome.bloomStrength,
      heatShimmer: this.level.biome.heatShimmer,
      focusPulse: this.focusTimer > 0 ? Math.min(1, this.focusTimer / 0.18) : 0,
      gradeTint: this.level.biome.gradeTint,
    });

    this._hudThrottle += rawDt;
    if (this._hudThrottle >= 0.06 && this.phase === "playing") {
      this._hudThrottle = 0;
      this.cb.onHudUpdate?.(this.getHudSnapshot());
    }
  }

  _checkWaveProgress(dt) {
    if (this.enemies.length > 0) return;
    if (this.waveIdx + 1 < this.level.waves.length) {
      this.waveDelay += dt;
      if (this.waveDelay >= 0.9) {
        this.waveDelay = 0;
        this.waveIdx += 1;
        this._spawnWave(this.waveIdx);
      }
    } else {
      this._onStageCleared();
    }
  }

  getHudSnapshot() {
    const boss = this.enemies.find((e) => e.isBoss) || null;
    const hero = getHeroClass(this.player.heroId);
    return {
      heroId: hero.id,
      heroName: hero.name,
      heroBadge: hero.badge,
      heroStyle: hero.style,
      attackIcon: hero.attackIcon,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      shield: this.player.shield,
      stamina: this.player.stamina,
      maxStamina: this.player.maxStamina,
      burstCharge: this.player.burstCharge,
      burstReady: this.player.burstCharge >= 100 && this.player.burstTimer <= 0,
      chargePct: this.player.charging ? Math.min(1, this.player.chargeTime / PLAYER_BASE.chargeThreshold) : 0,
      stageName: this.level.biome.shortName,
      stageSubtitle: this.level.biome.subtitle,
      wave: this.waveIdx + 1,
      totalWaves: this.level.waves.length,
      enemiesLeft: this.enemies.length,
      score: this.liveScore,
      comboHits: this.comboHits,
      comboMult: this.comboMultiplier,
      timeSec: this.stageTime,
      boss: boss ? { name: boss.name, hp: Math.max(0, boss.hp), maxHp: boss.maxHp, phase: boss.phase, shielded: boss.shielded } : null,
      relics: this.ownedRelics.slice(),
      renderMode: this.post.mode,
    };
  }

  _attachQaBridge() {
    window.__EMBERVALE__ = {
      getState: () => ({
        phase: this.phase,
        heroId: this.selectedHero,
        stageId: this.level.id,
        wave: this.waveIdx + 1,
        enemies: this.enemies.length,
        projectiles: this.projectiles.length,
        player: { x: Math.round(this.player.x), y: Math.round(this.player.y), hp: this.player.hp },
        score: this.liveScore,
        combo: this.comboMultiplier,
        renderMode: this.post.mode,
        spritesLoaded: this.atlas.loadedCount,
        totalSprites: this.atlas.totalSprites,
        ownedRelics: this.ownedRelics.slice(),
      }),
      waitForSprites: () => this.atlas.ready,
      setHero: (heroId) => this.selectHero(heroId),
      getHero: () => this.selectedHero,
      loadStage: (stageId) => {
        this.mode = "practice";
        this.mutator = null;
        this._loadStage(stageId);
        // Move hero slightly closer to action center for crisp framing
        this.player.y = Math.max(120, this.player.y - 120);
        this.camX = this.player.x;
        this.camY = this.player.y;
      },
      triggerSlash: () => startPlayerAttack(this, false),
      triggerCharge: () => startPlayerAttack(this, true),
      triggerDash: () => tryStartDash(this, 1, -0.5),
      triggerBurst: () => triggerRelicBurst(this),
      openRelicDraft: () => {
        const choices = draftRelics(this.ownedRelics, this.rng, 3);
        this.phase = "relic_draft";
        this.cb.onRelicDraft?.(choices, this.ownedRelics.map(getRelic).filter(Boolean));
      },
      seedSampleScores: async () => {
        await this.scores.submitRun({ tag: "STEW", heroId: "archer", score: 19240, grade: "S", stageReached: 5, cleared: true, relics: ["storm_edge", "shatter_lens", "twin_zephyr"], mode: "campaign" });
        await this.scores.submitRun({ tag: "VALE", heroId: "mage", score: 16890, grade: "S", stageReached: 5, cleared: true, relics: ["ember_brand", "nova_core"], mode: "campaign" });
        await this.scores.submitRun({ tag: "KAI", heroId: "vanguard", score: 14180, grade: "A", stageReached: 5, cleared: true, relics: ["ashen_pact", "phantom_step"], mode: "campaign" });
        await this.scores.recordStageClear({ stageId: "ruins", score: 4520, grade: "S", timeSec: 64, noHit: true, secret: true });
        await this.scores.recordStageClear({ stageId: "shrine", score: 3480, grade: "A", timeSec: 82, noHit: false, secret: true });
        await this.scores.unlockRelic("storm_edge");
        await this.scores.unlockRelic("phantom_step");
        await this.scores.unlockRelic("ashen_pact");
      },
    };
  }
}
