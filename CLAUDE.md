# Guidelines for Claude

## Git workflow

- When adding a new feature, use a git worktree rather than working directly in the main checkout. Create it with `git worktree add`, branch off `main`, and do the feature work there.

## Finding your way around

- The game is in `js/`: rules in `js/sim/`, drawing in `js/view/`, HUD in `js/ui/`, buildings and goods in `js/data.js`. The README's "Project layout" lists each file.
- `godot/` is the old version, kept for reference. Don't read or search it unless asked.
- `js/view/art.js` and `tests/sim.test.js` are large. Search them and read the part you need, not the whole file.

## Tests

- Run `npm test` before committing. A passing run prints only a summary; add `-- --verbose` to see every check.
- `js/sim/` must stay deterministic and browser-free: no `Math.random`, clock or DOM, and no imports from `view/` or `ui/`. `tests/rules.test.js` checks this.
