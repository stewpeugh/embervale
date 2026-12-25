// Combat simulation, player mechanics, enemy AI state machines, bosses, and arena hazards.

import { COMBO_STEPS, CHARGE_ATTACK, PLAYER_BASE, TILE_TYPE, getHeroClass } from "./constants.js";
import { getTileAt, resolveCircleTileCollision } from "./levels.js";

export const ENEMY_DEFS = Object.freeze({
  sentinel: { name: "Moss Sentinel", hp: 46, speed: 46, radius: 9, dmg: 1, score: 160, range: 30, teleTime: 0.62, atkTime: 0.14, recover: 0.58, shape: "cone", atkR: 34, arc: 1.5 },
  lancer: { name: "Bone Lancer", hp: 38, speed: 62, radius: 8, dmg: 1, score: 190, range: 76, teleTime: 0.55, atkTime: 0.22, recover: 0.60, shape: "line", atkR: 86, dashSpeed: 210 },
  ronin: { name: "Shadow Ronin", hp: 52, speed: 74, radius: 8, dmg: 1, score: 240, range: 64, teleTime: 0.48, atkTime: 0.16, recover: 0.46, shape: "line", atkR: 72, dashSpeed: 265 },
  onmyoji: { name: "Shrine Onmyoji", hp: 40, speed: 44, radius: 8, dmg: 1, score: 220, range: 155, teleTime: 0.72, atkTime: 0.15, recover: 1.05, shape: "orb", projectiles: 3 },
  golem: { name: "Crystal Golem", hp: 82, speed: 36, radius: 11, dmg: 1, score: 280, range: 48, teleTime: 0.78, atkTime: 0.18, recover: 0.80, shape: "circle", atkR: 52 },
  wisp: { name: "Void Wisp", hp: 34, speed: 58, radius: 7, dmg: 1, score: 210, range: 140, teleTime: 0.65, atkTime: 0.14, recover: 0.95, shape: "orb", projectiles: 4 },
  ember_knight: { name: "Ember Knight", hp: 74, speed: 52, radius: 10, dmg: 1, score: 310, range: 42, teleTime: 0.60, atkTime: 0.18, recover: 0.62, shape: "cone", atkR: 46, arc: 2.0 },
  stone_warden: { name: "Stone Warden", hp: 360, speed: 42, radius: 18, dmg: 1, score: 1200, range: 64, teleTime: 0.78, atkTime: 0.22, recover: 0.65, shape: "ring", atkR: 68, isBoss: true },
  astral_archon: { name: "Astral Archon", hp: 560, speed: 54, radius: 18, dmg: 1, score: 2200, range: 145, teleTime: 0.72, atkTime: 0.22, recover: 0.56, shape: "boss_archon", atkR: 96, isBoss: true },
});

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function facingFromAngle(ang) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  if (Math.abs(c) > Math.abs(s)) return c < 0 ? "left" : "right";
  return s < 0 ? "up" : "down";
}

function createRibbon(x, y, count = 6) {
  return Array.from({ length: count }, (_, i) => ({ x: x - i * 2.5, y: y - 10 + i * 0.8 }));
}

function updateRibbon(nodes, anchorX, anchorY, dragX, dragY, segLen, time, phase) {
  if (!nodes || nodes.length === 0) return;
  nodes[0].x = anchorX;
  nodes[0].y = anchorY;
  for (let i = 1; i < nodes.length; i++) {
    const n = nodes[i];
    const p = nodes[i - 1];
    n.x += dragX * 0.015 + Math.sin(time * 5.2 + i * 0.9 + phase) * 0.24;
    n.y += dragY * 0.015 + 0.32;
    const dx = n.x - p.x;
    const dy = n.y - p.y;
    const d = Math.hypot(dx, dy) || 0.001;
    n.x = p.x + (dx / d) * segLen;
    n.y = p.y + (dy / d) * segLen;
  }
}

export function spawnDebris(world, x, y, count, color, speed = 85, emissive = false) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = speed * (0.4 + Math.random() * 0.8);
    world.debris.push({
      x,
      y,
      z: 3 + Math.random() * 8,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      vz: 45 + Math.random() * 65,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 14,
      size: 2.2 + Math.random() * 2.2,
      color,
      emissive,
      life: 0.9 + Math.random() * 0.5,
      maxLife: 1.4,
    });
  }
}

export function createPlayer(spawn, stats) {
  return {
    heroId: stats.heroId || "vanguard",
    softTarget: null,
    x: spawn.x,
    y: spawn.y,
    vx: 0,
    vy: 0,
    radius: PLAYER_BASE.radius,
    aimAngle: -Math.PI / 2,
    facing: "up",
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    shield: stats.stageShield || 0,
    stamina: PLAYER_BASE.maxStamina,
    maxStamina: PLAYER_BASE.maxStamina,
    burstCharge: 100, // starts ready for crisp first-impression power
    burstTimer: 0,
    dashTimer: 0,
    dashCooldown: 0,
    dashDx: 0,
    dashDy: -1,
    iframes: 0,
    hurtFlash: 0,
    comboStep: 0,
    comboResetTimer: 0,
    atkTimer: 0,
    atkDuration: 0,
    atkConfig: null,
    atkAngle: -Math.PI / 2,
    atkHitIds: new Set(),
    atkIsCharged: false,
    charging: false,
    chargeTime: 0,
    empoweredCrit: false,
    perfectDodgeCooldown: 0,
    siphonCounter: 0,
    runAnim: 0,
    frostTimer: 0,
    moving: false,
    ghosts: [],
    pendingAttack: false,
    squashX: 1,
    squashY: 1,
    tilt: 0,
    capeNodes: createRibbon(spawn.x, spawn.y, 6),
  };
}

export function spawnEnemy(spec, stats) {
  const def = ENEMY_DEFS[spec.type] || ENEMY_DEFS.sentinel;
  const hpScale = (spec.hpScale || 1) * (stats.enemyHpMult || 1);
  const maxHp = Math.round(def.hp * hpScale);
  return {
    id: `${spec.type}-${Math.random().toString(36).slice(2, 8)}`,
    type: spec.type,
    name: def.name,
    isBoss: Boolean(spec.isBoss || def.isBoss),
    x: spec.x,
    y: spec.y,
    vx: 0,
    vy: 0,
    radius: def.radius,
    hp: maxHp,
    maxHp,
    dmg: def.dmg + (stats.enemyDmgBonus || 0),
    speed: def.speed * (stats.enemySpeedMult || 1),
    score: def.score,
    range: def.range,
    teleTime: def.teleTime,
    atkTime: def.atkTime,
    recover: def.recover,
    shape: def.shape,
    atkR: def.atkR || 34,
    arc: def.arc || 1.5,
    dashSpeed: def.dashSpeed || 0,
    projectiles: def.projectiles || 0,
    state: "stalk",
    stateTimer: 0.4 + Math.random() * 0.4,
    atkAngle: 0,
    atkDidHit: false,
    hitFlash: 0,
    slowTimer: 0,
    burnTimer: 0,
    burnDps: 0,
    magmaTick: 0,
    phase: 1,
    shielded: false,
    patternIdx: 0,
    anim: Math.random() * 10,
    facingLeft: false,
    squashX: 1,
    squashY: 1,
    scarfNodes: spec.type === "ronin" ? createRibbon(spec.x, spec.y, 5) : null,
  };
}

export function addPopup(world, x, y, text, color = "#FFF3C4", scale = 1.0) {
  world.popups.push({ x, y, vy: -30, text, color, scale, life: 0.78, maxLife: 0.78 });
}

export function spawnParticles(world, x, y, count, color, speed = 70, emissive = true, size = 2) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = speed * (0.35 + Math.random() * 0.85);
    world.particles.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: 0.25 + Math.random() * 0.35,
      maxLife: 0.6,
      color,
      emissive,
      size,
    });
  }
}

