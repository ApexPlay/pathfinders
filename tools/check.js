#!/usr/bin/env node
// Runs every check in tools/checks/ and prints one summary. No dependencies.
//
//   npm run check                    every check
//   npm run check -- --fast          skip the slow ones (syntax of every file)
//   npm run check -- --checks a,b    only these checks (see --list)
//   npm run check -- --only text     only findings containing the text
//   npm run check -- --changed       only findings in files git says you changed (vs main too)
//   npm run check -- --no-warn       hide warnings
//   npm run check -- --allow-report  also list findings hidden by tools/check_allow.json
//   npm run check -- --table         print the cost/balance tables from the balance check
//   npm run check -- --list          list the checks
//
// Exit code 1 when any check reports an error. Warnings never fail the run.
// Known false alarms go in tools/check_allow.json: a list of strings; a finding whose
// "check: file:line: message" text contains one of them is hidden.
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { ROOT } from './checks/lib.js';

process.removeAllListeners('warning'); // Node's note about localStorage, from the art code, is not ours

const CHECKS = ['syntax', 'imports', 'hygiene', 'assets', 'chains', 'balance', 'coverage', 'commands', 'determinism'];
const SLOW = new Set(['syntax']);

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const value = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : ''; };

if (flag('--list')) { console.log(CHECKS.map((c) => c + (SLOW.has(c) ? ' (slow)' : '')).join('\n')); process.exit(0); }

let chosen = CHECKS;
if (value('--checks')) {
  chosen = value('--checks').split(',').map((s) => s.trim()).filter(Boolean);
  const bad = chosen.filter((c) => !CHECKS.includes(c));
  if (bad.length) { console.error(`unknown check: ${bad.join(', ')} (see --list)`); process.exit(2); }
} else if (flag('--fast')) chosen = CHECKS.filter((c) => !SLOW.has(c));

const git = (a) => spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' }).stdout || '';
let changed = null;
if (flag('--changed')) {
  const names = new Set();
  for (const l of git(['status', '--porcelain']).split('\n')) if (l.trim()) names.add(l.slice(3).replace(/^.* -> /, ''));
  for (const l of git(['diff', '--name-only', 'main...HEAD']).split('\n')) if (l.trim()) names.add(l.trim());
  changed = names;
}

const allow = existsSync(new URL('./check_allow.json', import.meta.url))
  ? JSON.parse(readFileSync(new URL('./check_allow.json', import.meta.url), 'utf8')) : [];

const started = Date.now();
const results = await Promise.all(chosen.map(async (name) => {
  const t = Date.now();
  try {
    const mod = await import(`./checks/${name}.js`);
    return { name, ms: Date.now() - t, found: await mod.run({ table: flag('--table'), accept: flag('--accept') }) };
  } catch (e) {
    return { name, ms: Date.now() - t, found: [{ check: name, level: 'error', msg: `the check itself crashed: ${e.stack || e}`, file: '', line: 0 }] };
  }
}));

const text = (f) => `${f.check}: ${f.file ? f.file + (f.line ? ':' + f.line : '') + ': ' : ''}${f.msg}`;
let errors = 0, warns = 0, hidden = 0;
const hiddenList = [];
for (const r of results.sort((a, b) => chosen.indexOf(a.name) - chosen.indexOf(b.name))) {
  const shown = [];
  for (const f of r.found) {
    if (allow.some((a) => text(f).includes(a))) { hidden++; hiddenList.push(text(f)); continue; }
    if (changed && f.file && !changed.has(f.file)) continue;
    if (flag('--no-warn') && f.level === 'warn') continue;
    if (value('--only') && !text(f).includes(value('--only'))) continue;
    shown.push(f);
  }
  const e = shown.filter((f) => f.level === 'error').length;
  const w = shown.length - e;
  errors += e; warns += w;
  console.log(`${e ? 'FAIL' : w ? 'warn' : 'ok  '}  ${r.name.padEnd(12)} ${e} error(s), ${w} warning(s)  ${r.ms} ms`);
  for (const f of shown) console.log(`      ${f.level === 'error' ? 'ERROR' : 'warn '} ${text(f).slice(r.name.length + 2)}`);
}
if (flag('--allow-report') && hiddenList.length) console.log(`\nhidden by tools/check_allow.json:\n${hiddenList.map((h) => '  ' + h).join('\n')}`);
console.log(`\n${errors} error(s), ${warns} warning(s)${hidden ? `, ${hidden} hidden by the allow list` : ''}, ${Date.now() - started} ms`);
process.exit(errors ? 1 : 0);
