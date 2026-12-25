// 5 handcrafted 36x24 realms, collision helpers, validation, and Endless Sanctum generator (DOM-free).

import { BIOMES, MAP_COLS, MAP_ROWS, TILE, TILE_TYPE, STAGE_ORDER } from "./constants.js";
import { mulberry32 } from "./rng.js";

function makeGrid(fill = TILE_TYPE.FLOOR) {
  return Array.from({ length: MAP_ROWS }, () => new Array(MAP_COLS).fill(fill));
}

function setRect(grid, c0, r0, w, h, val) {
  for (let r = r0; r < r0 + h; r++) {
    for (let c = c0; c < c0 + w; c++) {
      if (r >= 0 && r < MAP_ROWS && c >= 0 && c < MAP_COLS) {
        grid[r][c] = val;
      }
    }
  }
}

function addBorder(grid, wallType = TILE_TYPE.WALL, thickness = 2) {
  for (let r = 0; r < MAP_ROWS; r++) {
    for (let c = 0; c < MAP_COLS; c++) {
      if (r < thickness || r >= MAP_ROWS - thickness || c < thickness || c >= MAP_COLS - thickness) {
        grid[r][c] = wallType;
      }
    }
  }
}

function tileCenter(col, row) {
  return { x: col * TILE + TILE / 2, y: row * TILE + TILE / 2 };
}

function isBlockingTile(val) {
  return val === TILE_TYPE.WALL || val === TILE_TYPE.WATER || val === TILE_TYPE.VOID;
}

function buildRuins() {
  const grid = makeGrid(TILE_TYPE.FLOOR);
  addBorder(grid, TILE_TYPE.WALL, 2);
  // Decorative moss cliff corners creating a lush sunken courtyard
  setRect(grid, 2, 2, 3, 2, TILE_TYPE.WALL);
  setRect(grid, 31, 2, 3, 2, TILE_TYPE.WALL);
  setRect(grid, 2, 20, 4, 2, TILE_TYPE.WALL);
  setRect(grid, 30, 20, 4, 2, TILE_TYPE.WALL);

  // Shallow reflective creek slicing left-to-right with 3 stone bridges
  setRect(grid, 2, 13, 32, 2, TILE_TYPE.WATER);
  setRect(grid, 8, 13, 3, 2, TILE_TYPE.BRIDGE);
  setRect(grid, 16, 13, 4, 2, TILE_TYPE.BRIDGE);
  setRect(grid, 25, 13, 3, 2, TILE_TYPE.BRIDGE);

  // Raised sanctuary wall framing secret chest alcove at top-right
  setRect(grid, 27, 2, 1, 5, TILE_TYPE.WALL);
  setRect(grid, 29, 6, 5, 1, TILE_TYPE.WALL);

  const props = [
    { kind: "arch", ...tileCenter(18, 5), solid: false },
    { kind: "pillar", ...tileCenter(11, 7), solid: true, radius: 9 },
    { kind: "pillar", ...tileCenter(24, 7), solid: true, radius: 9 },
    { kind: "pillar", ...tileCenter(11, 18), solid: true, radius: 9 },
    { kind: "pillar", ...tileCenter(24, 18), solid: true, radius: 9 },
    { kind: "brazier", ...tileCenter(14, 12), solid: true, radius: 7, light: { color: "#FFC25C", r: 96, intensity: 0.9 } },
    { kind: "brazier", ...tileCenter(21, 12), solid: true, radius: 7, light: { color: "#FFC25C", r: 96, intensity: 0.9 } },
    { kind: "brazier", ...tileCenter(15, 5), solid: true, radius: 7, light: { color: "#FFD27D", r: 90, intensity: 0.85 } },
    { kind: "brazier", ...tileCenter(21, 5), solid: true, radius: 7, light: { color: "#FFD27D", r: 90, intensity: 0.85 } },
    { kind: "tree", ...tileCenter(6, 5), solid: true, radius: 10 },
    { kind: "tree", ...tileCenter(32, 10), solid: true, radius: 10 },
    { kind: "tree", ...tileCenter(5, 17), solid: true, radius: 10 },
  ];

  const destructibles = [
    { kind: "urn", ...tileCenter(12, 17), hp: 1 },
    { kind: "urn", ...tileCenter(13, 17), hp: 1 },
    { kind: "urn", ...tileCenter(23, 17), hp: 1 },
    { kind: "urn", ...tileCenter(8, 8), hp: 1 },
    { kind: "urn", ...tileCenter(26, 9), hp: 1 },
    { kind: "urn", ...tileCenter(29, 3), hp: 1 },
  ];

  const secretChest = { ...tileCenter(31, 4), opened: false };

  const waves = [
    [
      { type: "sentinel", ...tileCenter(13, 10) },
      { type: "sentinel", ...tileCenter(22, 10) },
      { type: "lancer", ...tileCenter(18, 8) },
    ],
    [
      { type: "sentinel", ...tileCenter(7, 9) },
      { type: "lancer", ...tileCenter(12, 6) },
      { type: "lancer", ...tileCenter(23, 6) },
      { type: "sentinel", ...tileCenter(29, 10) },
    ],
    [
      { type: "stone_warden", ...tileCenter(18, 7), isBoss: true },
      { type: "lancer", ...tileCenter(10, 9) },
      { type: "lancer", ...tileCenter(25, 9) },
    ],
  ];

  return {
    id: "ruins",
    biome: BIOMES.ruins,
    grid,
    playerSpawn: tileCenter(18, 19),
    props,
    destructibles,
    crystals: [],
    conduits: [],
    secretChest,
    waves,
  };
}

