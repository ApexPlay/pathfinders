---
name: plan-update
description: Plan a new feature or update for the game - brainstorm extras, aim for about 15 features, split into sequential chats of 4-6 features with a model and effort per chat, and save the plan to PLAN.md. Use when the user types /plan-update, or asks to plan, brainstorm or scope a new update or system (not for bug fixes or one-line edits).
---

Plan only; build nothing. Output: a plan the user approves and saved in `PLAN.md`, so the later chats can follow it.

Argument: the idea in a few words (e.g. `seasons`). No argument: ask what the update is.

## 1. Orient (batch in one message)

- Read `PLAN.md` (the current plan, if any), the README's "What works so far" and "Ideas for next steps", and `git log --oneline -n 10`. Is an earlier plan unfinished (unticked steps)? Say so and ask whether the new plan replaces it, waits for it, or runs next to it. Parallel plans are only OK when they share no files (`js/data.js`, `js/sim/save.js`, `SAVE_VERSION`, `PROTOCOL`).
- `grep -n` for the idea's words in `js/` so nothing already built is redone. Read only the ranges you need (`js/view/art.js` and `tests/sim.test.js` are large).
- Read the `add-content` and `rules-change` skills for what a new building, good, trade or command touches.

## 2. Brainstorm

Favour about 15 features over 5, even at more work. For each core feature propose extras: more tiers or variants of a building, a new good or worker trade, a computer-player behaviour, a HUD readout or tooltip, art and animation, a sound, a tutorial hint, a quick message or ping, a map or minimap detail. Check each against the rules:

- Determinism: everything in `js/sim/` stays free of `Math.random`, clocks and the DOM, and never imports from `view/` or `ui/`.
- Online play: a new player command or world field changes `SAVE_VERSION` and maybe `PROTOCOL`, and a new World field needs a default in `js/sim/snapshot.js`.
- Speed: no per-tick scans of the whole map; cache like the neighbouring systems. Plan a `lag-check` for anything in drawing, the HUD or the simulation.
- Phones: new HUD must work on a phone (touch, no hover-only info).

If a design choice is genuinely the user's (the headline feature, solo vs online, replaces vs side option), ask with AskUserQuestion, the recommended option first, up to 4 per call. Do not ask what the code or README already answers.

## 3. Split

- Big (many features, several systems, more than one session): sequential chats of about 4-6 features each (15 features is about 3 chats, e.g. 4 + 6 + 5). Order: rules and data first, then view and HUD, then content, tests and polish spread over the others. Each chat is merged into `main` (`/finish`) before the next starts. Say why if it cannot be split. Don't cut the feature count to fit; add chats.
- Per chat name the model and effort and why in a few words: Sonnet medium for content passes (buildings, goods, art) and single systems; Sonnet high for rule changes that touch online play; Opus high for cross-system work.
- Mark things to VERIFY before building (e.g. "does the path finder handle X?") and stretch goals that can be dropped.
- Small update (one chat): skip the split, still list the extras.

## 4. Present, then save

Show a table: chat, features (numbered across the whole plan), model + effort, rule notes (`SAVE_VERSION`, `PROTOCOL`). Wait for the user's changes. When agreed, write `PLAN.md` in the format already there: `# <Title>`, a `Decisions:` line, then one `- [ ] Step N: ...` line per chat naming its features. Add under it:

- `Chat topic: <TwoWordTopicInPascalCase>` (names the chat, e.g. `SeasonsExecute`).
- `Notes:` for user decisions, VERIFY items, the model + effort per step and the extras to fold in per step.

If `PLAN.md` holds an unfinished plan the user chose to replace, overwrite it; if finished, git history keeps it. Commit `PLAN.md` on `main` (plan only, no code). Finish by telling the user to run `/chat` in a new chat.