export function triggerDamage(world, enemy, amount, knockX, knockY, opts = {}) {
  if (!enemy || enemy.state === "dead") return;
  let dmg = amount;
  if (enemy.shielded) {
    dmg = Math.max(1, Math.round(dmg * 0.18));
    addPopup(world, enemy.x, enemy.y - 20, "SHIELDED", "#9EC8FF", 0.85);
  }
  if (world.stats.executeMult > 1.0) {
    const hpRatio = enemy.hp / enemy.maxHp;
    if (hpRatio <= 0.4 || (enemy.isBoss && enemy.phase >= 2)) {
      dmg = Math.round(dmg * world.stats.executeMult);
    }
  }
  enemy.hp -= dmg;
  enemy.hitFlash = 0.11;
  const kScale = enemy.isBoss ? 0.22 : 1.0;
  enemy.vx += knockX * kScale;
  enemy.vy += knockY * kScale;

  if (opts.ignite && world.stats.igniteDps > 0) {
    enemy.burnTimer = world.stats.igniteDuration;
    enemy.burnDps = world.stats.igniteDps;
  }

  addPopup(
    world,
    enemy.x + (Math.random() - 0.5) * 10,
    enemy.y - (enemy.isBoss ? 28 : 16),
    opts.crit ? `${dmg}!` : `${dmg}`,
    opts.color || (opts.crit ? "#FFE066" : "#FFFFFF"),
    opts.crit ? 1.25 : 0.95
  );
  spawnParticles(world, enemy.x, enemy.y - 4, opts.crit ? 10 : 5, opts.color || "#FFE38C", 95, true, opts.crit ? 2.5 : 1.8);

  if (enemy.hp <= 0) {
    enemy.state = "dead";
    world.enemiesKilled += 1;
    const mult = world.comboMultiplier;
    const gained = Math.round(enemy.score * mult * (opts.hazard ? 1.4 : 1.0));
    world.baseKillScore += gained;
    world.liveScore += gained;
    if (opts.hazard) {
      addPopup(world, enemy.x, enemy.y - 24, "HAZARD KILL!", "#FF8F33", 1.1);
    }
    spawnParticles(world, enemy.x, enemy.y - 6, enemy.isBoss ? 32 : 14, enemy.isBoss ? "#FFD266" : "#FFA45B", enemy.isBoss ? 150 : 100, true, enemy.isBoss ? 3 : 2.2);
    world.audio.playHit(true);
    world.shake = Math.max(world.shake, enemy.isBoss ? 7.5 : 3.0);
    world.hitStop = Math.max(world.hitStop, enemy.isBoss ? 0.14 : 0.045);
    // Drop small ember burst charge on kills
    world.player.burstCharge = Math.min(100, world.player.burstCharge + (enemy.isBoss ? 35 : 9));
  }
}

function registerComboHit(world, n = 1) {
  world.comboHits += n;
  world.maxCombo = Math.max(world.maxCombo, world.comboHits);
  world.comboDecayTimer = 3.8;
  world.comboMultiplier = Math.min(5.0, Number((1 + Math.floor(world.comboHits / 3) * 0.25).toFixed(2)));
  world.player.burstCharge = Math.min(100, world.player.burstCharge + 4.5 * n);
  if (world.stats.siphonCombo > 0) {
    world.player.siphonCounter += n;
    if (world.player.siphonCounter >= world.stats.siphonCombo) {
      world.player.siphonCounter = 0;
      if (world.player.hp < world.player.maxHp) {
        world.player.hp += 1;
        addPopup(world, world.player.x, world.player.y - 20, "+1 HEART", "#FF7AA2", 1.0);
      }
    }
  }
}

function triggerCrystalExplosion(world, crystal) {
  if (!crystal.alive) return;
  crystal.alive = false;
  world.audio.playShatter();
  world.shake = Math.max(world.shake, 6.0);
  world.hitStop = Math.max(world.hitStop, 0.055);
  world.shockwaves.push({ x: crystal.x, y: crystal.y, r: 8, maxR: 78, color: "#5EF0FF", life: 0.34, maxLife: 0.34 });
  spawnParticles(world, crystal.x, crystal.y - 4, 20, "#66F5FF", 130, true, 2.5);
  if (world.debris) spawnDebris(world, crystal.x, crystal.y - 4, 10, "#6BF4FF", 115, true);
  addPopup(world, crystal.x, crystal.y - 20, "SHATTER!", "#7CEEFF", 1.15);

  for (const e of world.enemies) {
    if (e.state === "dead") continue;
    const d = Math.hypot(e.x - crystal.x, e.y - crystal.y);
    if (d <= 78 + e.radius) {
      const ang = Math.atan2(e.y - crystal.y, e.x - crystal.x);
      triggerDamage(world, e, 44, Math.cos(ang) * 180, Math.sin(ang) * 180, { crit: true, color: "#7CEEFF" });
    }
  }
  // Chain reaction to nearby Resonance Crystals!
  for (const other of world.level.crystals) {
    if (other !== crystal && other.alive && !other.armed) {
      if (Math.hypot(other.x - crystal.x, other.y - crystal.y) <= 96) {
        other.armed = true;
        other.fuse = 0.28;
      }
    }
  }
}

function damagePlayer(world, amount, srcX, srcY) {
  const p = world.player;
  if (p.iframes > 0 || world.phase !== "playing") return;

  if (p.shield > 0) {
    p.shield -= 1;
    p.iframes = 0.7;
    world.audio.playPerfectDodge();
    world.shockwaves.push({ x: p.x, y: p.y, r: 6, maxR: 48, color: "#78FFA8", life: 0.28, maxLife: 0.28 });
    addPopup(world, p.x, p.y - 20, "WARD ABSORBED", "#78FFA8", 0.95);
    return;
  }

  p.hp = Math.max(0, p.hp - amount);
  p.iframes = PLAYER_BASE.hurtIframes;
  p.hurtFlash = 0.22;
  p.squashX = 1.24;
  p.squashY = 0.78;
  world.hitsTakenStage += 1;
  world.comboHits = 0;
  world.comboMultiplier = 1.0;
  world.audio.playHurt();
  world.shake = Math.max(world.shake, 5.5);
  world.hitStop = Math.max(world.hitStop, 0.06);
  const ang = Math.atan2(p.y - srcY, p.x - srcX);
  p.vx += Math.cos(ang) * 145;
  p.vy += Math.sin(ang) * 145;
  spawnParticles(world, p.x, p.y - 4, 12, "#FF5E72", 105, true, 2.2);
  addPopup(world, p.x, p.y - 18, `-${amount}`, "#FF6E7A", 1.15);

  if (p.hp <= 0) {
    world.onPlayerDefeated();
  }
}

function hasLineOfSight(level, x1, y1, x2, y2) {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(1, Math.ceil(dist / 12));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const tx = x1 + (x2 - x1) * t;
    const ty = y1 + (y2 - y1) * t;
    if (getTileAt(level, tx, ty) === TILE_TYPE.WALL) return false;
  }
  return true;
}

function findSoftAimAngle(world, defaultAngle) {
  const p = world.player;
  let best = null;
  let bestDist = PLAYER_BASE.softAimRange;
  for (const e of world.enemies) {
    if (e.state === "dead") continue;
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > bestDist) continue;
    const a = Math.atan2(dy, dx);
    if (Math.abs(angleDiff(a, defaultAngle)) <= PLAYER_BASE.softAimConeRad) {
      bestDist = d;
      best = a;
    }
  }
  return best ?? defaultAngle;
}

function findBestRangedTarget(world, defaultAngle, hero) {
  const p = world.player;
  const level = world.level;
  const candidates = [];

  for (const e of world.enemies) {
    if (e.state !== "dead") candidates.push({ x: e.x, y: e.y, r: e.radius, priority: 0, kind: "enemy", ref: e });
  }
  for (const cd of level.conduits) {
    if (cd.active && cd.alive) candidates.push({ x: cd.x, y: cd.y, r: 10, priority: 1, kind: "conduit", ref: cd });
  }
  for (const cr of level.crystals) {
    if (cr.alive) candidates.push({ x: cr.x, y: cr.y, r: cr.radius, priority: 2, kind: "crystal", ref: cr });
  }

  // Pass 1: closest target with line-of-sight inside forward cone
  let best = null;
  let bestScore = Infinity;
  for (const c of candidates) {
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > hero.softAimRange) continue;
    const a = Math.atan2(dy, dx);
    if (Math.abs(angleDiff(a, defaultAngle)) > hero.softAimConeRad) continue;
    if (!hasLineOfSight(level, p.x, p.y, c.x, c.y)) continue;
    const score = d + c.priority * 26;
    if (score < bestScore) {
      bestScore = score;
      best = { target: c, angle: a };
    }
  }
  if (best) return best;

  // Pass 2: fallback lock onto nearest enemy/conduit with line-of-sight
  const fallbackRange = hero.fallbackAimRange || hero.softAimRange;
  bestScore = Infinity;
  for (const c of candidates) {
    if (c.priority > 1) continue;
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > fallbackRange) continue;
    const a = Math.atan2(dy, dx);
    if (p.moving && !(d <= 155 && Math.abs(angleDiff(a, defaultAngle)) <= (95 * Math.PI) / 180)) continue;
    if (!hasLineOfSight(level, p.x, p.y, c.x, c.y)) continue;
    const score = d + c.priority * 26;
    if (score < bestScore) {
      bestScore = score;
      best = { target: c, angle: a };
    }
  }
  return best || { target: null, angle: defaultAngle };
}