function buildShrine() {
  const grid = makeGrid(TILE_TYPE.FLOOR);
  addBorder(grid, TILE_TYPE.WALL, 2);
  setRect(grid, 2, 2, 4, 2, TILE_TYPE.WALL);
  setRect(grid, 30, 2, 4, 2, TILE_TYPE.WALL);

  // Twin lotus koi ponds with central lantern boardwalk
  setRect(grid, 6, 8, 6, 7, TILE_TYPE.WATER);
  setRect(grid, 24, 8, 6, 7, TILE_TYPE.WATER);
  setRect(grid, 6, 11, 6, 2, TILE_TYPE.BRIDGE);
  setRect(grid, 24, 11, 6, 2, TILE_TYPE.BRIDGE);

  // Secret bamboo grove alcove bottom-left
  setRect(grid, 2, 17, 5, 1, TILE_TYPE.WALL);
  setRect(grid, 7, 19, 1, 3, TILE_TYPE.WALL);

  const props = [
    { kind: "torii", ...tileCenter(18, 17), solid: false },
    { kind: "torii", ...tileCenter(18, 6), solid: false },
    { kind: "lantern", ...tileCenter(14, 17), solid: true, radius: 6, light: { color: "#FFAE4C", r: 108, intensity: 1.0 } },
    { kind: "lantern", ...tileCenter(22, 17), solid: true, radius: 6, light: { color: "#FFAE4C", r: 108, intensity: 1.0 } },
    { kind: "lantern", ...tileCenter(14, 11), solid: true, radius: 6, light: { color: "#FF9E44", r: 104, intensity: 1.0 } },
    { kind: "lantern", ...tileCenter(22, 11), solid: true, radius: 6, light: { color: "#FF9E44", r: 104, intensity: 1.0 } },
    { kind: "lantern", ...tileCenter(14, 5), solid: true, radius: 6, light: { color: "#FFD082", r: 100, intensity: 0.95 } },
    { kind: "lantern", ...tileCenter(22, 5), solid: true, radius: 6, light: { color: "#FFD082", r: 100, intensity: 0.95 } },
    { kind: "bamboo", ...tileCenter(4, 6), solid: true, radius: 9 },
    { kind: "bamboo", ...tileCenter(32, 6), solid: true, radius: 9 },
    { kind: "bamboo", ...tileCenter(32, 18), solid: true, radius: 9 },
  ];

  const destructibles = [
    { kind: "urn", ...tileCenter(13, 18), hp: 1 },
    { kind: "urn", ...tileCenter(23, 18), hp: 1 },
    { kind: "urn", ...tileCenter(16, 7), hp: 1 },
    { kind: "urn", ...tileCenter(20, 7), hp: 1 },
    { kind: "urn", ...tileCenter(4, 19), hp: 1 },
  ];

  const secretChest = { ...tileCenter(4, 20), opened: false };

  const waves = [
    [
      { type: "ronin", ...tileCenter(15, 10) },
      { type: "ronin", ...tileCenter(21, 10) },
      { type: "onmyoji", ...tileCenter(18, 6) },
    ],
    [
      { type: "ronin", ...tileCenter(4, 11) },
      { type: "ronin", ...tileCenter(31, 11) },
      { type: "onmyoji", ...tileCenter(13, 5) },
      { type: "onmyoji", ...tileCenter(23, 5) },
    ],
    [
      { type: "ronin", ...tileCenter(15, 8) },
      { type: "ronin", ...tileCenter(21, 8) },
      { type: "onmyoji", ...tileCenter(18, 4) },
      { type: "lancer", ...tileCenter(4, 14) },
      { type: "lancer", ...tileCenter(31, 14) },
    ],
  ];

  return {
    id: "shrine",
    biome: BIOMES.shrine,
    grid,
    playerSpawn: tileCenter(18, 20),
    props,
    destructibles,
    crystals: [],
    conduits: [],
    secretChest,
    waves,
  };
}

