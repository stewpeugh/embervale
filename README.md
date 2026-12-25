# Embervale: Shattered Realms

A mobile-first, landscape **HD-2D top-down Action RPG** Progressive Web App built with zero runtime dependencies, **Option B 32-bit hi-bit pixel-art WebP sprites** (`30` sprites + `2×` hi-bit tilesets), a WebGL2 post-processing shader (ACES filmic tone mapping + warm/cool split toning + multi-tap emissive bloom + tilt-shift depth-of-field + dynamic lightmaps), adaptive Web Audio, and offline-first arcade scoring.

## Heroes (Gauntlet-Style Roster)

- **Vanguard `⚔`** — 6 HP · Sword 3-hit combo (+ **Finisher crescent blade wave**), 360° Whirlwind charge, **Aether Nova** Relic Burst.
- **Archer `🏹`** — 5 HP · Faster move/dash · Rapid bow arrows (+ Twin Split 3rd shot), charged **Piercing Starshot**, **Arrow Storm** burst (12 arrows), point-blank **Snap Strike** auto-melee.
- **Mage `🔥`** — 5 HP · AoE splash firebolts (+ Greater Ember Orb 3rd shot), charged **Tri-Comet Barrage** (3 orbs), **Inferno Nova** burst (burn + 6 orbs), point-blank **Staff Pulse** auto-melee.

## Realms & Gameplay

- **5 Handcrafted Escalating Realms + Unlockable Endless Sanctum:**
  1. **Sunlit Moss Ruins** — golden canopy shafts, reflective water creek, *Stone Warden* mini-boss
  2. **Lantern Bamboo Shrine** — indigo twilight, flickering paper lanterns, drifting petals, *Shadow Ronin* & *Onmyoji* casters
  3. **Sunken Crystal Cavern** — bioluminescent cyan/violet bloom, unstable *Resonance Crystals* (chain-shatter explosions), *Crystal Golems* & *Void Wisps*
  4. **Ember Foundry** — volcanic dark-slate, glowing magma trenches (knock-in hazard kills!), rising ash embers, heat shimmer, *Ember Knights*
  5. **The Astral Sanctum** — starlit floating marble temple, *Astral Conduits*, and the **3-Phase Astral Archon** boss
- **Skill-Driven Combat:** Smart LOS ranged lock-on reticle (prioritizes enemies → conduits → crystals), Gauntlet-style point-blank auto-melee for ranged heroes, hold-to-charge heavy attacks, i-frame Dash with **Perfect Dodge Focus Slow-Mo** (stamina refund + `+0.5×` combo + empowered crit), and hero-specific **Relic Bursts**.
- **12 Run-Defining Relics:** Draft 1 of 3 between realms (*Storm Edge*, *Phantom Step*, *Frost Wake*, *Siphon Fang*, *Shatter Lens*, *Ashen Pact*, *Chrono Spark*, *Aegis Ward*, *Ember Brand*, *Twin Zephyr*, *Nova Core*, *Executioner*).
- **Repeat-Session Scoreboard (Phase 1 `localStorage`, D1-Ready):** Top 15 Normal & Daily Seed leaderboards with **hero class badges** (`⚔` / `🏹` / `🔥`), `S`/`A`/`B`/`C` ranks, Stage Mastery Matrix (best rank, fastest split, No-Hit crowns), Endless best floor, Relic Codex, and deterministic `YYYY-MM-DD` Daily Runs with rotating challenge mutators.

## Controls

- **Mobile / Touch (Landscape):**
  - **Left half of screen:** Dynamic floating virtual joystick (appears wherever your thumb touches)
  - **Bottom-right arc:** **Attack** (tap to strike/shoot with auto-melee at point-blank, hold to charge), **Dash** (i-frame roll / Perfect Dodge), **Nova** (hero Relic Burst when charged)
  - **Fullscreen:** Top-right **`⛶` Fullscreen** button hides Chrome bars and locks landscape (automatically hidden when launched as an installed fullscreen/standalone PWA)
- **Desktop:**
  - `WASD` / Arrow Keys: Move
  - Left Click (aims toward cursor) / `J` / `Z`: Attack (hold to charge)
  - `Space` / `Shift` / `K`: Dash (Perfect Dodge!)
  - `E` / `X` / Right Click: Relic Burst
  - `P` / `Esc`: Pause

## Architecture

```text
index.html                  shell, title hero picker, HUD, touch arc, fullscreen toggle, modals
css/style.css               sculpted dark-gold mobile-first landscape UI & safe-area styling
manifest.json               fullscreen-first landscape PWA manifest (display_override: fullscreen/standalone)
service-worker.js           embervale-v4: network-first app shell + cache-first media (49 precached assets)
wrangler.jsonc              Cloudflare Workers Static Assets config
_headers                    security headers + no-cache on /, index.html, manifest.json, service-worker.js
assets/title-backdrop.webp  custom illustrated HD-2D title artwork
assets/sprites/             30 chroma-keyed Option B 32-bit pixel WebP sprites (3 heroes, enemies, bosses, props)
icons/                      PWA icons (192, 512, maskable-512)
js/
  constants.js              viewport, physics, hero classes, combat, biome, and rank constants
  rng.js                    deterministic seeded PRNG & daily seed/mutator generator
  relics.js                 12 relics, draft logic, and hero-aware build stat aggregator
  levels.js                 5 handcrafted 36x24 realms, collision, validation, Endless
  scores.js                 pure scoring/ranks + async ScoreService (local Phase 1 adapter + heroId)
  sprites.js                2x hi-bit tileset baker & async 30-sprite WebP loader
  combat.js                 melee/ranged combat, LOS lock-on, point-blank melee, AI, hazards, bosses
  renderer.js               960x540 2x HD-2D diorama, reflections, projectile VFX, reticle & lightmaps
  hd2d-shader.js            WebGL2 ACES filmic tone map + split-tone + bloom + tilt-shift DoF
  audio.js                  procedural Web Audio biome motifs & melee/bow/fireball SFX
  engine.js                 fixed-timestep loop, hero selection, input manager, stage flow, QA bridge
  main.js                   UI wiring, hero picker, fullscreen toggle, auto-updating SW registration
tests/core.test.mjs         zero-dep Node unit tests (node:test)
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
2. Build settings: **Production branch** = `main`, **Build command** = *(blank)*, **Deploy command** = `npx wrangler deploy` (`wrangler.jsonc` serves `.` via Static Assets).
3. Settings → **Domains & Routes** → add custom domain `embervale.stewpeugh.com` (or use the included `*.workers.dev` URL).

## Agents

See [`AGENTS.md`](AGENTS.md).