function applyChainLightning(world, sourceEnemy, baseDmg) {
  let prev = sourceEnemy;
  const zapped = new Set([sourceEnemy.id]);
  for (let j = 0; j < 3; j++) {
    let next = null;
    let bestD = 96;
    for (const o of world.enemies) {
      if (o.state === "dead" || zapped.has(o.id)) continue;
      const od = Math.hypot(o.x - prev.x, o.y - prev.y);
      if (od < bestD) {
        bestD = od;
        next = o;
      }
    }
    if (!next) break;
    zapped.add(next.id);
    world.bolts.push({ x1: prev.x, y1: prev.y - 6, x2: next.x, y2: next.y - 6, life: 0.16, color: "#57E4FF" });
    triggerDamage(world, next, Math.round(baseDmg * 0.55), 0, 0, { color: "#57E4FF" });
    prev = next;
  }
}

function damageConduit(world, cd, amount) {
  if (!cd || !cd.active || !cd.alive) return;
  cd.hp -= Math.round(amount);
  spawnParticles(world, cd.x, cd.y - 8, 8, "#7CEEFF", 90, true, 2);
  if (cd.hp <= 0) {
    cd.alive = false;
    world.audio.playShatter();
    world.shockwaves.push({ x: cd.x, y: cd.y, r: 4, maxR: 54, color: "#7CEEFF", life: 0.28, maxLife: 0.28 });
    addPopup(world, cd.x, cd.y - 22, "CONDUIT BROKEN!", "#7CEEFF", 1.0);
  }
}

function smashUrn(world, u) {
  if (!u || u.hp <= 0) return;
  const p = world.player;
  u.hp = 0;
  spawnParticles(world, u.x, u.y - 4, 8, "#D49B6A", 80, false, 2);
  if (world.debris) spawnDebris(world, u.x, u.y - 4, 7, "#B56A45", 90, false);
  world.liveScore += 35;
  world.baseKillScore += 35;
  if (Math.random() < 0.28 && p.hp < p.maxHp) {
    p.hp += 1;
    addPopup(world, u.x, u.y - 16, "+1 HEART", "#FF7AA2", 0.9);
  }
}

function spawnFriendlyProjectile(world, opts) {
  const angle = opts.angle ?? 0;
  const speed = opts.speed ?? 240;
  const px = opts.x ?? world.player.x + Math.cos(angle) * 11;
  const py = opts.y ?? world.player.y - 6 + Math.sin(angle) * 11;
  world.projectiles.push({
    x: px,
    y: py,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    angle,
    radius: opts.radius ?? 4.5,
    dmg: Math.round(opts.dmg ?? world.stats.damage),
    friendly: true,
    homing: Boolean(opts.homing),
    kind: opts.kind || "orb",
    color: opts.color || "#FFE066",
    life: opts.life ?? 0.9,
    maxLife: opts.life ?? 0.9,
    pierce: opts.pierce ?? 1,
    hitIds: new Set(),
    knockback: opts.knockback ?? 85,
    splashRadius: opts.splashRadius ?? 0,
    splashMult: opts.splashMult ?? 0.65,
    crit: Boolean(opts.crit),
    empowered: Boolean(opts.empowered),
    chainTrigger: Boolean(opts.chainTrigger),
    ignite: opts.ignite !== false,
    deflects: Boolean(opts.deflects),
  });
}

function detonateSplash(world, pr, directTargetId = null) {
  const r = pr.splashRadius;
  if (!r || r <= 0) return;
  const splashDmg = Math.max(1, Math.round(pr.dmg * (pr.splashMult || 0.65)));
  world.shockwaves.push({ x: pr.x, y: pr.y, r: 5, maxR: r, color: pr.color || "#FF9B54", life: 0.28, maxLife: 0.28 });
  spawnParticles(world, pr.x, pr.y, 12, pr.color || "#FF9B54", 105, true, 2.2);
  world.audio.playFireSplash();
  world.shake = Math.max(world.shake, 2.4);

  for (const e of world.enemies) {
    if (e.state === "dead" || e.id === directTargetId) continue;
    const d = Math.hypot(e.x - pr.x, e.y - pr.y);
    if (d <= r + e.radius) {
      const a = Math.atan2(e.y - pr.y, e.x - pr.x);
      triggerDamage(world, e, splashDmg, Math.cos(a) * pr.knockback * 0.7, Math.sin(a) * pr.knockback * 0.7, {
        color: pr.color,
        ignite: pr.ignite,
      });
    }
  }
  for (const cd of world.level.conduits) {
    if (cd.active && cd.alive && Math.hypot(cd.x - pr.x, cd.y - pr.y) <= r + 14) {
      damageConduit(world, cd, splashDmg);
    }
  }
  for (const cr of world.level.crystals) {
    if (cr.alive && Math.hypot(cr.x - pr.x, cr.y - pr.y) <= r + cr.radius) {
      triggerCrystalExplosion(world, cr);
    }
  }
  for (const u of world.level.destructibles) {
    if (u.hp > 0 && Math.hypot(u.x - pr.x, u.y - pr.y) <= r + 10) {
      smashUrn(world, u);
    }
  }
}

export function tryStartDash(world, inputX, inputY) {
  const p = world.player;
  if (p.dashTimer > 0 || p.dashCooldown > 0) return false;
  if (p.stamina < world.stats.dashCost) return false;

  p.stamina -= world.stats.dashCost;
  p.dashTimer = PLAYER_BASE.dashDuration;
  p.dashCooldown = PLAYER_BASE.dashCooldown;
  p.iframes = Math.max(p.iframes, PLAYER_BASE.dashIframes);
  p.charging = false;
  p.chargeTime = 0;

  const mag = Math.hypot(inputX, inputY);
  if (mag > 0.15) {
    p.dashDx = inputX / mag;
    p.dashDy = inputY / mag;
  } else {
    p.dashDx = Math.cos(p.aimAngle);
    p.dashDy = Math.sin(p.aimAngle);
  }
  p.aimAngle = Math.atan2(p.dashDy, p.dashDx);
  p.facing = facingFromAngle(p.aimAngle);
  p.squashX = 1.28;
  p.squashY = 0.76;
  if (world.dustRings) {
    world.dustRings.push({ x: p.x, y: p.y + 1, r: 4, maxR: 18, life: 0.26, maxLife: 0.26, color: "rgba(240,232,210,0.58)" });
  }
  world.audio.playDash();

  // Check Perfect Dodge window against nearby late-stage enemy telegraphs or projectiles
  let perfect = false;
  if (p.perfectDodgeCooldown <= 0) {
    for (const e of world.enemies) {
      if (e.state === "dead") continue;
      if (e.state === "attack" || (e.state === "telegraph" && e.stateTimer <= 0.24)) {
        if (Math.hypot(e.x - p.x, e.y - p.y) <= e.atkR + p.radius + 16) {
          perfect = true;
          break;
        }
      }
    }
    if (!perfect) {
      for (const pr of world.projectiles) {
        if (pr.friendly) continue;
        if (Math.hypot(pr.x - p.x, pr.y - p.y) <= 28 + pr.radius) {
          perfect = true;
          break;
        }
      }
    }
  }

  if (perfect) {
    p.perfectDodgeCooldown = 0.7;
    p.stamina = Math.min(p.maxStamina, p.stamina + world.stats.dashCost * 0.9);
    p.empoweredCrit = true;
    p.burstCharge = Math.min(100, p.burstCharge + world.stats.dodgeBurstGain);
    world.focusTimer = world.stats.focusDuration;
    world.perfectDodges += 1;
    world.comboMultiplier = Math.min(5.0, Number((world.comboMultiplier + 0.5).toFixed(2)));
    world.comboDecayTimer = 4.2;
    world.audio.playPerfectDodge();
    world.shockwaves.push({ x: p.x, y: p.y, r: 4, maxR: 54, color: "#78F5FF", life: 0.30, maxLife: 0.30 });
    addPopup(world, p.x, p.y - 22, "PERFECT DODGE!", "#78F5FF", 1.15);

    if (world.stats.decoyOnPerfectDodge) {
      world.decoys.push({ x: p.x, y: p.y, fuse: 0.45, radius: 66 });
    }
  }
  return true;
}

