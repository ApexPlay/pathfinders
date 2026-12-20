// Every import must point at a real file (with the exact letter case, since the live site is
// case-sensitive and a Mac is not), and every named import must be something that file exports.
// Warns about imports never used, and exports nothing imports.
import { jsFiles, read, stripComments, lineOf, reporter } from './lib.js';
import { dirname, posix } from 'node:path';

const EXPORT_DECL = /\bexport\s+(?:async\s+)?(?:function\s*\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/g;
const EXPORT_LIST = /\bexport\s*\{([^}]*)\}(?:\s*from\s*['"]([^'"]+)['"])?/g;

export async function run() {
  const r = reporter('imports');
  const files = jsFiles();
  const fileSet = new Set(files);
  const text = Object.fromEntries(files.map((f) => [f, stripComments(read(f))]));

  // what each file exports
  const exports = {};
  const starFrom = {};
  for (const f of files) {
    const t = text[f];
    const names = new Set();
    for (const m of t.matchAll(EXPORT_DECL)) names.add(m[1]);
    for (const m of t.matchAll(EXPORT_LIST)) {
      if (m[2]) continue; // re-exports are added below, once files are resolved
      for (const part of m[1].split(',')) { const n = part.trim().split(/\s+as\s+/).pop(); if (n) names.add(n); }
    }
    if (/\bexport\s+default\b/.test(t)) names.add('default');
    exports[f] = names;
    starFrom[f] = [];
  }
  const resolve = (from, spec) => {
    if (!spec.startsWith('.')) return null;
    return posix.normalize(posix.join(dirname(from), spec));
  };
  const caseOk = (path) => fileSet.has(path);
  const lowerSet = new Map(files.map((f) => [f.toLowerCase(), f]));

  // pass 1: re-exports
  for (const f of files) {
    for (const m of text[f].matchAll(/\bexport\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) {
      for (const part of m[1].split(',')) { const n = part.trim().split(/\s+as\s+/).pop(); if (n) exports[f].add(n); }
    }
    for (const m of text[f].matchAll(/\bexport\s*\*\s*from\s*['"]([^'"]+)['"]/g)) { const to = resolve(f, m[1]); if (to) starFrom[f].push(to); }
  }
  const allExports = (f, seen = new Set()) => {
    if (seen.has(f)) return new Set();
    seen.add(f);
    const out = new Set(exports[f] || []);
    for (const to of starFrom[f] || []) for (const n of allExports(to, seen)) out.add(n);
    return out;
  };

  const used = new Map(files.map((f) => [f, new Set()])); // names other files take from f
  const wholeUsed = new Set(); // files imported as a whole (namespace or unknown use)

  for (const f of files) {
    const t = text[f];
    const check = (spec, index) => {
      const to = resolve(f, spec);
      if (!to) return null;
      const line = lineOf(t, index);
      if (!caseOk(to)) {
        const real = lowerSet.get(to.toLowerCase());
        r.error(real ? `import '${spec}' has the wrong letter case (real file: ${real}); it works on a Mac but not on the live site` : `import '${spec}' points at a file that does not exist`, f, line);
        return null;
      }
      return to;
    };
    // static imports and re-exports
    for (const m of t.matchAll(/^[ \t]*(?:import|export)\s+([^'";=()]*?)\s*from\s*['"]([^'"]+)['"]/gm)) {
      const to = check(m[2], m.index);
      if (!to) continue;
      const clause = m[1];
      const avail = allExports(to);
      const braces = clause.match(/\{([^}]*)\}/);
      const ns = clause.match(/\*\s+as\s+([\w$]+)/);
      const def = clause.replace(/\{[^}]*\}/, '').replace(/\*\s+as\s+[\w$]+/, '').replace(/,/g, '').trim();
      const isImport = /^\s*import/.test(m[0]);
      if (ns) wholeUsed.add(to);
      if (def && isImport) {
        used.get(to).add('default');
        if (!avail.has('default')) r.error(`'${to}' has no default export`, f, lineOf(t, m.index));
        if (t.split(new RegExp(`\\b${def.replace('$', '\\$')}\\b`)).length < 3) r.warn(`default import '${def}' is never used`, f, lineOf(t, m.index));
      }
      if (braces) {
        for (const part of braces[1].split(',')) {
          const [orig, local = orig] = part.trim().split(/\s+as\s+/);
          if (!orig) continue;
          used.get(to).add(orig);
          if (!avail.has(orig)) r.error(`'${orig}' is not exported by ${to}`, f, lineOf(t, m.index));
          if (isImport && t.split(new RegExp(`(?<![\\w$])(?<![\\w$)\\]]\\.)${local.replace('$', '\\$')}(?![\\w$])`)).length < 3) r.warn(`import '${local}' is never used`, f, lineOf(t, m.index));
        }
      }
    }
    // side-effect imports: import './x.js'
    for (const m of t.matchAll(/\bimport\s*['"]([^'"]+)['"]/g)) { const to = check(m[1], m.index); if (to) wholeUsed.add(to); }
    // dynamic imports: with a destructure we know the names; otherwise assume everything is used
    for (const m of t.matchAll(/(?:\{([^{}]*)\}\s*=\s*)?(?:await\s+)?\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) {
      const to = check(m[2], m.index);
      if (!to) continue;
      if (m[1]) {
        for (const part of m[1].split(',')) {
          const orig = part.trim().split(/\s*:\s*/)[0];
          if (!orig) continue;
          used.get(to).add(orig);
          if (!allExports(to).has(orig)) r.error(`'${orig}' is not exported by ${to}`, f, lineOf(t, m.index));
        }
      } else wholeUsed.add(to);
    }
  }

  // exports nothing takes (the entry file and tests export nothing that matters)
  for (const f of files) {
    if (f.startsWith('tests/') || f.startsWith('tools/') || wholeUsed.has(f)) continue;
    for (const n of exports[f]) {
      if (n === 'default' || used.get(f).has(n)) continue;
      if (text[f].split(new RegExp(`(?<![\\w$])(?<![\\w$)\\]]\\.)${n.replace('$', '\\$')}(?![\\w$])`)).length > 2) continue; // used in its own file: exported for tests or tuning
      r.warn(`'${n}' is exported but used nowhere, not even in its own file`, f, 0);
    }
  }
  return r.found;
}
