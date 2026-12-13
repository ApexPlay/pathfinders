# Settlers Prototype

A Settlers-style economy game built in [Godot 4](https://godotengine.org).
It runs on a computer with Godot 4.4 or newer, or on an iPad with
[Xogot](https://apps.apple.com/us/app/xogot-godot-for-ipad-iphone/id6469385251).

All art is drawn in code and original to this project. No graphics, sounds or
names from the Ubisoft/Blue Byte games are used.

## What works so far

- An island map from a seed: grass, lakes, mountains, forests and rock fields.
- A headquarters with starting planks and stone, plus 10 carriers. New carriers
  arrive over time, up to 40 settlers.
- Five buildings:
  - **Woodcutter:** cuts trees for logs.
  - **Forester:** plants new trees.
  - **Stonecutter:** breaks rocks for stone.
  - **Sawmill:** turns logs into planks.
  - **Guard Tower:** expands your territory once a soldier moves in.
- Construction sites. Carriers bring the materials, then the building rises.
- Workers. A free carrier becomes the woodcutter, sawyer and so on, and walks
  to the new building.
- Carriers move goods between buildings, and anything left over goes to the
  headquarters.
- Territory. You can only build inside your red border.
- Touch controls, speed (1x, 2x, 4x) and pause.

## How to play

| Action | Touch (iPad) | Mouse / trackpad |
|---|---|---|
| Move the map | Drag with one finger | Drag, or right-drag |
| Zoom | Pinch | Scroll wheel or pinch |
| Place a building | Tap its button, then tap the map | Click the button, then click the map |
| Stop placing | Tap the same button again | Click the same button again |
| See what a building is doing | Tap it | Click it |

When you're placing a building, the outline shows **green** where it fits and
**red** where it doesn't. The lighter tile below the outline is the building's
door, where settlers come and go. Woodcutters, foresters and stonecutters also
show a circle for how far their worker will walk.

A good start:

1. Put two woodcutters next to a forest.
2. Add a sawmill.
3. Put a stonecutter near the grey rocks by the mountains.
4. Add a forester so the woods grow back.
5. Build a guard tower near your border to claim more land.

## Opening it on the iPad

1. **Working Copy** (Git app): sign in to GitHub as `snehaks` under
   *Settings → Hosting Providers*, then clone
   `https://github.com/snehaks/settlers-game`.
2. **Xogot:** open the project from Working Copy's folder in the Files app.
   Xogot imports it, and *Run* starts the game.
3. After making changes, commit and push from Working Copy.

On a computer: install Godot 4.4+, choose *Import*, pick `project.godot`, and
press **F5**.

## Project layout

```
sim/                    game rules, no graphics
  world.gd              fixed 10-ticks-per-second loop, owns everything
  map.gd                terrain, trees, rocks, island generator
  pathfinding.gd        A* on the grid (no roads, like Settlers 3)
  commands.gd           player actions go through a queue
  building_types.gd     loads data/*.json
  economy/building.gd   construction, stock, production state
  economy/dispatcher.gd matches goods to buildings that need them
  units/settler.gd      walking and the carrier/worker state machine
  military/territory.gd who owns which land
view/                   reads the sim and draws it
  iso.gd                grid <-> isometric screen math
  map_view.gd           ground, mountains, border
  entities_view.gd      trees, rocks, buildings, settlers, depth-sorted
  camera.gd             pan, zoom, tap (touch and mouse)
  art/                  code-drawn art. Swap for sprites later.
ui/hud.gd               top bar, build buttons, info text
data/                   buildings.json, goods.json: costs, timings, etc.
tests/run_tests.gd      headless checks for the simulation
```

**The rule that keeps it manageable:** `sim/` never draws anything, and
`view/` never changes the game. Each tick goes like this:

1. Apply commands.
2. Buildings build or produce.
3. Free carriers become workers where needed.
4. The dispatcher hands out deliveries.
5. Settlers take a step.
6. New carriers arrive.

Because every action is a command, the same seed and commands always give the
same game. That's what later makes saves, replays and multiplayer possible.

### Adding a building

Add an entry to `data/buildings.json` with a `kind` of `gather`, `plant`,
`convert`, `military` or `storage`, plus its cost, worker and timings. Then
give it a look in `view/art/building_art.gd` under `style()`. The build button
appears on its own.

## Running the tests

```
godot --headless --path . --script res://tests/run_tests.gd
```

This simulates 8 minutes of play with a small town and checks that logs,
planks and stone get produced, that every building gets finished, and that
the game is deterministic.

## Ideas for next steps

- Food chain: fisher, hunter, farm, mill, bakery, and miners who need food.
- Mines in the mountains (coal, iron, gold), plus a smelter and toolsmith.
  Workers would then need the right tool.
- Soldiers from a weaponsmith, and attacking enemy towers.
- An AI opponent that issues the same commands a player does.
- Save and load (save the seed plus the command log).
- Sprite art to replace the drawn shapes.
- Sound and music.
