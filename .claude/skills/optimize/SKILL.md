---
name: optimize
description: One-shot repo optimizer. Triages token usage, missing checks in tests/ and copy-pasted code in js/, skips any area that is already fine, audits the rest and reports one ranked plan. Use when the user types /optimize or asks to optimize, tidy or cut token usage.
---

The user typed `/optimize`. This skill covers three areas: **triage all three cheaply, skip the ones that need nothing, audit the rest, report once, apply only what the user picks.** Measure before judging; never guess from file names. Write nothing before the user picks (CLAUDE.md edits change behaviour, so never trim it unasked).

Arguments (all optional):
- `token`, `checks` or `efficiency`: run only that area (still triaged, so it can still skip).
- `force`: skip the triage gate and audit every selected area in depth.
- anything else is a path regex (`view/`, `sim/military`) passed to the efficiency scan.

Area IDs used in the report: **T** (token), **C** (checks), **E** (efficiency). Items are numbered `T1`, `C2`, `E3`, ...

**Default answer per area is "nothing to do".** An audit that invents work makes things worse: a slow check makes every `npm test` slower, a wrong abstraction costs more than copy-paste, and a trimmed CLAUDE.md that loses a rule costs a bug. Only recommend what clears that area's bar (below).

## 1. Triage (ONE Bash call, all three areas)

```bash
echo '== TOKEN'; python3 tools/token_audit.py context 2>&1 | head -25; python3 tools/token_audit.py files -n 10 2>&1 | grep -E '!!' | head -12; python3 tools/token_audit.py sessions --sessions 5 -n 6 2>&1 | grep -E 'Cadence|Models|Tool calls per|Batchable|whole-file|3\+|>2.5k' | cut -c1-220 | head -20
echo '== CHECKS'; C=$(git log -1 --no-merges --format=%h -- tests/rules.test.js tests/data.test.js); echo "last check commit: $C ($(git rev-list --count $C..HEAD) commits ago)"; echo "fixes since:"; git log $C..HEAD -i --grep='^fix' --format='%h %s' | head -12; echo "rule edits since:"; git log $C..HEAD --format='%h %s' -- CLAUDE.md .claude/skills/add-content .claude/skills/rules-change | head -8
echo '== EFFICIENCY'; python3 tools/dup_find.py -n 8 2>&1 | head -45; E=$(git log -1 --no-merges --format=%h -i --grep='dedup\|duplicat\|shared helper'); echo "last dedup commit: ${E:-none}"; [ -n "$E" ] && git diff --shortstat $E..HEAD -- js | tail -1
```

Section names in `token_audit.py` output may drift: if a grep above prints nothing, run that part unfiltered once before concluding "no signal". Confirm flags with `<tool> -h`, never guess.

### Verdict per area

**Token needs work** if ANY of these shows (otherwise skip):
- always-loaded context (CLAUDE.md + MEMORY.md + skill descriptions) grew past ~2k tokens (it was ~0.9k in Dec 2026), or a CLAUDE.md section only some sessions need;
- a `!!` file with no hint in CLAUDE.md on how to read it (CLAUDE.md already covers `art.js` and `sim.test.js`), or a vendor/minified file with no deny rule;
- a MEMORY.md line over ~200 chars, or a memory the git log contradicts;
- the sessions sample shows a whole-file Read of a file over 6k tokens, the same file Read 3+ times in one session, a Bash command with big output and no `| tail` / `-q`, or a Batchable mix repeated across 3+ sessions.

**Checks need work** if ANY of these shows:
- 2+ `fix` commits since the last check commit that look like one *pattern* (same mistake class), or one that broke a CLAUDE.md rule;
- an edit to a rule in CLAUDE.md, `add-content` or `rules-change` since the last check commit with no test named for it.

If there are zero fix commits and zero rule edits since the last check commit, skip: say how many commits ago the last check landed.

**Efficiency needs work** if the top clusters contain at least one that clears the bar: **3+ copies, or 2 copies of 15+ lines**, differing only in names/ids/numbers, with one obvious home and **over ~20 net lines saved**, and not in a "leave alone" category (section 2E). Skip if every top cluster is leave-alone, or if under ~300 lines of `js/` changed since the last dedup and the top clusters were already judged then.

### Print the triage as this table before going deeper

| Area | Verdict | Evidence (numbers from the run above) |
| --- | --- | --- |
| Token | audit / skip | one line |
| Checks | audit / skip | one line |
| Efficiency | audit / skip | one line |

A skipped area gets its row and **nothing else**: no deep scan, no recommendations. One sentence of reason with a number ("always-loaded context 0.9k, every `!!` file has a CLAUDE.md hint, no repeated session habits: nothing worth cutting"). If all three skip, the run ends here with that table and "Nothing to optimize."; offer `/optimize force` in one line.

## 2. Deep passes (only audited areas; batch independent reads in one message)

