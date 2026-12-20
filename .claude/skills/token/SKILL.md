---
name: token
description: Audit this game repo for ways to cut Claude token usage (always-loaded context, big files, expensive habits and unbatched tool calls seen in past transcripts). Use when the user types /token or asks to reduce token usage or context cost.
---

The user typed `/token`. Audit this repo for token waste and report ranked, concrete savings. Measure first, then judge; do not guess from file names. Report first, change things only after the user picks (CLAUDE.md edits change behaviour, so never add or trim it unasked).

Optional argument: `context`, `files` or `sessions` limits the audit to that part. No argument means all three.

## 1. Measure

```bash
python3 tools/token_audit.py [context|files|sessions|all] [-n ROWS] [--sessions K] [--match TEXT]
```

Estimates are bytes / 4: they rank well but do not bill. Transcripts are read from every `~/.claude/projects` folder whose name contains `settlers` (the sessions were started from `Settlers/` and `settlers-game/`; change it with `--match`). Three parts:

- **context**: what every session pays before doing anything (CLAUDE.md if there is one, MEMORY.md, skill descriptions, deny rules).
- **files**: biggest tracked text files; `!!` means a whole-file Read costs over 6k tokens. `js/vendor/three.min.js` (about 187k tokens) should never be Read: the deny rule `Read(./js/vendor/**)` is in `.claude/settings.json`.
- **sessions**: a `Cadence:` line (sessions per day / week: the multipliers for savings), then the last K transcripts: turns per session, model mix, cache-read tokens (every turn re-reads the whole context), results by tool, costliest calls ranked by *carry* (result tokens x later turns), whole-file Reads, files Read 3+ times, noisy Bash, and **Batchable candidates**.

**Batchable candidates** lists runs of consecutive requests whose calls did not need each other's results (session, first turn, calls, cache-read tokens the extra requests re-read) and the most common mixes. It is an upper bound (the model often picked the next call after seeing a result). Read the mixes for repeated habits (for example `git status` / `git log` / `git worktree list` as three requests, or `grep` then `sed -n` of the same file) and propose a short CLAUDE.md line for the recurring ones.

Then go beyond the script:

1. **Workflow habits** in the transcripts: `cat` of several whole source files in one Bash call (invisible to the Read lists: look at the Bash rows), the same file Read many times, subagents for small work, searching `js/` without scoping, reading `README.md` at the start of every session (a short CLAUDE.md with the file map would be cheaper).
2. **Noisy commands**: `npm test` without `| tail`, `git log` without `-n`, `git worktree add` without `-q`, `ls -R`, `find` without a depth.
3. **Model and effort**: compare the `Models:` line with the work done (small edits and asset passes do not need the costliest model); only suggest, never force.
4. **Godot copy**: `godot/` mirrors the JS game; check sessions that Read both and whether a note on which one is authoritative would save reads.

## 2. Report

Reply with a ranked table, biggest saving first:

| # | Finding | Est. tokens saved (per session, or one-off) | Effort | Rec. | Proposed change |
| --- | --- | --- | --- | --- | --- |

- Say which measurement each number comes from (script section or your own count) and mark rough numbers with `~`.
- Separate **per-session** savings (paid every session) from **per-use** savings (a deny rule or habit that avoids a 10k-token Read) and **one-off** cleanups.
- Include things you checked that were already fine in one line.
- Under the table give the saving per session, per day and per week using the `Cadence:` line, plus the same saving as cache-read tokens (context tokens saved x turns per session) next to the average session's cache-read volume.
- Then ask which items to apply (name the recommended set as the default). End that question in its own paragraph.

## 3. Apply (only what the user picks)

- Deny rules and other settings: edit `.claude/settings.json` (shared, committed) only for the rule the user chose.
- A CLAUDE.md or memory change: keep it short (a file map, a batching line) and show the before / after token count from `python3 tools/token_audit.py context`.
- A new helper script goes in `tools/`, stdlib only, usage in the docstring, printing only what is needed.
- Finish by re-running `python3 tools/token_audit.py context` and reporting the before / after numbers.
