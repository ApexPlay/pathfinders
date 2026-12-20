#!/usr/bin/env python3
"""Find copy-pasted JavaScript (clone clusters) in js/ so a shared helper or a table in data.js can replace the copies.

Usage (repo root, standard library only, about a second for the whole tree; backs the /optimize skill):
    python3 tools/dup_find.py [options] [PATH_REGEX ...]

Method: comments are dropped, then each line is normalized. In the default `shape` mode string/number literals and
identifiers become placeholders (keywords and a few common globals stay), so a copy with renamed variables, other ids or
other numbers still matches. `--exact` keeps identifiers and numbers (only string text is blanked): strict copies.
A window of K meaningful lines (default 6) that occurs in two or more places is a clone; overlapping windows are merged
into maximal clusters. Score = (copies - 1) * lines: the lines you would save by keeping one shared copy.

    -k N          window size in meaningful lines (default 6)
    -l N          minimum cluster length in lines (default 10)
    -n N          show the top N clusters (default 25)
    --exact       keep identifiers and numbers in the comparison
    --min-files N a cluster must span at least N distinct files (default 1; 2 hides copies inside one file)
    --show M      print the first M normalized lines of the first copy of each cluster (default 0)
    --skip REGEX  skip files whose repo-relative path matches (js/vendor/ and minified files are always skipped)
    PATH_REGEX    keep only clusters with a copy in a matching file (e.g. `view/`, `sim/military`)

Output per cluster: `#rank score=S copies=C lines=L files=F` then `path:start-end` per copy. Read a range with
`sed -n A,Bp`. Not seen: structural clones with a different statement order, tests/, css/ and the old godot/ copy.
A hit is a CANDIDATE: drawing code in js/view/art.js that only looks alike, and sim code whose numbers already differ,
are often better left apart, so judge each cluster before merging.
"""
import argparse
import re
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "js"

TOKEN = re.compile(
    r'//[^\n]*|/\*.*?\*/|`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\''
    r'|\d[\w.]*|[A-Za-z_$][\w$]*|\n|[^\sA-Za-z_$\d]',
    re.S,
)
KEEP = set("""async await break case catch class const continue debugger default delete do else export extends false
finally for function get if import in instanceof let new null of return set static super switch this throw true try
typeof undefined var void while yield
Math Object Array Map Set JSON Number String Boolean Infinity NaN length push""".split())
TRIVIAL = re.compile(r'^(?:[{}()\[\];,\s]+|\}\s*else\s*\{|else\s*\{|try\s*\{|\)\s*\{|\}\s*catch.*\{)$')


def normalize(text, exact):
    """Return [(lineno, normalized line)] for the meaningful lines of one file."""
    out, cur, line = [], [], 1

    def flush(advance):
        nonlocal cur, line
        out.append((line, " ".join(cur)))
        cur = []
        out.extend((line + i + 1, "") for i in range(advance - 1))
        line += advance

    for m in TOKEN.finditer(text):
        t = m.group(0)
        if t == "\n":
            flush(1)
        elif t.startswith("//"):
            continue
        elif t.startswith("/*"):
            if "\n" in t:
                flush(t.count("\n"))
        elif t[0] in "\"'`":
            cur.append('"S"')
            if "\n" in t:
                flush(t.count("\n"))
        elif t[0].isdigit():
            cur.append(t if exact else "N")
        elif t[0].isalpha() or t[0] in "_$":
            cur.append(t if (exact or t in KEEP) else "I")
        else:
            cur.append(t)
    out.append((line, " ".join(cur)))
    res = []
    for ln, s in out:
        s = s.strip()
        if not s or TRIVIAL.match(s) or s.startswith(("import ", "export {")):
            continue
        res.append((ln, s))
    return res