Work in the main agent, not subagents: each subagent pays for CLAUDE.md and the brief again, and these passes are mostly measurement.

### 2T. Token audit

Per-session cost matters most (CLAUDE.md, MEMORY.md and skill descriptions are paid by every session and every subagent), then per-use (a habit or deny rule that avoids a 15k-token Read), then one-offs. `token_audit.py` estimates are bytes / 4: they rank well but are not billing. It reads transcripts from every `~/.claude/projects` folder whose name contains `settlers` (`--match` changes that). Go beyond the script:

1. **CLAUDE.md**: for each section, ask "does every session need this, or only sessions touching one system?". A **procedure** only some sessions run belongs in a skill (like `add-content`, `rules-change`), with a one-line pointer left behind. Keep what prevents an expensive mistake (determinism of `js/sim/`, headless-browser cleanup, worktrees). Give a before/after token count per cut.
2. **Memory** (`~/.claude/projects/*settlers*/memory/`): index lines over ~200 chars, finished work that can shrink to a line, memories that repeat CLAUDE.md or `git log`, stale lines (check with `git log --grep`). Memory files are shared by concurrent sessions: re-read right before each edit and replace small spans.
3. **Big files** (`!!`): is the fix a CLAUDE.md hint ("search, read a range"), a deny rule (`.claude/settings.json`, like the `js/vendor/**` one), or a small helper in `tools/`?
4. **Search traps**: unscoped `grep -r` over `js/` or the repo root (hits `js/vendor/three.min.js`, `godot/`, `node_modules/`), `.claude/worktrees/`.
5. **Noisy commands** in the sessions sample: `npm test` without `| tail` (a passing run is already quiet; a failing one is not), `git log` without `-n`, a bare `git diff`, `git worktree add` without `-q`, `ls -R`, `find` without a depth, screenshot/lag-check scripts printing whole logs.
6. **Habits** in transcripts: `cat` of several whole files in one Bash call (it does not show up in the Read lists, so look at the Bash rows), the same file Read many times, subagents for small work, reading `README.md` at the start of every session, reading `godot/` when not asked.
7. **Model and effort**: compare the `Models:` line with the work done (small edits and art tweaks do not need the costliest model); suggest only, never force.
8. **Skills**: count real use (`grep -oh '<command-name>/[a-z-]*' ~/.claude/projects/*settlers*/*.jsonl | sort | uniq -c | sort -rn`, plus `"name":"Skill"` calls). Add a skill only for a repeated sequence whose body would be over ~500 tokens and run in several sessions. Remove or shorten one with no use in ~20 transcripts (rare audits like this one are fine) or a description over ~80 tokens.

Never suggest weakening a test, the determinism rule or the headless-browser rule to save tokens.

### 2C. Checks audit

Fast static checks live in `tests/rules.test.js` (what `js/sim/` may use and import, orders passed on in `js/net/match.js`) and `tests/data.test.js` (consistency of `js/data.js`, hover cards, research groups). Each takes under 0.1 s. Game-behaviour tests live in `tests/sim.test.js`, which makes up most of `npm test`'s ~3 minutes. A new check must clear all three bars, or it is not recommended:
1. **Evidence**: a bug that really shipped or got caught late (a `fix` commit, a memory note), or a rule in CLAUDE.md / `add-content` / `rules-change` that a mistake could break silently. "It might be nice" is not evidence.
2. **Decidable without a browser**: by reading files (JS source, `js/data.js`) or by running the headless sim. Things you can only see on screen are the `screenshot` skill's job; frame times are `lag-check`'s.
3. **Cheap and quiet**: a static check under ~0.1 s, a sim test under ~1 s; zero false positives on the current tree (real hits are fine: they are fixes).

Look in one batched message:
- **Escaped bugs**: `git log -i --grep='^fix' --format='%h %ad %s' --date=short -n 60`; drop fixes that already added a test and pure balance/wording edits. For each remaining fix name the mistake as a *pattern* (e.g. "drawing code uses a helper it never imported", "a new world field missing from save/snapshot"). Two fixes of one class is strong evidence.
- **Rules with no enforcement**: read the CLAUDE.md rules and the `add-content` / `rules-change` checklists, and name the test that enforces each step (`grep -n "section(" tests/*.test.js`). A checklist step a test could check ("every building has a hover card", "every order is in ORDERS") is a candidate.
- **Existing checks' blind spots**: a rule a test covers only partly (one file, one pattern), which a fix then hit. Prefer **extending** a section in an existing test file over a new file.

**Validate every candidate before recommending it**: write a throwaway scan in the scratchpad (not `tests/`) over the real tree and report the hit count with 2-3 examples; run it on the pre-fix file (`git show <fix-sha>^:<path>`) to prove it fires on the bug it came from; `grep -n '<pattern>' tests/*.test.js` to confirm nothing covers it yet; time it. Drop anything with no evidence, that needs a browser, with false positives you cannot fix, or that is already covered.

