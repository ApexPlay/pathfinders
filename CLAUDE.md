# Guidelines for Claude

## Git workflow

- When adding a new feature, use a git worktree rather than working directly in the main checkout. Create it with `git worktree add`, branch off `main`, and do the feature work there.

## Finding your way around

- The game is in `js/`: rules in `js/sim/`, drawing in `js/view/`, HUD in `js/ui/`, buildings and goods in `js/data.js`. The README's "Project layout" lists each file.
- `godot/` is the old version, kept for reference. Don't read or search it unless asked.
- `js/view/art.js` and `tests/sim.test.js` are large. Search them and read the part you need, not the whole file.
- Find with `grep -n` first, then `sed -n` a range of 120 lines or fewer. Don't `cat` several source files in one call; end `grep -r` with `| head -40`.
- Run independent commands (git, grep, ls) in one message, not one per turn. For changes use `git diff --stat`, then `git diff -- <file>`, not a bare `git diff`.

## Tests

- Run `npm test` before committing. A passing run prints only a summary; add `-- --verbose` to see every check.
- Also run `npm run check` (about 2 s). Fix every error. A warning on a rule you changed (`SAVE_VERSION`, `PROTOCOL`) means bump it, then `npm run check -- --accept`. Details in the README.
- `js/sim/` must stay deterministic and browser-free: no `Math.random`, clock or DOM, and no imports from `view/` or `ui/`. `tests/rules.test.js` checks this.

## Headless browsers

- Never leave a test browser or server running. Several sessions share one machine, and leftover headless Edge processes have used over 7 GB of its memory.
- To screenshot or measure frame times, use the `screenshot` and `lag-check` skills. A script that starts a browser or the dev server must do it through `launch()` in `.claude/skills/headless.mjs`, which closes everything when the run ends, even if it crashes or is killed. Don't spawn `msedge` yourself.
- If you find leftovers, `node .claude/skills/headless.mjs` closes them. It also closes another session's live run, so use it only when nothing is running.