export function startPlayerAttack(world, charged = false, overrideAngle = null) {
  const p = world.player;
  if (p.atkTimer > 0 && p.atkTimer > 0.06) {
    p.pendingAttack = true;
    return;
  }
  if (overrideAngle !== null && Number.isFinite(overrideAngle)) {
    p.aimAngle = overrideAngle;
  }
  const hero = getHeroClass(p.heroId);

  // Ranged heroes (Archer & Mage) with Gauntlet-style point-blank auto-melee!
  if (hero.style === "ranged") {
    let closeEnemy = null;
    if (!charged) {
      const pbRange = hero.pointBlankRange || 34;
      let bd = Infinity;
      for (const e of world.enemies) {
        if (e.state === "dead") continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d <= pbRange + e.radius && d < bd) {
          bd = d;
          closeEnemy = e;
        }
      }
    }

    if (closeEnemy) {
      const isArcher = hero.id === "archer";
      const cfg = {
        name: isArcher ? "Snap Strike" : "Staff Pulse",
        dmgMult: isArcher ? 1.05 : 1.0,
        range: isArcher ? 40 : 44,
        arcRad: ((isArcher ? 155 : 190) * Math.PI) / 180,
        duration: isArcher ? 0.16 : 0.20,
        activeStart: 0.03,
        activeEnd: isArcher ? 0.12 : 0.15,
        lunge: isArcher ? -32 : -22,
        knockback: isArcher ? 185 : 210,
        hitStop: 0.034,
        shake: 2.2,
      };
      p.atkIsCharged = false;
      p.atkConfig = cfg;
      p.atkDuration = cfg.duration;
      p.atkTimer = cfg.duration;
      p.atkAngle = Math.atan2(closeEnemy.y - p.y, closeEnemy.x - p.x);
      p.aimAngle = p.atkAngle;
      p.facing = facingFromAngle(p.atkAngle);
      p.atkHitIds = new Set();
      p.pendingAttack = false;
      p.squashX = 1.16;
      p.squashY = 0.86;
      p.tilt = Math.cos(p.atkAngle) >= 0 ? -0.1 : 0.1;
      p.vx += Math.cos(p.atkAngle) * cfg.lunge;
      p.vy += Math.sin(p.atkAngle) * cfg.lunge;
      world.slashArcs.push({
        x: p.x,
        y: p.y - 4,
        angle: p.atkAngle,
        arc: cfg.arcRad,
        radius: cfg.range,
        life: cfg.duration * 0.96,
        maxLife: cfg.duration * 0.96,
        charged: false,
        reverse: p.comboStep === 1,
        color: isArcher ? "#7CFF9E" : "#FF9B54",
        step: p.comboStep,
      });
      world.audio.playSlash(p.comboStep, false);
      p.comboStep = (p.comboStep + 1) % 3;
      p.comboResetTimer = PLAYER_BASE.comboWindow;
      return;
    }

    // Ranged firing with smart lock-on
    const pick = findBestRangedTarget(world, p.aimAngle, hero);
    p.softTarget = pick.target;
    const aim = overrideAngle !== null && Number.isFinite(overrideAngle) ? overrideAngle : pick.angle;
    const step = p.comboStep;
    const isArcher = hero.id === "archer";
    const duration = charged ? (isArcher ? 0.28 : 0.30) : (isArcher ? 0.19 : 0.24);
    const empowered = p.empoweredCrit;
    p.empoweredCrit = false;

    p.atkIsCharged = charged;
    p.atkConfig = { isRanged: true, duration };
    p.atkDuration = duration;
    p.atkTimer = duration;
    p.atkAngle = aim;
    p.aimAngle = aim;
    p.facing = facingFromAngle(aim);
    p.atkHitIds = new Set();
    p.pendingAttack = false;
    p.squashX = charged ? 1.22 : 1.12;
    p.squashY = charged ? 0.82 : 0.90;
    p.tilt = Math.cos(aim) >= 0 ? -0.09 : 0.09;
    // Crisp recoil kick
    p.vx -= Math.cos(aim) * (charged ? 68 : 26);
    p.vy -= Math.sin(aim) * (charged ? 68 : 26);

    const muzzleX = p.x + Math.cos(aim) * 12;
    const muzzleY = p.y - 8 + Math.sin(aim) * 10;

    if (isArcher) {
      if (charged) {
        spawnFriendlyProjectile(world, {
          x: muzzleX,
          y: muzzleY,
          angle: aim,
          speed: 420,
          life: 0.92,
          radius: Math.round(6 * world.stats.chargeRangeMult),
          dmg: Math.round(world.stats.damage * 2.35),
          knockback: 150,
          pierce: 99,
          kind: "starshot",
          color: "#FFE866",
          crit: true,
          empowered,
          chainTrigger: true,
          deflects: world.stats.deflectProjectiles,
        });
        spawnParticles(world, muzzleX, muzzleY, 10, "#FFE866", 90, true, 2.2);
        world.shake = Math.max(world.shake, 3.5);
        world.audio.playBowShot(2, true);
      } else if (step === 2) {
        for (const off of [-0.11, 0.11]) {
          spawnFriendlyProjectile(world, {
            x: muzzleX,
            y: muzzleY,
            angle: aim + off,
            speed: 335,
            life: 0.85,
            radius: 4,
            dmg: Math.round(world.stats.damage * 0.78),
            knockback: 65,
            pierce: 1,
            kind: "arrow",
            color: "#7CFF9E",
            empowered,
            chainTrigger: true,
          });
        }
        spawnParticles(world, muzzleX, muzzleY, 5, "#7CFF9E", 60, true, 1.8);
        world.audio.playBowShot(2, false);
      } else {
        spawnFriendlyProjectile(world, {
          x: muzzleX,
          y: muzzleY,
          angle: aim,
          speed: 335,
          life: 0.85,
          radius: 4,
          dmg: Math.round(world.stats.damage * 1.0),
          knockback: 65,
          pierce: 1,
          kind: "arrow",
          color: "#7CFF9E",
          empowered,
        });
        spawnParticles(world, muzzleX, muzzleY, 4, "#9FFFB8", 55, true, 1.6);
        world.audio.playBowShot(step, false);
      }
    } else {
      // Mage fireballs & AoE splash
      if (charged) {
        for (const off of [-0.24, 0, 0.24]) {
          spawnFriendlyProjectile(world, {
            x: muzzleX,
            y: muzzleY,
            angle: aim + off,
            speed: 255,
            life: 1.0,
            radius: 6.5,
            dmg: Math.round(world.stats.damage * 1.15),
            splashRadius: Math.round(42 * world.stats.chargeRangeMult),
            splashMult: 0.7,
            knockback: 110,
            pierce: 1,
            kind: "fireball",
            color: "#FFE066",
            crit: true,
            empowered,
            chainTrigger: true,
            deflects: world.stats.deflectProjectiles,
          });
        }
        spawnParticles(world, muzzleX, muzzleY, 12, "#FFE066", 95, true, 2.4);
        world.shake = Math.max(world.shake, 4.0);
        world.audio.playFireCast(2, true);
      } else if (step === 2) {
        spawnFriendlyProjectile(world, {
          x: muzzleX,
          y: muzzleY,
          angle: aim,
          speed: 220,
          life: 1.05,
          radius: 7,
          dmg: Math.round(world.stats.damage * 1.35),
          splashRadius: 50,
          splashMult: 0.75,
          knockback: 125,
          pierce: 1,
          kind: "fireball",
          color: "#FFD25A",
          crit: true,
          empowered,
          chainTrigger: true,
        });
        spawnParticles(world, muzzleX, muzzleY, 8, "#FFD25A", 80, true, 2.0);
        world.audio.playFireCast(2, false);
      } else {
        spawnFriendlyProjectile(world, {
          x: muzzleX,
          y: muzzleY,
          angle: aim,
          speed: 235,
          life: 1.05,
          radius: 5.5,
          dmg: Math.round(world.stats.damage * 1.0),
          splashRadius: 36,
          splashMult: 0.65,
          knockback: 95,
          pierce: 1,
          kind: "fireball",
          color: "#FF8438",
          empowered,
        });
        spawnParticles(world, muzzleX, muzzleY, 6, "#FF9B54", 65, true, 1.8);
        world.audio.playFireCast(step, false);
      }
    }

    if (!charged) {
      p.comboStep = (p.comboStep + 1) % 3;
      p.comboResetTimer = PLAYER_BASE.comboWindow;
    } else {
      p.comboStep = 0;
    }
    return;
  }

  // Vanguard melee combo (+ Finisher crescent blade wave!)
  const cfg = charged ? CHARGE_ATTACK : COMBO_STEPS[p.comboStep];
  p.atkIsCharged = charged;
  p.atkConfig = cfg;
  p.atkDuration = cfg.duration;
  p.atkTimer = cfg.duration;
  p.atkAngle = findSoftAimAngle(world, p.aimAngle);
  p.aimAngle = p.atkAngle;
  p.facing = facingFromAngle(p.atkAngle);
  p.atkHitIds = new Set();
  p.pendingAttack = false;
  p.squashX = charged ? 1.24 : 1.16;
  p.squashY = charged ? 0.80 : 0.88;
  p.tilt = Math.cos(p.atkAngle) >= 0 ? 0.14 : -0.14;

  const range = charged ? cfg.range * world.stats.chargeRangeMult : cfg.range;
  p.vx += Math.cos(p.atkAngle) * cfg.lunge;
  p.vy += Math.sin(p.atkAngle) * cfg.lunge;

  world.slashArcs.push({
    x: p.x,
    y: p.y - 4,
    angle: p.atkAngle,
    arc: cfg.arcRad,
    radius: range,
    life: cfg.duration * 0.96,
    maxLife: cfg.duration * 0.96,
    charged,
    reverse: p.comboStep === 1,
    color: charged ? "#FFE066" : p.comboStep === 2 ? "#FF8A5B" : "#7CF3FF",
    step: p.comboStep,
  });

  if (!charged && p.comboStep === 2) {
    spawnFriendlyProjectile(world, {
      x: p.x + Math.cos(p.atkAngle) * 18,
      y: p.y - 6 + Math.sin(p.atkAngle) * 14,
      angle: p.atkAngle,
      speed: 235,
      life: 0.68,
      radius: 8,
      dmg: Math.round(world.stats.damage * 0.9),
      pierce: 2,
      knockback: 95,
      kind: "crescent",
      color: "#FF9F5A",
      chainTrigger: true,
      ignite: true,
      empowered: false,
    });
  }

  world.audio.playSlash(p.comboStep, charged);
  if (!charged) {
    p.comboStep = (p.comboStep + 1) % COMBO_STEPS.length;
    p.comboResetTimer = PLAYER_BASE.comboWindow;
  } else {
    p.comboStep = 0;
    world.shake = Math.max(world.shake, 4.0);
  }
}

