// Leftovers that should not ship: merge markers, debug output, TODOs, stray backup files, risky HTML building.
import { gameFiles, read, stripComments, lineOf, reporter, walk, jsFiles } from './lib.js';

export async function run() {
  const r = reporter('hygiene');
  for (const f of jsFiles()) {
    const raw = read(f);
    for (const m of raw.matchAll(/^(<{7}|={7}|>{7})( |$)/gm)) r.error('merge conflict marker', f, lineOf(raw, m.index));
  }
  for (const f of gameFiles()) {
    const raw = read(f);
    const t = stripComments(raw);
    for (const m of t.matchAll(/\bconsole\s*\.\s*log\s*\(/g)) r.warn('console.log left in the game', f, lineOf(t, m.index));
    for (const m of t.matchAll(/(?:^|[;{}])\s*debugger\b/gm)) r.error('debugger statement', f, lineOf(t, m.index));
    for (const m of t.matchAll(/\b(?:eval\s*\(|new\s+Function\s*\()/g)) r.warn('eval / new Function', f, lineOf(t, m.index));
    // text from another player (names, chat) must never reach innerHTML
    for (const m of t.matchAll(/\.(?:innerHTML|outerHTML)\s*\+?=\s*[`'"][^;\n]*\$\{[^}]*\b(?:name|nick|chat|msg|message|text|label)\b[^}]*\}/gi)) r.warn('innerHTML built from something a player may have typed (a name, chat): use textContent or escape it', f, lineOf(t, m.index));
    for (const m of raw.matchAll(/\b(TODO|FIXME|XXX|HACK)\b/g)) r.warn(`${m[1]} comment`, f, lineOf(raw, m.index));
  }
  for (const ext of ['.orig', '.rej', '.bak', '.tmp', '~']) for (const f of walk('.', [ext])) if (!f.includes('godot/')) r.warn('stray backup file', f, 0);
  return r.found;
}
