---
name: add-content
description: Checklist of every place to change when adding a building, a good or a worker trade to the game. Use when adding or changing a production chain.
---

Work in a git worktree (see CLAUDE.md). Copy the nearest existing building (a chain: `pig_farm` then `butcher`; two recipes: `smelter`; a gatherer: `hunter`).

| Where | What |
| --- | --- |
| `js/data.js` | `BUILDINGS` (cost, worker, input, output or `recipes`, `hqLimit`), `GOODS`, `STORE_GROUPS`; `FOODS` if edible |
| `js/ui/hud.js` | the building's build-menu group; a line in `describe()` saying where its goods go |
| `js/view/art.js` | `goodBody()` for each good; `STYLES` and yard props for the building; `ROLE_COLORS` and `drawHat()` for the worker |
| `js/ui/icons.js` | nothing, usually: the button badge is the building's `output` |
| `js/sim/enemy.js` | only if the computer should build it. Otherwise tell the user that it won't |
| `js/sim/priority.js` | check that the site and worker order still makes sense |
| `js/sim/save.js` | raise `SAVE_VERSION`: rules changed. Saved towns still open from their snapshot |
| `tests/sim.test.js` | a section that runs the chain and checks what it made |
| `README.md` | the building's line, and food lists if edible |

Keep `js/sim/` free of the browser, the clock and `Math.random`. Then run `npm test`, check the artwork with the `screenshot` skill, and publish with the `publish` skill.

Tests that depend on one map (a seed reaching some event in time) break when map generation or the computer changes. Try several seeds rather than retuning one.