export function triggerRelicBurst(world) {
  const p = world.player;
  if (p.burstCharge < 100 || p.burstTimer > 0) return false;
  const hero = getHeroClass(p.heroId);
  p.burstCharge = 0;
  p.burstTimer = world.stats.burstCooldown;
  p.iframes = Math.max(p.iframes, 0.45);
  const rad = world.stats.burstRadius;
  world.audio.playBurst();
  world.shake = Math.max(world.shake, 7.0);
  world.hitStop = Math.max(world.hitStop, 0.08);
  const burstCol = hero.id === "archer" ? "#7CFF9E" : hero.id === "mage" ? "#FF9B54" : "#8CF0FF";
  world.shockwaves.push({ x: p.x, y: p.y, r: 8, maxR: rad, color: burstCol, life: 0.42, maxLife: 0.42 });
  world.shockwaves.push({ x: p.x, y: p.y, r: 4, maxR: rad * 0.72, color: "#FFE27A", life: 0.36, maxLife: 0.36 });
  spawnParticles(world, p.x, p.y - 4, 28, burstCol, 160, true, 2.8);
  addPopup(world, p.x, p.y - 24, hero.burstName, burstCol, 1.25);

  // Erase hostile projectiles inside radius
  world.projectiles = world.projectiles.filter(
    (pr) => pr.friendly || Math.hypot(pr.x - p.x, pr.y - p.y) > rad
  );

  const burstDmgMult = hero.id === "mage" ? 1.18 : 1.0;
  let hitAny = false;
  for (const e of world.enemies) {
    if (e.state === "dead") continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d <= rad + e.radius) {
      const a = Math.atan2(e.y - p.y, e.x - p.x);
      triggerDamage(world, e, Math.round(PLAYER_BASE.burstDamage * burstDmgMult * world.stats.dmgMult), Math.cos(a) * 230, Math.sin(a) * 230, {
        crit: true,
        color: burstCol,
        ignite: true,
      });
      if (hero.id === "mage" && e.state !== "dead") {
        e.burnTimer = Math.max(e.burnTimer, 2.6);
        e.burnDps = Math.max(e.burnDps, world.stats.igniteDps, 10);
      }
      hitAny = true;
    }
  }
  if (hitAny) registerComboHit(world, 2);

  if (hero.id === "archer") {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      spawnFriendlyProjectile(world, {
        x: p.x + Math.cos(a) * 12,
        y: p.y - 4 + Math.sin(a) * 12,
        angle: a,
        speed: 295,
        life: 0.85,
        radius: 4.5,
        dmg: Math.round(28 * world.stats.dmgMult),
        pierce: 2,
        kind: "arrow",
        color: "#7CFF9E",
        crit: true,
      });
    }
  } else if (hero.id === "mage") {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      spawnFriendlyProjectile(world, {
        x: p.x + Math.cos(a) * 14,
        y: p.y - 4 + Math.sin(a) * 14,
        angle: a,
        speed: 215,
        life: 0.9,
        radius: 5.5,
        dmg: Math.round(24 * world.stats.dmgMult),
        splashRadius: 34,
        splashMult: 0.6,
        kind: "fireball",
        color: "#FF9B54",
        crit: true,
      });
    }
  }

  // Nova Core relic spawns 4 homing star shards
  if (world.stats.burstShards > 0) {
    for (let i = 0; i < world.stats.burstShards; i++) {
      const a = (i / world.stats.burstShards) * Math.PI * 2;
      world.projectiles.push({
        x: p.x + Math.cos(a) * 14,
        y: p.y + Math.sin(a) * 14,
        vx: Math.cos(a) * 150,
        vy: Math.sin(a) * 150,
        angle: a,
        radius: 5,
        dmg: Math.round(28 * world.stats.dmgMult),
        friendly: true,
        homing: true,
        kind: "orb",
        color: "#D0A6FF",
        life: 2.2,
        maxLife: 2.2,
        pierce: 1,
        hitIds: new Set(),
      });
    }
  }
  return true;
}

