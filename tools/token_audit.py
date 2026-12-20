#!/usr/bin/env python3
"""Measure where Claude tokens go in the Settlers game repo (stdlib only; backs the /optimize skill).

Usage (repo root):
    python3 tools/token_audit.py [context|files|sessions|all] [-n N] [--sessions K] [--match TEXT]

    context   what every session pays up front: CLAUDE.md (if any), MEMORY.md of the project folders, skill descriptions, deny rules
    files     biggest tracked text files (a whole-file Read past ~6k tokens is flagged; vendor/minified files get a deny-rule hint)
    sessions  cadence of all transcripts (sessions per day / week), then the last K transcripts (default 12): turns, model mix,
              cache-read volume, costliest tool results by "carry" (result tokens x later turns), whole-file Reads of big files,
              files Read 3+ times, noisy Bash, and "batchable candidates" (consecutive requests whose calls did not need each
              other's results: session, turn, calls, cache-read tokens the extra requests re-read)
    all       everything (default)

Transcripts come from every folder under ~/.claude/projects whose name contains --match (default "settlers"), because the
Settlers sessions were started from several folders (Settlers/, settlers-game/). Token counts are bytes / 4: good to rank, not to bill.
"""

import argparse
import fnmatch
import glob
import json
import os
import re
import subprocess
import sys
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HOME = Path.home()
PROJECTS = HOME / ".claude" / "projects"
PROJECT_MATCH = "settlers"
TEXT_EXT = {".js", ".mjs", ".json", ".html", ".css", ".md", ".svg", ".gd", ".tscn", ".tres", ".cfg", ".txt", ".godot", ".yml", ".yaml"}
FLAG_TOKENS = 6000  # a whole-file Read past this many tokens is flagged


def toks(n_bytes):
    return n_bytes // 4


def fmt(t):
    if t >= 1_000_000:
        return f"{t / 1_000_000:.1f}M"
    return f"{t / 1000:.1f}k" if t >= 1000 else str(t)


def git_files():
    out = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True).stdout.decode("utf-8", "replace")
    return [p for p in out.split("\0") if p]


def project_dirs():
    if not PROJECTS.is_dir():
        return []
    return [d for d in sorted(PROJECTS.iterdir()) if d.is_dir() and PROJECT_MATCH.lower() in d.name.lower()]


def transcripts():
    return [f for d in project_dirs() for f in glob.glob(str(d / "*.jsonl"))]


def section(title):
    print(f"\n== {title} ==")


def skill_description(path):
    m = re.search(r"^description:\s*(.+)$", path.read_text(encoding="utf-8", errors="replace"), re.M)
    return m.group(1) if m else ""


# ---------------------------------------------------------------- context
def audit_context(n):
    section("ALWAYS-LOADED CONTEXT (paid by every session and subagent)")
    rows = []
    for rel in ("CLAUDE.md", ".claude/CLAUDE.md"):
        p = ROOT / rel
        if p.exists():
            rows.append((toks(p.stat().st_size), rel))
    for d in project_dirs():
        mem = d / "memory" / "MEMORY.md"
        if mem.exists():
            rows.append((toks(mem.stat().st_size), f"MEMORY.md ({d.name})"))
    for base, tag in ((ROOT / ".claude" / "skills", "repo skill"), (HOME / ".claude" / "skills", "global skill")):
        for sk in sorted(base.glob("*/SKILL.md")) if base.is_dir() else []:
            rows.append((toks(len(skill_description(sk).encode())), f"{tag} description: {sk.parent.name}"))
    for rel in (".claude/settings.json", ".claude/settings.local.json"):
        p = ROOT / rel
        if p.exists():
            try:
                deny = json.loads(p.read_text()).get("permissions", {}).get("deny", [])
            except ValueError:
                deny = []
            rows.append((toks(p.stat().st_size), f"{rel} ({len(deny)} deny rules)"))
    if not rows:
        print("  nothing always-loaded found in the repo (no CLAUDE.md, skills or memory)")
        return
    total = sum(t for t, _ in rows)
    print(f"  ~{fmt(total)} tokens in total")
    for t, name in sorted(rows, reverse=True)[:n]:
        print(f"    {fmt(t):>7}  {name}")


# ---------------------------------------------------------------- files
def deny_reads():
    out = set()
    for rel in (".claude/settings.json", ".claude/settings.local.json"):
        p = ROOT / rel
        if p.exists():
            try:
                for r in json.loads(p.read_text()).get("permissions", {}).get("deny", []):
                    m = re.match(r"Read\(\./?(.+)\)$", r)
                    if m:
                        out.add(m.group(1))
            except ValueError:
                pass
    return out


