// The page, the manifest and the stylesheet must only point at files that exist; the icons must be the size
// the manifest says; every element the code looks up by id must be in index.html (or be built by the code).
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { read, exists, gameFiles, stripComments, lineOf, reporter, ROOT } from './lib.js';

const local = (u) => u && !/^(?:[a-z]+:|\/\/|#|data:)/i.test(u);

export async function run() {
  const r = reporter('assets');
  const html = read('index.html');
  for (const m of html.matchAll(/\b(?:src|href)\s*=\s*"([^"]+)"/g)) {
    if (local(m[1]) && !exists(m[1].split(/[?#]/)[0])) r.error(`index.html points at missing file ${m[1]}`, 'index.html', lineOf(html, m.index));
  }
  const manifest = JSON.parse(read('manifest.json'));
  for (const ic of manifest.icons || []) {
    if (!exists(ic.src)) { r.error(`manifest icon ${ic.src} is missing`, 'manifest.json'); continue; }
    const buf = readFileSync(ROOT + ic.src);
    if (buf.length > 24 && buf.toString('latin1', 1, 4) === 'PNG') {
      const size = `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`;
      if (size !== ic.sizes) r.error(`manifest says ${ic.src} is ${ic.sizes} but the image is ${size}`, 'manifest.json');
    }
  }
  if (!exists(manifest.start_url === '.' ? 'index.html' : manifest.start_url)) r.error('manifest start_url does not exist', 'manifest.json');

  const css = read('css/style.css');
  for (const m of css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
    if (local(m[1]) && !exists(posix.join('css', m[1].split(/[?#]/)[0]))) r.error(`style.css points at missing file ${m[1]}`, 'css/style.css', lineOf(css, m.index));
  }

  // ids the code looks up
  const ids = new Set([...html.matchAll(/\bid\s*=\s*"([^"]+)"/g)].map((m) => m[1]));
  const built = new Set(); // ids the code gives to elements it makes itself
  for (const f of gameFiles()) {
    const t = read(f);
    for (const m of t.matchAll(/\.id\s*=\s*['"`]([\w-]+)['"`]|\bid\s*=\s*\\?["']([\w-]+)\\?["']|\bid:\s*['"]([\w-]+)['"]/g)) built.add(m[1] || m[2] || m[3]);
  }
  for (const f of gameFiles()) {
    const t = stripComments(read(f));
    for (const m of t.matchAll(/getElementById\(\s*['"]([\w-]+)['"]\s*\)|querySelector\(\s*['"]#([\w-]+)['"]\s*\)|\$\(\s*['"]#?([\w-]+)['"]\s*\)/g)) {
      const id = m[1] || m[2] || m[3];
      if (!ids.has(id) && !built.has(id)) r.warn(`looks up element #${id}, which is not in index.html`, f, lineOf(t, m.index));
    }
  }
  return r.found;
}
