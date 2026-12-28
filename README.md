# Pathfinders

A Settlers-style economy game that runs in any web browser, including Safari
on the iPad. There's nothing to install.

**Play:** https://apexplay.github.io/pathfinders/

All art is drawn in code and original to this project. No graphics, sounds or
names from the Ubisoft/Blue Byte games are used.

## Design note

Stay close to the feel of Ubisoft / Blue Byte's *The Settlers*, but don't copy it.
Borrow the genre ideas (a small economy, supply chains, settlers you watch at
work, expanding territory). Make everything else our own: art, sounds, names,
maps, text and interface. Never use or trace assets from the original games.

## What works so far

- A research tree. Mines, the smelter, weaponsmith, animals, horses, gold, magic and boats are locked
  at the start. A Library (under Town) has a scholar who makes a research point every 25 seconds
  (one Library is enough: upgrade it up to three times, each taking 30% off the time). Spend points under Research (top bar) on a step, which opens the
  A Trading Post (under Town, after researching Trade; one per town) has no worker: when you and a teammate each have one, it swaps spare goods between you every 30 seconds (above 20 in store from one side, 6 or fewer on the other), and both of you earn 1 gold for each kind of good swapped. The teammate is told when you finish one.
  buildings, goods and tools it names; copper tools and ingots wait for Copper working. The
  computer earns a point every 30 seconds on Normal (every 45 on Easy, 22 on Hard) and buys the steps in its own order.
  The steps and costs are `TECHS` in `js/data.js`.
- A new island each game: grass, lakes, mountains, forests and rock fields.
- Wild food grows in patches: apple trees, berry bushes, pumpkins and melons. A
  picked plant ripens again after 2 minutes. Building, sowing or planting clears
  them, except apple trees, which can never be removed. Wild wheat, flowers,
  mushrooms, reeds and lily pads are scenery.
- A headquarters with starting planks and stone, plus 10 carriers. New carriers
  arrive over time, up to 40 settlers.
