# Embervale: Shattered Realms

A mobile-first, landscape **HD-2D top-down Action RPG** Progressive Web App built with zero runtime dependencies, crisp hi-bit procedural sprites, a WebGL2 post-processing shader (tilt-shift depth-of-field + multi-tap emissive bloom + dynamic lightmaps), adaptive Web Audio, and offline-first arcade scoring.

## Realms & Gameplay

- **5 Handcrafted Escalating Realms + Unlockable Endless Sanctum:**
  1. **Sunlit Moss Ruins** — golden canopy shafts, reflective water creek, *Stone Warden* mini-boss
  2. **Lantern Bamboo Shrine** — indigo twilight, flickering paper lanterns, drifting petals, *Shadow Ronin* & *Onmyoji* casters
  3. **Sunken Crystal Cavern** — bioluminescent cyan/violet bloom, unstable *Resonance Crystals* (chain-shatter explosions), *Crystal Golems* & *Void Wisps*
  4. **Ember Foundry** — volcanic dark-slate, glowing magma trenches (knock-in hazard kills!), rising ash embers, heat shimmer, *Ember Knights*
  5. **The Astral Sanctum** — starlit floating marble temple, *Astral Conduits*, and the **3-Phase Astral Archon** boss
- **Skill-Driven Combat:** 3-hit directional combo, hold-to-charge 360° whirlwind cleave, directional soft-aim assist, i-frame Dash with **Perfect Dodge Focus Slow-Mo** (stamina refund + `+0.5×` combo + empowered crit), and **Aether Nova** Relic Burst.
- **12 Run-Defining Relics:** Draft 1 of 3 between realms (*Storm Edge*, *Phantom Step*, *Frost Wake*, *Siphon Fang*, *Shatter Lens*, *Ashen Pact*, *Chrono Spark*, *Aegis Ward*, *Ember Brand*, *Twin Zephyr*, *Nova Core*, *Executioner*).
- **Repeat-Session Scoreboard (Phase 1 `localStorage`, D1-Ready):** Top 15 Normal & Daily Seed leaderboards, `S`/`A`/`B`/`C` ranks, Stage Mastery Matrix (best rank, fastest split, No-Hit crowns), Endless best floor, Relic Codex, and deterministic `YYYY-MM-DD` Daily Runs with rotating challenge mutators.

## Controls

- **Mobile / Touch (Landscape):**
  - **Left half of screen:** Dynamic floating virtual joystick (appears wherever your thumb touches)
  - **Bottom-right arc:** **Attack** (tap for 3-hit combo, hold for whirlwind cleave), **Dash** (i-frame roll / Perfect Dodge), **Burst** (Aether Nova when charged)
- **Desktop:**
  - `WASD` / Arrow Keys: Move
  - `J` / `Z` / Left Click: Attack (hold to charge)
  - `Space` / `Shift` / `K`: Dash (Perfect Dodge!)
  - `E` / `X` / Right Click: Relic Burst
  - `P` / `Esc`: Pause

## Architecture

```text
index.html              shell, title screen, HUD, touch controls, modals
css/style.css           responsive mobile-first landscape UI & safe-area styling
manifest.json           standalone landscape PWA manifest
service-worker.js       cache-first offline precache (bump CACHE_NAME on changes)
wrangler.jsonc          Cloudflare Workers Static Assets config
_headers                security headers + no-cache for service-worker.js
assets/title-backdrop.webp  custom illustrated HD-2D title artwork
icons/                  PWA icons (192, 512, maskable-512)
js/
  constants.js          viewport, physics, combat, biome, and rank constants
  rng.js                deterministic seeded PRNG & daily seed/mutator generator
  relics.js             12 relics, draft logic, and build stat aggregator
  levels.js             5 handcrafted 36x24 realms, collision, validation, Endless
  scores.js             pure scoring/ranks + async ScoreService (local Phase 1 adapter)
  sprites.js            hi-bit procedural sprites, bosses, props & 2.5D tilesets
  combat.js             combat state machines, AI, telegraphs, hazards, bosses
  renderer.js           2.5D oblique Y-sorted diorama, lightmaps, emissive & particles
  hd2d-shader.js        WebGL2 tilt-shift DoF + bloom post-processor (Canvas2D fallback)
  audio.js              procedural Web Audio biome motifs & dynamic combat SFX
  engine.js             fixed-timestep loop, input manager, stage flow, QA bridge
  main.js               UI wiring, modals, joystick/buttons, service worker registration
tests/core.test.mjs     zero-dep Node unit tests (node:test)
```

### Phase 2 Scoreboard Seam (Optional)
`ScoreService` in `js/scores.js` wraps persistence behind async methods (`submitRun`, `getLeaderboard`, `getStageMastery`, etc.) with `backend: "local"`. Adding a shared cross-device Cloudflare D1 leaderboard later only requires adding a `/api/scores` Worker route + D1 binding and swapping the storage adapter.

## Local Development & Verification

```bash
jq empty manifest.json && node -e 'JSON.parse(require("fs").readFileSync("wrangler.jsonc","utf8").replace(/\/\*[\s\S]*?\*\//g,"").replace(/^\s*\/\/.*$/gm,""))' && for f in js/*.js service-worker.js; do node --check "$f"; done && node --test tests/core.test.mjs
python3 -m http.server 8000
```

## Deploying on Cloudflare Workers (`$0/mo`)

1. Cloudflare Dashboard → **Workers & Pages** → **Create** → **Import a repository** → select `stewpeugh/embervale`.
2. Build settings: **Deploy command** = `npx wrangler deploy` (no build command needed; `wrangler.jsonc` serves `.` via Static Assets).
3. Settings → **Domains & Routes** → add custom domain `embervale.stewpeugh.com` (or use the included `*.workers.dev` URL).

## Agents

See [`AGENTS.md`](AGENTS.md).
