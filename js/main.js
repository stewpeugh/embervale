// UI Shell wiring: Title screen, HUD, Dynamic Floating Joystick, 3-Button Arc,
// Relic Draft, Stage Clear, Run Summary, Scoreboard/Mastery/Codex, Settings, and SW.

import { BIOMES, HERO_CLASSES, HERO_ORDER, STAGE_ORDER, getHeroClass } from "./constants.js";
import { GameEngine } from "./engine.js";
import { RELICS, getRelic } from "./relics.js";
import { getDailyMutator, getTodayDateKey } from "./rng.js";

const $ = (id) => document.getElementById(id);

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

const canvas = $("gameCanvas");
const overlays = {
  title: $("titleOverlay"),
  hud: $("hud"),
  touch: $("touchLayer"),
  pause: $("pauseOverlay"),
  relic: $("relicOverlay"),
  stageClear: $("stageClearOverlay"),
  runOver: $("runOverOverlay"),
  scoreboard: $("scoreboardOverlay"),
  stageSelect: $("stageSelectOverlay"),
  settings: $("settingsOverlay"),
};

function showOnly(name) {
  overlays.title.classList.toggle("hidden", name !== "title");
  overlays.hud.classList.toggle("hidden", name !== "playing" && name !== "paused");
  overlays.touch.classList.toggle("hidden", name !== "playing" || !shouldShowTouch());
  overlays.pause.classList.toggle("hidden", name !== "paused");
  overlays.relic.classList.toggle("hidden", name !== "relic_draft");
  overlays.stageClear.classList.toggle("hidden", name !== "stage_clear");
  overlays.runOver.classList.toggle("hidden", name !== "run_over");
  overlays.scoreboard.classList.toggle("hidden", name !== "scoreboard");
  overlays.stageSelect.classList.toggle("hidden", name !== "stage_select");
  overlays.settings.classList.toggle("hidden", name !== "settings");
}

const isTouchDevice = () =>
  window.matchMedia?.("(pointer: coarse)").matches || "ontouchstart" in window || navigator.maxTouchPoints > 0;

let currentSettings = { showTouchControls: "auto" };

function shouldShowTouch() {
  if (currentSettings.showTouchControls === "always") return true;
  if (currentSettings.showTouchControls === "off") return false;
  return isTouchDevice();
}

function updateHearts(hp, maxHp, shield) {
  const wrap = $("hudHearts");
  wrap.innerHTML = "";
  for (let i = 0; i < maxHp; i++) {
    const span = document.createElement("span");
    span.className = "heart" + (i < hp ? " full" : "");
    span.textContent = "♥";
    wrap.appendChild(span);
  }
  if (shield > 0) {
    const w = document.createElement("span");
    w.className = "ward-pip";
    w.textContent = "⛨";
    wrap.appendChild(w);
  }
}

function updateHud(h) {
  updateHearts(h.hp, h.maxHp, h.shield);
  $("hudStaminaFill").style.width = `${Math.max(0, Math.min(100, (h.stamina / h.maxStamina) * 100))}%`;
  $("hudBurstFill").style.width = `${Math.max(0, Math.min(100, h.burstCharge))}%`;
  $("hudStageName").textContent = h.stageName;
  $("hudWave").textContent = `W${h.wave}/${h.totalWaves} · ${h.enemiesLeft}`;
  $("hudScore").textContent = h.score.toLocaleString();
  $("hudTime").textContent = fmtTime(h.timeSec);

  const comboEl = $("hudCombo");
  if (h.comboHits >= 2 || h.comboMult > 1.0) {
    comboEl.classList.remove("hidden");
    comboEl.textContent = `${h.comboHits} HIT · ${h.comboMult.toFixed(1)}×`;
  } else {
    comboEl.classList.add("hidden");
  }

  const bossBox = $("bossBar");
  if (h.boss) {
    bossBox.classList.remove("hidden");
    $("bossName").textContent = h.boss.shielded ? `${h.boss.name} (SHIELDED)` : `${h.boss.name} · P${h.boss.phase}`;
    $("bossFill").style.width = `${Math.max(0, (h.boss.hp / h.boss.maxHp) * 100)}%`;
  } else {
    bossBox.classList.add("hidden");
  }

  // Update touch button state rings & hero icon
  const atkIcon = $("btnAttackIcon");
  if (atkIcon && h.attackIcon) atkIcon.textContent = h.attackIcon;
  const heroBadge = $("hudHeroBadge");
  if (heroBadge && h.heroBadge) heroBadge.textContent = h.heroBadge;
  const burstBtn = $("btnBurst");
  burstBtn.classList.toggle("ready", h.burstReady);
  const chargeRing = $("atkChargeRing");
  if (chargeRing) {
    chargeRing.style.opacity = h.chargePct > 0.08 ? "1" : "0";
    chargeRing.style.background = `conic-gradient(${h.chargePct >= 1 ? "#FFE066" : "#7CEEFF"} ${h.chargePct * 360}deg, transparent 0deg)`;
  }
}

