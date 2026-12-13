// Screenshots of the game from this checkout, in headless Edge. See SKILL.md.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [out, setup] = process.argv.slice(2);
if (!out) { console.error('usage: shot.mjs <output-folder> [setup.js]'); process.exit(1); }
mkdirSync(out, { recursive: true });
const EDGE = process.env.EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const port = 8200 + Math.floor(Math.random() * 500);
const debugPort = port + 1000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const server = spawn('node', ['tools/serve.js'], { env: { ...process.env, PORT: String(port) } });
const edge = spawn(EDGE, ['--headless', '--disable-gpu', '--no-first-run', `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${mkdtempSync(join(tmpdir(), 'shot-'))}`, 'about:blank']);
const stop = (code) => { edge.kill(); server.kill(); process.exit(code); };
setTimeout(() => { console.error('Gave up after 3 minutes.'); stop(1); }, 180000);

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
  const { result } = await send('Runtime.evaluate', { expression, returnByValue: true });
  if (result.exceptionDetails) errors.push(result.exceptionDetails.exception?.description);
  return result.result.value;
};
const size = (width, height, mobile) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
const shot = async (name) => {
  const { result } = await send('Page.captureScreenshot');
  writeFileSync(join(out, `${name}.png`), Buffer.from(result.data, 'base64'));
  console.log(join(out, `${name}.png`));
};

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
if (setup) await run(readFileSync(setup, 'utf8'));
await wait(1500);
await shot('desktop');
await size(390, 844, true);
await wait(1500);
await shot('phone');
console.log('not placed:', await run('(window.unplaced || []).join()') || 'none');
console.log('errors:', errors);
stop(errors.length ? 1 : 0);