function buildCavern() {
  const grid = makeGrid(TILE_TYPE.FLOOR);
  addBorder(grid, TILE_TYPE.WALL, 2);

  // Underground abyss water moat with diagonal stepping islands
  setRect(grid, 2, 2, 5, 5, TILE_TYPE.WALL);
  setRect(grid, 29, 2, 5, 5, TILE_TYPE.WALL);
  setRect(grid, 2, 17, 5, 5, TILE_TYPE.WALL);
  setRect(grid, 29, 17, 5, 5, TILE_TYPE.WALL);

  setRect(grid, 11, 7, 3, 3, TILE_TYPE.WATER);
  setRect(grid, 22, 7, 3, 3, TILE_TYPE.WATER);
  setRect(grid, 11, 14, 3, 3, TILE_TYPE.WATER);
  setRect(grid, 22, 14, 3, 3, TILE_TYPE.WATER);

  // Top-left recessed alcove for secret chest
  setRect(grid, 8, 2, 1, 3, TILE_TYPE.WALL);

  const props = [
    { kind: "crystal_spire", ...tileCenter(7, 9), solid: true, radius: 9, light: { color: "#4EE6FF", r: 108, intensity: 1.0 } },
    { kind: "crystal_spire", ...tileCenter(28, 9), solid: true, radius: 9, light: { color: "#A26BFF", r: 108, intensity: 1.0 } },
    { kind: "crystal_spire", ...tileCenter(7, 15), solid: true, radius: 9, light: { color: "#A26BFF", r: 108, intensity: 0.95 } },
    { kind: "crystal_spire", ...tileCenter(28, 15), solid: true, radius: 9, light: { color: "#4EE6FF", r: 108, intensity: 0.95 } },
    { kind: "crystal_spire", ...tileCenter(18, 4), solid: true, radius: 8, light: { color: "#66F7FF", r: 120, intensity: 1.05 } },
    { kind: "crystal_spire", ...tileCenter(18, 19), solid: true, radius: 8, light: { color: "#66F7FF", r: 90, intensity: 0.85 } },
  ];

  // Unstable Resonance Crystals explode in glowing chain reactions when hit!
  const crystals = [
    { ...tileCenter(16, 10), alive: true, armed: false, fuse: 0, radius: 9 },
    { ...tileCenter(20, 10), alive: true, armed: false, fuse: 0, radius: 9 },
    { ...tileCenter(18, 14), alive: true, armed: false, fuse: 0, radius: 9 },
    { ...tileCenter(10, 11), alive: true, armed: false, fuse: 0, radius: 9 },
    { ...tileCenter(26, 11), alive: true, armed: false, fuse: 0, radius: 9 },
  ];

  const destructibles = [
    { kind: "urn", ...tileCenter(15, 18), hp: 1 },
    { kind: "urn", ...tileCenter(21, 18), hp: 1 },
    { kind: "urn", ...tileCenter(15, 5), hp: 1 },
    { kind: "urn", ...tileCenter(21, 5), hp: 1 },
  ];

  const secretChest = { ...tileCenter(10, 3), opened: false };

  const waves = [
    [
      { type: "golem", ...tileCenter(17, 8) },
      { type: "wisp", ...tileCenter(10, 6) },
      { type: "wisp", ...tileCenter(26, 6) },
    ],
    [
      { type: "golem", ...tileCenter(10, 12) },
      { type: "golem", ...tileCenter(26, 12) },
      { type: "wisp", ...tileCenter(18, 6) },
      { type: "ronin", ...tileCenter(18, 16) },
    ],
    [
      { type: "golem", ...tileCenter(16, 6) },
      { type: "golem", ...tileCenter(20, 15) },
      { type: "wisp", ...tileCenter(8, 12) },
      { type: "wisp", ...tileCenter(28, 12) },
      { type: "onmyoji", ...tileCenter(18, 9) },
    ],
  ];

  return {
    id: "cavern",
    biome: BIOMES.cavern,
    grid,
    playerSpawn: tileCenter(18, 20),
    props,
    destructibles,
    crystals,
    conduits: [],
    secretChest,
    waves,
  };
}