let pendingRunSummary = null;

function renderHeroPicker(selectedId = "vanguard") {
  const wrap = $("heroPicker");
  if (!wrap) return;
  const pips = (n) => "●".repeat(n) + "○".repeat(Math.max(0, 3 - n));
  wrap.innerHTML = "";
  for (const id of HERO_ORDER) {
    const h = HERO_CLASSES[id];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "hero-card" + (id === selectedId ? " selected" : "");
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", id === selectedId ? "true" : "false");
    btn.style.setProperty("--hero-col", h.color);
    btn.innerHTML = `
      <div class="hero-portrait-wrap"><img class="hero-portrait" src="${h.portrait}" alt="${h.name}"></div>
      <div class="hero-info">
        <div class="hero-name-row"><span>${h.badge}</span><span>${h.name}</span></div>
        <div class="hero-role">${h.role}</div>
        <div class="hero-pips">
          <span>HP <b>${pips(h.pips.hp)}</b></span>
          <span>SPD <b>${pips(h.pips.spd)}</b></span>
          <span>RNG <b>${pips(h.pips.rng)}</b></span>
        </div>
      </div>
    `;
    btn.addEventListener("click", () => engine.selectHero(id));
    wrap.appendChild(btn);
  }
}

const engine = new GameEngine(canvas, {
  onSettingsLoaded: (s) => {
    currentSettings = s;
    $("optTiltShift").checked = Boolean(s.tiltShiftEnabled);
    $("optShake").checked = Boolean(s.screenShakeEnabled);
    $("optTouch").value = s.showTouchControls || "auto";
    $("optMusic").value = Math.round((s.musicVolume ?? 0.45) * 100);
    $("optSfx").value = Math.round((s.sfxVolume ?? 0.72) * 100);
    $("btnMute").textContent = s.muted ? "🔇" : "🔊";
    renderHeroPicker(s.selectedHero || "vanguard");
  },
  onHeroChange: (heroId) => renderHeroPicker(heroId),
  onPhaseChange: (phase, hud) => {
    if (phase === "title") showOnly("title");
    else if (phase === "playing") {
      showOnly("playing");
      updateHud(hud);
    } else if (phase === "paused") showOnly("pause");
  },
  onHudUpdate: updateHud,
  onRelicDraft: (choices, owned) => {
    showOnly("relic_draft");
    const grid = $("relicCards");
    grid.innerHTML = "";
    choices.forEach((r) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "relic-card";
      btn.style.setProperty("--relic-col", r.color);
      btn.innerHTML = `
        <div class="relic-sym">${r.symbol}</div>
        <div class="relic-name">${r.name}</div>
        <div class="relic-cat">${r.category.toUpperCase()}</div>
        <div class="relic-desc">${r.tagline}</div>
      `;
      btn.addEventListener("click", () => engine.chooseRelic(r.id));
      grid.appendChild(btn);
    });
    const strip = $("ownedRelicStrip");
    strip.innerHTML = owned.length
      ? owned.map((o) => `<span class="mini-relic" style="color:${o.color}" title="${o.name}">${o.symbol}</span>`).join("")
      : `<span class="muted">No relics yet</span>`;
  },
  onStageClear: (info) => {
    showOnly("stage_clear");
    $("scStage").textContent = info.stageName;
    $("scGrade").textContent = info.scoreResult.grade;
    $("scGrade").dataset.grade = info.scoreResult.grade;
    const b = info.scoreResult.breakdown;
    $("scBreakdown").innerHTML = `
      <div><span>Combat</span><b>${b.combat.toLocaleString()}</b></div>
      <div><span>Speed (${fmtTime(info.timeSec)})</span><b>+${b.speed.toLocaleString()}</b></div>
      <div><span>No-Hit Bonus</span><b>+${b.noHit.toLocaleString()}</b></div>
      <div><span>Secrets</span><b>+${b.secrets.toLocaleString()}</b></div>
      <div><span>Max Combo (${info.maxCombo})</span><b>+${b.combo.toLocaleString()}</b></div>
      <div class="total"><span>Realm Score</span><b>${info.scoreResult.total.toLocaleString()}</b></div>
    `;
    $("btnNextRealm").textContent = info.isPractice ? "Back to Title" : info.isFinal ? "Finish Run" : "Choose Relic →";
  },
  onRunOver: (summary) => {
    pendingRunSummary = summary;
    showOnly("run_over");
    $("roTitle").textContent = summary.cleared ? "REALMS RESTORED" : "FALLEN IN BATTLE";
    $("roGrade").textContent = summary.grade;
    $("roGrade").dataset.grade = summary.grade;
    $("roScore").textContent = summary.score.toLocaleString();
    $("roStats").textContent = `Realm ${summary.stageReached} · ${summary.kills} slain · ${summary.perfectDodges} Perfect Dodges`;
    $("roSubmitRow").classList.toggle("hidden", summary.mode === "practice");
    $("roSavedMsg").textContent = "";
    $("roTagInput").value = localStorage.getItem("embervale_last_tag") || "STEW";
  },
});

