// Shared by the screenshot and lag-check scripts: start headless Edge and the dev
// server, and make sure every process and temp profile is gone when the run ends,
// however it ends (finished, crashed, timed out, Ctrl+C).
//
// Run `node .claude/skills/headless.mjs` on its own to sweep up leftovers from older runs.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PREFIX = 'shot-'; // every profile dir this makes starts with this, under the temp folder
const STALE_MS = 15 * 60 * 1000; // an older profile is from a run that ended without cleaning up

/** Kill a process and everything it started. On Windows, child.kill() leaves Edge's renderers behind. */
export function killTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  else { try { process.kill(-pid, 'SIGKILL'); } catch { try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ } } }
}

/** Stop Edge processes started with one of our temp profiles that is older than `maxAge`, and delete it. */
export function sweep(maxAge = STALE_MS) {
  const root = tmpdir();
  let dirs = [];
  try { dirs = readdirSync(root).filter((d) => d.startsWith(PREFIX)); } catch { return 0; }
  const old = dirs.filter((d) => { try { return Date.now() - statSync(join(root, d)).mtimeMs > maxAge; } catch { return false; } });
  if (!old.length) return 0;
  if (process.platform === 'win32') {
    // the processes that carry one of these profile dirs on their command line
    const names = old.map((d) => `'*${d}*'`).join(',');
    spawnSync('powershell', ['-NoProfile', '-Command',
      `Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $c = $_.CommandLine; $c -and (@(${names}) | Where-Object { $c -like $_ }) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`], { stdio: 'ignore' });
  } else {
    for (const d of old) spawnSync('pkill', ['-f', join(root, d)], { stdio: 'ignore' });
  }
  for (const d of old) { try { rmSync(join(root, d), { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { /* still locked: the next sweep gets it */ } }
  return old.length;
}

/**
 * Start `node tools/serve.js` and headless Edge. Returns `stop(code)`, which closes both
 * (the whole Edge tree, and its profile) and exits. It also runs on every other way out.
 */
export function launch({ edgeArgs, port, debugPort, edge: edgePath, giveUpMs, giveUpMessage }) {
  sweep();
  const profile = mkdtempSync(join(tmpdir(), PREFIX));
  const server = spawn('node', ['tools/serve.js'], { env: { ...process.env, PORT: String(port) } });
  const edge = spawn(edgePath, [...edgeArgs, `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, 'about:blank']);
  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    killTree(edge.pid);
    killTree(server.pid);
    // Windows lets go of the profile's files a moment after the processes die, so retry
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { /* the sweep will get it */ }
  };
  const stop = (code) => { cleanup(); process.exit(code); };
  // A run that is killed outright (no signal, no exit event) can't clean up after itself, so a
  // tiny watcher does it: when this process is gone it closes Edge and the server and deletes the profile.
  const watcher = spawn(process.execPath, [fileURLToPath(import.meta.url), '--watch', String(process.pid), String(edge.pid), String(server.pid), profile],
    { detached: true, stdio: 'ignore', windowsHide: true });
  watcher.unref();
  process.on('exit', cleanup);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(sig, () => stop(130));
  process.on('uncaughtException', (e) => { console.error(e); stop(1); });
  process.on('unhandledRejection', (e) => { console.error(e); stop(1); });
  setTimeout(() => { console.error(giveUpMessage); stop(1); }, giveUpMs).unref();
  return stop;
}

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--watch') {
    // watcher mode: wait for the run that started us to end, then close whatever it left
    const [parent, edgePid, serverPid, profile] = process.argv.slice(3);
    const timer = setInterval(() => {
      if (!alive(Number(edgePid)) && !alive(Number(serverPid))) process.exit(0); // it cleaned up itself
      if (alive(Number(parent))) return;
      clearInterval(timer);
      killTree(Number(edgePid));
      killTree(Number(serverPid));
      try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { /* the sweep will get it */ }
      process.exit(0);
    }, 2000);
  } else {
    console.log(`Swept ${sweep(0)} leftover profile(s).`);
  }
}