- Buildings:
  - **Storage:** (3 planks) holds up to 25 surplus items.
  - **House:** (3 planks, 2 stone) raises the settler limit by 10.
  - **Monument:** (slow to build) wins the game for you once upgraded to level 3
    when it is finished. So does a town of 200 settlers. The computer never builds one.
  - **Wandering trader:** if the town is stuck for 30 seconds on a plank, stone, log or bread that is in
    short supply, none is stored and no working building could make it, a trader leaves a small gift at the HQ
    (a 3-minute wait between visits). Only human players get one; the computer never does. A woodcutter with no
    trees nearby still counts as a way out.
  - **Horses:** each horse sent out eats an apple, or else some grain, from your stores. A fed horse makes its rider a knight (+2 hit points); a hungry one only +1. The computer's horses are always fed.
  - **Reinforcements:** when foes come within 10 tiles of one of your manned towers, a soldier or archer from the headquarters joins it every half second until it is full. Players only, towers only (not the headquarters). Horses already make soldiers knights (+2 hit points).
  - **Upgrades:** select a finished woodcutter, farm, mill and so on and press Upgrade (twice at most): it works
    20% faster per level. A Storage holds 15 more, a Guard Tower one more soldier, a Watchtower shoots 2 tiles further.
    Mines, workshops, stables and the Shipyard can be upgraded too. A **Barracks** or **Archery Range** also makes
    every soldier or archer you send out (or put in a tower) one hit point tougher per level: a veteran corps (costs
    iron, and gold for the second level). A **Healer** reaches 4 tiles further per level. The computer does not upgrade.
  - **Woodcutter:** cuts trees for logs.
  - **Forester:** plants new trees.
  - **Stonecutter:** breaks rocks for stone.
  - **Forager:** (2 planks) picks ripe wild food, 2 fruit a trip. Farmers pick too,
    1 at a time and more slowly, when they have nothing to reap or sow.
  - **Sawmill:** turns logs into planks.
  - **Fisher:** fishes from the shore beside the shoals you can see in the water.
  - **Farm:** sows fields, waits for them to ripen, harvests grain.
  - **Mill:** grinds grain into flour. **Bakery:** bakes flour into bread.
  - **Hunter:** hunts the deer, rabbits and boar that graze by the forests, for meat.
  - **Pig Farm:** raises pigs on grain. **Butcher:** turns a pig into two pieces of meat,
    or a cow into three.
  - **Cattle Farm:** (4 planks, 2 stone) feeds grain to cattle for milk (1 grain) or a
    cow for the butcher (2 grain), whichever you have less of.
  - **Dairy:** churns milk into butter, which miners and new settlers eat.
  - **Coal / Iron / Copper Mine:** built on a seam you can see on the mountainside
    (black lumps are coal, silver is iron, rust is copper). Seams with many lumps are rich
    and dig faster. The miner eats bread, meat, fish, butter or fruit to dig, and digs 20% faster on bread.
  - **Gold Mine:** gold seams are yellow, rare and outside your starting land.
    Each soldier or archer you send out or post to a tower is paid 1 gold and fights tougher.
  - **Smelter:** 1 iron ore + 1 coal become 1 iron, or 2 copper ore + 1 coal become 2 copper.
    **Toolsmith:** iron or copper, plus planks, become an iron or a copper tool.
  - **Beekeeper:** makes honey. **Mage Hut:** gold + honey become spells; each spell shields 3 soldiers or archers you send to attack (+2 hit points). **Healer:** spends honey to mend wounded defenders in towers within 12 tiles.
    Both make whichever you have least of, out of what has been delivered. Iron is rarer:
    there are 20% more copper seams than iron ones.
  - **Weaponsmith:** iron + coal become swords, and 2 iron + coal become armor (whichever there is less of): each soldier you send out or put in a tower wears one piece, +2 hit points. **Barracks:** a sword + any food train a soldier (an **Archery Range** takes planks + any food too; bread is quickest), so winter doesn't stop training while there is fish, meat, butter or fruit. **Guard Tower:** needs a trained soldier to claim land (holds 3).
  - **Archery Range:** 2 planks + bread train an archer. **Watchtower:** holds 2 archers, who shoot enemy soldiers within 6 tiles with endless arrows. It claims no land, and raiders can destroy it.
  - **Attacking:** tap an enemy building, choose how many soldiers and archers to send with the − and + buttons (or **All**), and press Send. Archers stop 4 tiles short and shoot the defenders and anyone who comes out, but die quickly if reached, and watchtowers outrange them. They can wreck an ordinary building or a watchtower by themselves; only soldiers can take a guard tower or a headquarters.
  - **Knights and mounted archers:** if there are horses to spare when you send an army, its troops ride: soldiers first, then archers. Spare horses are those waiting at the headquarters and those under carriers standing idle. Riders march 75% faster; a mounted soldier is a **knight** (+2 hit points), a mounted archer gets +1. Those who get home hand the horse back, and a horse is lost with its rider. Camels and carriages stay at home.
  - **Sorties:** a Guard Tower holding more than one soldier sends the rest out to meet enemies who come near, then takes the survivors back. Enemy towers do the same.
  - **The enemy** (blue) lives on the far side of the island and plays by your rules: it builds, gathers, mines, makes tools and trains soldiers with its own settlers, and pushes guard towers towards you. It leaves you 30 minutes to build up, then its first raid comes at a random time in the next 5 minutes and later raids at random intervals, and answers what you do: it reinforces towers you attack, trains archers and builds watchtowers when you mass an army or push towards it, picks on your least defended tower, and raids more often when you are weak. It also keeps pushing its border towards you with new towers. Its raids bring archers and ride its spare horses too. Destroy its buildings to starve it, and capture the stronghold to win. Use the Enemy button to jump there.
  - **Normal or Hard:** when you start a game against the computer, alone or with a friend, you choose how strong it is. On Hard it starts with more goods, carriers and soldiers, builds and pushes its border out faster, and raids from 22 minutes instead of 30 (plus the same random spread) with bigger armies. A saved town remembers which it is.
  - **Island types:** the start screen has a row of island buttons under "Your next game": green (the usual meadows), desert (sand, bare hills, palms and cacti, few trees), snowy (frozen ground and snowy pines) or volcanic (black ash, many mountains, glowing lava). Each keeps the same promises as the green one: every resource within one guard tower of a start, headquarters that can walk to each other, a river bank for a Water Mill. A saved town remembers its island. (A chain of small islands comes with boats.)
  - **Fog of war:** a switch under "Your next game" on the start screen. The island starts hidden; you uncover it by growing your border (towers see 3 cells past their land), by where your people walk, and by sending a scout (the Scout button, then tap open land: it walks there, looks about and comes home, seeing 6 cells; one at a time). Uncovered ground stays uncovered. Against the computer only you have fog: the computer plays on the whole map as it always has. Two rivals each have their own fog, and soldiers can only be sent against a building you have found. Together against the computer, the two allies share one map.
  - **Tools:** every new worker (not soldiers) takes one tool from the headquarters. You start with 12 iron tools. Workers take iron before copper, and work with a copper tool takes 15% longer (walking doesn't). If no tools are left, the headquarters forges a spare copper one every 2 minutes, so you can't get stuck.
  - **Food:** beyond the first 14 settlers, every new settler eats one bread, meat, fish, butter or fruit from the headquarters, so food grows your population.
  - **Guard Tower:** expands your territory once a soldier moves in.
- Construction sites. Carriers bring the materials, then the building rises.
- Workers. A free carrier becomes the woodcutter, sawyer and so on.
- Carriers move goods between buildings. Anything left over goes to the nearest
  Storage with room, or else to the headquarters. Goods come out of a
  Storage only when nowhere else has them.
- **Horses and camels:** a **Horse Stable** or **Camel Stable** turns 2 grain
  into an animal (they pause while 6 of that kind are waiting). A free carrier
  walks to the headquarters to collect it and stays mounted. A horse rider is 75%
  faster and takes 2 items a trip; a camel rider is 25% faster and takes 3. One
  trip goes from one building to one building, and can mix goods. A rider who
  has to take up a job gives the animal back. The enemy breeds them too.
- **Carriages:** a **Carriage Works** turns 3 planks and 1 iron into a carriage
  (it pauses while 2 are waiting). A free carrier hitches it to 2 horses at the
  headquarters and drives it: a little faster than a lone horse, and 4 items a
  trip. While a carriage waits for horses, none are handed out to riders, as
  long as you have a Horse Stable. The enemy builds them too.
- **Boats:** a **Shipyard** goes on the coast of the open sea (reach it with a
  guard tower first) and turns 4 planks into a boat, up to 8 in all, waiting or at sea at the
  headquarters. Select the yard and press *Go fishing*: the boat sails
  out to a shoal far from shore, fishes, and brings 3 fish back to the yard again
  and again (up to 6 boats fishing at once; the fish are carried to the
  headquarters like any other). To attack from the water, select an enemy
  building on the coast and press *Sail*: each boat (up to 4) takes one archer
  and sails to within bowshot, shooting as an archer on land does. Archers can wreck
  a plain building from the water but cannot take a tower or headquarters, so
  soldiers still have to. The boats and surviving archers sail home; a boat whose
  archer is killed is lost. Enemy towers can shoot at them. A boat also uncovers
  the sea it passes over in a game with fog. The computer does not build
  shipyards or boats.
- **Island chain:** a fifth island type, a main island ringed by five islets that
  cannot be walked to: boats can fish round them.
- **Worn paths:** you don't build roads. Dirt trails wear in where settlers walk
  often and grow over again when they fall out of use. Carriers are quicker on
  them (25% on a faint path, 50% on a trail), and everyone leans towards using
  them, so busy routes settle into shared tracks. A building, field or new tree
  replaces the path under it.
- **Demolishing:** tap one of your buildings and press Demolish, or pick the
  hammer at the end of the build bar. Either way it takes a second tap to
  confirm. You get back 70% of the materials and stored goods (rounded down),
  and everything from an unfinished site; tools, soldiers and archers always come back.
  Demolishing a guard tower shrinks your land, and buildings left outside it
  are destroyed with no refund.
- **Breeze:** every 30 to 60 seconds a gust crosses the island: trees sway one
  after another, wheat ripples, smoke leans, flags flap and a few leaves fly.
- **Rivers:** one to three run from the mountains to the sea, never near anyone's
  starting land, and every island's are different. Cross them at the fords (the
  stepping stones), at half speed; nothing can be built there. Rivers have fish,
  and fields within two tiles of any water ripen sooner.