function buildFoundry() {
  const grid = makeGrid(TILE_TYPE.FLOOR);
  addBorder(grid, TILE_TYPE.WALL, 2);

  // Magma trenches (knock enemies in for HAZARD KILL bonus!)
  setRect(grid, 6, 6, 5, 3, TILE_TYPE.MAGMA);
  setRect(grid, 25, 6, 5, 3, TILE_TYPE.MAGMA);
  setRect(grid, 6, 15, 5, 3, TILE_TYPE.MAGMA);
  setRect(grid, 25, 15, 5, 3, TILE_TYPE.MAGMA);
  setRect(grid, 16, 10, 4, 3, TILE_TYPE.MAGMA);

  // Anvil secret alcove right edge
  setRect(grid, 30, 11, 1, 3, TILE_TYPE.WALL);

  const props = [
    { kind: "brazier", ...tileCenter(12, 5), solid: true, radius: 7, light: { color: "#FF7D2E", r: 108, intensity: 1.0 } },
    { kind: "brazier", ...tileCenter(23, 5), solid: true, radius: 7, light: { color: "#FF7D2E", r: 108, intensity: 1.0 } },
    { kind: "brazier", ...tileCenter(12, 18), solid: true, radius: 7, light: { color: "#FF7D2E", r: 108, intensity: 1.0 } },
    { kind: "brazier", ...tileCenter(23, 18), solid: true, radius: 7, light: { color: "#FF7D2E", r: 108, intensity: 1.0 } },
    { kind: "pillar", ...tileCenter(15, 8), solid: true, radius: 9 },
    { kind: "pillar", ...tileCenter(20, 8), solid: true, radius: 9 },
    { kind: "pillar", ...tileCenter(15, 15), solid: true, radius: 9 },
    { kind: "pillar", ...tileCenter(20, 15), solid: true, radius: 9 },
  ];

  const destructibles = [
    { kind: "urn", ...tileCenter(13, 11), hp: 1 },
    { kind: "urn", ...tileCenter(22, 11), hp: 1 },
    { kind: "urn", ...tileCenter(18, 4), hp: 1 },
    { kind: "urn", ...tileCenter(4, 12), hp: 1 },
  ];

  const secretChest = { ...tileCenter(32, 12), opened: false };

  const waves = [
    [
      { type: "ember_knight", ...tileCenter(13, 8) },
      { type: "ember_knight", ...tileCenter(22, 8) },
      { type: "lancer", ...tileCenter(18, 5) },
    ],
    [
      { type: "ember_knight", ...tileCenter(4, 10) },
      { type: "ember_knight", ...tileCenter(32, 10) },
      { type: "onmyoji", ...tileCenter(18, 4) },
      { type: "ronin", ...tileCenter(18, 17) },
    ],
    [
      { type: "ember_knight", ...tileCenter(13, 6) },
      { type: "ember_knight", ...tileCenter(22, 6) },
      { type: "golem", ...tileCenter(12, 12) },
      { type: "wisp", ...tileCenter(24, 12) },
      { type: "ronin", ...tileCenter(18, 18) },
    ],
  ];

  return {
    id: "foundry",
    biome: BIOMES.foundry,
    grid,
    playerSpawn: tileCenter(18, 20),
    props,
    destructibles,
    crystals: [],
    conduits: [],
    secretChest,
    waves,
  };
}

