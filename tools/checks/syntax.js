// Every .js/.mjs file must parse (node --check). Catches a half-finished edit before the browser does.
import { spawn } from 'node:child_process';
import { jsFiles, reporter, ROOT } from './lib.js';

export async function run() {
  const r = reporter('syntax');
  const files = jsFiles();
  const queue = [...files];
  const one = (file) => new Promise((done) => {
    const p = spawn(process.execPath, ['--check', file], { cwd: ROOT });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => {
      if (code) {
        const line = Number((err.match(new RegExp(`${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:(\\d+)`)) || [])[1]) || 0;
        const msg = err.split('\n').filter((l) => /Error/.test(l)).join(' ') || 'does not parse';
        r.error(msg.trim(), file, line);
      }
      done();
    });
  });
  await Promise.all(Array.from({ length: 8 }, async () => { while (queue.length) await one(queue.shift()); }));
  return r.found;
}