- **Water Mill:** (5 planks, 4 stone) goes on a river bank and turns grain into
  flour twice as fast as the Mill. Rivers keep away from starting land, so claim a
  bank with a guard tower first. The computer does not build it.
- Territory. You can only build inside your red border. Only hunters and foragers
  go out past it: woodcutters, stonecutters, fishers, foresters and farmers work
  inside it, so build guard towers to reach more trees and rock. Every start has
  some rock inside the border.
- **Overview map:** the small map on the right shows the whole island, everyone's
  land and buildings, and a box round what you are looking at. Tap or drag on it
  to go there.
- Pause, and speeds of 1x, 2x and 4x.
- **Build tabs:** one group of buildings shows at a time. A greyed button means
  you don't have the materials in store yet; you can still place it.
- **Top bar:** your settlers and how many carriers are free, any goods running
  short (red edge), and up to 5 watched goods (planks, stone and bread to begin
  with). **All goods** lists what is in store, what your building sites still
  need and how each kind of building is doing; its eye buttons choose the
  watched goods, which this browser remembers.
- **Alerts:** tap one that points to a place to go there. Stuck buildings are
  grouped by what they need ("3 need logs"), and the waiting count button (or N)
  steps through them.
- **Guide:** a ring shows the next thing to tap for the current goal, and the
  goal chip shows its picture and how far along you are.
