// Shared helpers for the check scripts: find files, read them once, report findings.
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));

const cache = new Map();
/** Text of a file, relative to the repo root. Read once per run. */
export function read(rel) {
  if (!cache.has(rel)) cache.set(rel, readFileSync(join(ROOT, rel), 'utf8'));
  return cache.get(rel);
}
export const exists = (rel) => existsSync(join(ROOT, rel));
export const isDir = (rel) => exists(rel) && statSync(join(ROOT, rel)).isDirectory();

/** Every file under `dir` (repo-relative, forward slashes) that ends with one of `exts`. */
export function walk(dir, exts) {
  const out = [];
  const go = (d) => {
    for (const e of readdirSync(join(ROOT, d), { withFileTypes: true })) {
      const rel = `${d}/${e.name}`;
      if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== 'vendor' && !e.name.startsWith('.')) go(rel); }
      else if (exts.some((x) => e.name.endsWith(x))) out.push(rel);
    }
  };
  go(dir);
  return out.sort();
}
export const jsFiles = () => [...walk('js', ['.js']), ...walk('tests', ['.js']), ...walk('tools', ['.js', '.mjs'])];
export const gameFiles = () => walk('js', ['.js']);

/** Blank out comments and strings' contents? Only comments: keeps line numbers so findings point at the right line. */
export const stripComments = (text) => text
  .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ''))
  .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

export const lineOf = (text, index) => text.slice(0, index).split('\n').length;
export { relative, sep };

/** A finding collector. `level` is 'error' (fails the run) or 'warn'. */
export function reporter(check) {
  const found = [];
  const add = (level) => (msg, file = '', line = 0) => found.push({ check, level, msg, file, line });
  return { found, error: add('error'), warn: add('warn') };
}
