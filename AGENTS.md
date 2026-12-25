# AGENTS.md — embervale

**Embervale: Shattered Realms** — a mobile-first landscape HD-2D top-down Action RPG PWA built with zero-dependency ES modules, WebGL2 post-processing (tilt-shift DoF + bloom), and procedural Web Audio, deployed on Cloudflare Workers Static Assets.

Shared rules (privacy, git/PR, merge policy, task tracking): [secondbrain `templates/agents-common.md`](https://github.com/stewpeugh/secondbrain/blob/main/templates/agents-common.md). This file only adds repo-specific rules.

## Boot

- Layout: `index.html` + `css/style.css` (UI/HUD/touch shell), `js/*.js` (pure logic + engine/renderer/shader/audio), `assets/` (title backdrop), `icons/` (PWA icons), `tests/core.test.mjs` (`node:test`).
- Specs/TODOs: `stewpeugh/secondbrain` (`python3 scripts/sb.py tasks -p embervale`).

## Verify

```bash
jq empty manifest.json && node -e 'JSON.parse(require("fs").readFileSync("wrangler.jsonc","utf8").replace(/\/\*[\s\S]*?\*\//g,"").replace(/^\s*\/\/.*$/gm,""))' && for f in js/*.js service-worker.js; do node --check "$f"; done && node --test tests/core.test.mjs
```

## Repo Rules

- **Bump `CACHE_NAME` in `service-worker.js` whenever `index.html`, `css/`, `js/`, `assets/`, or `icons/` change** (CI enforces this on PRs).
- Keep every path in `service-worker.js` `ASSETS` present on disk so offline precache succeeds.
- Pure modules (`constants.js`, `rng.js`, `relics.js`, `levels.js`, `scores.js`) must stay DOM-free at import time so `node --test` runs directly.
- Keep zero runtime network dependencies so offline PWA play works reliably; `ScoreService` uses `localStorage` (Phase 1) with an async seam for optional Cloudflare D1 (Phase 2).
- Never push directly to `main` (Workers Builds auto-deploys); PRs only.
- `.assetsignore` excludes docs, configs, and tests from public static assets.