function buildSanctum() {
  const grid = makeGrid(TILE_TYPE.VOID);
  // Floating starlit circular/octagonal marble temple platform
  for (let r = 2; r < MAP_ROWS - 2; r++) {
    for (let c = 4; c < MAP_COLS - 4; c++) {
      const dx = (c - 17.5) / 14;
      const dy = (r - 11.5) / 10;
      if (dx * dx + dy * dy <= 1.0) {
        grid[r][c] = TILE_TYPE.FLOOR;
      }
    }
  }
  // Ensure clean grand entrance walkway and secret dais north-left
  setRect(grid, 14, 18, 8, 4, TILE_TYPE.FLOOR);
  setRect(grid, 6, 6, 4, 3, TILE_TYPE.FLOOR);

  const props = [
    { kind: "obelisk", ...tileCenter(10, 8), solid: true, radius: 9, light: { color: "#8EEBFF", r: 112, intensity: 1.0 } },
    { kind: "obelisk", ...tileCenter(25, 8), solid: true, radius: 9, light: { color: "#8EEBFF", r: 112, intensity: 1.0 } },
    { kind: "obelisk", ...tileCenter(10, 15), solid: true, radius: 9, light: { color: "#D5A8FF", r: 112, intensity: 1.0 } },
    { kind: "obelisk", ...tileCenter(25, 15), solid: true, radius: 9, light: { color: "#D5A8FF", r: 112, intensity: 1.0 } },
    { kind: "arch", ...tileCenter(18, 4), solid: false },
  ];

  // 4 Astral Conduits materialize during Archon Phase 2 — shatter them to drop its shield!
  const conduits = [
    { ...tileCenter(12, 7), hp: 32, maxHp: 32, active: false, alive: true },
    { ...tileCenter(23, 7), hp: 32, maxHp: 32, active: false, alive: true },
    { ...tileCenter(12, 16), hp: 32, maxHp: 32, active: false, alive: true },
    { ...tileCenter(23, 16), hp: 32, maxHp: 32, active: false, alive: true },
  ];

  const destructibles = [
    { kind: "urn", ...tileCenter(15, 19), hp: 1 },
    { kind: "urn", ...tileCenter(20, 19), hp: 1 },
  ];

  const secretChest = { ...tileCenter(8, 7), opened: false };

  const waves = [
    [
      { type: "astral_archon", ...tileCenter(18, 11), isBoss: true },
    ],
  ];

  return {
    id: "sanctum",
    biome: BIOMES.sanctum,
    grid,
    playerSpawn: tileCenter(18, 19),
    props,
    destructibles,
    crystals: [],
    conduits,
    secretChest,
    waves,
  };
}

export function buildLevel(stageId) {
  switch (stageId) {
    case "ruins":
      return buildRuins();
    case "shrine":
      return buildShrine();
    case "cavern":
      return buildCavern();
    case "foundry":
      return buildFoundry();
    case "sanctum":
      return buildSanctum();
    default:
      return buildRuins();
  }
}

export function generateEndlessStage(floorNum = 1, rng = mulberry32(floorNum * 9973)) {
  const baseId = STAGE_ORDER[(floorNum - 1) % STAGE_ORDER.length];
  const level = buildLevel(baseId);
  const scale = 1 + floorNum * 0.14;
  const pool = ["sentinel", "lancer", "ronin", "onmyoji", "golem", "wisp", "ember_knight"];

  // Build 2 escalating waves + boss on every 3rd floor
  const waves = [];
  for (let w = 0; w < 2; w++) {
    const count = 4 + Math.min(4, Math.floor(floorNum / 2) + w);
    const wave = [];
    for (let i = 0; i < count; i++) {
      const spot = findRandomWalkable(level, rng, level.playerSpawn, 110);
      const type = pool[Math.floor(rng() * pool.length)];
      wave.push({ type, x: spot.x, y: spot.y, hpScale: scale });
    }
    waves.push(wave);
  }
  if (floorNum % 3 === 0) {
    const spot = findRandomWalkable(level, rng, level.playerSpawn, 120);
    waves.push([
      {
        type: floorNum % 6 === 0 ? "astral_archon" : "stone_warden",
        x: spot.x,
        y: spot.y,
        isBoss: true,
        hpScale: scale,
      },
    ]);
  }
  level.waves = waves;
  level.endlessFloor = floorNum;
  level.biome = {
    ...level.biome,
    name: `Endless Floor ${floorNum} · ${level.biome.shortName}`,
    shortName: `Floor ${floorNum}`,
    subtitle: `Endless Sanctum — Tier ${floorNum}`,
  };
  return level;
}

function findRandomWalkable(level, rng, avoidPos, minDist) {
  for (let tries = 0; tries < 120; tries++) {
    const c = 3 + Math.floor(rng() * (MAP_COLS - 6));
    const r = 3 + Math.floor(rng() * (MAP_ROWS - 6));
    if (level.grid[r][c] === TILE_TYPE.FLOOR || level.grid[r][c] === TILE_TYPE.BRIDGE) {
      const p = tileCenter(c, r);
      const d = Math.hypot(p.x - avoidPos.x, p.y - avoidPos.y);
      if (d >= minDist && isWalkable(level, p.x, p.y, 10)) {
        return p;
      }
    }
  }
  return { x: level.playerSpawn.x, y: Math.max(TILE * 4, level.playerSpawn.y - 160) };
}