- **Building card:** tap a building, or its roof, to see what it is doing, what it
  needs and makes, and its buttons (Pause, Upgrade, Demolish and so on); **more**
  adds its other recipes. It sits beside the building, or along the bottom on a
  narrow screen or in 3D. Close it with x, a tap on empty ground, or Esc.
- **Reading the town:** every job has its own building shape, and settlers have
  their own hats, tools and colours. Windows are lit only while a building is
  working, one at a standstill looks darker and after a while shows what it is
  waiting for, and finished goods pile up outside. Idle carriers sit, chat,
  sweep or stretch, busy doors wear the ground around them, and the border
  brightens while you are placing a building.
- **Autosave:** close the tab and the town is still there next time, on the
  same device and browser.

## How to play

When several buildings wait for materials, they are supplied in this order:
defence first (towers, then the weaponsmith, barracks and archery range), then
whatever your town is missing or another building is waiting on (wood above
all), then everything else, oldest first.

| Action | iPad / phone | Computer |
|---|---|---|
| Move the map | Drag with one finger | Drag, or two-finger scroll on a trackpad |
| Zoom | Pinch | Mouse wheel or trackpad pinch |
| Turn the map | The ↺ ↻ buttons under the minimap | Q and E |
| Place a building | Tap its button, then tap the map | Click the button, then click the map |
| See what a button is and costs | Tap it, or press and hold it | Hover over it |
| Change build group | Tap a tab; tap it again to close | Click a tab |
| Stop placing | Tap the same button again | Click it again, or press Esc |
| See what a building is doing | Tap it | Click it |

When you're placing a building, the outline shows **green** where it fits and
**red** where it doesn't. The lighter tile in front of it is the door, where
settlers come and go. Woodcutters, foresters and stonecutters also show a
circle for how far their worker will walk. On a computer the outline follows
the mouse.

A good start:

