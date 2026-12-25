// 2x Hi-Bit tileset baker (48x48 tiles) + Option B 32-bit pixel-art WebP sprite loader
// with full procedural canvas fallback so rendering never breaks even before images resolve.

import { TILE, BIOMES } from "./constants.js";

const TS = TILE * 2; // 48px hi-bit tile resolution (drawn into 24px world units at 2x scale)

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

function bakeTileVariant(biome, kind, variant) {
  const h = kind === "wallFace" ? 32 : TS;
  const { c, ctx } = makeCanvas(TS, h);
  const rng = (n) => {
    const s = Math.sin((variant + 1) * 127.1 + n * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };

  if (kind === "floor") {
    px(ctx, 0, 0, TS, TS, biome.floorBase);
    // Rich irregular sculpted flagstone slabs at 2x pixel density
    const layouts = [
      [[0, 0, 26, 22], [26, 0, 22, 22], [0, 22, 18, 26], [18, 22, 30, 26]],
      [[0, 0, 20, 24], [20, 0, 28, 24], [0, 24, 30, 24], [30, 24, 18, 24]],
      [[0, 0, 30, 20], [30, 0, 18, 20], [0, 20, 14, 28], [14, 20, 20, 28], [34, 20, 14, 28]],
      [[0, 0, 24, 26], [24, 0, 24, 26], [0, 26, 26, 22], [26, 26, 22, 22]],
    ];
    const slabs = layouts[variant & 3];
    slabs.forEach(([sx, sy, sw, sh], idx) => {
      const r = rng(idx * 13 + 5);
      const tone = r > 0.62 ? biome.floorAlt : r < 0.2 ? biome.floorAccent : biome.floorBase;
      px(ctx, sx, sy, sw, sh, tone);
      if (r < 0.2) {
        ctx.globalAlpha = 0.55;
        px(ctx, sx, sy, sw, sh, biome.floorBase);
        ctx.globalAlpha = 1;
      }
      // Subtle top/left lit stone bevel + soft right/bottom mortar
      px(ctx, sx + 1, sy + 1, sw - 3, 2, "rgba(255,255,255,0.06)");
      px(ctx, sx + 1, sy + 1, 2, sh - 3, "rgba(255,255,255,0.04)");
      px(ctx, sx, sy + sh - 2, sw, 2, "rgba(0,0,0,0.09)");
      px(ctx, sx + sw - 2, sy, 2, sh, "rgba(0,0,0,0.07)");
      // Tiny chipped corner crack
      if (r > 0.72) {
        px(ctx, sx + 4, sy + 4, 4, 2, "rgba(0,0,0,0.12)");
        px(ctx, sx + 6, sy + 6, 2, 4, "rgba(0,0,0,0.10)");
      }
    });

    // Rich biome storytelling details
    if (biome.id === "ruins") {
      if (variant === 0 || variant === 2) {
        const mx = variant === 0 ? 6 : 24;
        const my = variant === 0 ? 14 : 30;
        px(ctx, mx, my, 12, 4, "#3E6B38");
        px(ctx, mx + 2, my - 2, 8, 4, "#5D914C");
        px(ctx, mx + 4, my - 2, 4, 2, "#87BD68");
      }
      if (variant === 2) {
        px(ctx, 10, 12, 2, 2, "#FFE37A");
        px(ctx, 12, 10, 2, 2, "#FFF4BA");
        px(ctx, 36, 36, 2, 2, "#FFD264");
      }
    } else if (biome.id === "shrine") {
      if (variant === 1 || variant === 3) {
        px(ctx, 10, 16, 4, 2, "#F5A3C1");
        px(ctx, 12, 18, 2, 2, "#FFD6E6");
        px(ctx, 32, 34, 4, 2, "#E88CAD");
      }
    } else if (biome.id === "cavern") {
      if (variant === 2) {
        px(ctx, 14, 14, 4, 4, "#4EE6FF");
        px(ctx, 15, 15, 2, 2, "#FFFFFF");
        px(ctx, 32, 32, 3, 4, "#A96BFF");
      } else if (variant === 0) {
        px(ctx, 22, 18, 10, 2, "rgba(78,230,255,0.22)");
      }
    } else if (biome.id === "foundry") {
      if (variant === 1) {
        px(ctx, 8, 28, 12, 2, "#1A1111");
        px(ctx, 14, 30, 8, 2, "#B5451B");
        px(ctx, 16, 30, 4, 1, "#FF9A3C");
      } else if (variant === 3) {
        px(ctx, 30, 14, 8, 2, "rgba(255,130,36,0.28)");
      }
    } else if (biome.id === "sanctum") {
      px(ctx, 0, 0, TS, 2, "rgba(255,217,119,0.16)");
      px(ctx, 0, 0, 2, TS, "rgba(255,217,119,0.12)");
      if (variant === 0) {
        px(ctx, 20, 20, 8, 8, "rgba(255,217,119,0.16)");
        px(ctx, 22, 22, 4, 4, "rgba(124,238,255,0.22)");
      }
    }
    // Fine grain
    for (let i = 0; i < 16; i++) {
      const gx = Math.floor(rng(30 + i) * (TS - 2));
      const gy = Math.floor(rng(60 + i) * (TS - 2));
      px(ctx, gx, gy, 2, 2, i % 2 === 0 ? "rgba(255,255,255,0.045)" : "rgba(0,0,0,0.055)");
    }
  } else if (kind === "wallTop") {
    px(ctx, 0, 0, TS, TS, biome.wallTop);
    px(ctx, 2, 2, TS - 4, TS - 6, biome.wallTop);
    px(ctx, 0, 0, TS, 4, biome.wallTrim);
    px(ctx, 0, 4, TS, 2, "rgba(255,255,255,0.12)");
    px(ctx, 0, TS - 4, TS, 4, "rgba(0,0,0,0.34)");
    for (let i = 0; i < 8; i++) {
      px(ctx, Math.floor(rng(i + 5) * 38) + 4, Math.floor(rng(i + 15) * 32) + 6, 6, 4, "rgba(255,255,255,0.06)");
    }
  } else if (kind === "wallFace") {
    px(ctx, 0, 0, TS, 32, biome.wallFace);
    px(ctx, 0, 0, TS, 4, biome.wallTrim);
    px(ctx, 0, 4, TS, 2, "rgba(255,255,255,0.16)");
    // Double masonry courses
    px(ctx, 0, 14, TS, 2, "rgba(0,0,0,0.40)");
    px(ctx, 0, 24, TS, 2, "rgba(0,0,0,0.32)");
    px(ctx, 22, 4, 2, 10, "rgba(0,0,0,0.34)");
    px(ctx, 10, 16, 2, 8, "rgba(0,0,0,0.34)");
    px(ctx, 36, 16, 2, 8, "rgba(0,0,0,0.34)");
    px(ctx, 24, 26, 2, 6, "rgba(0,0,0,0.34)");
    if (biome.id === "ruins") {
      px(ctx, 6, 4, 4, 14, "#4C7A42");
      px(ctx, 8, 12, 2, 10, "#6E9F57");
      px(ctx, 36, 4, 4, 12, "#5E8C4A");
    } else if (biome.id === "cavern") {
      px(ctx, 14, 10, 4, 8, "#4EE6FF");
      px(ctx, 15, 11, 2, 5, "#FFFFFF");
      px(ctx, 30, 18, 4, 7, "#A36BFF");
    } else if (biome.id === "foundry") {
      px(ctx, 6, 12, 12, 2, "#FF6E24");
      px(ctx, 30, 20, 10, 2, "#FF9B3D");
    } else if (biome.id === "sanctum") {
      px(ctx, 20, 8, 8, 16, "#FFD977");
      px(ctx, 22, 10, 4, 12, "#383259");
    }
    px(ctx, 0, 28, TS, 4, "rgba(0,0,0,0.48)");
  } else if (kind === "bridge") {
    px(ctx, 0, 0, TS, TS, "#5C3D28");
    for (let y = 0; y < TS; y += 8) {
      const shade = y % 16 === 0 ? "#855C3E" : "#754E33";
      px(ctx, 0, y, TS, 6, shade);
      px(ctx, 0, y, TS, 2, "#A67A55");
      px(ctx, 0, y + 6, TS, 2, "#331F13");
    }
    // Iron rivets & wood grain
    for (const [rx, ry] of [[6, 3], [40, 3], [6, 27], [40, 27]]) {
      px(ctx, rx, ry, 3, 3, "#2A2220");
      px(ctx, rx, ry, 1, 1, "#6E6560");
    }
  }
  return c;
}

const SPRITE_MANIFEST = {
  heroes: {
    vanguard: {
      front: "assets/sprites/hero-front.webp",
      back: "assets/sprites/hero-back.webp",
      slash: "assets/sprites/hero-slash.webp",
    },
    archer: {
      front: "assets/sprites/archer-front.webp",
      back: "assets/sprites/archer-back.webp",
      slash: "assets/sprites/archer-attack.webp",
    },
    mage: {
      front: "assets/sprites/mage-front.webp",
      back: "assets/sprites/mage-back.webp",
      slash: "assets/sprites/mage-attack.webp",
    },
  },
  enemies: {
    sentinel: "assets/sprites/enemy-sentinel.webp",
    lancer: "assets/sprites/enemy-lancer.webp",
    ronin: "assets/sprites/enemy-ronin.webp",
    onmyoji: "assets/sprites/enemy-onmyoji.webp",
    golem: "assets/sprites/enemy-golem.webp",
    wisp: "assets/sprites/enemy-wisp.webp",
    ember_knight: "assets/sprites/enemy-ember_knight.webp",
    stone_warden: "assets/sprites/boss-stone_warden.webp",
    astral_archon: "assets/sprites/boss-astral_archon.webp",
  },
  props: {
    pillar: "assets/sprites/prop-pillar.webp",
    arch: "assets/sprites/prop-arch.webp",
    torii: "assets/sprites/prop-torii.webp",
    tree: "assets/sprites/prop-tree.webp",
    sakura: "assets/sprites/prop-sakura.webp",
    lantern: "assets/sprites/prop-lantern.webp",
    brazier: "assets/sprites/prop-brazier.webp",
    crystal_spire: "assets/sprites/prop-crystal_spire.webp",
    obelisk: "assets/sprites/prop-obelisk.webp",
    urn: "assets/sprites/prop-urn.webp",
    chest: "assets/sprites/prop-chest.webp",
  },
  extra: {
    wing: "assets/sprites/archon-wing.webp",
  },
};

function loadImg(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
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

  // Loaded Option B 32-bit WebP images
  const img = {
    heroes: { vanguard: {}, archer: {}, mage: {} },
    hero: null,
    enemies: {},
    props: {},
    extra: {},
  };
  img.hero = img.heroes.vanguard;
  const tasks = [];
  let loadedCount = 0;

  for (const [group, entries] of Object.entries(SPRITE_MANIFEST)) {
    if (group === "heroes") {
      for (const [heroId, poses] of Object.entries(entries)) {
        img.heroes[heroId] = img.heroes[heroId] || {};
        for (const [pose, src] of Object.entries(poses)) {
          tasks.push(
            loadImg(src).then((el) => {
              if (el) {
                img.heroes[heroId][pose] = el;
                loadedCount += 1;
              }
            })
          );
        }
      }
      continue;
    }
    for (const [key, src] of Object.entries(entries)) {
      tasks.push(
        loadImg(src).then((el) => {
          if (el) {
            img[group][key] = el;
            loadedCount += 1;
          }
        })
      );
    }
  }

  const atlas = {
    tiles,
    img,
    loadedCount: 0,
    totalSprites: tasks.length,
    ready: Promise.all(tasks).then(() => {
      atlas.loadedCount = loadedCount;
      return loadedCount;
    }),
  };
  return atlas;
}