// Populate daily mutator badge on title screen
const todayKey = getTodayDateKey();
const todayMutator = getDailyMutator(todayKey);
$("dailyBadge").textContent = `${todayKey} · ${todayMutator.name}`;

// Title buttons
$("btnPlayCampaign").addEventListener("click", () => engine.startCampaign());
$("btnPlayDaily").addEventListener("click", () => engine.startDailyRun());
$("btnStageSelect").addEventListener("click", async () => {
  const mastery = await engine.scores.getStageMastery();
  const endlessBest = await engine.scores.getEndlessBest();
  const grid = $("stageSelectGrid");
  grid.innerHTML = "";
  STAGE_ORDER.forEach((id, i) => {
    const b = BIOMES[id];
    const m = mastery[id];
    const card = document.createElement("button");
    card.type = "button";
    card.className = "stage-card";
    card.innerHTML = `
      <div class="st-idx">REALM ${i + 1}</div>
      <div class="st-name">${b.shortName}</div>
      <div class="st-meta">${m ? `Best <b>${m.bestGrade}</b> · ${fmtTime(m.bestTimeSec)}${m.noHit ? " · ♛" : ""}` : "Not cleared yet"}</div>
    `;
    card.addEventListener("click", () => engine.startSingleStage(id));
    grid.appendChild(card);
  });
  const endBtn = document.createElement("button");
  endBtn.type = "button";
  endBtn.className = "stage-card endless";
  endBtn.innerHTML = `
    <div class="st-idx">ENDLESS</div>
    <div class="st-name">Astral Gauntlet</div>
    <div class="st-meta">${endlessBest > 0 ? `Best Floor <b>${endlessBest}</b>` : "Infinite escalating floors"}</div>
  `;
  endBtn.addEventListener("click", () => engine.startEndless());
  grid.appendChild(endBtn);
  showOnly("stage_select");
});

$("btnScoreboard").addEventListener("click", async () => {
  await renderScoreboard("campaign");
  showOnly("scoreboard");
});
$("btnSettings").addEventListener("click", () => showOnly("settings"));