def is_denied(rel, deny):
    """A Read deny rule covers rel: exact path, a `dir/**` prefix, or an fnmatch glob."""
    return any(rel == d or (d.endswith("/**") and rel.startswith(d[:-2])) or fnmatch.fnmatch(rel, d) for d in deny)


def audit_files(n):
    section("BIGGEST TRACKED TEXT FILES")
    deny = deny_reads()
    rows = []
    for rel in git_files():
        p = ROOT / rel
        if p.suffix.lower() in TEXT_EXT and p.is_file():
            rows.append((toks(p.stat().st_size), rel))
    rows.sort(reverse=True)
    print(f"  {len(rows)} tracked text files, ~{fmt(sum(t for t, _ in rows))} tokens in total")
    print("  (!! = a whole-file Read costs over 6k tokens; use offset/limit or Grep; 'deny' = a Read deny rule already covers it)")
    for t, rel in rows[:n]:
        flags = []
        if t > FLAG_TOKENS and not is_denied(rel, deny):
            flags.append("!!")
        denied = is_denied(rel, deny)
        if denied:
            flags.append("deny")
        if not denied and ("vendor" in rel.split("/") or rel.endswith(".min.js")):
            flags.append("vendor: add a Read deny rule?")
        print(f"    {fmt(t):>7}  {rel}  {' '.join(flags)}")
    dirs = Counter(os.path.dirname(r) for _, r in rows)
    many = [(c, d) for d, c in dirs.items() if c >= 200]
    for c, d in sorted(many, reverse=True):
        print(f"  {c} files in {d or '.'}: scope Grep / Glob to a subfolder")