### 2E. Efficiency audit

Read at most 2 copies per cluster, by range: `diff <(sed -n A,Bp x) <(sed -n C,Dp y)`. Classify:
- **Extract** (shared function): identical logic differing in a variable name or constant. Pick its home by who uses it: used by `js/sim/` → a file in `js/sim/` (sim may import only `./*.js` and `../data.js`; `view/` and `ui/` may import from sim); only `ui/` → a `js/ui/` file; only `view/` → a `js/view/` file.
- **Soft-code** (data): copies differ only in a list of ids, goods, numbers or texts → a table in `js/data.js` read by one loop.
- **Leave alone**, always (say so in the report so the user can overrule): drawing in `js/view/art.js` that only looks alike (each shape is tuned by eye); sim code whose numbers or conditions already differ between copies (merging changes the game); anything that would make `js/sim/` import from `view/`, `ui/` or `net/`; `godot/`.

Blast radius for each candidate: `grep -rn "<function>" js | wc -l`. Clusters of one family overlap (same files, different slices): merge them into one candidate.

## 3. Report (one message)

1. The triage table (all three rows, skipped ones included).
2. For each **audited** area only, a ranked table, biggest value first, with IDs. Mark **Rec.** yes/no (a "no" row was checked but is left alone, with the reason). Mention in one line the things you checked that were already fine.

   **T**: `| # | Finding | Tokens saved (per session / per use / one-off, say which and the source) | Effort | Proposed change | Rec. |`

   **C**: `| # | Proposed check | Test file / section | Bug class + evidence | Hits now | FP risk | Runtime | Rec. |` Say which of the three bars each clears. If none are recommended, write "No new checks needed", then what you examined (fix commits reviewed, rules mapped to their test, the closest rejects).

   **E**: `| # | Cluster (copies x lines) | Verdict | Proposed home | Net lines saved | Risk | Check after |` Risk: `low` (pure function, `npm test` covers it), `medium` (sim or HUD logic: `npm test` plus a `screenshot` run), `high` (drawing or co-op messages: needs a look on screen or a two-player test).
3. If T was audited: the saving per session, per day and per week (using the `Cadence:` line: day = per session x sessions per day; week = per session x sessions per week + one-offs), plus the per-session saving as cache-read tokens (context tokens saved x turns per session) next to an average session's cache-read volume. Give totals for the recommended items and for all items. Add only numbers you showed, mark rough ones `~`, and leave out money.
4. **Cross-area conflicts**, one line each, if any (e.g. an E extraction in a file that a T hint in CLAUDE.md names by line).
5. End with the question in its own paragraph: "Apply which? (IDs, e.g. `T1 C1 E2`; default = every Rec. yes)". Then stop.

## 4. Apply (only what the user picks)

**Order: E, then C, then T.** Refactors change what the new checks see, and token numbers must be measured last because E and C can change CLAUDE.md and file sizes.

**E (refactor).** Work in a git worktree (CLAUDE.md): `git worktree add -q ../<name> -b <name> main`, and tell the user. One cluster family per step. Behaviour stays identical: same numbers, same order of random draws in `js/sim/` (a replayed save must play the same), and the same messages between players. After each step run `npm test 2>&1 | tail -15` (about 3 minutes). For `view/` or `ui/` changes take a `screenshot`. `/finish` runs `lag-check` where it applies.

**C (new check).** Add a `section('...')` to `tests/data.test.js` (data consistency) or `tests/rules.test.js` (source rules), following the existing `check(ok, message)` style from `tests/report.js`. Behaviour goes in a new `section('...')` of `tests/sim.test.js`, next to the nearest existing one. A failure message names the file and line and says what to do. Fix real hits first. Prove it fires on the pre-fix file. If the check enforces a checklist step, add a short note to that step in `add-content` / `rules-change`.

**T (token).** CLAUDE.md cuts: move the text to the skill or README section that should hold it *before* deleting it, and leave a one-line pointer. A new helper goes in `tools/`: stdlib Python or plain Node, usage in the docstring, printing only what is needed. Memory cuts: edit or delete the file and fix its MEMORY.md line. Settings: change `.claude/settings.json` only for the rule the user chose.

**Close out.**
- E: re-run `python3 tools/dup_find.py -n 25` and quote the "~N duplicated lines" header before and after.
- C: for each new check, what it flagged on the pre-fix file and how many findings the tree had.
- T: re-run `python3 tools/token_audit.py context` and report the before/after tokens and the realised saving next to your estimate. Measured numbers (file sizes, always-loaded context) are realised. Per-use numbers stay assumptions until more sessions have run, so label them.
- Commit each area separately (`refactor: ...`, `test: ... (catches ...)`, `chore(token): ...`). Then run `/finish` yourself: it runs the tests, merges the worktree and publishes. If the user picked nothing, change nothing and do not run `/finish`.
