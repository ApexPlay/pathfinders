---
name: rules-change
description: Checklist for changing game rules or adding a player command (an order, a new world field). Use when a change alters the simulation or the messages two online players send each other.
---

1. Put the rule in `js/sim/`: deterministic, no `Math.random`, clock or DOM. State lives on `world`; use `world.rng` for chance.
2. A new player command: handle it in `_applyCommands` in `js/sim/world.js` and add its type to `ORDERS` in `js/net/match.js` (`tests/rules.test.js` fails if it is missing).
3. A new `world` field: set it in the World constructor and default it in `js/sim/snapshot.js` (`w.field ??= ...`) so older snapshots open.
4. Bump `SAVE_VERSION` in `js/sim/save.js` when rules change, and `PROTOCOL` in `js/net/match.js` when messages change.
5. Add sim tests in `tests/sim.test.js` (search it, don't read it all): the rule, the refusals, and a deterministic replay.
6. HUD: show state from `world`, send changes with `onCommand({ type, ... })`; never change the world from `ui/`.
7. `npm test` before committing; run the `lag-check` skill if the change touches ticks or drawing.