# ---------------------------------------------------------------- sessions
def result_text(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(b.get("text", "") for b in content if isinstance(b, dict))
    return ""


def key_of(name, inp):
    if name == "Read":
        return f"Read {inp.get('file_path', '?').replace(str(ROOT) + '/', '')}" + (" (range)" if inp.get("offset") or inp.get("limit") else "")
    if name == "Bash":
        cmd = (inp.get("command") or "").strip().split("\n")[0]
        cmd = re.sub(r"^cd [^&;]+(&&|;)\s*", "", cmd)
        return "Bash " + cmd[:90]
    if name in ("Grep", "Glob"):
        return f"{name} {inp.get('pattern', '')[:50]} in {inp.get('path', '.')}"
    return name


READ_ONLY_PY = re.compile(r"^(npm (run )?(test|serve)|node tests/|python3 tools/token_audit\.py)")
READ_ONLY_CMD = {"ls", "cat", "head", "tail", "wc", "grep", "rg", "find", "pwd", "echo", "stat", "file", "du", "tree", "diff"}
READ_ONLY_GIT = {"status", "diff", "log", "show", "branch", "rev-parse", "ls-files", "grep", "worktree list", "remote", "blame"}
BATCH_TOOLS = {"Read", "Grep", "Glob", "Bash", "Edit", "Write"}


def call_kind(name, inp):
    """'read' (no side effects), 'write' (changes files / state) or None (not mergeable: Agent, Skill, questions, ...)."""
    if name in ("Read", "Grep", "Glob"):
        return "read"
    if name in ("Edit", "Write"):
        return "write"
    if name != "Bash" or inp.get("run_in_background"):
        return None
    cmd = re.sub(r"^cd [^&;]+(&&|;)\s*", "", (inp.get("command") or "").strip())
    segs = [x.strip() for x in re.split(r"&&|;|\|\|", cmd) if x.strip()]
    for sg in segs:
        sg = re.sub(r"\|.*$", "", sg).strip()  # a pipe into tail / head / grep is still a read
        if ">" in sg.replace("2>&1", "").replace("2>/dev/null", ""):
            return "write"
        w = sg.split()
        if not w:
            continue
        if w[0] == "git":
            if " ".join(w[1:3]) in READ_ONLY_GIT or w[1:2] and w[1] in READ_ONLY_GIT:
                continue
            return "write"
        if w[0] in READ_ONLY_CMD or READ_ONLY_PY.match(sg):
            continue
        return "write"
    return "read"


def call_tokens(name, inp):
    """Distinctive strings a call names; if one shows up in an earlier result of the same group, the call needed that result."""
    toks_ = set()
    for f in ("file_path", "path"):
        v = inp.get(f)
        if v:
            toks_.add(v.replace(str(ROOT) + "/", ""))
            toks_.add(os.path.basename(v))
    if name == "Bash":
        for w in (inp.get("command") or "").split():
            w = w.strip("'\"")
            if len(w) >= 6 and not w.startswith("-") and ("/" in w or "." in w):
                toks_.add(w)
    return {t for t in toks_ if len(t) >= 6}


def call_label(name, inp):
    if name == "Bash":
        cmd = re.sub(r"^cd [^&;]+(&&|;)\s*", "", (inp.get("command") or "").strip())
        w = cmd.split()
        if w[:1] == ["python3"] and len(w) > 1:
            return "Bash " + os.path.basename(w[1])
        return "Bash " + " ".join(w[:2])
    return name


def mergeable(req, group):
    """Could every call of `req` have been sent in the same message as the calls of `group` (no call needs another's result)?"""
    gcalls = [c for r in group for c in r["calls"]]
    gtext = "".join(r["results"].get(c[0], "") for r in group for c in r["calls"])
    gpaths = {c[2].get("file_path") for c in gcalls if c[1] in ("Edit", "Write", "Read") and c[2].get("file_path")}
    gwrites = [c for c in gcalls if call_kind(c[1], c[2]) == "write"]
    gkeys = {key_of(c[1], c[2]) for c in gcalls}
    for _, name, inp in req["calls"]:
        kind = call_kind(name, inp)
        if kind is None or name not in BATCH_TOOLS:
            return False
        if name in ("Bash", "Read", "Grep", "Glob") and key_of(name, inp) in gkeys:
            return False  # the same call again is a re-run after a fix, not a missed batch
        if any(t in gtext for t in call_tokens(name, inp)):
            return False  # it names something the earlier results printed
        if name in ("Read", "Edit", "Write") and inp.get("file_path") in {c[2].get("file_path") for c in gwrites}:
            return False
        if name in ("Edit", "Write") and inp.get("file_path") in gpaths:
            return False  # edit after reading / editing the same file
        if name == "Bash" and gwrites:
            return False  # a command may check or build what an earlier call changed
        if kind == "write" and name == "Bash" and any(call_kind(c[1], c[2]) == "write" for c in gcalls):
            return False
    for _, name, inp in (c for r in group for c in r["calls"]):
        if call_kind(name, inp) is None:
            return False
    return True


def find_batchable(seq):
    """seq: requests in order (dict with calls, results, cache), None where the user typed. Returns runs of consecutive requests
    that could have been one message, as lists of requests (len >= 2)."""
    runs, group = [], None
    for r in seq + [None]:
        if r is None or not r["calls"]:
            if group and len(group) >= 2:
                runs.append(group)
            group = None
            continue
        if group and mergeable(r, group):
            group.append(r)
        else:
            if group and len(group) >= 2:
                runs.append(group)
            group = [r]
    return runs


TS_RX = re.compile(r'"timestamp"\s*:\s*"(\d{4}-\d{2}-\d{2})')
ASSISTANT_RX = re.compile(r'"type"\s*:\s*"assistant"')


def audit_cadence(files_all):
    """How often sessions happen (what turns a per-session saving into a per-day / per-week one): the first date of every
    transcript that has at least one assistant turn. Cheap: each file is read only up to its first assistant line."""
    days = Counter()
    for f in files_all:
        first = None
        with open(f, encoding="utf-8", errors="replace") as fh:
            for line in fh:
                m = TS_RX.search(line)
                if m and first is None:
                    first = m.group(1)
                if ASSISTANT_RX.search(line):
                    if first:
                        days[first] += 1
                    break
    if not days:
        return
    ordered = sorted(days)
    d0, d1 = date.fromisoformat(ordered[0]), date.fromisoformat(ordered[-1])
    span = (d1 - d0).days + 1
    n = sum(days.values())
    last7 = sum(v for k, v in days.items() if (d1 - date.fromisoformat(k)).days < 7)
    print(f"  Cadence: {n} sessions over {span} days ({d0} to {d1}, {len(days)} active days)")
    print(f"    {n / span:.1f} per calendar day, {n / len(days):.1f} per active day, ~{round(7 * n / span)} per week (last 7 days: {last7})")
    print("    use these to turn a per-session saving into a per-day and per-week one\n")


def audit_batchable(runs_all, turns_total, reads_total, n):
    """Consecutive requests whose calls did not need each other's results: one message would have saved the later requests."""
    if not runs_all:
        print("\n  Batchable candidates: none found")
        return
    saved = sum(len(r) - 1 for _, r in runs_all)
    cache = sum(q["cache"] for _, r in runs_all for q in r[1:])
    print(f"\n  Batchable candidates (heuristic: consecutive requests whose calls name nothing the earlier results printed, with no edit/build dependency):")
    print(f"    {len(runs_all)} runs, {saved} requests could have been merged = {100 * saved // max(turns_total, 1)}% of all requests,"
          f" ~{fmt(cache)} cache-read tokens ({100 * cache // max(reads_total, 1)}% of the total). An upper bound: the model often chose the next call after seeing a result.")
    kinds = Counter()
    for _, r in runs_all:
        labs = [call_label(c[1], c[2]) for q in r for c in q["calls"]]
        kinds[" + ".join(sorted(set(labs)))[:80]] += len(r) - 1
    print("    Most common mixes (requests saved):")
    for k, v in kinds.most_common(min(n, 8)):
        print(f"      {v:>3}  {k}")
    print("    Biggest runs (session, first turn, requests saved, calls):")
    for sid, r in sorted(runs_all, key=lambda x: -sum(q["cache"] for q in x[1][1:]))[:n]:
        calls = [key_of(c[1], c[2]) for q in r for c in q["calls"]]
        shown = "; ".join(x[:60] for x in calls[:4]) + (f"; +{len(calls) - 4} more" if len(calls) > 4 else "")
        print(f"      {sid} turn {r[0]['turn']:>3}  save {len(r) - 1} ({fmt(sum(q['cache'] for q in r[1:]))} cache-read)  {shown}")


def audit_sessions(n, k):
    section(f"TRANSCRIPTS (last {k} sessions of {PROJECT_MATCH})")
    all_files = transcripts()
    files = sorted(all_files, key=os.path.getmtime, reverse=True)[:k]
    if not files:
        print("  no transcripts found under", PROJECTS, "for", PROJECT_MATCH)
        return
    audit_cadence(all_files)
    models = defaultdict(lambda: [0, 0])  # turns, cache-read tokens
    batch = Counter()  # tool calls in one request: 1, or 2 and more
    by_tool = Counter()
    by_key = defaultdict(lambda: [0, 0, 0])  # tokens, calls, carry
    reads = defaultdict(list)
    whole_big = []
    runs_all = []  # (session id, [requests]) that could have been one message
    total = 0
    turns_total = 0
    for f in files:
        uses = {}
        order = []
        seen_ids = set()
        calls = Counter()  # message id -> tool calls it made
        seq = []  # requests in order, None where the user typed (for the batchable-candidates part)
        byid = {}
        callreq = {}  # tool_use id -> request
        with open(f, encoding="utf-8", errors="replace") as fh:
            for line in fh:
                try:
                    o = json.loads(line)
                except ValueError:
                    continue
                t = o.get("type")
                c = (o.get("message") or {}).get("content")
                if t == "assistant" and isinstance(c, list):
                    # Claude Code writes one transcript line per content block (thinking / text / each tool_use), all carrying the
                    # same message id and usage: one API request is one id, so count a turn only the first time an id is seen.
                    msg = o.get("message") or {}
                    mid = msg.get("id")
                    if mid is not None:
                        calls[mid] += sum(1 for b in c if b.get("type") == "tool_use")
                    if mid is None or mid not in seen_ids:
                        seen_ids.add(mid)
                        order.append("a")
                        byid[mid] = {"calls": [], "results": {}, "cache": (msg.get("usage") or {}).get("cache_read_input_tokens", 0), "turn": len(seq) + 1}
                        seq.append(byid[mid])
                        if str(msg.get("model", "")).startswith("claude"):
                            models[msg["model"]][0] += 1
                            models[msg["model"]][1] += (msg.get("usage") or {}).get("cache_read_input_tokens", 0)
                    for b in c:
                        if b.get("type") == "tool_use":
                            uses[b["id"]] = (b["name"], b.get("input") or {}, len(order))
                            if mid in byid:
                                byid[mid]["calls"].append((b["id"], b["name"], b.get("input") or {}))
                                callreq[b["id"]] = byid[mid]
                elif t == "user" and isinstance(c, list):
                    if not any(b.get("type") == "tool_result" for b in c):
                        seq.append(None)  # the user typed: a new turn starts
                    for b in c:
                        if b.get("type") == "tool_result" and b.get("tool_use_id") in uses:
                            name, inp, at = uses[b["tool_use_id"]]
                            rt = result_text(b.get("content"))
                            if b["tool_use_id"] in callreq:
                                callreq[b["tool_use_id"]]["results"][b["tool_use_id"]] = rt[:30000]
                            size = toks(len(rt.encode("utf-8", "replace")))
                            order.append(("r", name, inp, size, at))
        turns = sum(1 for x in order if x == "a")
        turns_total += turns
        for run in find_batchable(seq):
            runs_all.append((os.path.basename(f)[:8], run))
        for v in calls.values():
            if v:
                batch[min(v, 2)] += 1
        seen_a = 0
        for x in order:
            if x == "a":
                seen_a += 1
                continue
            _, name, inp, size, at = x
            carry = size * max(0, turns - at)
            key = key_of(name, inp)
            by_tool[name] += size
            total += size
            e = by_key[key]
            e[0] += size
            e[1] += 1
            e[2] += carry
            if name == "Read":
                p = inp.get("file_path", "?")
                reads[p].append(size)
                if not inp.get("offset") and not inp.get("limit") and size > FLAG_TOKENS:
                    whole_big.append((size, p.replace(str(ROOT) + "/", ""), os.path.basename(f)[:8]))
    print(f"  {len(files)} sessions, {turns_total} model requests = turns ({turns_total // len(files)} per session), {fmt(total)} tokens of tool results.")
    reads_total = sum(v[1] for v in models.values())
    if reads_total:
        mix = ", ".join(f"{m} {v[0]} turns ({100 * v[0] // max(turns_total, 1)}%, cache-read {100 * v[1] // reads_total}%)"
                        for m, v in sorted(models.items(), key=lambda kv: -kv[1][1]))
        print(f"  Models: {mix}")
        print(f"  Cache-read tokens (every turn re-reads the whole context): {fmt(reads_total)} in total, {fmt(reads_total // len(files))} per session,"
              f" {fmt(reads_total // max(turns_total, 1))} per turn on average")
        print("  (a saving of S context tokens is re-read on each later turn: S x turns of the session in cache-read tokens)")
    with_calls = sum(batch.values())
    if with_calls:
        print(f"  Tool calls per request: {100 * batch[1] // with_calls}% of the requests that call a tool make exactly one call, "
              f"{100 * batch[2] // with_calls}% make two or more (independent calls in one message share one request;"
              " each extra request re-reads the whole context)")
    audit_batchable(runs_all, turns_total, reads_total, n)
    print("\n  Tool results by tool:")
    for name, v in by_tool.most_common(8):
        print(f"    {fmt(v):>8}  {name}")
    print("\n  Biggest single costs (total tokens, calls, carry = tokens x later turns):")
    for key, (t, c, carry) in sorted(by_key.items(), key=lambda kv: -kv[1][2])[:n]:
        print(f"    {fmt(t):>7} {c:>3}x carry {fmt(carry):>7}  {key}")
    if whole_big:
        print("\n  Whole-file Reads over 6k tokens (use offset+limit or Grep first):")
        for size, p, sid in sorted(whole_big, reverse=True)[:n]:
            print(f"    {fmt(size):>7}  {p}  (session {sid})")
    rep = [(len(v), sum(v), p) for p, v in reads.items() if len(v) >= 3]
    if rep:
        print("\n  Files Read 3+ times across the sampled sessions (candidates for a CLAUDE.md note about where things live):")
        for c, s, p in sorted(rep, reverse=True)[:n]:
            print(f"    {c:>3}x {fmt(s):>7}  {p.replace(str(ROOT) + '/', '')}")
    noisy = [(t, c, key) for key, (t, c, _) in by_key.items() if key.startswith("Bash") and t / max(c, 1) > 2500]
    if noisy:
        print("\n  Bash commands averaging >2.5k tokens of output (wrap in a quiet tool or add | tail / -q):")
        for t, c, key in sorted(noisy, reverse=True)[:n]:
            print(f"    {fmt(t):>7} {c:>3}x  {key}")


def main():
    global PROJECT_MATCH
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("what", nargs="?", default="all", choices=["context", "files", "sessions", "all"])
    ap.add_argument("-n", type=int, default=12, help="rows per list")
    ap.add_argument("--sessions", type=int, default=12, help="transcripts to scan")
    ap.add_argument("--match", default=PROJECT_MATCH, help="text a ~/.claude/projects folder name must contain")
    a = ap.parse_args()
    PROJECT_MATCH = a.match
    if a.what in ("context", "all"):
        audit_context(a.n)
    if a.what in ("files", "all"):
        audit_files(a.n)
    if a.what in ("sessions", "all"):
        audit_sessions(a.n, a.sessions)
    return 0


if __name__ == "__main__":
    sys.exit(main())
