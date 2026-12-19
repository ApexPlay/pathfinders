---
name: lag-check
description: Measure how long frames take in a busy town. Use before publishing any change to drawing, the HUD or the simulation, and whenever the game feels slow.
---

From the root of the checkout being measured, in the background, with nothing else heavy running:

```bash
node --experimental-websocket .claude/skills/lag-check/perf.mjs [--layers] [--fog]
```

It prints frame times at default zoom and zoomed out, still and panning. `--layers` also leaves one part out at a time, to find what is expensive. `--fog` plays with fog of war on.

Run it on `main` and on the change, and compare. 16.7 ms is 60 frames a second, 33 ms is 30. It is a headless desktop browser, not an iPad: trust the difference more than the number, and say so.

Both scripts start headless Edge through `.claude/skills/headless.mjs`, which closes Edge (the whole process tree) and its temp profile however the run ends. A run that is hard-killed cannot clean up, so the next run sweeps profiles older than 15 minutes. To sweep by hand, run `node .claude/skills/headless.mjs`. Any new script that starts a browser or server should use `launch()` from that file.
