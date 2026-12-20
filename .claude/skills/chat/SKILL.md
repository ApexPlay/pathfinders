---
name: chat
description: Start the next chat of the plan in PLAN.md - read the plan, orient, create the worktree and begin building. Use when the user types /chat (optionally with a step number) or asks to continue or start the next step of the plan.
---

Argument: `[N]`, the step number in `PLAN.md`. No N: the first step not ticked `[x]`.

## 1. Orient (batch in one message)

- Read `PLAN.md`: the step's features, the user decisions, the VERIFY items, the suggested model + effort. Rename this chat `<Chat topic>` from the plan's `Chat topic:` line (if missing, ask the user and add it to the plan).
- `git log --oneline -n 8; git status --short | head; git worktree list; git branch --show-current`. All earlier steps of the plan must be ticked and merged into `main`; if not, stop and say which one is missing. If you are already in this step's worktree or branch, do not create another.
- Find the code with `grep -n`, then `sed -n` a range of 120 lines or fewer. Never `cat` several source files in one call, and never read `js/view/art.js` or `tests/sim.test.js` whole. Do not read `godot/`. The README's "Project layout" lists each file.
- Model: if the plan suggests a different model or effort than this session runs, say so in one line and let the user switch (you cannot); do not stall on it.

## 2. Set up

- A new feature gets a worktree (CLAUDE.md; tell the user): `git worktree add -q ../settlers-step<N> -b step<N>-<short-name> main` (the `-q` matters), then work there with absolute paths. A tiny step may stay on `main`, saying so.
- Verify every VERIFY item from the plan before building on it; if one is false, tell the user and adjust the plan note.

## 3. Build

Follow CLAUDE.md. Do the step's features plus the extras listed for it. Use the `add-content` skill for buildings, goods and trades, and the `rules-change` skill for rules and commands. Write or update tests in `tests/` for rules you change, and keep `js/sim/` deterministic. Run `npm test` while iterating. Main agent by default; a large step may use 2-3 subagents on independent chunks, briefed with file names and line ranges, not pasted text. Leave `SAVE_VERSION` and `PROTOCOL` to `/finish`, which picks the numbers after merging `main`.

## 4. Finish automatically

When the step's features are built and `npm test` passes, tick its box in `PLAN.md` and invoke `/finish` yourself (Skill tool, skill `finish`); do not wait for the user to type it. It stops on any failure, so a red test means no merge. Your final message is `/finish`'s report plus what was not verified (e.g. not seen on screen) and the next step of the plan.