// Overlay close buttons
document.querySelectorAll("[data-close]").forEach((btn) => {
  btn.addEventListener("click", () => showOnly("title"));
});

$("btnPause").addEventListener("click", () => engine.togglePause());
$("btnResume").addEventListener("click", () => engine.togglePause());
$("btnRestartStage").addEventListener("click", () => engine.startSingleStage(engine.level.id));
$("btnQuitTitle").addEventListener("click", () => engine.returnToTitle());
$("btnNextRealm").addEventListener("click", () => engine.advanceAfterStageClear());
$("btnMute").addEventListener("click", async () => {
  const s = await engine.updateSettings({ muted: !engine.settings.muted });
  currentSettings = s;
  $("btnMute").textContent = s.muted ? "🔇" : "🔊";
});

// Submit run score
$("btnSubmitScore").addEventListener("click", async () => {
  if (!pendingRunSummary) return;
  const tag = $("roTagInput").value.trim().toUpperCase().slice(0, 10) || "WAYFARER";
  try { localStorage.setItem("embervale_last_tag", tag); } catch {}
  const res = await engine.scores.submitRun({ ...pendingRunSummary, tag });
  $("roSubmitRow").classList.add("hidden");
  $("roSavedMsg").textContent = res.rank ? `Saved! Ranked #${res.rank} on local board.` : "Run saved!";
});
$("btnViewBoardAfterRun").addEventListener("click", async () => {
  await renderScoreboard(pendingRunSummary?.mode === "daily" ? "daily" : "campaign");
  showOnly("scoreboard");
});
$("btnTitleAfterRun").addEventListener("click", () => engine.returnToTitle());