export function getTileAt(level, wx, wy) {
  const c = Math.floor(wx / TILE);
  const r = Math.floor(wy / TILE);
  if (c < 0 || r < 0 || c >= MAP_COLS || r >= MAP_ROWS) return TILE_TYPE.WALL;
  return level.grid[r][c];
}

export function isWalkable(level, wx, wy, radius = 7) {
  const offsets = [
    [0, 0],
    [radius, 0],
    [-radius, 0],
    [0, radius],
    [0, -radius],
    [radius * 0.7, radius * 0.7],
    [-radius * 0.7, radius * 0.7],
    [radius * 0.7, -radius * 0.7],
    [-radius * 0.7, -radius * 0.7],
  ];
  for (const [ox, oy] of offsets) {
    if (isBlockingTile(getTileAt(level, wx + ox, wy + oy))) {
      return false;
    }
  }
  for (const prop of level.props) {
    if (prop.solid) {
      const d = Math.hypot(wx - prop.x, wy - prop.y);
      if (d < radius + (prop.radius || 8)) return false;
    }
  }
  return true;
}

export function resolveCircleTileCollision(level, x, y, radius = 7) {
  let nx = x;
  let ny = y;
  const minC = Math.max(0, Math.floor((nx - radius - TILE) / TILE));
  const maxC = Math.min(MAP_COLS - 1, Math.floor((nx + radius + TILE) / TILE));
  const minR = Math.max(0, Math.floor((ny - radius - TILE) / TILE));
  const maxR = Math.min(MAP_ROWS - 1, Math.floor((ny + radius + TILE) / TILE));

  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      if (!isBlockingTile(level.grid[r][c])) continue;
      const rx = c * TILE;
      const ry = r * TILE;
      const cx = Math.max(rx, Math.min(nx, rx + TILE));
      const cy = Math.max(ry, Math.min(ny, ry + TILE));
      const dx = nx - cx;
      const dy = ny - cy;
      const distSq = dx * dx + dy * dy;
      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          nx += (dx / dist) * push;
          ny += (dy / dist) * push;
        } else {
          ny -= radius;
        }
      }
    }
  }

  for (const prop of level.props) {
    if (!prop.solid) continue;
    const minDist = radius + (prop.radius || 8);
    const dx = nx - prop.x;
    const dy = ny - prop.y;
    const dist = Math.hypot(dx, dy);
    if (dist < minDist) {
      if (dist > 0.0001) {
        const push = minDist - dist;
        nx += (dx / dist) * push;
        ny += (dy / dist) * push;
      } else {
        ny += minDist;
      }
    }
  }

  nx = Math.max(TILE + radius, Math.min(MAP_COLS * TILE - TILE - radius, nx));
  ny = Math.max(TILE + radius, Math.min(MAP_ROWS * TILE - TILE - radius, ny));
  return { x: nx, y: ny };
}

export function validateLevel(level) {
  const errors = [];
  if (!level || !Array.isArray(level.grid) || level.grid.length !== MAP_ROWS) {
    return { valid: false, errors: ["Invalid grid rows"] };
  }
  if (!level.grid.every((row) => row.length === MAP_COLS)) {
    return { valid: false, errors: ["Invalid grid columns"] };
  }
  if (!isWalkable(level, level.playerSpawn.x, level.playerSpawn.y, 6)) {
    errors.push(`Player spawn blocked in ${level.id}: (${level.playerSpawn.x}, ${level.playerSpawn.y})`);
  }
  if (level.secretChest && !isWalkable(level, level.secretChest.x, level.secretChest.y, 5)) {
    errors.push(`Secret chest blocked in ${level.id}`);
  }
  level.waves.forEach((wave, wi) => {
    wave.forEach((spawn, si) => {
      if (!isWalkable(level, spawn.x, spawn.y, 6)) {
        errors.push(`Wave ${wi} spawn ${si} (${spawn.type}) blocked in ${level.id} at (${spawn.x}, ${spawn.y})`);
      }
    });
  });
  return { valid: errors.length === 0, errors };
}