def main():
    ap = argparse.ArgumentParser(add_help=False)
    ap.add_argument("paths", nargs="*")
    ap.add_argument("-k", type=int, default=6)
    ap.add_argument("-l", type=int, default=10)
    ap.add_argument("-n", type=int, default=25)
    ap.add_argument("--exact", action="store_true")
    ap.add_argument("--min-files", type=int, default=1)
    ap.add_argument("--show", type=int, default=0)
    ap.add_argument("--skip", default=None)
    ap.add_argument("-h", "--help", action="store_true")
    a = ap.parse_args()
    if a.help:
        print(__doc__)
        return
    skip = re.compile(a.skip) if a.skip else None
    keep = [re.compile(p) for p in a.paths]
    K = a.k

    files, lines = [], []
    for p in sorted(SRC.rglob("*.js")):
        rel = p.relative_to(ROOT).as_posix()
        if rel.startswith("js/vendor/") or rel.endswith(".min.js") or (skip and skip.search(rel)):
            continue
        text = p.read_text(encoding="utf-8", errors="replace")
        if re.search(r"generated|do not edit", "\n".join(text.splitlines()[:6]), re.I):
            continue
        ls = normalize(text, a.exact)
        if len(ls) >= K:
            files.append(rel)
            lines.append(ls)

    keys = []
    groups = defaultdict(list)
    for f, ls in enumerate(lines):
        texts = [t for _, t in ls]
        ks = []
        for i in range(len(texts) - K + 1):
            w = texts[i:i + K]
            if len(set(w)) < max(3, K // 2) or sum(len(x) for x in w) < K * 8:
                ks.append(None)
                continue
            k = hash(tuple(w))
            ks.append(k)
            groups[k].append((f, i))
        keys.append(ks)

    seen = set()
    clusters = []
    for f, ks in enumerate(keys):
        for i, k in enumerate(ks):
            if k is None or (f, i) in seen or len(groups[k]) < 2:
                continue
            occ = groups[k]
            ext = 0
            while True:
                nxt = {keys[g][j + ext + 1] if j + ext + 1 < len(keys[g]) else None for g, j in occ}
                if len(nxt) != 1 or None in nxt:
                    break
                ext += 1
            span = K + ext
            good, last = [], {}
            for g, j in sorted(occ):
                if last.get(g, -1) > j:
                    continue
                last[g] = j + span
                good.append((g, j))
            for g, j in occ:
                for e in range(ext + 1):
                    seen.add((g, j + e))
            if len(good) < 2:
                continue
            if keep and not any(r.search(files[g]) for g, _ in good for r in keep):
                continue
            nf = len({g for g, _ in good})
            if nf < a.min_files or span < a.l:
                continue
            clusters.append(((len(good) - 1) * span, span, good, nf))

    clusters.sort(key=lambda c: (-c[0], -c[1]))
    # drop a cluster whose copies all lie inside copies of a higher-ranked one (same family, shorter slice)
    covered, kept = defaultdict(list), []
    for c in clusters:
        span = c[1]
        if all(any(s <= j and j + span <= e for s, e in covered[g]) for g, j in c[2]):
            continue
        kept.append(c)
        for g, j in c[2]:
            covered[g].append((j, j + span))
    clusters = kept
    total = sum(c[0] for c in clusters)
    print(f"{len(files)} files, {len(clusters)} clusters, ~{total} duplicated lines "
          f"(mode={'exact' if a.exact else 'shape'}, K={K}, min lines={a.l})")
    for rank, (score, span, good, nf) in enumerate(clusters[:a.n], 1):
        print(f"\n#{rank} score={score} copies={len(good)} lines={span} files={nf}")
        for g, j in good[:8]:
            print(f"  {files[g]}:{lines[g][j][0]}-{lines[g][j + span - 1][0]}")
        if len(good) > 8:
            print(f"  ... +{len(good) - 8} more")
        if a.show:
            g, j = good[0]
            for _, t in lines[g][j:j + min(a.show, span)]:
                print(f"    | {t[:110]}")


if __name__ == "__main__":
    main()