// Scoreboard tabs
async function renderScoreboard(tab) {
  document.querySelectorAll(".sb-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  const body = $("sbBody");
  if (tab === "campaign" || tab === "daily") {
    const rows = await engine.scores.getLeaderboard({ mode: tab, limit: 15 });
    if (!rows.length) {
      body.innerHTML = `<div class="empty-msg">No ${tab} runs recorded yet. Complete a run to claim #1!</div>`;
      return;
    }
    body.innerHTML = `
      <table class="sb-table">
        <thead><tr><th>#</th><th>Tag</th><th>Rank</th><th>Score</th><th>Realm</th><th>Build</th></tr></thead>
        <tbody>
          ${rows.map((r, i) => {
            const hero = getHeroClass(r.heroId);
            return `
            <tr>
              <td>${i + 1}</td>
              <td><span class="sb-hero-badge" title="${hero.name}">${hero.badge}</span><b>${r.tag}</b></td>
              <td><span class="grade-pill" data-grade="${r.grade}">${r.grade}</span></td>
              <td>${r.score.toLocaleString()}</td>
              <td>${r.cleared ? "✓ " : ""}${r.stageReached}</td>
              <td>${(r.relics || []).map((id) => { const rl = getRelic(id); return rl ? `<span style="color:${rl.color}" title="${rl.name}">${rl.symbol}</span>` : ""; }).join(" ")}</td>
            </tr>
          `;
          }).join("")}
        </tbody>
      </table>
    `;
  } else if (tab === "mastery") {
    const mastery = await engine.scores.getStageMastery();
    body.innerHTML = `
      <div class="mastery-grid">
        ${STAGE_ORDER.map((id, i) => {
          const b = BIOMES[id];
          const m = mastery[id];
          return `
            <div class="mastery-card">
              <div class="m-head"><span>Realm ${i + 1} · ${b.shortName}</span><span class="grade-pill" data-grade="${m?.bestGrade || "-"}">${m?.bestGrade || "—"}</span></div>
              <div class="m-meta">${m ? `Score ${m.bestScore.toLocaleString()} · ${fmtTime(m.bestTimeSec)} · ${m.noHit ? "♛ No-Hit" : "Hit"} · ${m.secretFound ? "◆ Secret" : "—"}` : "Unclear"}</div>
            </div>
          `;
        }).join("")}
      </div>
    `;
  } else {
    const discovered = new Set(await engine.scores.getDiscoveredRelics());
    body.innerHTML = `
      <div class="codex-grid">
        ${RELICS.map((r) => `
          <div class="codex-item ${discovered.has(r.id) ? "found" : ""}" style="--relic-col:${r.color}">
            <span class="c-sym">${discovered.has(r.id) ? r.symbol : "?"}</span>
            <div><b>${discovered.has(r.id) ? r.name : "Undiscovered"}</b><small>${discovered.has(r.id) ? r.tagline : "Draft this relic between realms"}</small></div>
          </div>
        `).join("")}
      </div>
    `;
  }
}

document.querySelectorAll(".sb-tab").forEach((btn) => {
  btn.addEventListener("click", () => renderScoreboard(btn.dataset.tab));
});

// Settings wiring
$("optTiltShift").addEventListener("change", (e) => engine.updateSettings({ tiltShiftEnabled: e.target.checked }));
$("optShake").addEventListener("change", (e) => engine.updateSettings({ screenShakeEnabled: e.target.checked }));
$("optTouch").addEventListener("change", async (e) => {
  currentSettings = await engine.updateSettings({ showTouchControls: e.target.value });
});
$("optMusic").addEventListener("input", (e) => engine.updateSettings({ musicVolume: Number(e.target.value) / 100 }));
$("optSfx").addEventListener("input", (e) => engine.updateSettings({ sfxVolume: Number(e.target.value) / 100 }));

// ---------------- Dynamic Floating Left Joystick ----------------
const joyZone = $("joystickZone");
const joyBase = $("joystickBase");
const joyKnob = $("joystickKnob");
let joyPid = null;
let joyOrigin = { x: 0, y: 0 };
const JOY_MAX = 42;

joyZone.addEventListener("pointerdown", (e) => {
  if (joyPid !== null) return;
  joyPid = e.pointerId;
  joyZone.setPointerCapture(e.pointerId);
  joyOrigin = { x: e.clientX, y: e.clientY };
  joyBase.style.left = `${e.clientX}px`;
  joyBase.style.top = `${e.clientY}px`;
  joyBase.classList.add("active");
  joyKnob.style.transform = `translate(-50%, -50%)`;
  engine.setMoveVector(0, 0);
});

joyZone.addEventListener("pointermove", (e) => {
  if (e.pointerId !== joyPid) return;
  const dx = e.clientX - joyOrigin.x;
  const dy = e.clientY - joyOrigin.y;
  const d = Math.hypot(dx, dy);
  const clamped = Math.min(JOY_MAX, d);
  const a = Math.atan2(dy, dx);
  const kx = Math.cos(a) * clamped;
  const ky = Math.sin(a) * clamped;
  joyKnob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
  engine.setMoveVector(kx / JOY_MAX, ky / JOY_MAX);
});

const endJoy = (e) => {
  if (e.pointerId !== joyPid) return;
  joyPid = null;
  joyBase.classList.remove("active");
  engine.setMoveVector(0, 0);
};
joyZone.addEventListener("pointerup", endJoy);
joyZone.addEventListener("pointercancel", endJoy);

// ---------------- Action Buttons ----------------
const bindBtn = (el, onDown, onUp) => {
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    el.setPointerCapture?.(e.pointerId);
    el.classList.add("pressed");
    onDown();
  });
  const release = (e) => {
    e.preventDefault();
    el.classList.remove("pressed");
    onUp?.();
  };
  el.addEventListener("pointerup", release);
  el.addEventListener("pointercancel", release);
};

bindBtn($("btnAttack"), () => engine.onAttackPress(), () => engine.onAttackRelease());
bindBtn($("btnDash"), () => engine.onDashPress());
bindBtn($("btnBurst"), () => engine.onBurstPress());

// ---------------- Desktop Keyboard & Mouse Support ----------------
const keys = new Set();
function syncKeyMove() {
  let mx = 0;
  let my = 0;
  if (keys.has("KeyA") || keys.has("ArrowLeft")) mx -= 1;
  if (keys.has("KeyD") || keys.has("ArrowRight")) mx += 1;
  if (keys.has("KeyW") || keys.has("ArrowUp")) my -= 1;
  if (keys.has("KeyS") || keys.has("ArrowDown")) my += 1;
  engine.setMoveVector(mx, my);
}