export function stepCombat(world, dt, input) {
  const p = world.player;
  const level = world.level;

  // Cooldowns & timers
  p.iframes = Math.max(0, p.iframes - dt);
  p.hurtFlash = Math.max(0, p.hurtFlash - dt);
  p.dashCooldown = Math.max(0, p.dashCooldown - dt);
  p.perfectDodgeCooldown = Math.max(0, p.perfectDodgeCooldown - dt);
  p.burstTimer = Math.max(0, p.burstTimer - dt);
  if (p.burstTimer <= 0) {
    p.burstCharge = Math.min(100, p.burstCharge + dt * 6.5);
  }
  p.stamina = Math.min(p.maxStamina, p.stamina + PLAYER_BASE.staminaRegen * dt);

  if (world.comboDecayTimer > 0) {
    world.comboDecayTimer -= dt;
    if (world.comboDecayTimer <= 0) {
      world.comboHits = 0;
      world.comboMultiplier = 1.0;
    }
  }

  if (p.comboResetTimer > 0) {
    p.comboResetTimer -= dt;
    if (p.comboResetTimer <= 0) p.comboStep = 0;
  }

  // Movement or dash
  const hero = getHeroClass(p.heroId);
  if (p.dashTimer > 0) {
    p.dashTimer -= dt;
    p.vx = p.dashDx * PLAYER_BASE.dashSpeed;
    p.vy = p.dashDy * PLAYER_BASE.dashSpeed;
    p.ghosts.push({ x: p.x, y: p.y, facing: p.facing, life: 0.18 });
    if (world.stats.frostTrail) {
      p.frostTimer -= dt;
      if (p.frostTimer <= 0) {
        p.frostTimer = 0.06;
        world.frostPatches.push({ x: p.x, y: p.y, r: 22, life: 3.4, maxLife: 3.4 });
      }
    }
  } else {
    const moveScale = p.atkTimer > 0 ? 0.35 : p.charging ? (hero.chargeMoveScale || 0.52) : 1.0;
    const tx = input.mx * world.stats.moveSpeed * moveScale;
    const ty = input.my * world.stats.moveSpeed * moveScale;
    p.vx += (tx - p.vx) * Math.min(1, dt * 16);
    p.vy += (ty - p.vy) * Math.min(1, dt * 16);
    p.moving = Math.hypot(input.mx, input.my) > 0.12;
    if (p.moving && p.atkTimer <= 0) {
      p.aimAngle = Math.atan2(input.my, input.mx);
      p.facing = facingFromAngle(p.aimAngle);
      p.runAnim += dt * 12;
    }
  }

  // Live soft-aim lock-on reticle target for ranged heroes
  if (hero.style === "ranged") {
    p.softTarget = findBestRangedTarget(world, p.aimAngle, hero).target;
  } else {
    p.softTarget = null;
  }

  // Hold-to-charge handling
  if (input.attackHeld && p.atkTimer <= 0 && p.dashTimer <= 0) {
    p.charging = true;
    p.chargeTime += dt;
  } else if (p.charging && !input.attackHeld) {
    if (p.chargeTime >= PLAYER_BASE.chargeThreshold) {
      startPlayerAttack(world, true);
    }
    p.charging = false;
    p.chargeTime = 0;
  }

  // Active melee attack hit detection
  if (p.atkTimer > 0) {
    p.atkTimer -= dt;
    const elapsed = p.atkDuration - p.atkTimer;
    const cfg = p.atkConfig;
    if (cfg && !cfg.isRanged && elapsed >= cfg.activeStart && elapsed <= cfg.activeEnd) {
      const range = p.atkIsCharged ? cfg.range * world.stats.chargeRangeMult : cfg.range;
      for (const e of world.enemies) {
        if (e.state === "dead" || p.atkHitIds.has(e.id)) continue;
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d > range + e.radius) continue;
        const ang = Math.atan2(dy, dx);
        if (cfg.arcRad < Math.PI * 1.99 && Math.abs(angleDiff(ang, p.atkAngle)) > cfg.arcRad * 0.52) continue;

        p.atkHitIds.add(e.id);
        const crit = p.empoweredCrit || p.atkIsCharged || p.comboStep === 0;
        const critMult = p.empoweredCrit ? 1.8 : 1.0;
        p.empoweredCrit = false;
        const dmg = Math.round(world.stats.damage * cfg.dmgMult * critMult);
        triggerDamage(world, e, dmg, Math.cos(ang) * cfg.knockback, Math.sin(ang) * cfg.knockback, {
          crit,
          ignite: true,
        });
        registerComboHit(world, 1);
        world.hitStop = Math.max(world.hitStop, cfg.hitStop);
        world.shake = Math.max(world.shake, cfg.shake);
        world.audio.playHit(crit);

        // Storm Edge chain lightning on 3rd combo hit or charged cleave
        if (world.stats.chainLightning && (p.atkIsCharged || cfg.name === "Finisher")) {
          applyChainLightning(world, e, dmg);
        }
      }

      // Astral Conduits (Stage 5 Boss Phase 2 mechanic)
      for (const cd of level.conduits) {
        if (!cd.active || !cd.alive || p.atkHitIds.has(cd)) continue;
        if (Math.hypot(cd.x - p.x, cd.y - p.y) <= range + 14) {
          p.atkHitIds.add(cd);
          damageConduit(world, cd, world.stats.damage * cfg.dmgMult);
        }
      }

      // Resonance Crystals (Stage 3 chain reactions)
      for (const cr of level.crystals) {
        if (!cr.alive || p.atkHitIds.has(cr)) continue;
        if (Math.hypot(cr.x - p.x, cr.y - p.y) <= range + cr.radius) {
          p.atkHitIds.add(cr);
          triggerCrystalExplosion(world, cr);
        }
      }

      // Destructible urns
      for (const u of level.destructibles) {
        if (u.hp <= 0) continue;
        if (Math.hypot(u.x - p.x, u.y - p.y) <= range + 10) {
          smashUrn(world, u);
        }
      }

      // Shatter Lens deflects enemy projectiles during charged cleave!
      if (p.atkIsCharged && world.stats.deflectProjectiles) {
        for (const pr of world.projectiles) {
          if (pr.friendly) continue;
          if (Math.hypot(pr.x - p.x, pr.y - p.y) <= range + pr.radius + 6) {
            pr.friendly = true;
            pr.vx = -pr.vx * 1.45;
            pr.vy = -pr.vy * 1.45;
            pr.dmg = Math.round(pr.dmg * 24);
            pr.color = "#82FFF0";
            addPopup(world, pr.x, pr.y - 12, "DEFLECT!", "#82FFF0", 0.95);
          }
        }
      }
    }
    if (p.atkTimer <= 0 && p.pendingAttack) {
      startPlayerAttack(world, false);
    }
  }

  // Integrate & collide player
  const resolved = resolveCircleTileCollision(level, p.x + p.vx * dt, p.y + p.vy * dt, p.radius);
  p.x = resolved.x;
  p.y = resolved.y;

  // Player squash/stretch spring-back + Verlet crimson cape cloth physics
  p.squashX += (1 - p.squashX) * Math.min(1, dt * 14);
  p.squashY += (1 - p.squashY) * Math.min(1, dt * 14);
  p.tilt += (0 - p.tilt) * Math.min(1, dt * 12);
  const capeAnchorX = p.x + (p.facing === "left" ? 3 : p.facing === "right" ? -3 : 0);
  const capeAnchorY = p.y - 18;
  updateRibbon(p.capeNodes, capeAnchorX, capeAnchorY, -p.vx * 0.9, -p.vy * 0.65, 3.3, world.time, 0);

  // Player magma safety (gentle bump + 1 dmg if not dashing)
  if (getTileAt(level, p.x, p.y) === TILE_TYPE.MAGMA && p.dashTimer <= 0) {
    damagePlayer(world, 1, p.x, p.y + 8);
  }

  // Secret chest pickup
  if (level.secretChest && !level.secretChest.opened) {
    if (Math.hypot(p.x - level.secretChest.x, p.y - level.secretChest.y) <= 22) {
      level.secretChest.opened = true;
      world.secretsFound += 1;
      world.liveScore += 500;
      p.hp = Math.min(p.maxHp, p.hp + 1);
      p.burstCharge = 100;
      world.audio.playChest();
      spawnParticles(world, level.secretChest.x, level.secretChest.y - 8, 20, "#FFD966", 110, true, 2.4);
      if (world.debris) spawnDebris(world, level.secretChest.x, level.secretChest.y - 8, 8, "#FFE066", 95, true);
      addPopup(world, level.secretChest.x, level.secretChest.y - 24, "SECRET! +500", "#FFE066", 1.15);
    }
  }

  // Armed crystal fuses
  for (const cr of level.crystals) {
    if (cr.alive && cr.armed) {
      cr.fuse -= dt;
      if (cr.fuse <= 0) triggerCrystalExplosion(world, cr);
    }
  }

  // Decoys (Phantom Step relic)
  world.decoys = world.decoys.filter((dc) => {
    dc.fuse -= dt;
    if (dc.fuse <= 0) {
      world.audio.playShatter();
      world.shockwaves.push({ x: dc.x, y: dc.y, r: 6, maxR: dc.radius, color: "#C48AFF", life: 0.3, maxLife: 0.3 });
      for (const e of world.enemies) {
        if (e.state !== "dead" && Math.hypot(e.x - dc.x, e.y - dc.y) <= dc.radius + e.radius) {
          triggerDamage(world, e, Math.round(36 * world.stats.dmgMult), 0, 0, { crit: true, color: "#C48AFF" });
        }
      }
      return false;
    }
    return true;
  });

  // Frost patches (Frost Wake relic)
  world.frostPatches = world.frostPatches.filter((fp) => {
    fp.life -= dt;
    for (const e of world.enemies) {
      if (e.state !== "dead" && Math.hypot(e.x - fp.x, e.y - fp.y) <= fp.r + e.radius) {
        e.slowTimer = Math.max(e.slowTimer, 0.3);
      }
    }
    return fp.life > 0;
  });

  // Enemies AI & hazards
  let activeConduits = 0;
  for (const cd of level.conduits) if (cd.active && cd.alive) activeConduits++;

  for (const e of world.enemies) {
    if (e.state === "dead") continue;
    e.anim += dt * 4.5;
    e.hitFlash = Math.max(0, e.hitFlash - dt);
    e.slowTimer = Math.max(0, e.slowTimer - dt);

    if (e.burnTimer > 0) {
      e.burnTimer -= dt;
      e.hp -= e.burnDps * dt;
      if (Math.random() < dt * 8) spawnParticles(world, e.x, e.y - 6, 1, "#FF8A38", 35, true, 1.8);
      if (e.hp <= 0) {
        triggerDamage(world, e, 1, 0, 0, { color: "#FF9F43" });
        continue;
      }
    }

    // Stage 4 Magma Hazard Kill!
    if (getTileAt(level, e.x, e.y) === TILE_TYPE.MAGMA) {
      e.magmaTick -= dt;
      if (e.magmaTick <= 0) {
        e.magmaTick = 0.25;
        triggerDamage(world, e, 18, 0, 0, { hazard: true, color: "#FF8429" });
        if (e.state === "dead") continue;
      }
    }

    // Astral Archon 3-Phase Boss transitions
    if (e.type === "astral_archon") {
      const ratio = e.hp / e.maxHp;
      if (e.phase === 1 && ratio <= 0.68) {
        e.phase = 2;
        e.shielded = true;
        level.conduits.forEach((c) => { c.active = true; });
        activeConduits = level.conduits.filter((c) => c.alive).length;
        addPopup(world, e.x, e.y - 38, "PHASE II · CONDUITS!", "#82F0FF", 1.25);
        world.shockwaves.push({ x: e.x, y: e.y, r: 8, maxR: 130, color: "#82F0FF", life: 0.45, maxLife: 0.45 });
        if (world.debris) spawnDebris(world, e.x, e.y - 20, 14, "#7CEEFF", 130, true);
        world.audio.playBurst();
      } else if (e.phase === 2 && ratio <= 0.34) {
        e.phase = 3;
        e.shielded = false;
        addPopup(world, e.x, e.y - 38, "PHASE III · SUPERNOVA!", "#FF9BF5", 1.3);
        world.shockwaves.push({ x: e.x, y: e.y, r: 8, maxR: 145, color: "#FF9BF5", life: 0.5, maxLife: 0.5 });
        if (world.debris) spawnDebris(world, e.x, e.y - 20, 18, "#FF9BF5", 145, true);
        world.audio.playBurst();
      }
      if (e.phase === 2) {
        e.shielded = activeConduits > 0;
      }
    }

    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const dist = Math.hypot(dx, dy);
    const toPlayer = Math.atan2(dy, dx);
    e.facingLeft = dx < 0;
    const speedFactor = e.slowTimer > 0 ? 0.55 : 1.0;

    if (e.state === "stalk") {
      e.stateTimer -= dt;
      const desired = e.shape === "orb" ? 115 : e.range * 0.85;
      if (dist > desired) {
        e.vx += (Math.cos(toPlayer) * e.speed * speedFactor - e.vx) * Math.min(1, dt * 8);
        e.vy += (Math.sin(toPlayer) * e.speed * speedFactor - e.vy) * Math.min(1, dt * 8);
      } else if (e.shape === "orb" && dist < 70) {
        e.vx += (-Math.cos(toPlayer) * e.speed * 0.7 - e.vx) * Math.min(1, dt * 8);
        e.vy += (-Math.sin(toPlayer) * e.speed * 0.7 - e.vy) * Math.min(1, dt * 8);
      } else {
        e.vx *= 0.86;
        e.vy *= 0.86;
      }

      if (dist <= e.range + 16 && e.stateTimer <= 0) {
        e.state = "telegraph";
        e.atkAngle = toPlayer;
        e.atkDidHit = false;
        e.stateTimer = e.teleTime * (e.isBoss && e.phase >= 3 ? 0.78 : 1.0);
        e.teleMax = e.stateTimer;
        if (e.type === "astral_archon") {
          e.patternIdx = (e.patternIdx + 1) % 3;
        }
        world.audio.playTelegraph();
      }
    } else if (e.state === "telegraph") {
      e.vx *= 0.8;
      e.vy *= 0.8;
      e.stateTimer -= dt;
      if (e.stateTimer <= 0) {
        e.state = "attack";
        e.stateTimer = e.atkTime;
        e.squashX = 1.18;
        e.squashY = 0.84;
        if (e.shape === "line" && e.dashSpeed > 0) {
          e.vx = Math.cos(e.atkAngle) * e.dashSpeed;
          e.vy = Math.sin(e.atkAngle) * e.dashSpeed;
        } else if (e.shape === "orb") {
          const cnt = e.projectiles;
          for (let i = 0; i < cnt; i++) {
            const spread = cnt === 1 ? 0 : (i - (cnt - 1) / 2) * 0.28;
            const a = e.atkAngle + spread;
            world.projectiles.push({
              x: e.x,
              y: e.y - 4,
              vx: Math.cos(a) * 118,
              vy: Math.sin(a) * 118,
              radius: 4.5,
              dmg: e.dmg,
              friendly: false,
              color: e.type === "wisp" ? "#B878FF" : "#FF6E5C",
              life: 2.8,
            });
          }
          e.atkDidHit = true;
        } else if (e.shape === "boss_archon") {
          if (e.patternIdx === 0) {
            // Sweeping celestial ring volley
            const cnt = e.phase === 3 ? 14 : e.phase === 2 ? 10 : 8;
            for (let i = 0; i < cnt; i++) {
              const a = (i / cnt) * Math.PI * 2 + world.time * 0.8;
              world.projectiles.push({
                x: e.x,
                y: e.y - 8,
                vx: Math.cos(a) * (e.phase === 3 ? 132 : 108),
                vy: Math.sin(a) * (e.phase === 3 ? 132 : 108),
                radius: 5,
                dmg: e.dmg,
                friendly: false,
                color: e.phase === 3 ? "#FF8FF3" : "#7CE8FF",
                life: 3.6,
              });
            }
            world.shockwaves.push({ x: e.x, y: e.y, r: 10, maxR: 76, color: "#7CE8FF", life: 0.35, maxLife: 0.35 });
          } else if (e.patternIdx === 1) {
            // Focused star lance volley
            for (let i = -2; i <= 2; i++) {
              const a = e.atkAngle + i * 0.2;
              world.projectiles.push({
                x: e.x,
                y: e.y - 6,
                vx: Math.cos(a) * 162,
                vy: Math.sin(a) * 162,
                radius: 5,
                dmg: e.dmg,
                friendly: false,
                color: "#FFD977",
                life: 2.8,
              });
            }
          } else {
            // Nova shockwave slam
            world.shockwaves.push({ x: e.x, y: e.y, r: 10, maxR: e.atkR, color: "#FF6E88", life: 0.35, maxLife: 0.35 });
            if (world.dustRings) {
              world.dustRings.push({ x: e.x, y: e.y + 4, r: 10, maxR: e.atkR * 0.72, life: 0.34, maxLife: 0.34, color: "rgba(255,140,160,0.48)" });
            }
            if (Math.hypot(p.x - e.x, p.y - e.y) <= e.atkR + p.radius) {
              damagePlayer(world, e.dmg, e.x, e.y);
            }
          }
          e.atkDidHit = true;
        }
      }
    } else if (e.state === "attack") {
      e.stateTimer -= dt;
      if (!e.atkDidHit && e.shape !== "orb" && e.shape !== "boss_archon") {
        const hitDist = Math.hypot(p.x - e.x, p.y - e.y);
        if (e.shape === "circle" || e.shape === "ring") {
          if (hitDist <= e.atkR + p.radius) {
            damagePlayer(world, e.dmg, e.x, e.y);
            e.atkDidHit = true;
          }
        } else if (e.shape === "cone") {
          const ang = Math.atan2(p.y - e.y, p.x - e.x);
          if (hitDist <= e.atkR + p.radius && Math.abs(angleDiff(ang, e.atkAngle)) <= e.arc * 0.52) {
            damagePlayer(world, e.dmg, e.x, e.y);
            e.atkDidHit = true;
          }
        } else if (e.shape === "line") {
          if (hitDist <= e.radius + p.radius + 6) {
            damagePlayer(world, e.dmg, e.x, e.y);
            e.atkDidHit = true;
          }
        }
      }
      if (e.stateTimer <= 0) {
        e.state = "recover";
        e.stateTimer = e.recover;
        if (e.shape === "ring") {
          world.shockwaves.push({ x: e.x, y: e.y, r: 8, maxR: e.atkR, color: "#FF785A", life: 0.3, maxLife: 0.3 });
          if (world.dustRings) {
            world.dustRings.push({ x: e.x, y: e.y + 4, r: 10, maxR: e.atkR * 0.85, life: 0.36, maxLife: 0.36, color: "rgba(225,212,185,0.52)" });
          }
        }
      }
    } else if (e.state === "recover") {
      e.vx *= 0.85;
      e.vy *= 0.85;
      e.stateTimer -= dt;
      if (e.stateTimer <= 0) {
        e.state = "stalk";
        e.stateTimer = 0.25 + Math.random() * 0.35;
      }
    }

    const rE = resolveCircleTileCollision(level, e.x + e.vx * dt, e.y + e.vy * dt, e.radius);
    e.x = rE.x;
    e.y = rE.y;

    // Enemy squash/stretch & Ronin Verlet violet scarf
    const targetSX = e.state === "telegraph" ? 1.14 : 1.0;
    const targetSY = e.state === "telegraph" ? 0.86 : 1.0;
    e.squashX += (targetSX - e.squashX) * Math.min(1, dt * 10);
    e.squashY += (targetSY - e.squashY) * Math.min(1, dt * 10);
    if (e.scarfNodes) {
      updateRibbon(e.scarfNodes, e.x + (e.facingLeft ? 4 : -4), e.y - 20, -e.vx * 1.1 + (e.facingLeft ? 28 : -28), -e.vy * 0.6, 3.6, world.time, e.anim);
    }
  }

  // Projectiles
  world.projectiles = world.projectiles.filter((pr) => {
    pr.life -= dt;
    if (pr.life <= 0) return false;
    if (pr.homing && pr.friendly) {
      let target = null;
      let bd = 190;
      for (const e of world.enemies) {
        if (e.state === "dead") continue;
        const d = Math.hypot(e.x - pr.x, e.y - pr.y);
        if (d < bd) { bd = d; target = e; }
      }
      if (target) {
        const ta = Math.atan2(target.y - pr.y, target.x - pr.x);
        pr.vx += (Math.cos(ta) * 200 - pr.vx) * Math.min(1, dt * 6);
        pr.vy += (Math.sin(ta) * 200 - pr.vy) * Math.min(1, dt * 6);
      }
    }
    pr.x += pr.vx * dt;
    pr.y += pr.vy * dt;
    pr.angle = Math.atan2(pr.vy, pr.vx);

    if (getTileAt(level, pr.x, pr.y) === TILE_TYPE.WALL) {
      if (pr.friendly && pr.splashRadius > 0) {
        detonateSplash(world, pr, null);
      } else {
        spawnParticles(world, pr.x, pr.y, 4, pr.color, 55, true, 1.5);
      }
      return false;
    }

    if (pr.friendly) {
      if (!pr.hitIds) pr.hitIds = new Set();
      let remaining = pr.pierce ?? 1;

      // Shatter Lens: charged projectiles deflect enemy projectiles!
      if (pr.deflects) {
        for (const other of world.projectiles) {
          if (other === pr || other.friendly) continue;
          if (Math.hypot(other.x - pr.x, other.y - pr.y) <= pr.radius + other.radius + 10) {
            other.friendly = true;
            other.vx = -other.vx * 1.45;
            other.vy = -other.vy * 1.45;
            other.dmg = Math.round(other.dmg * 24);
            other.color = "#82FFF0";
            other.pierce = 1;
            other.hitIds = new Set();
            addPopup(world, other.x, other.y - 12, "DEFLECT!", "#82FFF0", 0.95);
          }
        }
      }

      for (const e of world.enemies) {
        if (e.state === "dead" || pr.hitIds.has(e.id)) continue;
        if (Math.hypot(e.x - pr.x, e.y - pr.y) <= e.radius + pr.radius) {
          pr.hitIds.add(e.id);
          const crit = Boolean(pr.crit || pr.empowered);
          const dmg = pr.empowered ? Math.round(pr.dmg * 1.8) : pr.dmg;
          const spd = Math.hypot(pr.vx, pr.vy) || 1;
          const kb = pr.knockback ?? 85;
          triggerDamage(world, e, dmg, (pr.vx / spd) * kb, (pr.vy / spd) * kb, {
            crit,
            ignite: pr.ignite !== false,
            color: pr.color,
          });
          registerComboHit(world, 1);
          world.hitStop = Math.max(world.hitStop, crit ? 0.032 : 0.014);
          world.shake = Math.max(world.shake, crit ? 2.4 : 1.0);
          world.audio.playHit(crit);
          if (pr.chainTrigger && world.stats.chainLightning) {
            applyChainLightning(world, e, dmg);
          }
          if (pr.splashRadius > 0) {
            detonateSplash(world, pr, e.id);
          }
          remaining -= 1;
          pr.pierce = remaining;
          if (remaining <= 0) return false;
        }
      }

      // Astral Conduits (Stage 5 Boss Phase 2 mechanic)
      for (const cd of level.conduits) {
        if (!cd.active || !cd.alive || pr.hitIds.has(cd)) continue;
        if (Math.hypot(cd.x - pr.x, cd.y - pr.y) <= 12 + pr.radius) {
          pr.hitIds.add(cd);
          damageConduit(world, cd, pr.dmg);
          if (pr.splashRadius > 0) detonateSplash(world, pr, null);
          remaining -= 1;
          pr.pierce = remaining;
          if (remaining <= 0) return false;
        }
      }

      // Resonance Crystals (Stage 3 chain reactions from range!)
      for (const cr of level.crystals) {
        if (!cr.alive || pr.hitIds.has(cr)) continue;
        if (Math.hypot(cr.x - pr.x, cr.y - pr.y) <= cr.radius + pr.radius) {
          pr.hitIds.add(cr);
          triggerCrystalExplosion(world, cr);
          if (pr.splashRadius > 0) detonateSplash(world, pr, null);
          remaining -= 1;
          pr.pierce = remaining;
          if (remaining <= 0) return false;
        }
      }

      // Destructible urns (piercing arrows continue straight through!)
      for (const u of level.destructibles) {
        if (u.hp <= 0) continue;
        if (Math.hypot(u.x - pr.x, u.y - pr.y) <= 10 + pr.radius) {
          smashUrn(world, u);
          if (pr.splashRadius > 0) {
            detonateSplash(world, pr, null);
            return false;
          }
        }
      }
    } else {
      if (Math.hypot(p.x - pr.x, p.y - pr.y) <= p.radius + pr.radius) {
        damagePlayer(world, pr.dmg, pr.x, pr.y);
        return false;
      }
    }
    return true;
  });

  // VFX decay
  p.ghosts = p.ghosts.filter((g) => ((g.life -= dt) > 0));
  world.slashArcs = world.slashArcs.filter((s) => ((s.life -= dt) > 0));
  world.shockwaves = world.shockwaves.filter((s) => {
    s.life -= dt;
    const t = 1 - Math.max(0, s.life / s.maxLife);
    s.r = s.maxR * (0.15 + 0.85 * Math.pow(t, 0.55));
    return s.life > 0;
  });
  if (world.dustRings) {
    world.dustRings = world.dustRings.filter((dr) => {
      dr.life -= dt;
      const t = 1 - Math.max(0, dr.life / dr.maxLife);
      dr.r = dr.maxR * (0.2 + 0.8 * Math.pow(t, 0.5));
      return dr.life > 0;
    });
  }
  if (world.debris) {
    world.debris = world.debris.filter((db) => {
      db.life -= dt;
      db.x += db.vx * dt;
      db.y += db.vy * dt;
      db.z += db.vz * dt;
      db.vz -= 280 * dt;
      if (db.z <= 0) {
        db.z = 0;
        db.vz = Math.abs(db.vz) * 0.42;
        db.vx *= 0.62;
        db.vy *= 0.62;
        db.vrot *= 0.55;
      }
      db.rot += db.vrot * dt;
      return db.life > 0;
    });
  }
  world.bolts = world.bolts.filter((b) => ((b.life -= dt) > 0));
  world.particles = world.particles.filter((pt) => {
    pt.life -= dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vx *= 0.92;
    pt.vy *= 0.92;
    return pt.life > 0;
  });
  world.popups = world.popups.filter((pp) => {
    pp.life -= dt;
    pp.y += pp.vy * dt;
    pp.vy *= 0.92;
    return pp.life > 0;
  });

  // Remove dead enemies
  world.enemies = world.enemies.filter((e) => e.state !== "dead");
}
