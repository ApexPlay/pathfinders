---
name: finish
description: Close out finished work in this repo - sync with main, bump SAVE_VERSION/PROTOCOL if rules or messages changed, run the tests (and screenshot/lag-check where they apply), update README, PLAN and memory, commit, merge into main, delete the worktree and branch, then publish. Use when the user types /finish, and invoke it yourself as soon as a task is built and its tests pass (no need to wait to be asked).
---

The work is built. Verify it, record it, commit it, merge it into `main`, clean up, publish. Stop at the first failing step and report it with the output; never merge on red, never weaken a test to get green.

Optional arguments: `--no-merge` (commit only, e.g. a small change made on `main` already), `--no-push` (merge but do not publish).

## 1. Orient (one Bash call)

```bash
git status --short | head -30; git diff --stat | tail -5; git branch --show-current; git worktree list; git -C "$(git worktree list --porcelain | sed -n '1s/^worktree //p')" status --short | head -5
```

The last command shows the main checkout's state. If it has uncommitted changes you did not make (another session), do not merge into it: commit on the branch and tell the user.

## 2. Sync and version numbers

- On a branch or worktree: `git merge main` into it first and resolve any conflicts. If anything beyond a trivial change came in, step 3 must run again after the merge.
- Look at what the work changed: `git diff --stat main...HEAD` plus the uncommitted changes.
  - Game rules changed (`js/sim/`, rule fields in `js/data.js`): raise `SAVE_VERSION` in `js/sim/save.js` by one above `main`'s value, taken after the merge, because parallel branches pick the same number. A new field on the World needs a default in `js/sim/snapshot.js` (see the `rules-change` skill).
  - Messages between online players changed (`js/net/`, new player commands): raise `PROTOCOL` in `js/net/match.js` the same way.
  - Drawing, HUD or docs only: no bump.

## 3. Verify (one Bash call)

```bash
npm test 2>&1 | tail -30
```

- Every check must pass. Fix real errors in the code; never delete or loosen a check.
- Changes you can see (art, HUD, map): run the `screenshot` skill and look at the desktop and phone shots.
- Changes to drawing, the HUD or the simulation: run the `lag-check` skill and compare it with `main`.
- Browsers only through those skills (`launch()` in `.claude/skills/headless.mjs`); none may be left running.
- If you could not look at something on screen, say "not seen on screen" in the report; do not claim it works.

## 4. Record

- **README.md:** "What works so far" for new player-facing features, "Project layout" for new or moved files, and building and food lists for new content (`add-content` skill).
- **PLAN.md:** tick the finished steps (`- [x]`) and add any notes the next step needs.
- **Memory** (`~/.claude/projects/<slug>/memory/`, which other sessions may edit at the same time: read it again just before each edit and replace small spans): save only what the code, README and git history do not show, such as decisions, things deliberately left out, and what comes next. Update its line in `MEMORY.md`.

## 5. Commit and merge

1. Stage files by name. Never run `git add -A` blindly, and never stage screenshots, scratch files, `.claude/settings.local.json` or untracked tools you did not write.
2. Commit in this repo's style, a plain sentence about what the player gets (e.g. `Output cap of 8 finished items per building`). End with the Co-Authored-By line from the system reminder.
3. On a branch or worktree, run from the main checkout: `git -C <main-checkout> merge --no-ff <branch> -m "Merge <branch>"`.
4. Clean up with `git worktree remove <path>`, then `git branch -d <branch>`. Remove only the worktrees and branches you created. Never touch the `kilo/worktree-pool` ones, `settlers-checks` (branch `checks`) or another session's.

## 6. Publish

Unless `--no-push` was given, run the `publish` skill from the main checkout, in the background. It merges `origin/main`, runs the tests, pushes and waits until the site is live. Say the work is live only when the skill prints `LIVE`. If it fails, report the failure; never force-push. With `--no-merge` on a branch, push only that branch: `git push -u origin <branch>`.

## 7. Report (under 12 lines)

Commit and merge hashes, any `SAVE_VERSION`/`PROTOCOL` bump, the test result, whether screenshot and lag-check ran and what they showed, what was not seen on screen, the publish result (`LIVE` or the error), the README, PLAN and memory files changed, and the next step in PLAN.md if there is one.
