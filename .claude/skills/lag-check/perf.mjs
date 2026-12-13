// Frame times of a busy town in this checkout, in headless Edge. See SKILL.md.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const layers = process.argv.includes('--layers');
const EDGE = process.env.EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const port = 8200 + Math.floor(Math.random() * 500);
const debugPort = port + 1000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const server = spawn('node', ['tools/serve.js'], { env: { ...process.env, PORT: String(port) } });
const edge = spawn(EDGE, ['--headless=new', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit', '--no-first-run', `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${mkdtempSync(join(tmpdir(), 'shot-'))}`, 'about:blank']);
const stop = (code) => { edge.kill(); server.kill(); process.exit(code); };
setTimeout(() => { console.error('Gave up.'); stop(1); }, 280000);

let tab;
for (let i = 0; i < 50 && !tab; i++) {
  try { tab = await (await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' })).json(); } catch { await wait(200); }
}
if (!tab) { console.error('Edge did not start.'); stop(1); }
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const calls = new Map();
const errors = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id) calls.get(m.id)(m);
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description);
});
const send = (method, params = {}) => new Promise((r) => { calls.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const run = async (expression) => {
  const { result } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) errors.push(result.exceptionDetails.exception?.description);
  return result.result.value;
};
const size = (width, height, mobile) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
await send('Runtime.enable');
await send('Page.enable');
await size(1100, 750, false);
await wait(800);
await send('Page.navigate', { url: `http://localhost:${port}/` });
await wait(2500);
await run("document.getElementById('solo').click()");
await wait(300);
await run("document.getElementById('normal')?.click()");
await wait(500);
await run(`window.build = (type) => {
  const w = settlers.world, hq = w.hq();
  w.enemy.nextRaid = Infinity;
  hq.stockOut.plank = Math.max(hq.stockOut.plank || 0, 90);
  hq.stockOut.stone = Math.max(hq.stockOut.stone || 0, 60);
  for (let r = 3; r < 9; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) === r && !w.place(type, hq.x + dx, hq.y + dy)) return true;
  }
  (window.unplaced ||= []).push(type);
  return false;
}`);
await run("for (const t of ['farm','farm','woodcutter','woodcutter','sawmill','forester','stonecutter','hunter','mill','bakery','cattle_farm','dairy','house','house']) build(t); for (let i = 0; i < 9000; i++) settlers.world.step();");
const measure = async (label, zoom, pan) => {
  await run(`settlers.view.cam.zoom = ${zoom}; { const hq = settlers.world.hq(); settlers.view.centerOnCell(hq.x, hq.y); }`);
  await wait(2500);
  const r = await run(`new Promise((done) => { const t = []; let last = performance.now(), n = 0; const f = (now) => { t.push(now - last); last = now; if (${pan}) settlers.view.cam.x += Math.sin(n / 40) * 14; if (++n < 180) requestAnimationFrame(f); else { t.sort((a, b) => a - b); done([t[90], t[171]]); } }; requestAnimationFrame(f); })`);
  console.log(`${label.padEnd(34)} median ${r[0].toFixed(1)} ms   95% under ${r[1].toFixed(1)} ms`);
};
await measure('default zoom, still', 1.1, false);
await measure('default zoom, panning', 1.1, true);
await measure('zoomed out, still', 0.45, false);
await measure('zoomed out, panning', 0.45, true);
if (layers) {
  // leave one part out at a time, to see what it costs
  const parts = { ground: 'settlers.view.renderer.ground', paths: 'settlers.view.renderer.paths', minimap: 'settlers.view.minimap', hud: 'settlers.hud' };
  for (const [name, on] of Object.entries(parts)) {
    const method = name === 'hud' ? 'update' : 'draw';
    await run(`window.kept = ${on}.${method}; ${on}.${method} = () => {};`);
    await measure(`default, without ${name}`, 1.1, false);
    await run(`${on}.${method} = window.kept;`);
  }
  for (const method of ['_drawTerritory', '_drawFields']) {
    await run(`settlers.view.renderer.${method} = () => {};`);
    await measure(`default, without ${method.slice(5)}`, 1.1, false);
    await run(`delete settlers.view.renderer.${method};`);
  }
  await run("settlers.world.map.trees.fill(0); settlers.world.map.rocks.fill(0);");
  await measure('default, without trees and rocks', 1.1, false);
  await run("settlers.world.map.plants.fill(0); settlers.world.map.decor.fill(0);");
  await measure('... and without plants', 1.1, false);
  await run("settlers.world.map.game.fill(0); settlers.world.map.fish.fill(0);");
  await measure('... and without animals and fish', 1.1, false);
}
console.log('not placed:', await run('(window.unplaced || []).join()') || 'none');
console.log('errors:', errors);
stop(errors.length ? 1 : 0);
