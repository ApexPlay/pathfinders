---
name: screenshot
description: Start the game from a checkout, set up a town in headless Edge and take desktop and phone screenshots. Use to check any change you can see on screen (art, HUD, map).
---

From the root of the checkout or worktree being checked, in the background:

```bash
node --experimental-websocket .claude/skills/screenshot/shot.mjs <output-folder> [setup.js]
```

It serves this checkout on a free port, starts a Normal game against the computer and writes `desktop.png` and `phone.png`. Put the output folder in the scratchpad, never in the repo. Then Read the pictures: a run without errors does not mean it looks right.

`setup.js` runs in the page before the pictures. `settlers.world`, `settlers.view`, `settlers.hud` and `settlers.ui` are there, and `build(type)` places a building near your headquarters with goods to spare:

```js
build('farm'); build('cattle_farm');
for (let i = 0; i < 3000; i++) settlers.world.step();
settlers.view.cam.zoom = 1.8;
```

The report lists page errors and whether each `build` found a spot.

Both scripts start headless Edge through `.claude/skills/headless.mjs`, which closes Edge (the whole process tree) and its temp profile however the run ends. A run that is hard-killed cannot clean up, so the next run sweeps profiles older than 15 minutes. To sweep by hand, run `node .claude/skills/headless.mjs`. Any new script that starts a browser or server should use `launch()` from that file.
