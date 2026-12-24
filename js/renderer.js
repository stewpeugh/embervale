// 2.5D Oblique Diorama Renderer with strict Y-sorting, reflective water/magma,
// wall-floor ambient occlusion, emissive glow buffer, particles, and dynamic lightmaps.

import { MAP_COLS, MAP_ROWS, TILE, TILE_TYPE, VIEW_H, VIEW_W } from "./constants.js";

function hexToRgba(hex, a) {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${a})`;
}

export class DioramaRenderer {
  constructor(atlas) {
    this.atlas = atlas;

    this.sceneCanvas = document.createElement("canvas");
    this.sceneCanvas.width = VIEW_W;
    this.sceneCanvas.height = VIEW_H;
    this.sCtx = this.sceneCanvas.getContext("2d");
    this.sCtx.imageSmoothingEnabled = false;

    this.emissiveCanvas = document.createElement("canvas");
    this.emissiveCanvas.width = VIEW_W;
    this.emissiveCanvas.height = VIEW_H;
    this.eCtx = this.emissiveCanvas.getContext("2d");

    this.lightCanvas = document.createElement("canvas");
    this.lightCanvas.width = VIEW_W;
    this.lightCanvas.height = VIEW_H;
    this.lCtx = this.lightCanvas.getContext("2d");

    // Persistent ambient biome motes (sun dust, petals, spores, ash, stars)
    this.motes = Array.from({ length: 42 }, () => ({
      x: Math.random() * VIEW_W,
      y: Math.random() * VIEW_H,
      sp: 8 + Math.random() * 18,
      phase: Math.random() * Math.PI * 2,
      size: 1 + Math.random() * 1.6,
    }));
  }

  render(world, camX, camY, shakeX, shakeY) {
    const ctx = this.sCtx;
    const eCtx = this.eCtx;
    const lCtx = this.lCtx;
    const level = world.level;
    const biome = level.biome;
    const tiles = this.atlas.tiles[level.id] || this.atlas.tiles.ruins;
    const ox = Math.round(VIEW_W / 2 - camX + shakeX);
    const oy = Math.round(VIEW_H / 2 - camY + shakeY);
    const t = world.time;

    // 1. Parallax Sky / Void backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    bgGrad.addColorStop(0, biome.skyTop);
    bgGrad.addColorStop(1, biome.skyBottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    // Distant parallax stars / silhouettes
    if (biome.id === "sanctum" || biome.id === "shrine" || biome.id === "cavern") {
      for (let i = 0; i < 36; i++) {
        const sx = ((i * 97 - camX * 0.14) % VIEW_W + VIEW_W) % VIEW_W;
        const sy = ((i * 53 - camY * 0.1) % VIEW_H + VIEW_H) % VIEW_H;
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * 2 + i));
        ctx.fillStyle = `rgba(235,242,255,${tw * 0.65})`;
        ctx.fillRect(Math.round(sx), Math.round(sy), 1.5, 1.5);
      }
    }

    eCtx.fillStyle = "#000000";
    eCtx.fillRect(0, 0, VIEW_W, VIEW_H);

    // Visible tile range
    const cMin = Math.max(0, Math.floor((camX - VIEW_W / 2) / TILE) - 1);
    const cMax = Math.min(MAP_COLS - 1, Math.ceil((camX + VIEW_W / 2) / TILE) + 1);
    const rMin = Math.max(0, Math.floor((camY - VIEW_H / 2) / TILE) - 1);
    const rMax = Math.min(MAP_ROWS - 1, Math.ceil((camY + VIEW_H / 2) / TILE) + 1);

    // 2. Floor, Water, Magma, Bridge, Void, Wall Tops + Wall-Floor AO
    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        const val = level.grid[r][c];
        const sx = c * TILE + ox;
        const sy = r * TILE + oy;

        if (val === TILE_TYPE.FLOOR) {
          const v = (c * 7 + r * 13) & 3;
          ctx.drawImage(tiles.floor[v], sx, sy);
          // Wall-to-floor ambient occlusion along south edge of walls
          if (r > 0 && level.grid[r - 1][c] === TILE_TYPE.WALL) {
            const ao = ctx.createLinearGradient(0, sy, 0, sy + 10);
            ao.addColorStop(0, "rgba(0,0,0,0.42)");
            ao.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = ao;
            ctx.fillRect(sx, sy, TILE, 10);
          }
        } else if (val === TILE_TYPE.BRIDGE) {
          ctx.drawImage(tiles.bridge, sx, sy);
        } else if (val === TILE_TYPE.WATER) {
          ctx.fillStyle = biome.waterDeep;
          ctx.fillRect(sx, sy, TILE, TILE);
          // Organic layered ripples
          const wave = Math.sin(t * 2.2 + c * 0.8 + r * 1.3);
          ctx.fillStyle = biome.waterShallow;
          ctx.fillRect(sx, sy + (wave > 0 ? 5 : 8), TILE, 5);
          ctx.fillStyle = "rgba(180,245,255,0.22)";
          ctx.fillRect(sx + ((c * 11 + Math.floor(t * 7)) % 18), sy + 11, 6, 1.5);
          // Recessed stone bank edges + gentle foam line
          const nUp = r > 0 && level.grid[r - 1][c] !== TILE_TYPE.WATER && level.grid[r - 1][c] !== TILE_TYPE.BRIDGE;
          const nDn = r + 1 < MAP_ROWS && level.grid[r + 1][c] !== TILE_TYPE.WATER && level.grid[r + 1][c] !== TILE_TYPE.BRIDGE;
          const nLt = c > 0 && level.grid[r][c - 1] !== TILE_TYPE.WATER && level.grid[r][c - 1] !== TILE_TYPE.BRIDGE;
          const nRt = c + 1 < MAP_COLS && level.grid[r][c + 1] !== TILE_TYPE.WATER && level.grid[r][c + 1] !== TILE_TYPE.BRIDGE;
          if (nUp) {
            ctx.fillStyle = biome.wallFace;
            ctx.fillRect(sx, sy, TILE, 5);
            ctx.fillStyle = "rgba(215,248,255,0.34)";
            ctx.fillRect(sx, sy + 5, TILE, 2);
          }
          if (nDn) {
            ctx.fillStyle = "rgba(215,248,255,0.3)";
            ctx.fillRect(sx, sy + TILE - 3, TILE, 2);
            ctx.fillStyle = biome.wallFace;
            ctx.fillRect(sx, sy + TILE - 2, TILE, 2);
          }
          if (nLt) {
            ctx.fillStyle = "rgba(0,0,0,0.28)";
            ctx.fillRect(sx, sy, 3, TILE);
          }
          if (nRt) {
            ctx.fillStyle = "rgba(0,0,0,0.28)";
            ctx.fillRect(sx + TILE - 3, sy, 3, TILE);
          }
          // Lily pads on Ruins & Shrine ponds
          if ((biome.id === "ruins" || biome.id === "shrine") && ((c * 5 + r * 3) % 7 === 0)) {
            ctx.fillStyle = biome.id === "shrine" ? "#3D7356" : "#4E8E53";
            ctx.beginPath();
            ctx.ellipse(sx + 12, sy + 13 + Math.sin(t + c) * 0.8, 5, 3, 0, 0.25, Math.PI * 2 - 0.15);
            ctx.fill();
            if (biome.id === "shrine") {
              ctx.fillStyle = "#FFC2DC";
              ctx.fillRect(sx + 11, sy + 11, 2, 2);
            }
          }
        } else if (val === TILE_TYPE.MAGMA) {
          ctx.fillStyle = "#4F1108";
          ctx.fillRect(sx, sy, TILE, TILE);
          const pulse = 0.55 + 0.45 * Math.sin(t * 3.5 + c * 1.1 + r * 0.9);
          // Flowing organic molten river core (no square tile box borders!)
          ctx.fillStyle = `rgba(255,108,24,${0.62 + pulse * 0.28})`;
          ctx.fillRect(sx, sy, TILE, TILE);
          ctx.fillStyle = `rgba(255,186,58,${0.48 + pulse * 0.32})`;
          ctx.fillRect(sx + 1, sy + 4 + Math.sin(t * 1.8 + c) * 2, TILE - 2, 10);
          ctx.fillStyle = `rgba(255,238,142,${pulse * 0.58})`;
          ctx.fillRect(sx + ((c * 7 + Math.floor(t * 5)) % 14) + 2, sy + 9, 8, 3);
          // Dark basalt floating crust edges against floors
          const nUp = r > 0 && level.grid[r - 1][c] !== TILE_TYPE.MAGMA;
          const nDn = r + 1 < MAP_ROWS && level.grid[r + 1][c] !== TILE_TYPE.MAGMA;
          const nLt = c > 0 && level.grid[r][c - 1] !== TILE_TYPE.MAGMA;
          const nRt = c + 1 < MAP_COLS && level.grid[r][c + 1] !== TILE_TYPE.MAGMA;
          ctx.fillStyle = "#211514";
          if (nUp) ctx.fillRect(sx, sy, TILE, 5);
          if (nDn) ctx.fillRect(sx, sy + TILE - 4, TILE, 4);
          if (nLt) ctx.fillRect(sx, sy, 4, TILE);
          if (nRt) ctx.fillRect(sx + TILE - 4, sy, 4, TILE);
          // Floating dark crust island detail
          if ((c + r * 3) % 4 === 0) {
            ctx.fillStyle = "#2E1C1A";
            ctx.beginPath();
            ctx.ellipse(sx + 12, sy + 12, 6, 3.5, 0.2, 0, Math.PI * 2);
            ctx.fill();
          }
          eCtx.fillStyle = `rgba(255,112,26,${0.32 + pulse * 0.18})`;
          eCtx.fillRect(sx, sy, TILE, TILE);
        } else if (val === TILE_TYPE.WALL) {
          ctx.drawImage(tiles.wallTop, sx, sy - 6);
          if (r + 1 < MAP_ROWS && level.grid[r + 1][c] !== TILE_TYPE.WALL) {
            ctx.drawImage(tiles.wallFace, sx, sy + 10);
          } else {
            ctx.drawImage(tiles.wallTop, sx, sy);
          }
        } else if (val === TILE_TYPE.VOID) {
          // Draw floating marble underside lip beneath floor tiles
          if (r > 0 && level.grid[r - 1][c] === TILE_TYPE.FLOOR) {
            ctx.fillStyle = biome.wallFace;
            ctx.fillRect(sx, sy, TILE, 11);
            ctx.fillStyle = "rgba(255,217,119,0.28)";
            ctx.fillRect(sx, sy + 10, TILE, 2);
          }
        }
      }
    }

    // 2b. Ornate central architectural landmarks (guides the eye, breaks up floor planes!)
    const midX = 18 * TILE + ox;
    const midY = 10.5 * TILE + oy;
    if (biome.id === "sanctum") {
      ctx.save();
      eCtx.save();
      ctx.strokeStyle = "rgba(255,217,119,0.42)";
      eCtx.strokeStyle = "rgba(124,232,255,0.42)";
      ctx.lineWidth = 2;
      eCtx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(midX, midY, 128, 86, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(midX, midY, 92, 62, 0, 0, Math.PI * 2);
      ctx.stroke();
      eCtx.beginPath();
      eCtx.ellipse(midX, midY, 92, 62, 0, 0, Math.PI * 2);
      eCtx.stroke();
      // Rotating geometric celestial rune ring
      for (let i = 0; i < 8; i++) {
        const a = t * 0.22 + (i / 8) * Math.PI * 2;
        const rx = midX + Math.cos(a) * 110;
        const ry = midY + Math.sin(a) * 74;
        ctx.fillStyle = "rgba(255,224,132,0.55)";
        ctx.fillRect(rx - 2, ry - 2, 4, 4);
        eCtx.fillStyle = "rgba(124,238,255,0.75)";
        eCtx.beginPath();
        eCtx.arc(rx, ry, 4, 0, Math.PI * 2);
        eCtx.fill();
      }
      ctx.restore();
      eCtx.restore();
    } else if (biome.id === "shrine" || biome.id === "ruins") {
      // Ceremonial stone/woven runner path leading north toward the shrine gate / arch
      ctx.save();
      const pathX = 16.5 * TILE + ox;
      ctx.fillStyle = biome.id === "shrine" ? "rgba(155,44,58,0.28)" : "rgba(220,210,175,0.16)";
      ctx.fillRect(pathX, 4 * TILE + oy, TILE * 3, 18 * TILE);
      ctx.strokeStyle = biome.id === "shrine" ? "rgba(244,201,107,0.34)" : "rgba(255,244,210,0.22)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(pathX + 2, 4 * TILE + oy, TILE * 3 - 4, 18 * TILE);
      ctx.restore();
    } else if (biome.id === "cavern") {
      // Faint subterranean leyline circles radiating beneath crystals
      ctx.save();
      ctx.strokeStyle = "rgba(78,230,255,0.18)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(midX, midY + 24, 96, 62, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Ground decals: Frost patches, Enemy Telegraphs
    for (const fp of world.frostPatches) {
      const a = Math.min(0.65, fp.life / fp.maxLife);
      ctx.fillStyle = `rgba(124,235,255,${a * 0.45})`;
      ctx.beginPath();
      ctx.ellipse(fp.x + ox, fp.y + oy, fp.r, fp.r * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      eCtx.fillStyle = `rgba(100,225,255,${a * 0.35})`;
      eCtx.beginPath();
      eCtx.ellipse(fp.x + ox, fp.y + oy, fp.r * 0.8, fp.r * 0.5, 0, 0, Math.PI * 2);
      eCtx.fill();
    }

    for (const e of world.enemies) {
      if (e.state !== "telegraph") continue;
      const prog = 1 - Math.max(0, e.stateTimer / Math.max(0.01, e.teleMax || e.teleTime));
      const ex = e.x + ox;
      const ey = e.y + oy;
      ctx.save();
      eCtx.save();
      if (e.shape === "circle" || e.shape === "ring" || (e.shape === "boss_archon" && e.patternIdx === 2)) {
        ctx.fillStyle = `rgba(255,68,84,${0.18 + prog * 0.28})`;
        ctx.strokeStyle = `rgba(255,105,120,${0.65 + prog * 0.35})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(ex, ey, e.atkR, e.atkR * 0.78, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = "rgba(255,220,160,0.85)";
        ctx.beginPath();
        ctx.ellipse(ex, ey, e.atkR * prog, e.atkR * 0.78 * prog, 0, 0, Math.PI * 2);
        ctx.stroke();

        eCtx.strokeStyle = `rgba(255,62,84,${0.55 + prog * 0.4})`;
        eCtx.lineWidth = 2;
        eCtx.beginPath();
        eCtx.ellipse(ex, ey, e.atkR, e.atkR * 0.78, 0, 0, Math.PI * 2);
        eCtx.stroke();
      } else if (e.shape === "cone") {
        ctx.fillStyle = `rgba(255,72,88,${0.2 + prog * 0.32})`;
        ctx.strokeStyle = "#FF6B7D";
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.arc(ex, ey, e.atkR, e.atkAngle - e.arc * 0.5, e.atkAngle + e.arc * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (e.shape === "line") {
        const lx = ex + Math.cos(e.atkAngle) * e.atkR;
        const ly = ey + Math.sin(e.atkAngle) * e.atkR;
        ctx.strokeStyle = `rgba(255,78,92,${0.5 + prog * 0.45})`;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(lx, ly);
        ctx.stroke();
        eCtx.strokeStyle = `rgba(255,80,96,${0.4 + prog * 0.45})`;
        eCtx.lineWidth = 3;
        eCtx.beginPath();
        eCtx.moveTo(ex, ey);
        eCtx.lineTo(lx, ly);
        eCtx.stroke();
      }
      ctx.restore();
      eCtx.restore();
    }

    // 4. Build strict Y-sorted render list (props, destructibles, chest, crystals, conduits, hero, enemies)
    const drawList = [];

    for (const pr of level.props) {
      drawList.push({
        y: pr.y,
        draw: () => {
          const img = this.atlas.props[pr.kind];
          if (!img) return;
          const px = Math.round(pr.x + ox - img.width / 2);
          const py = Math.round(pr.y + oy - img.height + 6);
          ctx.fillStyle = "rgba(0,0,0,0.32)";
          ctx.beginPath();
          ctx.ellipse(pr.x + ox, pr.y + oy + 2, img.width * 0.32, 4.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.drawImage(img, px, py);
          if (pr.light) {
            const flick = 0.8 + 0.2 * Math.sin(t * 9 + pr.x);
            eCtx.fillStyle = hexToRgba(pr.light.color, 0.72 * flick);
            eCtx.beginPath();
            eCtx.arc(pr.x + ox, pr.y + oy - (pr.kind === "lantern" ? 24 : 18), 9 * flick, 0, Math.PI * 2);
            eCtx.fill();
          }
        },
      });
    }

    for (const u of level.destructibles) {
      if (u.hp <= 0) continue;
      drawList.push({
        y: u.y,
        draw: () => {
          const img = this.atlas.props.urn;
          ctx.fillStyle = "rgba(0,0,0,0.28)";
          ctx.beginPath();
          ctx.ellipse(u.x + ox, u.y + oy + 2, 6, 3, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.drawImage(img, Math.round(u.x + ox - img.width / 2), Math.round(u.y + oy - img.height + 5));
        },
      });
    }

    if (level.secretChest && !level.secretChest.opened) {
      const ch = level.secretChest;
      drawList.push({
        y: ch.y,
        draw: () => {
          const img = this.atlas.props.chest;
          const pulse = 0.5 + 0.5 * Math.sin(t * 4);
          ctx.fillStyle = "rgba(0,0,0,0.32)";
          ctx.beginPath();
          ctx.ellipse(ch.x + ox, ch.y + oy + 2, 10, 4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.drawImage(img, Math.round(ch.x + ox - img.width / 2), Math.round(ch.y + oy - img.height + 5));
          eCtx.fillStyle = `rgba(255,214,102,${0.38 + pulse * 0.35})`;
          eCtx.beginPath();
          eCtx.arc(ch.x + ox, ch.y + oy - 6, 12, 0, Math.PI * 2);
          eCtx.fill();
        },
      });
    }

    for (const cr of level.crystals) {
      if (!cr.alive) continue;
      drawList.push({
        y: cr.y,
        draw: () => {
          const img = this.atlas.props.crystal_spire;
          const blink = cr.armed ? Math.sin(t * 36) > 0 : false;
          ctx.drawImage(img, Math.round(cr.x + ox - img.width / 2), Math.round(cr.y + oy - img.height + 8));
          eCtx.fillStyle = blink ? "rgba(255,255,255,0.95)" : "rgba(78,238,255,0.75)";
          eCtx.beginPath();
          eCtx.arc(cr.x + ox, cr.y + oy - 12, cr.armed ? 14 : 10, 0, Math.PI * 2);
          eCtx.fill();
        },
      });
    }

    for (const cd of level.conduits) {
      if (!cd.active || !cd.alive) continue;
      drawList.push({
        y: cd.y,
        draw: () => {
          const bob = Math.sin(t * 4 + cd.x) * 3;
          ctx.fillStyle = "#5EF0FF";
          ctx.beginPath();
          ctx.moveTo(cd.x + ox, cd.y + oy - 26 + bob);
          ctx.lineTo(cd.x + ox + 8, cd.y + oy - 12 + bob);
          ctx.lineTo(cd.x + ox, cd.y + oy + bob);
          ctx.lineTo(cd.x + ox - 8, cd.y + oy - 12 + bob);
          ctx.closePath();
          ctx.fill();
          eCtx.fillStyle = "rgba(94,240,255,0.85)";
          eCtx.beginPath();
          eCtx.arc(cd.x + ox, cd.y + oy - 12 + bob, 14, 0, Math.PI * 2);
          eCtx.fill();
        },
      });
    }

    // Decoys
    for (const dc of world.decoys) {
      drawList.push({
        y: dc.y,
        draw: () => {
          const a = Math.min(1, dc.fuse / 0.45);
          ctx.save();
          ctx.globalAlpha = 0.55 + 0.4 * Math.sin(t * 28);
          const spr = this.atlas.hero.down.idle[0];
          ctx.drawImage(spr, Math.round(dc.x + ox - 16), Math.round(dc.y + oy - 26));
          ctx.restore();
          eCtx.fillStyle = `rgba(196,138,255,${a * 0.8})`;
          eCtx.beginPath();
          eCtx.arc(dc.x + ox, dc.y + oy - 10, 14, 0, Math.PI * 2);
          eCtx.fill();
        },
      });
    }

    // Hero ghosts
    for (const g of world.player.ghosts) {
      drawList.push({
        y: g.y - 1,
        draw: () => {
          const spr = this.atlas.hero[g.facing].idle[0];
          ctx.save();
          ctx.globalAlpha = (g.life / 0.18) * 0.42;
          ctx.drawImage(spr, Math.round(g.x + ox - 16), Math.round(g.y + oy - 26));
          ctx.restore();
          eCtx.fillStyle = `rgba(110,235,255,${(g.life / 0.18) * 0.32})`;
          eCtx.beginPath();
          eCtx.arc(g.x + ox, g.y + oy - 10, 8, 0, Math.PI * 2);
          eCtx.fill();
        },
      });
    }

    // Hero
    const p = world.player;
    drawList.push({
      y: p.y,
      draw: () => {
        ctx.fillStyle = "rgba(0,0,0,0.36)";
        ctx.beginPath();
        ctx.ellipse(p.x + ox, p.y + oy + 2, 9, 4, 0, 0, Math.PI * 2);
        ctx.fill();

        const set = this.atlas.hero[p.facing] || this.atlas.hero.down;
        const spr = p.atkTimer > 0
          ? set.attack
          : p.charging
          ? set.charge
          : p.moving
          ? set.run[Math.floor(p.runAnim) % set.run.length]
          : set.idle[Math.floor(t * 2.5) % set.idle.length];

        const drawX = Math.round(p.x + ox - 16);
        const drawY = Math.round(p.y + oy - 27);
        ctx.save();
        if (p.iframes > 0 && Math.floor(t * 20) % 2 === 0 && p.dashTimer <= 0) {
          ctx.globalAlpha = 0.52;
        }
        ctx.drawImage(spr, drawX, drawY);
        if (p.hurtFlash > 0) {
          ctx.fillStyle = "rgba(255,255,255,0.65)";
          ctx.fillRect(drawX + 10, drawY + 6, 12, 18);
        }
        ctx.restore();

        // Charge halo ring
        if (p.charging) {
          const pct = Math.min(1, p.chargeTime / 0.38);
          ctx.strokeStyle = pct >= 1 ? "#FFE866" : "#7CEEFF";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(p.x + ox, p.y + oy + 1, 14 + pct * 6, 9 + pct * 3.5, 0, 0, Math.PI * 2 * pct);
          ctx.stroke();
          if (pct >= 1) {
            eCtx.fillStyle = "rgba(255,224,96,0.65)";
            eCtx.beginPath();
            eCtx.arc(p.x + ox, p.y + oy - 10, 14, 0, Math.PI * 2);
            eCtx.fill();
          }
        }
        // Aegis Ward bubble
        if (p.shield > 0) {
          ctx.strokeStyle = "rgba(120,255,168,0.65)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(p.x + ox, p.y + oy - 10, 14, 0, Math.PI * 2);
          ctx.stroke();
        }
      },
    });

    // Enemies & Bosses
    for (const e of world.enemies) {
      drawList.push({
        y: e.y,
        draw: () => {
          const frames = this.atlas.enemies[e.type];
          const spr = frames[Math.floor(e.anim) % frames.length];
          const shW = e.isBoss ? 22 : 10;
          ctx.fillStyle = "rgba(0,0,0,0.36)";
          ctx.beginPath();
          ctx.ellipse(e.x + ox, e.y + oy + 2, shW, shW * 0.38, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.save();
          ctx.translate(Math.round(e.x + ox), Math.round(e.y + oy));
          if (e.facingLeft && !e.isBoss) ctx.scale(-1, 1);
          const dx = -Math.round(spr.width / 2);
          const dy = -Math.round(spr.height - (e.isBoss ? 12 : 6));
          ctx.drawImage(spr, dx, dy);
          if (e.hitFlash > 0) {
            ctx.globalCompositeOperation = "lighter";
            ctx.fillStyle = "rgba(255,255,255,0.62)";
            ctx.fillRect(dx + 6, dy + 6, spr.width - 12, spr.height - 12);
          }
          ctx.restore();

          // Archon shield & phase glow
          if (e.type === "astral_archon") {
            const pCol = e.phase === 3 ? "rgba(255,112,245,0.65)" : e.phase === 2 ? "rgba(110,235,255,0.68)" : "rgba(255,217,119,0.45)";
            eCtx.fillStyle = pCol;
            eCtx.beginPath();
            eCtx.arc(e.x + ox, e.y + oy - 24, e.shielded ? 34 : 20, 0, Math.PI * 2);
            eCtx.fill();
            if (e.shielded) {
              ctx.strokeStyle = "rgba(130,240,255,0.85)";
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(e.x + ox, e.y + oy - 24, 30, 0, Math.PI * 2);
              ctx.stroke();
            }
          }

          // Compact HP bar above damaged non-boss enemies
          if (!e.isBoss && e.hp < e.maxHp) {
            const bw = 20;
            const bx = Math.round(e.x + ox - bw / 2);
            const by = Math.round(e.y + oy - 28);
            ctx.fillStyle = "rgba(16,12,24,0.85)";
            ctx.fillRect(bx - 1, by - 1, bw + 2, 4);
            ctx.fillStyle = e.slowTimer > 0 ? "#7CEBFF" : "#FF5E6C";
            ctx.fillRect(bx, by, Math.max(0, Math.round(bw * (e.hp / e.maxHp))), 2);
          }
        },
      });
    }

    drawList.sort((a, b) => a.y - b.y);
    for (const item of drawList) item.draw();

    // 5. Slash arcs, shockwaves, lightning bolts, projectiles, particles
    for (const s of world.slashArcs) {
      const pct = s.life / s.maxLife;
      ctx.save();
      eCtx.save();
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = pct;
      ctx.lineWidth = s.charged ? 8 * pct + 2 : 5 * pct + 2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(s.x + ox, s.y + oy, s.radius * 0.85, s.angle - s.arc * 0.45, s.angle + s.arc * 0.45);
      ctx.stroke();

      eCtx.strokeStyle = s.color;
      eCtx.globalAlpha = pct * 0.9;
      eCtx.lineWidth = s.charged ? 10 * pct + 2 : 6 * pct + 2;
      eCtx.lineCap = "round";
      eCtx.beginPath();
      eCtx.arc(s.x + ox, s.y + oy, s.radius * 0.85, s.angle - s.arc * 0.45, s.angle + s.arc * 0.45);
      eCtx.stroke();
      ctx.restore();
      eCtx.restore();
    }

    for (const sw of world.shockwaves) {
      const a = Math.max(0, sw.life / sw.maxLife);
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = a * 0.85;
      ctx.lineWidth = 3 * a + 1;
      ctx.beginPath();
      ctx.ellipse(sw.x + ox, sw.y + oy, sw.r, sw.r * 0.78, 0, 0, Math.PI * 2);
      ctx.stroke();
      eCtx.strokeStyle = sw.color;
      eCtx.globalAlpha = a * 0.8;
      eCtx.lineWidth = 4 * a + 1;
      eCtx.beginPath();
      eCtx.ellipse(sw.x + ox, sw.y + oy, sw.r, sw.r * 0.78, 0, 0, Math.PI * 2);
      eCtx.stroke();
      ctx.globalAlpha = 1;
      eCtx.globalAlpha = 1;
    }

    for (const b of world.bolts) {
      ctx.strokeStyle = "#FFFFFF";
      eCtx.strokeStyle = b.color;
      ctx.lineWidth = 2;
      eCtx.lineWidth = 4;
      const mx = (b.x1 + b.x2) / 2 + (Math.random() - 0.5) * 14;
      const my = (b.y1 + b.y2) / 2 + (Math.random() - 0.5) * 14;
      ctx.beginPath();
      ctx.moveTo(b.x1 + ox, b.y1 + oy);
      ctx.lineTo(mx + ox, my + oy);
      ctx.lineTo(b.x2 + ox, b.y2 + oy);
      ctx.stroke();
      eCtx.beginPath();
      eCtx.moveTo(b.x1 + ox, b.y1 + oy);
      eCtx.lineTo(mx + ox, my + oy);
      eCtx.lineTo(b.x2 + ox, b.y2 + oy);
      eCtx.stroke();
    }

    for (const pr of world.projectiles) {
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(pr.x + ox, pr.y + oy, pr.radius, 0, Math.PI * 2);
      ctx.fill();
      eCtx.fillStyle = pr.color;
      eCtx.beginPath();
      eCtx.arc(pr.x + ox, pr.y + oy, pr.radius * 1.9, 0, Math.PI * 2);
      eCtx.fill();
    }

    for (const pt of world.particles) {
      const a = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.globalAlpha = a;
      ctx.fillRect(pt.x + ox, pt.y + oy, pt.size, pt.size);
      if (pt.emissive) {
        eCtx.fillStyle = pt.color;
        eCtx.globalAlpha = a * 0.85;
        eCtx.fillRect(pt.x + ox - 0.5, pt.y + oy - 0.5, pt.size + 1, pt.size + 1);
      }
      ctx.globalAlpha = 1;
      eCtx.globalAlpha = 1;
    }

    // 6. Dynamic colored lightmap pass (HD-2D atmosphere!)
    lCtx.globalCompositeOperation = "source-over";
    lCtx.clearRect(0, 0, VIEW_W, VIEW_H);
    lCtx.fillStyle = hexToRgba(biome.ambientColor, biome.ambientAlpha);
    lCtx.fillRect(0, 0, VIEW_W, VIEW_H);
    lCtx.globalCompositeOperation = "destination-out";

    const carveLight = (wx, wy, rad, strength = 1) => {
      const g = lCtx.createRadialGradient(wx, wy, 4, wx, wy, rad);
      g.addColorStop(0, `rgba(0,0,0,${strength})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      lCtx.fillStyle = g;
      lCtx.beginPath();
      lCtx.arc(wx, wy, rad, 0, Math.PI * 2);
      lCtx.fill();
    };

    carveLight(p.x + ox, p.y + oy - 8, 92, 0.92);
    for (const pr of level.props) {
      if (pr.light) {
        const flick = 0.92 + 0.08 * Math.sin(t * 7 + pr.x);
        carveLight(pr.x + ox, pr.y + oy - 16, pr.light.r * flick, pr.light.intensity);
      }
    }
    for (const cr of level.crystals) {
      if (cr.alive) carveLight(cr.x + ox, cr.y + oy - 10, 76, 0.95);
    }
    ctx.drawImage(this.lightCanvas, 0, 0);

    // Subtle warm/cool colored bounce tint on floor near lights
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const pr of level.props) {
      if (!pr.light) continue;
      const g = ctx.createRadialGradient(pr.x + ox, pr.y + oy - 12, 2, pr.x + ox, pr.y + oy - 12, pr.light.r * 0.65);
      g.addColorStop(0, hexToRgba(pr.light.color, 0.14));
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pr.x + ox, pr.y + oy - 12, pr.light.r * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 7. Diagonal golden/astral sunbeam shafts
    if (biome.sunShafts) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 4; i++) {
        const bx = ((i * 145 + 40 - camX * 0.12) % (VIEW_W + 180)) - 60;
        const grad = ctx.createLinearGradient(bx, 0, bx + 65, VIEW_H);
        const col = biome.id === "sanctum" ? "140,225,255" : "255,222,140";
        grad.addColorStop(0, `rgba(${col},0.09)`);
        grad.addColorStop(1, `rgba(${col},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(bx, 0);
        ctx.lineTo(bx + 54, 0);
        ctx.lineTo(bx + 128, VIEW_H);
        ctx.lineTo(bx + 42, VIEW_H);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 8. Drifting foreground biome motes
    const moteColor =
      biome.particleType === "petal"
        ? "#FFC2DC"
        : biome.particleType === "spore"
        ? "#7CF4FF"
        : biome.particleType === "ember"
        ? "#FF9D42"
        : biome.particleType === "star"
        ? "#EAF4FF"
        : "#FFEBA8";

    for (const m of this.motes) {
      const mx = ((m.x + t * (biome.particleType === "petal" ? 18 : 6) + Math.sin(t + m.phase) * 10) % VIEW_W + VIEW_W) % VIEW_W;
      const dir = biome.particleType === "ember" || biome.particleType === "spore" ? -1 : 1;
      const my = ((m.y + t * m.sp * dir) % VIEW_H + VIEW_H) % VIEW_H;
      ctx.fillStyle = moteColor;
      ctx.globalAlpha = 0.55;
      ctx.fillRect(Math.round(mx), Math.round(my), m.size, m.size);
      eCtx.fillStyle = moteColor;
      eCtx.globalAlpha = 0.4;
      eCtx.fillRect(Math.round(mx), Math.round(my), m.size, m.size);
    }
    ctx.globalAlpha = 1;
    eCtx.globalAlpha = 1;

    // 9. Crisp damage/status popups (rendered above lightmap for legibility)
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const pp of world.popups) {
      const a = Math.min(1, (pp.life / pp.maxLife) * 1.4);
      ctx.globalAlpha = a;
      ctx.font = `800 ${Math.round(9 * pp.scale)}px system-ui, sans-serif`;
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#140E1F";
      ctx.strokeText(pp.text, Math.round(pp.x + ox), Math.round(pp.y + oy));
      ctx.fillStyle = pp.color;
      ctx.fillText(pp.text, Math.round(pp.x + ox), Math.round(pp.y + oy));
    }
    ctx.globalAlpha = 1;
  }
}