window.addEventListener("keydown", (e) => {
  if (e.repeat && (e.code === "Space" || e.code === "ShiftLeft" || e.code === "KeyE")) return;
  keys.add(e.code);
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code) && engine.phase === "playing") {
    e.preventDefault();
  }
  syncKeyMove();
  if (e.code === "KeyJ" || e.code === "KeyZ") engine.onAttackPress();
  if (e.code === "Space" || e.code === "ShiftLeft" || e.code === "KeyK") engine.onDashPress();
  if (e.code === "KeyE" || e.code === "KeyX") engine.onBurstPress();
  if (e.code === "KeyP" || e.code === "Escape") engine.togglePause();
});

window.addEventListener("keyup", (e) => {
  keys.delete(e.code);
  syncKeyMove();
  if (e.code === "KeyJ" || e.code === "KeyZ") engine.onAttackRelease();
});

canvas.addEventListener("mousedown", (e) => {
  if (engine.phase !== "playing" || isTouchDevice()) return;
  if (e.button === 0) engine.onAttackPress(engine.screenToWorldAngle(e.clientX, e.clientY));
  if (e.button === 2) engine.onBurstPress();
});
window.addEventListener("mouseup", (e) => {
  if (e.button === 0) engine.onAttackRelease();
});
canvas.addEventListener("contextmenu", (e) => e.preventDefault());

// Portrait rotate hint (dismissible)
let rotateDismissed = false;
function checkOrientation() {
  const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 700;
  $("rotateBanner").classList.toggle("hidden", !portrait || rotateDismissed);
}
$("btnPlayPortrait").addEventListener("click", () => {
  rotateDismissed = true;
  checkOrientation();
});
window.addEventListener("resize", checkOrientation);
checkOrientation();

// Fullscreen toggle (for playing inside Chrome without browser header/bottom bars)
const fsBtns = [$("btnTitleFullscreen"), $("btnFullscreen")].filter(Boolean);
const fsSupported = () => Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled);
const isFsActive = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);
const isStandalonePwa = () =>
  window.matchMedia?.("(display-mode: fullscreen), (display-mode: standalone)").matches || Boolean(window.navigator.standalone);

function syncFullscreenButtons() {
  const show = fsSupported() && !isStandalonePwa();
  const active = isFsActive();
  for (const btn of fsBtns) {
    btn.classList.toggle("hidden", !show);
    btn.classList.toggle("active", active);
    btn.textContent = active ? "⤢" : "⛶";
    btn.setAttribute("aria-label", active ? "Exit Fullscreen" : "Enter Fullscreen");
  }
}

async function toggleFullscreen() {
  try {
    if (isFsActive()) {
      await (document.exitFullscreen?.() || document.webkitExitFullscreen?.());
    } else {
      const el = document.documentElement;
      await (el.requestFullscreen?.() || el.webkitRequestFullscreen?.());
      screen.orientation?.lock?.("landscape")?.catch(() => {});
    }
  } catch {
    // Browser declined fullscreen request (e.g., iOS Safari non-video element)
  }
  syncFullscreenButtons();
}

for (const btn of fsBtns) btn.addEventListener("click", toggleFullscreen);
document.addEventListener("fullscreenchange", syncFullscreenButtons);
document.addEventListener("webkitfullscreenchange", syncFullscreenButtons);
syncFullscreenButtons();

// Boot
renderHeroPicker(engine.selectedHero);
showOnly("title");
engine.startLoop();

if ("serviceWorker" in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController && !reloaded) {
      reloaded = true;
      window.location.reload();
    }
  });

  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("service-worker.js", { updateViaCache: "none" })
      .then((reg) => {
        let lastCheck = Date.now();
        reg.update().catch(() => {});
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible" && Date.now() - lastCheck > 15000) {
            lastCheck = Date.now();
            reg.update().catch(() => {});
          }
        });
      })
      .catch(() => {});
  });
}
