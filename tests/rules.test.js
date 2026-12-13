// Checks the rules js/sim/ has to keep. A save is just the seed and the player's
// commands, so the game must replay the same way every time, and it must run
// without a browser. Run with:  node tests/rules.test.js
import { readdirSync, readFileSync } from 'node:fs';
import { check, finish, section } from './report.js';

const SIM = new URL('../js/sim/', import.meta.url);

const BANNED = [
  [/\bMath\s*\.\s*random\b/, 'Math.random (use the seeded numbers in rng.js)'],
  [/\bDate\s*\.\s*now\b|\bnew\s+Date\b|\bperformance\s*\.\s*now\b/, 'the clock (count ticks instead)'],
  [/\bcrypto\s*\./, 'crypto (use the seeded numbers in rng.js)'],
  [/\b(window|document|navigator|localStorage|sessionStorage|requestAnimationFrame|setTimeout|setInterval)\b/, 'something from the browser'],
];
// What the simulation may import: its own files and the definitions.
const ALLOWED_IMPORT = /^(\.\/[\w-]+\.js|\.\.\/data\.js)$/;

// Blank out comments, keeping the line numbers.
const code = (text) => text
  .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ''))
  .replace(/\/\/.*$/gm, '');

section('Simulation rules');
for (const file of readdirSync(SIM, { recursive: true }).filter((f) => f.endsWith('.js')).sort()) {
  const lines = code(readFileSync(new URL(file, SIM), 'utf8')).split('\n');
  const broken = [];
  lines.forEach((line, i) => {
    const at = `js/sim/${file}:${i + 1}`;
    for (const [pattern, what] of BANNED) if (pattern.test(line)) broken.push(`${at} uses ${what}`);
    for (const [, path] of line.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g)) {
      if (!ALLOWED_IMPORT.test(path)) broken.push(`${at} imports ${path}`);
    }
  });
  check(broken.length === 0, broken.length ? broken.join('; ') : file);
}
section('Orders in a two-player game');
{
  // every order the world takes has to be passed on to the other player, or only one side carries it out
  const { ORDERS } = await import('../js/net/match.js');
  const world = code(readFileSync(new URL('world.js', SIM), 'utf8'));
  const taken = [...world.matchAll(/c\.type === '(\w+)'/g)].map((m) => m[1]);
  const missing = taken.filter((t) => !ORDERS.includes(t));
  check(taken.length > 0 && missing.length === 0, missing.length ? `not in ORDERS in js/net/match.js: ${missing.join(', ')}` : `all ${taken.length} orders are passed on`);
}
finish('rules');
