// Procedural hi-bit pixel-art sprite, prop, and 2.5D tileset baker (canvas-based).
// Crisp 1px dark outlines, 3-tone shading, and specular rims — zero flat rectangles.

import { TILE, BIOMES } from "./constants.js";

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  return { c, ctx };
}

function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function ell(ctx, cx, cy, rx, ry, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function outlineCanvas(src, outlineColor = "#14101C") {
  const { c, ctx } = makeCanvas(src.width, src.height);
  const offsets = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  const mask = makeCanvas(src.width, src.height);
  mask.ctx.drawImage(src, 0, 0);
  mask.ctx.globalCompositeOperation = "source-in";
  mask.ctx.fillStyle = outlineColor;
  mask.ctx.fillRect(0, 0, src.width, src.height);

  for (const [ox, oy] of offsets) {
    ctx.drawImage(mask.c, ox, oy);
  }
  ctx.drawImage(src, 0, 0);
  return c;
}

function bakeTileVariant(biome, kind, variant) {
  const { c, ctx } = makeCanvas(TILE, TILE);
  const rng = (n) => {
    const s = Math.sin((variant + 1) * 127.1 + n * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };

  if (kind === "floor") {
    px(ctx, 0, 0, TILE, TILE, biome.floorBase);
    // Soft seamless irregular flagstone variation (no hard grid borders!)
    const slabs = [
      [0, 0, 14, 12],
      [14, 0, 10, 12],
      [0, 12, 9, 12],
      [9, 12, 15, 12],
    ];
    slabs.forEach(([sx, sy, sw, sh], idx) => {
      const r = rng(idx * 11 + 3);
      if (r > 0.58) {
        px(ctx, sx, sy, sw, sh, biome.floorAlt);
      } else if (r < 0.18) {
        px(ctx, sx, sy, sw, sh, biome.floorAccent);
        ctx.globalAlpha = 0.25;
        px(ctx, sx, sy, sw, sh, biome.floorBase);
        ctx.globalAlpha = 1;
      }
      // Subtle 1px highlight on top & ultra-soft mortar seam
      px(ctx, sx + 1, sy, sw - 2, 1, "rgba(255,255,255,0.06)");
      px(ctx, sx, sy + sh - 1, sw, 1, "rgba(0,0,0,0.08)");
      px(ctx, sx + sw - 1, sy, 1, sh, "rgba(0,0,0,0.06)");
    });

    // Organic biome accents (only on some variants for natural rhythm)
    if (biome.id === "ruins") {
      if (variant === 0) {
        px(ctx, 3, 5, 5, 2, "#4F7D43");
        px(ctx, 4, 4, 3, 2, "#73A659");
        px(ctx, 16, 17, 4, 2, "#4C7540");
      } else if (variant === 2) {
        px(ctx, 7, 14, 2, 2, "#6E9B56");
        px(ctx, 18, 4, 1, 2, "#FFE37A"); // wildflower speck
      }
    } else if (biome.id === "shrine") {
      if (variant === 1) {
        px(ctx, 5, 8, 2, 1, "#FFB3CE");
        px(ctx, 16, 16, 2, 2, "#FF99C0");
      } else if (variant === 3) {
        px(ctx, 12, 5, 2, 1, "#FFD0E2");
      }
    } else if (biome.id === "cavern") {
      if (variant === 2) {
        px(ctx, 8, 7, 2, 2, "#4EE6FF");
        px(ctx, 16, 16, 1, 2, "#B378FF");
      } else if (variant === 0) {
        px(ctx, 14, 9, 4, 1, "rgba(78,230,255,0.22)");
      }
    } else if (biome.id === "foundry") {
      if (variant === 1) {
        px(ctx, 5, 14, 5, 1, "#1C1313");
        px(ctx, 8, 15, 3, 1, "#A8421B");
      } else if (variant === 3) {
        px(ctx, 15, 6, 4, 1, "rgba(255,140,42,0.24)");
      }
    } else if (biome.id === "sanctum") {
      px(ctx, 0, 0, TILE, 1, "rgba(255,217,119,0.14)");
      if (variant === 0) {
        px(ctx, 10, 10, 4, 4, "rgba(255,217,119,0.15)");
      }
    }
    // Delicate natural pebble/grain noise
    for (let i = 0; i < 8; i++) {
      const gx = Math.floor(rng(20 + i) * (TILE - 2));
      const gy = Math.floor(rng(40 + i) * (TILE - 2));
      px(ctx, gx, gy, 1, 1, i % 2 === 0 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.07)");
    }
  } else if (kind === "wallTop") {
    px(ctx, 0, 0, TILE, TILE, biome.wallTop);
    px(ctx, 1, 1, TILE - 2, TILE - 3, biome.wallTop);
    px(ctx, 0, 0, TILE, 2, biome.wallTrim);
    px(ctx, 0, TILE - 2, TILE, 2, "rgba(0,0,0,0.28)");
    for (let i = 0; i < 4; i++) {
      px(ctx, Math.floor(rng(i + 3) * 18) + 2, Math.floor(rng(i + 9) * 16) + 3, 3, 2, "rgba(255,255,255,0.07)");
    }
  } else if (kind === "wallFace") {
    px(ctx, 0, 0, TILE, 16, biome.wallFace);
    // Stone masonry courses on vertical cliff front
    px(ctx, 0, 0, TILE, 2, biome.wallTrim);
    px(ctx, 0, 2, TILE, 1, "rgba(255,255,255,0.15)");
    px(ctx, 0, 7, TILE, 1, "rgba(0,0,0,0.35)");
    px(ctx, 11, 2, 1, 5, "rgba(0,0,0,0.32)");
    px(ctx, 6, 8, 1, 6, "rgba(0,0,0,0.32)");
    px(ctx, 18, 8, 1, 6, "rgba(0,0,0,0.32)");
    if (biome.id === "ruins") {
      // Hanging moss vines
      px(ctx, 3, 2, 2, 6, "#628E4E");
      px(ctx, 4, 8, 1, 4, "#4E743D");
      px(ctx, 19, 2, 2, 5, "#6E9D57");
    } else if (biome.id === "cavern") {
      px(ctx, 7, 5, 2, 4, "#4EE6FF");
      px(ctx, 15, 9, 2, 3, "#A36BFF");
    } else if (biome.id === "foundry") {
      px(ctx, 4, 6, 5, 1, "#FF6E24");
      px(ctx, 16, 11, 4, 1, "#FF9136");
    } else if (biome.id === "sanctum") {
      px(ctx, 10, 4, 4, 8, "#FFD977");
      px(ctx, 11, 5, 2, 6, "#494366");
    }
    px(ctx, 0, 14, TILE, 2, "rgba(0,0,0,0.45)");
  } else if (kind === "bridge") {
    px(ctx, 0, 0, TILE, TILE, "#6E4B32");
    for (let y = 0; y < TILE; y += 6) {
      px(ctx, 0, y, TILE, 5, y % 12 === 0 ? "#855C3D" : "#7A5236");
      px(ctx, 0, y, TILE, 1, "#A67752");
      px(ctx, 0, y + 5, TILE, 1, "#3A2416");
    }
    // Iron rivets
    px(ctx, 3, 2, 1, 1, "#2A2220");
    px(ctx, 20, 2, 1, 1, "#2A2220");
    px(ctx, 3, 14, 1, 1, "#2A2220");
    px(ctx, 20, 14, 1, 1, "#2A2220");
  }
  return c;
}

function bakeHeroFrame(dir, frameIdx, pose) {
  const { c, ctx } = makeCanvas(32, 32);
  const bob = pose === "run" ? (frameIdx % 2 === 0 ? -1 : 1) : frameIdx === 1 ? -1 : 0;
  const legSwing = pose === "run" ? Math.round(Math.sin(frameIdx * Math.PI * 0.65) * 3) : 0;
  const facingBack = dir === "up";
  const facingLeft = dir === "left";

  // Flowing crimson-amber cloak behind body
  const cloakWave = pose === "run" ? (frameIdx % 2 === 0 ? 1 : -1) : 0;
  px(ctx, 10 - (facingLeft ? -2 : 2) + cloakWave, 14 + bob, 12, 11, "#9B253A");
  px(ctx, 11 - (facingLeft ? -1 : 1) + cloakWave, 15 + bob, 10, 9, "#C93949");
  px(ctx, 11 + cloakWave, 22 + bob, 10, 2, "#E8A64B"); // gold hem trim

  // Boots / legs
  px(ctx, 12 + legSwing, 23, 3, 5, "#2F2B3E");
  px(ctx, 17 - legSwing, 23, 3, 5, "#2F2B3E");
  px(ctx, 12 + legSwing, 26, 3, 2, "#1E1929");
  px(ctx, 17 - legSwing, 26, 3, 2, "#1E1929");

  // Armored tunic torso
  px(ctx, 11, 14 + bob, 10, 10, "#4E5B75");
  px(ctx, 12, 15 + bob, 8, 7, "#6E7F9E");
  px(ctx, 12, 15 + bob, 8, 2, "#9CB1CF"); // specular shoulder rim
  px(ctx, 11, 20 + bob, 10, 2, "#C88A38"); // belt
  px(ctx, 15, 20 + bob, 2, 2, "#FFE37F"); // buckle

  // Head & Wayfarer helm
  px(ctx, 11, 6 + bob, 10, 9, "#3D465E");
  px(ctx, 12, 5 + bob, 8, 8, "#8396B5");
  px(ctx, 13, 5 + bob, 6, 2, "#C4D6F2"); // helm highlight
  // Crest plume
  px(ctx, 15 + cloakWave * 0.5, 2 + bob, 3, 4, "#D9454E");
  px(ctx, 16 + cloakWave * 0.5, 1 + bob, 2, 2, "#FFB057");

  if (!facingBack) {
    // Face visor shadow + glowing cyan eyes
    px(ctx, 12, 10 + bob, 8, 4, "#1C1728");
    const ex = dir === "left" ? 12 : dir === "right" ? 16 : 13;
    px(ctx, ex, 11 + bob, 2, 2, "#75F2FF");
    if (dir === "down") px(ctx, 17, 11 + bob, 2, 2, "#75F2FF");
  } else {
    // Rear cloak mantle across shoulders
    px(ctx, 10, 13 + bob, 12, 8, "#B83044");
    px(ctx, 11, 13 + bob, 10, 2, "#F2B65A");
  }

  // Runic broadsword
  if (pose === "charge") {
    px(ctx, 21, 5 + bob, 3, 14, "#7CEEFF");
    px(ctx, 22, 6 + bob, 1, 12, "#FFFFFF");
    px(ctx, 19, 17 + bob, 7, 2, "#FFD264");
  } else if (pose === "attack") {
    px(ctx, 20, 14 + bob, 10, 3, "#A8F6FF");
    px(ctx, 22, 15 + bob, 8, 1, "#FFFFFF");
    px(ctx, 19, 13 + bob, 2, 5, "#FFD264");
  } else {
    const sx = facingLeft ? 7 : 22;
    px(ctx, sx, 11 + bob, 2, 12, "#8AC9E6");
    px(ctx, sx, 11 + bob, 1, 10, "#E4F9FF");
    px(ctx, sx - 1, 21 + bob, 4, 2, "#E8A64B");
  }

  return outlineCanvas(c, "#14101C");
}

function bakeEnemy(type, frameIdx = 0) {
  const isBoss = type === "stone_warden" || type === "astral_archon";
  const size = type === "astral_archon" ? 72 : type === "stone_warden" ? 60 : 34;
  const { c, ctx } = makeCanvas(size, size);
  const bob = frameIdx % 2 === 0 ? 0 : -1.5;

  if (type === "sentinel") {
    // Mossy stone guardian with glowing amber eye & tower shield
    px(ctx, 10, 10 + bob, 14, 15, "#5A6B58");
    px(ctx, 11, 9 + bob, 12, 5, "#7F9473");
    px(ctx, 12, 13 + bob, 10, 3, "#1D241C");
    px(ctx, 15, 14 + bob, 4, 2, "#FFD357");
    px(ctx, 6, 13 + bob, 6, 12, "#3E4A40"); // shield
    px(ctx, 7, 14 + bob, 4, 10, "#6E856A");
    px(ctx, 12, 24, 4, 5, "#3E4A40");
    px(ctx, 18, 24, 4, 5, "#3E4A40");
  } else if (type === "lancer") {
    // Agile bone/iron stalker with glowing cyan spear
    px(ctx, 12, 8 + bob, 10, 8, "#DDD6C5");
    px(ctx, 13, 12 + bob, 2, 2, "#FF6347");
    px(ctx, 19, 12 + bob, 2, 2, "#FF6347");
    px(ctx, 11, 16 + bob, 12, 9, "#484152");
    px(ctx, 12, 17 + bob, 10, 2, "#7C708A");
    px(ctx, 13, 25, 3, 4, "#2F2A38");
    px(ctx, 18, 25, 3, 4, "#2F2A38");
    px(ctx, 22, 6 + bob, 2, 22, "#754E33");
    px(ctx, 21, 3 + bob, 4, 5, "#8EF2FF");
  } else if (type === "ronin") {
    // Shadow Ronin wearing wide kasa hat & violet scarf
    px(ctx, 6, 7 + bob, 22, 4, "#2F223D");
    px(ctx, 10, 4 + bob, 14, 4, "#4A365E");
    px(ctx, 12, 11 + bob, 10, 4, "#15101F");
    px(ctx, 13, 12 + bob, 2, 1, "#FF6EFF");
    px(ctx, 19, 12 + bob, 2, 1, "#FF6EFF");
    px(ctx, 11, 15 + bob, 12, 10, "#2A203A");
    px(ctx, 10, 15 + bob, 14, 3, "#A33EE6"); // glowing scarf
    px(ctx, 4 - (frameIdx % 2), 16 + bob, 7, 3, "#C65CFF");
    px(ctx, 12, 25, 3, 4, "#1E162B");
    px(ctx, 19, 25, 3, 4, "#1E162B");
    px(ctx, 22, 10 + bob, 2, 16, "#E0B3FF"); // katana
  } else if (type === "onmyoji") {
    // Floating shrine caster with glowing lantern talismans
    const hover = Math.sin(frameIdx * Math.PI) * 2;
    px(ctx, 11, 14 + hover, 12, 13, "#7A2838");
    px(ctx, 12, 14 + hover, 10, 4, "#D94F5E");
    px(ctx, 13, 6 + hover, 8, 8, "#EEDCC5");
    px(ctx, 11, 3 + hover, 12, 4, "#241D36");
    px(ctx, 14, 9 + hover, 2, 2, "#FF5E5E");
    px(ctx, 18, 9 + hover, 2, 2, "#FF5E5E");
    // Floating talisman papers
    px(ctx, 5, 10 - hover, 3, 6, "#FFE89E");
    px(ctx, 26, 12 + hover, 3, 6, "#FFE89E");
  } else if (type === "golem") {
    // Heavy Crystal Golem with glowing cyan heart core
    px(ctx, 8, 9 + bob, 18, 16, "#344166");
    px(ctx, 10, 7 + bob, 14, 6, "#55689E");
    px(ctx, 13, 13 + bob, 8, 7, "#1A223B");
    px(ctx, 14, 14 + bob, 6, 5, "#4EE6FF");
    px(ctx, 15, 15 + bob, 4, 3, "#FFFFFF");
    px(ctx, 5, 13 + bob, 4, 10, "#4B5D91");
    px(ctx, 25, 13 + bob, 4, 10, "#4B5D91");
    px(ctx, 10, 25, 5, 5, "#28324F");
    px(ctx, 19, 25, 5, 5, "#28324F");
  } else if (type === "wisp") {
    // Void Wisp — luminous levitating core & orbiting shards
    const hover = frameIdx % 2 === 0 ? -1 : 1;
    ell(ctx, 17, 16 + hover, 7, 8, "#472B8A");
    ell(ctx, 17, 16 + hover, 5, 6, "#9A5EFF");
    ell(ctx, 17, 15 + hover, 3, 3, "#FFFFFF");
    px(ctx, 7, 12 - hover, 3, 3, "#5EEFFF");
    px(ctx, 24, 18 + hover, 3, 3, "#5EEFFF");
  } else if (type === "ember_knight") {
    // Obsidian Flame Knight with blazing greatsword
    px(ctx, 10, 7 + bob, 14, 9, "#2A2024");
    px(ctx, 12, 6 + bob, 10, 3, "#543B40");
    px(ctx, 12, 11 + bob, 10, 2, "#FF6E24");
    px(ctx, 9, 15 + bob, 16, 11, "#3A2729");
    px(ctx, 11, 16 + bob, 12, 3, "#FF9A3E");
    px(ctx, 12, 26, 4, 4, "#23191B");
    px(ctx, 18, 26, 4, 4, "#23191B");
    px(ctx, 25, 4 + bob, 4, 21, "#FF7A28");
    px(ctx, 26, 5 + bob, 2, 18, "#FFE37F");
  } else if (type === "stone_warden") {
    // Stage 1 Boss — horned moss-stone colossus
    px(ctx, 14, 14 + bob, 32, 28, "#4D5E49");
    px(ctx, 16, 12 + bob, 28, 10, "#758A69");
    // Moss shoulder pads & crown horns
    px(ctx, 8, 16 + bob, 10, 14, "#617857");
    px(ctx, 42, 16 + bob, 10, 14, "#617857");
    px(ctx, 13, 6 + bob, 5, 8, "#C7C2A8");
    px(ctx, 42, 6 + bob, 5, 8, "#C7C2A8");
    // Glowing core face
    px(ctx, 21, 20 + bob, 18, 8, "#1E241C");
    px(ctx, 24, 22 + bob, 12, 4, "#FFAE3A");
    px(ctx, 26, 23 + bob, 8, 2, "#FFF3B0");
    // Halberd
    px(ctx, 50, 4 + bob, 3, 44, "#4A3528");
    px(ctx, 46, 6 + bob, 11, 12, "#8EA39B");
    px(ctx, 53, 8 + bob, 3, 8, "#E3F6EE");
    // Legs
    px(ctx, 17, 42, 10, 12, "#394537");
    px(ctx, 33, 42, 10, 12, "#394537");
  } else if (type === "astral_archon") {
    // Stage 5 Final Boss — 3-Phase Celestial Seraph with floating wing-blades
    const wingY = Math.sin(frameIdx * Math.PI) * 3;
    // Outer wing blades
    px(ctx, 4, 16 + wingY, 18, 8, "#4B4380");
    px(ctx, 6, 18 + wingY, 14, 4, "#7CE8FF");
    px(ctx, 50, 16 - wingY, 18, 8, "#4B4380");
    px(ctx, 52, 18 - wingY, 14, 4, "#7CE8FF");
    px(ctx, 8, 30 - wingY, 14, 6, "#5C4799");
    px(ctx, 50, 30 + wingY, 14, 6, "#5C4799");
    // Halo crown
    ell(ctx, 36, 16 + bob, 14, 6, "rgba(255,217,119,0.9)");
    ell(ctx, 36, 16 + bob, 10, 4, "#181330");
    // Celestial armored torso
    px(ctx, 24, 16 + bob, 24, 28, "#3B345E");
    px(ctx, 26, 18 + bob, 20, 22, "#6E65A3");
    px(ctx, 28, 18 + bob, 16, 4, "#D7D2F7");
    // Glowing chest crystal
    px(ctx, 31, 24 + bob, 10, 12, "#191333");
    px(ctx, 33, 26 + bob, 6, 8, "#7CE8FF");
    px(ctx, 34, 28 + bob, 4, 4, "#FFFFFF");
    // Floating lower robe spikes
    px(ctx, 26, 44 + bob, 6, 16, "#2F284F");
    px(ctx, 34, 46 + bob, 4, 18, "#FFD977");
    px(ctx, 40, 44 + bob, 6, 16, "#2F284F");
  }

  return outlineCanvas(c, isBoss ? "#0E0A16" : "#14101C");
}

function bakeProp(kind) {
  if (kind === "pillar") {
    const { c, ctx } = makeCanvas(28, 44);
    px(ctx, 6, 4, 16, 36, "#5C6358");
    px(ctx, 7, 5, 6, 34, "#7F8A77");
    px(ctx, 18, 5, 3, 34, "#3F453D");
    px(ctx, 4, 2, 20, 5, "#8E9C82");
    px(ctx, 4, 36, 20, 6, "#495047");
    px(ctx, 8, 12, 5, 3, "#5E8C4D"); // moss patch
    return outlineCanvas(c);
  }
  if (kind === "arch") {
    const { c, ctx } = makeCanvas(96, 56);
    px(ctx, 4, 12, 16, 42, "#5E685C");
    px(ctx, 76, 12, 16, 42, "#5E685C");
    px(ctx, 2, 4, 92, 12, "#7C8A77");
    px(ctx, 4, 6, 88, 3, "#A5B59B");
    px(ctx, 20, 14, 56, 6, "#4C564A");
    // Decorative keystone
    px(ctx, 43, 4, 10, 15, "#9BA892");
    return outlineCanvas(c);
  }
  if (kind === "torii") {
    const { c, ctx } = makeCanvas(96, 60);
    px(ctx, 14, 14, 10, 44, "#9E262E");
    px(ctx, 72, 14, 10, 44, "#9E262E");
    px(ctx, 14, 48, 10, 10, "#2B272E");
    px(ctx, 72, 48, 10, 10, "#2B272E");
    px(ctx, 2, 5, 92, 7, "#241F26"); // dark curved cap
    px(ctx, 6, 11, 84, 6, "#C9343E");
    px(ctx, 10, 22, 76, 5, "#B02A34");
    px(ctx, 44, 13, 8, 11, "#E8BA54"); // shrine plaque
    return outlineCanvas(c);
  }
  if (kind === "brazier") {
    const { c, ctx } = makeCanvas(24, 34);
    px(ctx, 6, 18, 12, 12, "#423B40");
    px(ctx, 4, 14, 16, 5, "#6E5A4F");
    px(ctx, 5, 13, 14, 2, "#8F7768");
    // glowing coals
    px(ctx, 7, 11, 10, 3, "#FF6E24");
    px(ctx, 9, 9, 6, 3, "#FFD357");
    return outlineCanvas(c);
  }
  if (kind === "lantern") {
    const { c, ctx } = makeCanvas(22, 40);
    px(ctx, 9, 14, 4, 24, "#593E2F");
    px(ctx, 5, 34, 12, 4, "#3F2B21");
    px(ctx, 4, 6, 14, 10, "#FFCC66");
    px(ctx, 6, 8, 10, 6, "#FFF2B2");
    px(ctx, 2, 4, 18, 3, "#2E252A");
    px(ctx, 6, 2, 10, 2, "#4A3B42");
    return outlineCanvas(c);
  }
  if (kind === "tree") {
    const { c, ctx } = makeCanvas(44, 52);
    px(ctx, 18, 28, 8, 20, "#593C2A");
    px(ctx, 19, 28, 3, 20, "#75503A");
    ell(ctx, 22, 22, 17, 14, "#3B6B44");
    ell(ctx, 17, 18, 12, 10, "#548F55");
    ell(ctx, 27, 19, 11, 9, "#487E4C");
    ell(ctx, 21, 12, 9, 7, "#76B867");
    return outlineCanvas(c);
  }
  if (kind === "bamboo") {
    const { c, ctx } = makeCanvas(34, 54);
    for (const [bx, w, h] of [[8, 4, 48], [16, 5, 52], [24, 4, 44]]) {
      px(ctx, bx, 52 - h, w, h, "#3B6B47");
      px(ctx, bx + 1, 52 - h, 2, h, "#5E9E63");
      for (let y = 52 - h + 8; y < 50; y += 9) {
        px(ctx, bx, y, w, 1, "#22422B");
      }
    }
    ell(ctx, 12, 10, 9, 5, "#6AB06C");
    ell(ctx, 24, 14, 9, 5, "#569659");
    return outlineCanvas(c);
  }
  if (kind === "crystal_spire") {
    const { c, ctx } = makeCanvas(28, 42);
    px(ctx, 10, 8, 8, 30, "#2F8FE0");
    px(ctx, 12, 4, 4, 34, "#7CEEFF");
    px(ctx, 13, 6, 2, 20, "#FFFFFF");
    px(ctx, 5, 18, 6, 18, "#6E4BFF");
    px(ctx, 18, 16, 6, 20, "#4EE6FF");
    return outlineCanvas(c);
  }
  if (kind === "obelisk") {
    const { c, ctx } = makeCanvas(28, 48);
    px(ctx, 8, 10, 12, 34, "#4A456E");
    px(ctx, 10, 6, 8, 6, "#6F68A3");
    px(ctx, 12, 3, 4, 4, "#FFD977");
    px(ctx, 12, 16, 4, 18, "#7CE8FF");
    px(ctx, 13, 18, 2, 14, "#FFFFFF");
    px(ctx, 5, 42, 18, 4, "#312C4A");
    return outlineCanvas(c);
  }
  if (kind === "urn") {
    const { c, ctx } = makeCanvas(18, 22);
    ell(ctx, 9, 13, 6, 7, "#9E5D3D");
    ell(ctx, 7, 11, 3, 4, "#C77D56");
    px(ctx, 6, 4, 6, 4, "#7D462B");
    px(ctx, 5, 3, 8, 2, "#D49B6A");
    return outlineCanvas(c);
  }
  // Secret chest
  const { c, ctx } = makeCanvas(24, 22);
  px(ctx, 3, 8, 18, 11, "#70422A");
  px(ctx, 4, 6, 16, 6, "#965836");
  px(ctx, 3, 10, 18, 2, "#FFD264");
  px(ctx, 10, 9, 4, 5, "#FFE88E");
  px(ctx, 4, 5, 16, 2, "#FFD264");
  return outlineCanvas(c);
}

export function createSpriteAtlas() {
  const tiles = {};
  for (const [id, biome] of Object.entries(BIOMES)) {
    tiles[id] = {
      floor: [0, 1, 2, 3].map((v) => bakeTileVariant(biome, "floor", v)),
      wallTop: bakeTileVariant(biome, "wallTop", 0),
      wallFace: bakeTileVariant(biome, "wallFace", 0),
      bridge: bakeTileVariant(biome, "bridge", 0),
    };
  }

  const hero = {};
  for (const dir of ["down", "up", "left", "right"]) {
    hero[dir] = {
      idle: [bakeHeroFrame(dir, 0, "idle"), bakeHeroFrame(dir, 1, "idle")],
      run: [0, 1, 2, 3, 4, 5].map((i) => bakeHeroFrame(dir, i, "run")),
      attack: bakeHeroFrame(dir, 0, "attack"),
      charge: bakeHeroFrame(dir, 0, "charge"),
    };
  }

  const enemyTypes = [
    "sentinel",
    "lancer",
    "ronin",
    "onmyoji",
    "golem",
    "wisp",
    "ember_knight",
    "stone_warden",
    "astral_archon",
  ];
  const enemies = {};
  for (const t of enemyTypes) {
    enemies[t] = [bakeEnemy(t, 0), bakeEnemy(t, 1)];
  }

  const props = {};
  for (const kind of [
    "pillar",
    "arch",
    "torii",
    "brazier",
    "lantern",
    "tree",
    "bamboo",
    "crystal_spire",
    "obelisk",
    "urn",
    "chest",
  ]) {
    props[kind] = bakeProp(kind);
  }

  return { tiles, hero, enemies, props };
}
