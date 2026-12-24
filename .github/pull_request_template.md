<!--
PR Title Convention (Conventional Commits):
  <type>(<optional-scope>): <short imperative summary>
  Types: feat | fix | docs | refactor | chore | test | ci | perf (append ! for breaking changes)
  Example: feat(combat): add parry window feedback
-->

## What & Why
<!-- 1–3 sentences: what changed and the motivation behind it. Link related issue (`Closes #123` / `Refs #123`), task, or DR-XXXX. -->

## Key Changes & How to Review
<!-- Bullet the meaningful changes and point the reviewer to where to start or what needs closest scrutiny. -->
- `...`

## Verification
<!-- Exact commands, tests, or manual checks run and their results. -->
- [ ] `jq empty manifest.json` and `wrangler.jsonc` parses
- [ ] `for f in js/*.js service-worker.js; do node --check "$f"; done`
- [ ] `node --test tests/core.test.mjs`
- [ ] Served locally (`python3 -m http.server`): title, gameplay, controls, scoreboard, and offline SW cache verified
- [ ] `CACHE_NAME` bumped in `service-worker.js` if app files changed

## Risk & Rollback
- **Risk:** Low / Medium / High — <!-- what could break or be affected -->
- **Rollback:** <!-- e.g., revert commit -->

## Notes / Assumptions
<!-- Optional: trade-offs, follow-up work intentionally deferred, or agent context. -->