1. Put two woodcutters next to a forest.
2. Add a sawmill.
3. Put a stonecutter near the grey rocks by the mountains. Rocks run out; a Quarry on a
   mountainside without ore digs stone for good, more slowly.
4. Add a forester so the woods grow back.
5. Build a guard tower near your border to claim more land.

**On the iPad:** open the link in Safari, tap the Share button, and choose
**Add to Home Screen**. It then opens full-screen like an app.

## Playing with a friend

The start screen (also under **Menu**) has three ways to play: against the
computer alone, against a friend, or with a friend against the computer. With a
friend, you each use your own device:

1. One of you picks **Play with a friend**, then **Play versus** (you fight each
   other) or **Play co-op** (you team up against the computer) (and Normal or
   Hard), and gives the other the 8 character code (or copies the link, which
   fills it in).
2. The friend picks **I have a code** and types it. Whoever started the game
   chose how to play; the friend's game follows.

**Against each other:** you both get a headquarters with the same goods and
militia, on opposite parts of a new island, with no computer player. One of you
is red and the other blue. Capture the other headquarters to win.

**Together against the computer:** you are red and green, each with your own
headquarters, goods, land and soldiers, side by side on a slightly bigger
island, with the computer (blue) on the far side. You can't attack each other or
build on each other's land, and you don't share goods. The computer raids
whichever of you is weaker. If one headquarters falls, that town is gone and its
player watches while the other fights on; if both fall, you lose. Either of you
capturing the stronghold wins the game for both.

Either way there is no pause or speed-up, and the match is not saved: closing
the page ends it.

