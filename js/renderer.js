// 2x Hi-Bit HD-2D Diorama Renderer (960x540 internal buffers over 480x270 logical world units):
// - Option B 32-bit pixel WebP sprites (hero, 7 enemies, 2 bosses, 4 orbiting Archon wing-blades, 11 props)
// - Mirrored rippled water reflections, stone bridge balustrades, path-over-bridge fix
// - Animated brazier/lantern fire tongues, dappled canopy shadows, floating Sanctum void islets
// - Real-time Verlet cloth cape/scarf, tapered crescent blade smears, branching lightning, bouncing debris
// - Foreground parallax framing silhouettes & deeper chiaroscuro colored lightmaps.

import { MAP_COLS, MAP_ROWS, TILE, TILE_TYPE, VIEW_H, VIEW_W, getHeroClass } from "./constants.js";

const RENDER_SCALE = 2; // 960x540 sharp offscreen buffers

function heroSet(sprites, heroId) {
  return sprites.heroes?.[heroId] || sprites.hero;
}

function hexToRgba(hex, a) {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${a})`;
}

// Logical world target draw heights (px in 480x270 space, rendered at 2x)
const PROP_HEIGHT = {
  pillar: 52,
  arch: 64,
  torii: 68,
  tree: 68,
  bamboo: 68, // rendered with lush sakura sprite in Shrine!
  sakura: 68,
  lantern: 48,
  brazier: 32,
  crystal_spire: 46,
  obelisk: 58,
  urn: 22,
  chest: 26,
};

const ENEMY_HEIGHT = {
  sentinel: 40,
  lancer: 40,
  ronin: 38,
  onmyoji: 40,
  golem: 44,
  wisp: 34,
  ember_knight: 42,
  stone_warden: 72,
  astral_archon: 78,
};

function drawTaperedRibbon(ctx, nodes, wStart, wEnd, fillColor, trimColor = null) {
  if (!nodes || nodes.length < 3) return;
  const left = [];
  const right = [];
  for (let i = 0; i < nodes.length; i++) {
    const p = nodes[i];
    const prev = nodes[Math.max(0, i - 1)];
    const next = nodes[Math.min(nodes.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len;
    const ny = tx / len;
    const t = i / (nodes.length - 1);
    const hw = (wStart * (1 - t) + wEnd * t) * 0.5;
    left.push({ x: p.x + nx * hw, y: p.y + ny * hw });
    right.push({ x: p.x - nx * hw, y: p.y - ny * hw });
  }
  ctx.fillStyle = fillColor;
  ctx.beginPath();
  ctx.moveTo(left[0].x, left[0].y);
  for (let i = 1; i < left.length; i++) ctx.lineTo(left[i].x, left[i].y);
  for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
  ctx.closePath();
  ctx.fill();
  if (trimColor) {
    ctx.strokeStyle = trimColor;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(left[left.length - 1].x, left[left.length - 1].y);
    ctx.lineTo(right[right.length - 1].x, right[right.length - 1].y);
    ctx.stroke();
  }
}

function drawCrescentSmear(ctx, x, y, radius, startA, endA, thickness, color) {
  const segs = 18;
  ctx.beginPath();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const a = startA + (endA - startA) * t;
    const r = radius + Math.sin(t * Math.PI) * thickness * 0.45;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r * 0.88;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  for (let i = segs; i >= 0; i--) {
    const t = i / segs;
    const a = startA + (endA - startA) * t;
    const r = radius - Math.sin(t * Math.PI) * thickness * 0.85;
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.88);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

export class DioramaRenderer {
  constructor(atlas) {
    this.atlas = atlas;

    this.sceneCanvas = document.createElement("canvas");
    this.sceneCanvas.width = VIEW_W * RENDER_SCALE;
    this.sceneCanvas.height = VIEW_H * RENDER_SCALE;
    this.sCtx = this.sceneCanvas.getContext("2d");

    this.emissiveCanvas = document.createElement("canvas");
    this.emissiveCanvas.width = VIEW_W * RENDER_SCALE;
    this.emissiveCanvas.height = VIEW_H * RENDER_SCALE;
    this.eCtx = this.emissiveCanvas.getContext("2d");

    this.lightCanvas = document.createElement("canvas");
    this.lightCanvas.width = VIEW_W * RENDER_SCALE;
    this.lightCanvas.height = VIEW_H * RENDER_SCALE;
    this.lCtx = this.lightCanvas.getContext("2d");

    this.motes = Array.from({ length: 46 }, () => ({
      x: Math.random() * VIEW_W,
      y: Math.random() * VIEW_H,
      sp: 7 + Math.random() * 16,
      phase: Math.random() * Math.PI * 2,
      size: 0.9 + Math.random() * 1.4,
    }));

    // Floating background temple rock islets visible around Sanctum void
    this.islets = [
      { x: 64, y: 78, w: 34, h: 16, sp: 0.4, phase: 0.4, crystal: true },
      { x: 416, y: 66, w: 42, h: 20, sp: 0.35, phase: 1.9, crystal: true },
      { x: 48, y: 204, w: 28, h: 14, sp: 0.5, phase: 3.1, crystal: false },
      { x: 432, y: 212, w: 32, h: 14, sp: 0.45, phase: 4.5, crystal: true },
    ];
  }

  _drawFlame(ctx, eCtx, fx, fy, t, scale = 1.0, seed = 0) {
    const f1 = Math.sin(t * 14 + seed) * 1.6;
    const f2 = Math.cos(t * 19 + seed * 1.7) * 1.1;
    // Outer orange flame
    ctx.fillStyle = "#FF6E24";
    ctx.beginPath();
    ctx.moveTo(fx - 4.2 * scale, fy);
    ctx.quadraticCurveTo(fx - 3.5 * scale, fy - 7 * scale, fx + f1 * scale, fy - 11.5 * scale);
    ctx.quadraticCurveTo(fx + 3.8 * scale, fy - 6.5 * scale, fx + 4.2 * scale, fy);
    ctx.closePath();
    ctx.fill();
    // Middle gold tongue
    ctx.fillStyle = "#FFD152";
    ctx.beginPath();
    ctx.moveTo(fx - 2.6 * scale, fy);
    ctx.quadraticCurveTo(fx - 1.8 * scale, fy - 5 * scale, fx + f2 * scale, fy - 8 * scale);
    ctx.quadraticCurveTo(fx + 2 * scale, fy - 4.5 * scale, fx + 2.6 * scale, fy);
    ctx.closePath();
    ctx.fill();
    // White-hot core
    ctx.fillStyle = "#FFF8CC";
    ctx.beginPath();
    ctx.ellipse(fx, fy - 2 * scale, 1.4 * scale, 2.2 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    // Emissive halo (subtle so fire bowl & pixel shading stay crisp!)
    eCtx.fillStyle = "rgba(255,132,38,0.34)";
    eCtx.beginPath();
    eCtx.arc(fx, fy - 4 * scale, 7.5 * scale, 0, Math.PI * 2);
    eCtx.fill();
  }

  _drawImgHeight(ctx, img, cx, bottomY, targetH, flipX = false, squashX = 1, squashY = 1, tilt = 0) {
    const aspect = img.width / Math.max(1, img.height);
    const dw = targetH * aspect;
    const dh = targetH;
    ctx.save();
    ctx.translate(cx, bottomY);
    if (tilt) ctx.rotate(tilt);
    ctx.scale((flipX ? -1 : 1) * squashX, squashY);
    ctx.drawImage(img, -dw / 2, -dh, dw, dh);
    ctx.restore();
    return { dw, dh };
  }

  render(world, camX, camY, shakeX, shakeY) {
    const ctx = this.sCtx;
    const eCtx = this.eCtx;
    const lCtx = this.lCtx;
    const level = world.level;
    const biome = level.biome;
    const tiles = this.atlas.tiles[level.id] || this.atlas.tiles.ruins;
    const sprites = this.atlas.img;
    const ox = Math.round(VIEW_W / 2 - camX + shakeX);
    const oy = Math.round(VIEW_H / 2 - camY + shakeY);
    const t = world.time;

    ctx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
    eCtx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
    lCtx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    eCtx.imageSmoothingEnabled = true;

    // 1. Parallax Sky / Void Backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    bgGrad.addColorStop(0, biome.skyTop);
    bgGrad.addColorStop(1, biome.skyBottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    if (biome.id === "sanctum" || biome.id === "shrine" || biome.id === "cavern") {
      for (let i = 0; i < 48; i++) {
        const sx = ((i * 97 - camX * 0.14) % VIEW_W + VIEW_W) % VIEW_W;
        const sy = ((i * 53 - camY * 0.1) % VIEW_H + VIEW_H) % VIEW_H;
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 2 + i));
        ctx.fillStyle = `rgba(235,244,255,${tw * 0.7})`;
        ctx.fillRect(sx, sy, i % 5 === 0 ? 1.5 : 1, i % 5 === 0 ? 1.5 : 1);
      }
    }

    // Floating background temple rock islets in Astral Sanctum void
    if (biome.id === "sanctum") {
      for (const isl of this.islets) {
        const ix = isl.x - (camX - VIEW_W / 2) * 0.16;
        const iy = isl.y + Math.sin(t * isl.sp + isl.phase) * 4;
        ctx.fillStyle = "#2E284D";
        ctx.beginPath();
        ctx.moveTo(ix - isl.w / 2, iy);
        ctx.lineTo(ix + isl.w / 2, iy);
        ctx.lineTo(ix + isl.w * 0.3, iy + isl.h);
        ctx.lineTo(ix - isl.w * 0.25, iy + isl.h * 0.8);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#7D76A8";
        ctx.fillRect(ix - isl.w / 2, iy - 2.5, isl.w, 3.5);
        if (isl.crystal) {
          ctx.fillStyle = "#7CE8FF";
          ctx.fillRect(ix - 2, iy - 8, 4, 6);
          eCtx.fillStyle = "rgba(124,232,255,0.6)";
          eCtx.beginPath();
          eCtx.arc(ix, iy - 6, 7, 0, Math.PI * 2);
          eCtx.fill();
        }
      }
    }

    eCtx.fillStyle = "#000000";
    eCtx.fillRect(0, 0, VIEW_W, VIEW_H);

    const cMin = Math.max(0, Math.floor((camX - VIEW_W / 2) / TILE) - 1);
    const cMax = Math.min(MAP_COLS - 1, Math.ceil((camX + VIEW_W / 2) / TILE) + 1);
    const rMin = Math.max(0, Math.floor((camY - VIEW_H / 2) / TILE) - 1);
    const rMax = Math.min(MAP_ROWS - 1, Math.ceil((camY + VIEW_H / 2) / TILE) + 1);

    // 2. Floor, Water, Magma, Bridge, Void, Wall Tops + Path-Over-Bridge Fix!
    const waterTiles = [];
    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        const val = level.grid[r][c];
        const sx = c * TILE + ox;
        const sy = r * TILE + oy;

        if (val === TILE_TYPE.FLOOR) {
          const v = (c * 7 + r * 13) & 3;
          ctx.drawImage(tiles.floor[v], sx, sy, TILE, TILE);
          // Ceremonial stone/crimson runner strictly on FLOOR tiles (fixes path-over-bridge bug!)
          if ((biome.id === "shrine" || biome.id === "ruins") && c >= 16 && c <= 19 && r >= 4 && r <= 21) {
            ctx.fillStyle = biome.id === "shrine" ? "rgba(166,46,60,0.34)" : "rgba(224,214,182,0.18)";
            ctx.fillRect(sx, sy, TILE, TILE);
            if (c === 16) {
              ctx.fillStyle = biome.id === "shrine" ? "rgba(244,201,107,0.45)" : "rgba(255,244,210,0.28)";
              ctx.fillRect(sx + 1, sy, 1.5, TILE);
            }
            if (c === 19) {
              ctx.fillStyle = biome.id === "shrine" ? "rgba(244,201,107,0.45)" : "rgba(255,244,210,0.28)";
              ctx.fillRect(sx + TILE - 2.5, sy, 1.5, TILE);
            }
          }
          // Wall-to-floor ambient occlusion along south edge of walls
          if (r > 0 && level.grid[r - 1][c] === TILE_TYPE.WALL) {
            const ao = ctx.createLinearGradient(0, sy, 0, sy + 11);
            ao.addColorStop(0, "rgba(0,0,0,0.46)");
            ao.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = ao;
            ctx.fillRect(sx, sy, TILE, 11);
          }
        } else if (val === TILE_TYPE.BRIDGE) {
          ctx.drawImage(tiles.bridge, sx, sy, TILE, TILE);
          // Carved wooden/stone bridge side balustrades along north/south water boundaries
          const bUp = r > 0 && level.grid[r - 1][c] === TILE_TYPE.WATER;
          const bDn = r + 1 < MAP_ROWS && level.grid[r + 1][c] === TILE_TYPE.WATER;
          const bLt = c > 0 && level.grid[r][c - 1] === TILE_TYPE.WATER;
          const bRt = c + 1 < MAP_COLS && level.grid[r][c + 1] === TILE_TYPE.WATER;
          if (bUp) {
            ctx.fillStyle = "#543723";
            ctx.fillRect(sx, sy - 2, TILE, 3.5);
            ctx.fillStyle = "#9C7352";
            ctx.fillRect(sx, sy - 2.5, TILE, 1.2);
          }
          if (bDn) {
            ctx.fillStyle = "#4A301E";
            ctx.fillRect(sx, sy + TILE - 3.5, TILE, 4);
            ctx.fillStyle = "#946A49";
            ctx.fillRect(sx, sy + TILE - 4, TILE, 1.5);
          }
          if (bLt) {
            ctx.fillStyle = "#4A301E";
            ctx.fillRect(sx, sy, 3.5, TILE);
            ctx.fillStyle = "#A37956";
            ctx.fillRect(sx, sy, 1.5, TILE);
          }
          if (bRt) {
            ctx.fillStyle = "#4A301E";
            ctx.fillRect(sx + TILE - 3.5, sy, 3.5, TILE);
            ctx.fillStyle = "#A37956";
            ctx.fillRect(sx + TILE - 1.5, sy, 1.5, TILE);
          }
        } else if (val === TILE_TYPE.WATER) {
          waterTiles.push({ c, r, sx, sy });
          ctx.fillStyle = biome.waterDeep;
          ctx.fillRect(sx, sy, TILE, TILE);
          const wave = Math.sin(t * 2.1 + c * 0.8 + r * 1.2);
          ctx.fillStyle = biome.waterShallow;
          ctx.fillRect(sx, sy + (wave > 0 ? 5 : 8), TILE, 5);
        } else if (val === TILE_TYPE.MAGMA) {
          ctx.fillStyle = "#5C1106";
          ctx.fillRect(sx, sy, TILE, TILE);
          const pulse = 0.55 + 0.45 * Math.sin(t * 3.5 + c * 1.1 + r * 0.9);
          ctx.fillStyle = `rgba(214,58,14,${0.78 + pulse * 0.2})`;
          ctx.fillRect(sx, sy, TILE, TILE);
          ctx.fillStyle = `rgba(255,126,24,${0.58 + pulse * 0.28})`;
          ctx.fillRect(sx + 1, sy + 4 + Math.sin(t * 1.8 + c) * 2, TILE - 2, 10);
          ctx.fillStyle = `rgba(255,204,72,${pulse * 0.52})`;
          ctx.fillRect(sx + ((c * 7 + Math.floor(t * 5)) % 14) + 2, sy + 9, 8, 3);
          const nUp = r > 0 && level.grid[r - 1][c] !== TILE_TYPE.MAGMA;
          const nDn = r + 1 < MAP_ROWS && level.grid[r + 1][c] !== TILE_TYPE.MAGMA;
          const nLt = c > 0 && level.grid[r][c - 1] !== TILE_TYPE.MAGMA;
          const nRt = c + 1 < MAP_COLS && level.grid[r][c + 1] !== TILE_TYPE.MAGMA;
          ctx.fillStyle = "#1E1211";
          if (nUp) ctx.fillRect(sx, sy, TILE, 5);
          if (nDn) ctx.fillRect(sx, sy + TILE - 4, TILE, 4);
          if (nLt) ctx.fillRect(sx, sy, 4, TILE);
          if (nRt) ctx.fillRect(sx + TILE - 4, sy, 4, TILE);
          if ((c + r * 3) % 4 === 0) {
            ctx.fillStyle = "#2E1A18";
            ctx.beginPath();
            ctx.ellipse(sx + 12, sy + 12, 6, 3.5, 0.2, 0, Math.PI * 2);
            ctx.fill();
          }
          eCtx.fillStyle = `rgba(255,78,18,${0.18 + pulse * 0.12})`;
          eCtx.fillRect(sx, sy, TILE, TILE);
        } else if (val === TILE_TYPE.WALL) {
          ctx.drawImage(tiles.wallTop, sx, sy - 6, TILE, TILE);
          if (r + 1 < MAP_ROWS && level.grid[r + 1][c] !== TILE_TYPE.WALL) {
            ctx.drawImage(tiles.wallFace, sx, sy + 10, TILE, 16);
          } else {
            ctx.drawImage(tiles.wallTop, sx, sy, TILE, TILE);
          }
        } else if (val === TILE_TYPE.VOID) {
          if (r > 0 && level.grid[r - 1][c] === TILE_TYPE.FLOOR) {
            ctx.fillStyle = biome.wallFace;
            ctx.fillRect(sx, sy, TILE, 12);
            ctx.fillStyle = "rgba(255,217,119,0.34)";
            ctx.fillRect(sx, sy + 10.5, TILE, 2);
          }
        }
      }
    }

    // 2a. Mirrored Rippled Water Reflections (clipped to water tiles!)
    if (waterTiles.length > 0) {
      ctx.save();
      ctx.beginPath();
      for (const wt of waterTiles) ctx.rect(wt.sx, wt.sy, TILE, TILE);
      ctx.clip();

      ctx.globalAlpha = 0.28;
      const reflectRipple = Math.sin(t * 2.8) * 1.4;
      // Reflect nearby props & trees
      for (const pr of level.props) {
        const key = biome.id === "shrine" && pr.kind === "bamboo" ? "sakura" : pr.kind;
        const img = sprites.props[key];
        if (!img) continue;
        const h = PROP_HEIGHT[key] || 48;
        ctx.save();
        ctx.translate(pr.x + ox + reflectRipple, pr.y + oy + 8);
        ctx.scale(1, -0.78);
        this._drawImgHeight(ctx, img, 0, 0, h);
        ctx.restore();
        if (pr.light) {
          eCtx.fillStyle = hexToRgba(pr.light.color, 0.26);
          eCtx.beginPath();
          eCtx.ellipse(pr.x + ox + reflectRipple, pr.y + oy + 18, 9, 5, 0, 0, Math.PI * 2);
          eCtx.fill();
        }
      }
      // Reflect active hero in water!
      const hImg = heroSet(sprites, world.player.heroId)?.front;
      if (hImg) {
        ctx.save();
        ctx.translate(world.player.x + ox + reflectRipple * 0.7, world.player.y + oy + 6);
        ctx.scale(1, -0.82);
        this._drawImgHeight(ctx, hImg, 0, 0, 38);
        ctx.restore();
      }
      ctx.restore();

      // Draw water foam edges, shimmer lines & lily pads ABOVE reflections
      for (const wt of waterTiles) {
        const { c, r, sx, sy } = wt;
        ctx.fillStyle = "rgba(195,248,255,0.24)";
        ctx.fillRect(sx + ((c * 11 + Math.floor(t * 7)) % 18), sy + 11, 6, 1.4);
        const nUp = r > 0 && level.grid[r - 1][c] !== TILE_TYPE.WATER && level.grid[r - 1][c] !== TILE_TYPE.BRIDGE;
        const nDn = r + 1 < MAP_ROWS && level.grid[r + 1][c] !== TILE_TYPE.WATER && level.grid[r + 1][c] !== TILE_TYPE.BRIDGE;
        const nLt = c > 0 && level.grid[r][c - 1] !== TILE_TYPE.WATER && level.grid[r][c - 1] !== TILE_TYPE.BRIDGE;
        const nRt = c + 1 < MAP_COLS && level.grid[r][c + 1] !== TILE_TYPE.WATER && level.grid[r][c + 1] !== TILE_TYPE.BRIDGE;
        if (nUp) {
          ctx.fillStyle = biome.wallFace;
          ctx.fillRect(sx, sy, TILE, 5);
          ctx.fillStyle = "rgba(218,248,255,0.38)";
          ctx.fillRect(sx, sy + 5, TILE, 1.8);
        }
        if (nDn) {
          ctx.fillStyle = "rgba(218,248,255,0.32)";
          ctx.fillRect(sx, sy + TILE - 3, TILE, 1.8);
          ctx.fillStyle = biome.wallFace;
          ctx.fillRect(sx, sy + TILE - 2, TILE, 2);
        }
        if (nLt) {
          ctx.fillStyle = "rgba(0,0,0,0.32)";
          ctx.fillRect(sx, sy, 3, TILE);
        }
        if (nRt) {
          ctx.fillStyle = "rgba(0,0,0,0.32)";
          ctx.fillRect(sx + TILE - 3, sy, 3, TILE);
        }
        if ((biome.id === "ruins" || biome.id === "shrine") && (c * 5 + r * 3) % 7 === 0) {
          ctx.fillStyle = biome.id === "shrine" ? "#397054" : "#4E8E53";
          ctx.beginPath();
          ctx.ellipse(sx + 12, sy + 13 + Math.sin(t + c) * 0.8, 5, 3, 0, 0.25, Math.PI * 2 - 0.15);
          ctx.fill();
          if (biome.id === "shrine") {
            ctx.fillStyle = "#FFC2DC";
            ctx.fillRect(sx + 11, sy + 11, 2, 2);
          }
        }
      }
    }

    // 2b. Ornate central architectural landmarks (Sanctum celestial sigil & Cavern leyline)
    const midX = 18 * TILE + ox;
    const midY = 10.5 * TILE + oy;
    if (biome.id === "sanctum") {
      ctx.save();
      eCtx.save();
      ctx.strokeStyle = "rgba(255,217,119,0.48)";
      eCtx.strokeStyle = "rgba(124,232,255,0.48)";
      ctx.lineWidth = 1.6;
      eCtx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(midX, midY, 128, 86, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(midX, midY, 92, 62, 0, 0, Math.PI * 2);
      ctx.stroke();
      eCtx.beginPath();
      eCtx.ellipse(midX, midY, 92, 62, 0, 0, Math.PI * 2);
      eCtx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = t * 0.22 + (i / 8) * Math.PI * 2;
        const rx = midX + Math.cos(a) * 110;
        const ry = midY + Math.sin(a) * 74;
        ctx.fillStyle = "rgba(255,224,132,0.65)";
        ctx.fillRect(rx - 2, ry - 2, 4, 4);
        eCtx.fillStyle = "rgba(124,238,255,0.82)";
        eCtx.beginPath();
        eCtx.arc(rx, ry, 4, 0, Math.PI * 2);
        eCtx.fill();
      }
      ctx.restore();
      eCtx.restore();
    } else if (biome.id === "cavern") {
      ctx.save();
      ctx.strokeStyle = "rgba(78,230,255,0.22)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(midX, midY + 24, 96, 62, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2c. Swaying dappled canopy shadows in Ruins & Shrine
    if (biome.id === "ruins" || biome.id === "shrine") {
      ctx.save();
      ctx.fillStyle = "rgba(12,18,16,0.14)";
      for (let i = 0; i < 5; i++) {
        const cx_ = ((i * 118 + 30 + Math.sin(t * 0.6 + i) * 6) % VIEW_W);
        const cy_ = ((i * 68 + 40) % VIEW_H);
        ctx.beginPath();
        ctx.ellipse(cx_, cy_, 48, 26, -0.35, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Ground decals: Frost patches, Dust rings, Enemy Telegraphs
    for (const fp of world.frostPatches) {
      const a = Math.min(0.65, fp.life / fp.maxLife);
      ctx.fillStyle = `rgba(124,235,255,${a * 0.48})`;
      ctx.beginPath();
      ctx.ellipse(fp.x + ox, fp.y + oy, fp.r, fp.r * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      eCtx.fillStyle = `rgba(100,225,255,${a * 0.35})`;
      eCtx.beginPath();
      eCtx.ellipse(fp.x + ox, fp.y + oy, fp.r * 0.8, fp.r * 0.5, 0, 0, Math.PI * 2);
      eCtx.fill();
    }

    for (const dr of world.dustRings || []) {
      const a = Math.max(0, dr.life / dr.maxLife);
      ctx.strokeStyle = dr.color;
      ctx.globalAlpha = a;
      ctx.lineWidth = 2 * a + 0.5;
      ctx.beginPath();
      ctx.ellipse(dr.x + ox, dr.y + oy, dr.r, dr.r * 0.55, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    for (const e of world.enemies) {
      if (e.state !== "telegraph") continue;
      const prog = 1 - Math.max(0, e.stateTimer / Math.max(0.01, e.teleMax || e.teleTime));
      const ex = e.x + ox;
      const ey = e.y + oy;
      ctx.save();
      eCtx.save();
      if (e.shape === "circle" || e.shape === "ring" || (e.shape === "boss_archon" && e.patternIdx === 2)) {
        ctx.fillStyle = `rgba(255,68,84,${0.18 + prog * 0.3})`;
        ctx.strokeStyle = `rgba(255,112,124,${0.72 + prog * 0.28})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(ex, ey, e.atkR, e.atkR * 0.78, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = "rgba(255,228,168,0.9)";
        ctx.beginPath();
        ctx.ellipse(ex, ey, e.atkR * prog, e.atkR * 0.78 * prog, 0, 0, Math.PI * 2);
        ctx.stroke();
        eCtx.strokeStyle = `rgba(255,62,84,${0.55 + prog * 0.4})`;
        eCtx.lineWidth = 2;
        eCtx.beginPath();
        eCtx.ellipse(ex, ey, e.atkR, e.atkR * 0.78, 0, 0, Math.PI * 2);
        eCtx.stroke();
      } else if (e.shape === "cone") {
        ctx.fillStyle = `rgba(255,72,88,${0.2 + prog * 0.34})`;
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
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(lx, ly);
        ctx.stroke();
        eCtx.strokeStyle = `rgba(255,80,96,${0.48 + prog * 0.45})`;
        eCtx.lineWidth = 3;
        eCtx.beginPath();
        eCtx.moveTo(ex, ey);
        eCtx.lineTo(lx, ly);
        eCtx.stroke();
      }
      ctx.restore();
      eCtx.restore();
    }

    // 3b. Live soft-aim lock-on reticle for ranged heroes (Archer & Mage)
    const activeHero = getHeroClass(world.player.heroId);
    if (activeHero.style === "ranged" && world.phase === "playing" && world.player.softTarget) {
      const st = world.player.softTarget;
      const sx_ = st.x + ox;
      const sy_ = st.y + oy;
      const rr = (st.r || 9) + 5 + Math.sin(t * 9) * 1.4;
      ctx.save();
      eCtx.save();
      ctx.strokeStyle = activeHero.color;
      eCtx.strokeStyle = activeHero.color;
      ctx.globalAlpha = 0.85;
      eCtx.globalAlpha = 0.42;
      ctx.lineWidth = 1.4;
      eCtx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.ellipse(sx_, sy_, rr, rr * 0.62, 0, 0, Math.PI * 2);
      ctx.stroke();
      eCtx.beginPath();
      eCtx.ellipse(sx_, sy_, rr, rr * 0.62, 0, 0, Math.PI * 2);
      eCtx.stroke();
      // 4 crisp corner ticks
      for (let i = 0; i < 4; i++) {
        const a = t * 1.4 + (i * Math.PI) / 2;
        const x1 = sx_ + Math.cos(a) * (rr - 2);
        const y1 = sy_ + Math.sin(a) * (rr - 2) * 0.62;
        const x2 = sx_ + Math.cos(a) * (rr + 3.5);
        const y2 = sy_ + Math.sin(a) * (rr + 3.5) * 0.62;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.restore();
      eCtx.restore();
    }

    // 4. Strict Y-sorted render list
    const drawList = [];

    for (const pr of level.props) {
      drawList.push({
        y: pr.y,
        draw: () => {
          const spriteKey = biome.id === "shrine" && pr.kind === "bamboo" ? "sakura" : pr.kind;
          const img = sprites.props[spriteKey];
          const px = pr.x + ox;
          const py = pr.y + oy;
          const shW = pr.kind === "arch" || pr.kind === "torii" ? 36 : pr.kind === "tree" || pr.kind === "bamboo" ? 26 : 14;
          // Skewed grounded directional shadow
          ctx.fillStyle = "rgba(0,0,0,0.34)";
          ctx.beginPath();
          ctx.ellipse(px + 2, py + 2, shW, Math.max(4, shW * 0.24), 0, 0, Math.PI * 2);
          ctx.fill();
          if (img) {
            this._drawImgHeight(ctx, img, px, py + 6, PROP_HEIGHT[spriteKey] || 48);
          }
          if (pr.kind === "brazier") {
            this._drawFlame(ctx, eCtx, px, py - 14, t, 0.92, pr.x);
          } else if (pr.kind === "lantern") {
            const flick = 0.8 + 0.2 * Math.sin(t * 9 + pr.x);
            eCtx.fillStyle = `rgba(255,168,66,${0.36 * flick})`;
            eCtx.beginPath();
            eCtx.arc(px, py - 24, 7.5 * flick, 0, Math.PI * 2);
            eCtx.fill();
          } else if (pr.light) {
            const flick = 0.82 + 0.18 * Math.sin(t * 7 + pr.x);
            eCtx.fillStyle = hexToRgba(pr.light.color, 0.28 * flick);
            eCtx.beginPath();
            eCtx.arc(px, py - 18, 8 * flick, 0, Math.PI * 2);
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
          ctx.fillStyle = "rgba(0,0,0,0.32)";
          ctx.beginPath();
          ctx.ellipse(u.x + ox + 1, u.y + oy + 2, 7.5, 3, 0, 0, Math.PI * 2);
          ctx.fill();
          if (sprites.props.urn) {
            this._drawImgHeight(ctx, sprites.props.urn, u.x + ox, u.y + oy + 4, 22);
          }
        },
      });
    }

    if (level.secretChest && !level.secretChest.opened) {
      const ch = level.secretChest;
      drawList.push({
        y: ch.y,
        draw: () => {
          const pulse = 0.5 + 0.5 * Math.sin(t * 4);
          ctx.fillStyle = "rgba(0,0,0,0.34)";
          ctx.beginPath();
          ctx.ellipse(ch.x + ox, ch.y + oy + 2, 12, 4, 0, 0, Math.PI * 2);
          ctx.fill();
          if (sprites.props.chest) {
            this._drawImgHeight(ctx, sprites.props.chest, ch.x + ox, ch.y + oy + 5, 26);
          }
          eCtx.fillStyle = `rgba(255,214,102,${0.42 + pulse * 0.35})`;
          eCtx.beginPath();
          eCtx.arc(ch.x + ox, ch.y + oy - 8, 14, 0, Math.PI * 2);
          eCtx.fill();
        },
      });
    }

    for (const cr of level.crystals) {
      if (!cr.alive) continue;
      drawList.push({
        y: cr.y,
        draw: () => {
          const blink = cr.armed ? Math.sin(t * 36) > 0 : false;
          ctx.fillStyle = "rgba(0,0,0,0.34)";
          ctx.beginPath();
          ctx.ellipse(cr.x + ox, cr.y + oy + 2, 12, 4.5, 0, 0, Math.PI * 2);
          ctx.fill();
          if (sprites.props.crystal_spire) {
            this._drawImgHeight(ctx, sprites.props.crystal_spire, cr.x + ox, cr.y + oy + 6, 42);
          }
          eCtx.fillStyle = blink ? "rgba(255,255,255,0.95)" : "rgba(78,238,255,0.78)";
          eCtx.beginPath();
          eCtx.arc(cr.x + ox, cr.y + oy - 12, cr.armed ? 15 : 10, 0, Math.PI * 2);
          eCtx.fill();
        },
      });
    }

    for (const cd of level.conduits) {
      if (!cd.active || !cd.alive) continue;
      drawList.push({
        y: cd.y,
        draw: () => {
          const bob = Math.sin(t * 4 + cd.x) * 3.5;
          ctx.fillStyle = "#5EF0FF";
          ctx.beginPath();
          ctx.moveTo(cd.x + ox, cd.y + oy - 28 + bob);
          ctx.lineTo(cd.x + ox + 8, cd.y + oy - 12 + bob);
          ctx.lineTo(cd.x + ox, cd.y + oy + bob);
          ctx.lineTo(cd.x + ox - 8, cd.y + oy - 12 + bob);
          ctx.closePath();
          ctx.fill();
          eCtx.fillStyle = "rgba(94,240,255,0.9)";
          eCtx.beginPath();
          eCtx.arc(cd.x + ox, cd.y + oy - 12 + bob, 14, 0, Math.PI * 2);
          eCtx.fill();
        },
      });
    }

    const hSprites = heroSet(sprites, world.player.heroId);

    for (const dc of world.decoys) {
      drawList.push({
        y: dc.y,
        draw: () => {
          const a = Math.min(1, dc.fuse / 0.45);
          ctx.save();
          ctx.globalAlpha = 0.52 + 0.35 * Math.sin(t * 28);
          if (hSprites?.front) this._drawImgHeight(ctx, hSprites.front, dc.x + ox, dc.y + oy + 4, 38);
          ctx.restore();
          eCtx.fillStyle = `rgba(196,138,255,${a * 0.8})`;
          eCtx.beginPath();
          eCtx.arc(dc.x + ox, dc.y + oy - 12, 14, 0, Math.PI * 2);
          eCtx.fill();
        },
      });
    }

    for (const g of world.player.ghosts) {
      drawList.push({
        y: g.y - 1,
        draw: () => {
          const img = g.facing === "up" ? hSprites?.back : hSprites?.front;
          ctx.save();
          ctx.globalAlpha = (g.life / 0.18) * 0.36;
          if (img) this._drawImgHeight(ctx, img, g.x + ox, g.y + oy + 4, 38, g.facing === "left");
          ctx.restore();
          eCtx.fillStyle = `rgba(110,235,255,${(g.life / 0.18) * 0.36})`;
          eCtx.beginPath();
          eCtx.arc(g.x + ox, g.y + oy - 12, 10, 0, Math.PI * 2);
          eCtx.fill();
        },
      });
    }

    // Hero with Option B 32-bit pixel sprite + squash/stretch/tilt!
    const p = world.player;
    drawList.push({
      y: p.y,
      draw: () => {
        const px = p.x + ox;
        const py = p.y + oy;
        ctx.fillStyle = "rgba(0,0,0,0.40)";
        ctx.beginPath();
        ctx.ellipse(px + 1, py + 2, 10, 4.2, 0, 0, Math.PI * 2);
        ctx.fill();

        const heroBob = p.moving ? Math.abs(Math.sin(p.runAnim)) * 2.4 : Math.sin(t * 2.8) * 0.8;
        const img = p.atkTimer > 0
          ? hSprites?.slash || hSprites?.front
          : p.facing === "up"
          ? hSprites?.back || hSprites?.front
          : hSprites?.front;
        const flip = p.facing === "left" || (p.atkTimer > 0 && Math.cos(p.atkAngle) < 0);

        ctx.save();
        if (p.iframes > 0 && Math.floor(t * 20) % 2 === 0 && p.dashTimer <= 0) ctx.globalAlpha = 0.55;
        if (img) {
          this._drawImgHeight(ctx, img, px, py + 4 - heroBob, 38, flip, p.squashX || 1, p.squashY || 1, p.tilt || 0);
        }
        if (p.hurtFlash > 0) {
          ctx.fillStyle = "rgba(255,255,255,0.58)";
          ctx.beginPath();
          ctx.ellipse(px, py - 14, 10, 15, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Charge halo ring
        if (p.charging) {
          const pct = Math.min(1, p.chargeTime / 0.38);
          ctx.strokeStyle = pct >= 1 ? "#FFE866" : "#7CEEFF";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(px, py + 1, 15 + pct * 7, 9 + pct * 3.5, 0, 0, Math.PI * 2 * pct);
          ctx.stroke();
          if (pct >= 1) {
            eCtx.fillStyle = "rgba(255,224,96,0.42)";
            eCtx.beginPath();
            eCtx.arc(px, py - 12, 13, 0, Math.PI * 2);
            eCtx.fill();
          }
        }
        if (p.shield > 0) {
          ctx.strokeStyle = "rgba(120,255,168,0.72)";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(px, py - 14, 17, 0, Math.PI * 2);
          ctx.stroke();
        }
      },
    });

    // Enemies & Bosses (with subtle trailing scarf glint on Ronin + 4 orbiting wing-blades on Astral Archon!)
    for (const e of world.enemies) {
      drawList.push({
        y: e.y,
        draw: () => {
          const ex = e.x + ox;
          const ey = e.y + oy;
          const shW = e.isBoss ? 24 : 11;
          ctx.fillStyle = "rgba(0,0,0,0.40)";
          ctx.beginPath();
          ctx.ellipse(ex + 1, ey + 2, shW, shW * 0.36, 0, 0, Math.PI * 2);
          ctx.fill();

          // Astral Archon: 4 independently orbiting wing-blades!
          const isArchon = e.type === "astral_archon";
          const hoverY = isArchon ? Math.sin(t * 2.6) * 4.5 : e.type === "wisp" || e.type === "onmyoji" ? Math.sin(t * 3.8 + e.x) * 2.8 : Math.abs(Math.sin(e.anim)) * 1.6;
          if (isArchon && sprites.extra.wing) {
            const phaseSpeed = e.phase === 3 ? 2.6 : e.phase === 2 ? 1.8 : 1.0;
            const wingGlow = e.phase === 3 ? "rgba(255,112,245,0.28)" : e.phase === 2 ? "rgba(110,235,255,0.26)" : "rgba(130,225,255,0.18)";
            for (let wi = 0; wi < 4; wi++) {
              const side = wi < 2 ? -1 : 1;
              const tier = wi % 2;
              const ang = side * (0.48 + tier * 0.55) + Math.sin(t * 2.2 * phaseSpeed + wi) * 0.14;
              const wx = ex + side * (tier === 0 ? 30 : 36) + Math.cos(t * 1.4 * phaseSpeed + wi) * 3;
              const wy = ey - (tier === 0 ? 48 : 26) + hoverY + Math.sin(t * 2.5 * phaseSpeed + wi) * 3;
              ctx.save();
              ctx.translate(wx, wy);
              ctx.rotate(ang);
              this._drawImgHeight(ctx, sprites.extra.wing, 0, 14, 30);
              ctx.restore();
              eCtx.fillStyle = wingGlow;
              eCtx.beginPath();
              eCtx.arc(wx, wy, 7.5, 0, Math.PI * 2);
              eCtx.fill();
            }
          }

          const img = sprites.enemies[e.type];
          const h = ENEMY_HEIGHT[e.type] || 38;
          ctx.save();
          if (img) {
            this._drawImgHeight(ctx, img, ex, ey + (e.isBoss ? 6 : 4) - hoverY, h, e.facingLeft && !e.isBoss, e.squashX || 1, e.squashY || 1, 0);
          }
          if (e.hitFlash > 0) {
            ctx.globalCompositeOperation = "lighter";
            ctx.fillStyle = "rgba(255,255,255,0.65)";
            ctx.beginPath();
            ctx.ellipse(ex, ey - h * 0.45, h * 0.34, h * 0.42, 0, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();

          // Subtle emissive boss/wisp/ember glow cores (never washes out pixel armor!)
          if (isArchon) {
            const pCol = e.phase === 3 ? "rgba(255,112,245,0.28)" : e.phase === 2 ? "rgba(110,235,255,0.28)" : "rgba(124,232,255,0.18)";
            eCtx.fillStyle = pCol;
            eCtx.beginPath();
            eCtx.arc(ex, ey - 38 - hoverY, e.shielded ? 24 : 13, 0, Math.PI * 2);
            eCtx.fill();
            if (e.shielded) {
              ctx.strokeStyle = "rgba(130,240,255,0.88)";
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(ex, ey - 34 - hoverY, 34, 0, Math.PI * 2);
              ctx.stroke();
            }
          } else if (e.type === "wisp" || e.type === "golem") {
            eCtx.fillStyle = e.type === "wisp" ? "rgba(176,102,255,0.34)" : "rgba(78,230,255,0.24)";
            eCtx.beginPath();
            eCtx.arc(ex, ey - 18 - hoverY, 10, 0, Math.PI * 2);
            eCtx.fill();
          } else if (e.type === "ember_knight") {
            eCtx.fillStyle = "rgba(255,120,40,0.22)";
            eCtx.beginPath();
            eCtx.arc(ex + (e.facingLeft ? -12 : 12), ey - 18, 10, 0, Math.PI * 2);
            eCtx.fill();
          }

          if (!e.isBoss && e.hp < e.maxHp) {
            const bw = 24;
            const bx = ex - bw / 2;
            const by = ey - h - 6;
            ctx.fillStyle = "rgba(16,12,24,0.88)";
            ctx.fillRect(bx - 1, by - 1, bw + 2, 4.5);
            ctx.fillStyle = e.slowTimer > 0 ? "#7CEBFF" : "#FF5E6C";
            ctx.fillRect(bx, by, Math.max(0, bw * (e.hp / e.maxHp)), 2.5);
          }
        },
      });
    }

    // Bouncing physical shatter debris (terracotta urn shards, crystal shards, golden stars)
    for (const db of world.debris || []) {
      drawList.push({
        y: db.y,
        draw: () => {
          const dx = db.x + ox;
          const dy = db.y + oy;
          const a = Math.min(1, (db.life / db.maxLife) * 1.8);
          ctx.fillStyle = "rgba(0,0,0,0.28)";
          ctx.globalAlpha = a;
          ctx.fillRect(dx - db.size * 0.4, dy, db.size * 0.8, 1.4);
          ctx.save();
          ctx.translate(dx, dy - db.z);
          ctx.rotate(db.rot);
          ctx.fillStyle = db.color;
          ctx.fillRect(-db.size / 2, -db.size / 2, db.size, db.size * 0.72);
          ctx.restore();
          if (db.emissive) {
            eCtx.fillStyle = db.color;
            eCtx.globalAlpha = a * 0.7;
            eCtx.fillRect(dx - db.size / 2, dy - db.z - db.size / 2, db.size, db.size);
            eCtx.globalAlpha = 1;
          }
          ctx.globalAlpha = 1;
        },
      });
    }

    drawList.sort((a, b) => a.y - b.y);
    for (const item of drawList) item.draw();

    // 5. Tapered multi-layer crescent blade smears, shockwaves, branching lightning, projectiles, particles
    for (const s of world.slashArcs) {
      const pct = s.life / s.maxLife;
      const startA = s.reverse ? s.angle + s.arc * 0.48 : s.angle - s.arc * 0.48;
      const endA = s.reverse ? s.angle - s.arc * 0.48 : s.angle + s.arc * 0.48;
      ctx.save();
      eCtx.save();
      ctx.globalAlpha = pct;
      eCtx.globalAlpha = pct * 0.92;
      drawCrescentSmear(eCtx, s.x + ox, s.y + oy - 6, s.radius * 0.88, startA, endA, (s.charged ? 14 : 9) * pct + 2, s.color);
      drawCrescentSmear(ctx, s.x + ox, s.y + oy - 6, s.radius * 0.88, startA, endA, (s.charged ? 11 : 7) * pct + 1.5, s.color);
      drawCrescentSmear(ctx, s.x + ox, s.y + oy - 6, s.radius * 0.92, startA, endA, (s.charged ? 4.5 : 3.2) * pct + 0.8, "#FFFFFF");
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
      eCtx.globalAlpha = a * 0.85;
      eCtx.lineWidth = 4.2 * a + 1;
      eCtx.beginPath();
      eCtx.ellipse(sw.x + ox, sw.y + oy, sw.r, sw.r * 0.78, 0, 0, Math.PI * 2);
      eCtx.stroke();
      ctx.globalAlpha = 1;
      eCtx.globalAlpha = 1;
    }

    // 5-segment branching jagged lightning!
    for (const b of world.bolts) {
      const segs = 5;
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const k = i / segs;
        const jx = i === 0 || i === segs ? 0 : (Math.random() - 0.5) * 14;
        const jy = i === 0 || i === segs ? 0 : (Math.random() - 0.5) * 14;
        pts.push({ x: b.x1 + (b.x2 - b.x1) * k + jx + ox, y: b.y1 + (b.y2 - b.y1) * k + jy + oy });
      }
      ctx.strokeStyle = "#FFFFFF";
      eCtx.strokeStyle = b.color;
      ctx.lineWidth = 1.6;
      eCtx.lineWidth = 4.2;
      ctx.beginPath();
      eCtx.beginPath();
      pts.forEach((pt, idx) => {
        if (idx === 0) { ctx.moveTo(pt.x, pt.y); eCtx.moveTo(pt.x, pt.y); }
        else { ctx.lineTo(pt.x, pt.y); eCtx.lineTo(pt.x, pt.y); }
      });
      ctx.stroke();
      eCtx.stroke();
    }

    for (const pr of world.projectiles) {
      const px_ = pr.x + ox;
      const py_ = pr.y + oy;
      const ang = pr.angle ?? Math.atan2(pr.vy, pr.vx);

      if (pr.kind === "arrow") {
        ctx.save();
        ctx.translate(px_, py_);
        ctx.rotate(ang);
        // Emerald wind trail
        const tg = ctx.createLinearGradient(-18, 0, 4, 0);
        tg.addColorStop(0, "rgba(124,255,158,0)");
        tg.addColorStop(1, "rgba(124,255,158,0.68)");
        ctx.fillStyle = tg;
        ctx.fillRect(-18, -1.5, 22, 3);
        // Wooden/gold shaft + feathered fletching + cyan arrowhead
        ctx.fillStyle = "#593A22";
        ctx.fillRect(-10, -1, 14, 2);
        ctx.fillStyle = "#E8FFF0";
        ctx.fillRect(-11, -3, 3.5, 1.8);
        ctx.fillRect(-11, 1.2, 3.5, 1.8);
        ctx.fillStyle = "#9CFFC0";
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(2, -3.2);
        ctx.lineTo(2, 3.2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        eCtx.save();
        eCtx.translate(px_, py_);
        eCtx.rotate(ang);
        eCtx.fillStyle = "rgba(124,255,158,0.5)";
        eCtx.fillRect(-12, -2, 19, 4);
        eCtx.restore();
      } else if (pr.kind === "starshot") {
        ctx.save();
        ctx.translate(px_, py_);
        ctx.rotate(ang);
        const sg = ctx.createLinearGradient(-28, 0, 10, 0);
        sg.addColorStop(0, "rgba(255,232,102,0)");
        sg.addColorStop(0.6, "rgba(124,238,255,0.65)");
        sg.addColorStop(1, "#FFFFFF");
        ctx.fillStyle = sg;
        ctx.fillRect(-28, -3.2, 36, 6.4);
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(0, -6.5);
        ctx.lineTo(-4, 0);
        ctx.lineTo(0, 6.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        eCtx.save();
        eCtx.translate(px_, py_);
        eCtx.rotate(ang);
        eCtx.fillStyle = "rgba(255,224,96,0.62)";
        eCtx.beginPath();
        eCtx.ellipse(-4, 0, 18, 6.5, 0, 0, Math.PI * 2);
        eCtx.fill();
        eCtx.restore();
      } else if (pr.kind === "fireball") {
        const flick = 0.88 + 0.16 * Math.sin(t * 28 + pr.x);
        ctx.save();
        ctx.translate(px_, py_);
        ctx.rotate(ang);
        // Blazing trailing tail
        const fg = ctx.createLinearGradient(-pr.radius * 3.1, 0, pr.radius, 0);
        fg.addColorStop(0, "rgba(255,90,24,0)");
        fg.addColorStop(0.55, "rgba(255,112,34,0.72)");
        fg.addColorStop(1, pr.color || "#FF9B54");
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.ellipse(-pr.radius * 0.9, 0, pr.radius * 2.2, pr.radius * 0.85, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pr.color || "#FF8438";
        ctx.beginPath();
        ctx.arc(0, 0, pr.radius * flick, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#FFF5D6";
        ctx.beginPath();
        ctx.arc(1, 0, pr.radius * 0.52, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        eCtx.fillStyle = hexToRgba(pr.color || "#FF8C3A", 0.52);
        eCtx.beginPath();
        eCtx.arc(px_, py_, pr.radius * 2.0, 0, Math.PI * 2);
        eCtx.fill();
      } else if (pr.kind === "crescent") {
        ctx.save();
        ctx.translate(px_, py_);
        ctx.rotate(ang);
        drawCrescentSmear(ctx, -4, 0, pr.radius * 1.9, -1.05, 1.05, 5.2, pr.color || "#FF9F5A");
        drawCrescentSmear(ctx, -3, 0, pr.radius * 1.9, -0.9, 0.9, 2.4, "#FFFFFF");
        ctx.restore();

        eCtx.save();
        eCtx.translate(px_, py_);
        eCtx.rotate(ang);
        drawCrescentSmear(eCtx, -4, 0, pr.radius * 1.95, -1.1, 1.1, 6.5, pr.color || "#FF9F5A");
        eCtx.restore();
      } else {
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(px_, py_, pr.radius, 0, Math.PI * 2);
        ctx.fill();
        eCtx.fillStyle = pr.color;
        eCtx.beginPath();
        eCtx.arc(px_, py_, pr.radius * 2.1, 0, Math.PI * 2);
        eCtx.fill();
      }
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

    // 6. Deeper chiaroscuro colored lightmap pass
    lCtx.globalCompositeOperation = "source-over";
    lCtx.clearRect(0, 0, VIEW_W, VIEW_H);
    lCtx.fillStyle = hexToRgba(biome.ambientColor, Math.min(0.62, biome.ambientAlpha + 0.08));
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

    carveLight(p.x + ox, p.y + oy - 10, 108, 0.96);
    for (const pr of level.props) {
      if (pr.light) {
        const flick = 0.92 + 0.08 * Math.sin(t * 7 + pr.x);
        carveLight(pr.x + ox, pr.y + oy - 18, pr.light.r * 1.08 * flick, pr.light.intensity);
      }
    }
    for (const cr of level.crystals) {
      if (cr.alive) carveLight(cr.x + ox, cr.y + oy - 10, 84, 0.96);
    }
    for (const pr of world.projectiles) {
      if (pr.kind === "fireball" || pr.kind === "starshot" || pr.kind === "crescent") {
        carveLight(pr.x + ox, pr.y + oy, pr.kind === "starshot" ? 68 : 58, 0.85);
      }
    }
    ctx.drawImage(this.lightCanvas, 0, 0, VIEW_W, VIEW_H);

    // Warm/cool colored bounce tint on floor around lights & blazing projectiles
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const pr of level.props) {
      if (!pr.light) continue;
      const g = ctx.createRadialGradient(pr.x + ox, pr.y + oy - 12, 2, pr.x + ox, pr.y + oy - 12, pr.light.r * 0.72);
      g.addColorStop(0, hexToRgba(pr.light.color, 0.16));
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pr.x + ox, pr.y + oy - 12, pr.light.r * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const pr of world.projectiles) {
      if (pr.kind !== "fireball" && pr.kind !== "starshot" && pr.kind !== "crescent") continue;
      const rad = pr.kind === "fireball" ? 42 : 34;
      const g = ctx.createRadialGradient(pr.x + ox, pr.y + oy, 2, pr.x + ox, pr.y + oy, rad);
      g.addColorStop(0, hexToRgba(pr.color || "#FF9B54", 0.18));
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pr.x + ox, pr.y + oy, rad, 0, Math.PI * 2);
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
        grad.addColorStop(0, `rgba(${col},0.095)`);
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
      ctx.globalAlpha = 0.62;
      ctx.fillRect(mx, my, m.size, m.size);
      eCtx.fillStyle = moteColor;
      eCtx.globalAlpha = 0.48;
      eCtx.fillRect(mx, my, m.size, m.size);
    }
    ctx.globalAlpha = 1;
    eCtx.globalAlpha = 1;

    // 8b. Subtle foreground parallax edge silhouettes (1.22x drift, never obscures combat!)
    ctx.save();
    const pxOff = -(camX - VIEW_W / 2) * 0.08;
    ctx.fillStyle = biome.id === "ruins" ? "rgba(18,32,20,0.48)" : biome.id === "foundry" ? "rgba(18,10,10,0.52)" : "rgba(10,10,24,0.42)";
    if (biome.id === "ruins" || biome.id === "shrine") {
      // Soft overhanging corner canopy / bamboo tips
      ctx.beginPath();
      ctx.ellipse(-8 + pxOff * 0.3, 12, 48, 22, 0.3, 0, Math.PI * 2);
      ctx.ellipse(VIEW_W + 10 + pxOff * 0.3, 10, 52, 22, -0.35, 0, Math.PI * 2);
      ctx.fill();
    } else if (biome.id === "cavern") {
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(36, 0); ctx.lineTo(14, 24); ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(VIEW_W, 0); ctx.lineTo(VIEW_W - 42, 0); ctx.lineTo(VIEW_W - 18, 28); ctx.closePath(); ctx.fill();
    } else if (biome.id === "foundry") {
      ctx.fillRect(14 + pxOff * 0.2, 0, 3, 28);
      ctx.fillRect(VIEW_W - 22 + pxOff * 0.2, 0, 3, 34);
    }
    ctx.restore();

    // 9. Crisp damage/status popups
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const pp of world.popups) {
      const a = Math.min(1, (pp.life / pp.maxLife) * 1.4);
      ctx.globalAlpha = a;
      ctx.font = `800 ${Math.round(9 * pp.scale)}px system-ui, sans-serif`;
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = "#120C1C";
      ctx.strokeText(pp.text, Math.round(pp.x + ox), Math.round(pp.y + oy));
      ctx.fillStyle = pp.color;
      ctx.fillText(pp.text, Math.round(pp.x + ox), Math.round(pp.y + oy));
    }
    ctx.globalAlpha = 1;
  }
}