Everything goes through a free public relay (the MQTT brokers of
[EMQX](https://www.emqx.io) or [HiveMQ](https://www.hivemq.com)), so it works
whatever routers the two of you are behind. The players meet under a name made
from the code, and what they send is encrypted with a key made from it. Neither
player sees the other's network address. The brokers are meant for trying things
out and promise nothing, so a match depends on one of them being up. A network
that blocks unusual ports (some offices do) can block them.

## Project layout

```
index.html, css/        the page, HUD and building card styling
js/
  data.js               buildings and goods: costs, timings, workers
  main.js               connects everything, runs the game loop, autosaves
  sim/                  game rules, no drawing
    world.js            fixed 10-ticks-per-second loop, owns everything
    map.js, noise.js    terrain, trees, rocks, island generator
    islands.js          the kinds of island (how much forest, mountain and rock each has)
    fog.js              fog of war: what each player has uncovered, and scouts
    pathfinding.js      A* on the grid
    dispatcher.js       matches goods to the buildings that need them
    wear.js             paths worn in by walking, and how they fade
    building.js         construction, stock, production state
    settler.js          walking and the carrier/worker state machine
    territory.js        who owns which land
    research.js         research points and what each side has researched
    rng.js              seeded random numbers
    save.js             save = seed + the player's commands
  view/                 the view: cached ground chunks plus sprites
    renderer.js         ground (cached), then everything else, sorted by depth
    idle.js             stands idle carriers in an arc before their headquarters
    paths.js            draws the worn dirt trails
    art.js              goods, farm animals, fields and water, drawn in code
    buildings.js        building bodies, moving parts and sites
    bodies/             the silhouettes of each group of buildings
    styles.js, shapes.js  building sizes and colours; shared drawing helpers
    people.js, nature.js  settlers; trees, rocks, wild plants and animals
    figure.js           the people's heads, bodies and legs, cached as sprites
    bstate.js, badges.js  what a building is doing, and the badge over a waiting one
    pick.js             which building a tap on a roof means
    border.js, yards.js the edge of each land; trodden earth by busy doors
    camera.js           pan, zoom, tap (touch, mouse and trackpad)
    turned.js           a quarter-turned copy of what the ground and trails read
    iso.js              grid <-> isometric screen math
  net/link.js           the connection between two players, through a public relay
  net/mqtt.js           the little of MQTT the relay needs
  net/match.js          keeps two games in step: only orders are sent
  ui/hud.js             top bar, goods, alerts, build buttons and their tooltips
  ui/card.js            the card for the selected building
  ui/guide.js           the ring on the next thing to tap
  ui/research.js        the Research panel
  ui/menu.js            the start screen
  ui/icons.js           pictures for the build buttons
tests/                  data, simulation-rule and simulation checks (no browser)
godot/                  the earlier Godot version, kept for reference
```

**The rule that keeps it manageable:** `js/sim/` never draws anything, and
`js/view/` never changes the game. Each tick goes like this:

1. Apply commands.
2. Buildings build or produce.
3. Free carriers become workers where needed.
4. The dispatcher hands out deliveries.
5. Settlers take a step.
6. New carriers arrive.
7. Unused paths fade a little.

Every player action goes through a command, and all randomness comes from a
seed. So the same seed and commands always give the same game. That's how
saving works: a save is just the seed plus the list of commands, usually under
a few KB, and loading replays them.

### Adding a building

Add an entry to `js/data.js` with a `kind` of `gather`, `plant`, `convert`,
`military` or `storage`, plus its cost, worker and timings. Then give it a look
in `js/view/styles.js` under `STYLES` and draw its body in `js/view/bodies/`.
The build button appears on its own.

## Running it locally

ES modules don't load from `file://`, so serve the folder:

```
npm start                        # then open http://localhost:8000
npm test                         # all tests; only failures and a summary
npm test -- --verbose            # every check and the simulation's figures
npm run check                    # bug-hunting scripts (see below); errors fail, warnings are hints
```

### Bug-hunting checks (`npm run check`)

Nine small scripts in `tools/checks/`, run together by `tools/check.js`. They look at the code and the data, not at play,
and take about two seconds. Errors make the run fail; warnings never do.

| check | looks for |
| --- | --- |
| `syntax` | a file that does not parse |
| `imports` | an import of a missing file, a wrong letter case (fine on a Mac, broken on the live site), a name the file does not export; unused imports and dead exports |
| `hygiene` | merge markers, `debugger`, `console.log`, TODOs, player text going into `innerHTML` |
| `assets` | files `index.html`, the manifest and the stylesheet point at; icon sizes; ids the code looks up |
| `chains` | goods that can never be made, buildings that can never be built, research cycles, unknown goods in costs and recipes |
| `balance` | upgrades that cost no more than the level before, a research step cheaper than one it needs, a recipe strictly worse than its sibling (`--table` prints the figures) |
| `coverage` | a building with no look or hover card, duplicate or overlong names, art for things that no longer exist |
| `commands` | the `rules-change` checklist: orders in `ORDERS`, orders the HUD sends, new `World` fields defaulted in `snapshot.js`, `SAVE_VERSION` / `PROTOCOL` raised when the rules or orders changed |
| `determinism` | maths that differs between browsers, locale-dependent text in `js/sim/`, and the same town played twice and saved and reloaded |

```
npm run check -- --fast            # skip the slowest check
npm run check -- --checks chains,balance --table
npm run check -- --changed         # only findings in files you changed
npm run check -- --only snapshot   # only findings containing a word
npm run check -- --accept          # after bumping SAVE_VERSION / PROTOCOL on purpose: record the new baseline
```

A known false alarm goes in `tools/check_allow.json` (a list of strings; any finding containing one is hidden).
`tools/check_baseline.json` records the rules fingerprint, the two version numbers and the `World` fields.

GitHub runs the tests on every pull request and on every push to `main`.

## Publishing

The live copy is served by GitHub Pages straight from the root of this repo
(`apexplay/pathfinders`, branch `main`). Push to `main` and it updates in a
minute or two. The old address, `snehaks.github.io/settlers/`, only redirects here.

## Ideas for next steps

- Food chain: fisher, hunter, farm, mill, bakery, and miners who need food.
- Mines in the mountains (coal, iron, gold), plus a smelter and toolsmith.
  Workers would then need the right tool.
- Soldiers from a weaponsmith, and attacking enemy towers.
- Sound and music.
