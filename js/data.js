// Building and goods definitions. Adding a building is mostly a matter of
// adding an entry here (and a look for it in view/art.js).
//
// kind:
//   storage  - holds goods (the headquarters and Storage buildings). Surplus goes to the
//              nearest Storage with room (each holds `capacity` items), or
//              the headquarters if there is none. Goods are taken out
//              of a Storage only when nowhere else has them.
//   gather   - worker walks out to a tree or rock and brings back a good
//   plant    - worker walks out and plants a tree
//   convert  - worker turns inputs into an output inside the building
//   fish     - worker fishes from the shore (resource: 'fish' on a grass cell next to water)
//   recipes  - a workshop with several; it makes whichever output there is least of
//   hqLimit  - a workshop idles while the headquarters and stores already hold this many of its output
//   gather 'fruit' - the worker picks ripe wild plants; they ripen again later
//   mine     - (kind 'convert' with eats:true) built on a mountain edge; eats food to dig; bread digs faster
//   farm     - worker sows fields, waits for them to ripen, and brings back the harvest
//   military - a soldier from the headquarters moves in and the land around it is claimed;
//              it holds up to `capacity` defenders
//   watch    - a watchtower: archers from the headquarters move in and shoot enemy soldiers
//              within `range`; it claims no land
//   effect   - (on a convert building's recipe or definition) instead of making a good, it does
//              something when the work is done: 'heal' mends wounded defenders within `radius`
//   effect 'research' - a library: each time its scholar finishes, you gain a research point (see TECHS)
//   housing  - no worker; each finished one raises the settler cap by `housing`
//   decoration - no worker; only prettier. Each finished one makes a festival last longer.
//   monument - no worker; the player who finishes one wins the game (see MONUMENT_WIN in sim/world.js).
//              `buildTicks` is how long it takes once every material is there (others take BUILD_TICKS)

export const BUILDINGS = {
  headquarters: { name: 'Headquarters', kind: 'storage', placeable: false, cost: {}, territory: 9 },
  woodcutter: {
    name: 'Woodcutter', kind: 'gather', cost: { plank: 2 }, worker: 'woodcutter',
    resource: 'tree', output: 'log', radius: 7, workTicks: 30, restTicks: 10,
  },
  forester: {
    name: 'Forester', kind: 'plant', cost: { plank: 2 }, worker: 'forester',
    radius: 5, workTicks: 25, restTicks: 40,
  },
  stonecutter: {
    name: 'Stonecutter', kind: 'gather', cost: { plank: 2 }, worker: 'stonecutter',
    resource: 'rock', output: 'stone', radius: 7, workTicks: 40, restTicks: 10,
  },
  // Rocks run out; the mountain doesn't. Slower than a stonecutter, but it never stops.
  quarry: {
    name: 'Quarry', kind: 'convert', cost: { plank: 4 }, worker: 'stonecutter',
    onMountain: true, input: {}, output: 'stone', workTicks: 90, hqLimit: 40,
  },
  sawmill: {
    name: 'Sawmill', kind: 'convert', cost: { plank: 2, stone: 2 }, worker: 'sawyer',
    input: { log: 1 }, output: 'plank', workTicks: 40,
  },
  storage: { name: 'Storage', kind: 'storage', cost: { plank: 3 }, capacity: 25 },
  house: { name: 'House', kind: 'housing', cost: { plank: 3, stone: 2 }, housing: 10 },
  // Pretty things for the town. No worker. Each finished one makes a festival last longer (see sim/festival.js).
  // Needs no worker: when you and a teammate both have one, it swaps goods you have plenty of for goods they have plenty of (sim/tradepost.js).
  trading_post: { name: 'Trading Post', kind: 'post', cost: { plank: 6, stone: 4 } },
  bench: { name: 'Bench', kind: 'decoration', cost: { plank: 1 } },
  lamp_post: { name: 'Lamp Post', kind: 'decoration', cost: { plank: 1, stone: 1 } },
  flower_bed: { name: 'Flower Bed', kind: 'decoration', cost: { plank: 1 } },
  fountain: { name: 'Fountain', kind: 'decoration', cost: { stone: 4 } },
  fisher: {
    name: 'Fisher', kind: 'gather', cost: { plank: 2 }, worker: 'fisher',
    resource: 'fish', output: 'fish', radius: 7, workTicks: 45, restTicks: 10,
  },
  forager: {
    name: 'Forager', kind: 'gather', cost: { plank: 2 }, worker: 'forager',
    resource: 'fruit', output: 'fruit', yield: 2, radius: 7, workTicks: 30, restTicks: 10,
  },
  hunter: {
    name: 'Hunter', kind: 'gather', cost: { plank: 2 }, worker: 'hunter',
    resource: 'game', output: 'meat', radius: 7, workTicks: 55, restTicks: 40,
  },
  farm: {
    name: 'Farm', kind: 'farm', cost: { plank: 3, stone: 1 }, worker: 'farmer',
    output: 'grain', radius: 5, workTicks: 30, pickTicks: 60, restTicks: 10, maxFields: 6, growTicks: 220,
  },
  mill: {
    name: 'Mill', kind: 'convert', cost: { plank: 3, stone: 2 }, worker: 'miller',
    input: { grain: 1 }, output: 'flour', workTicks: 40,
  },
  // A wheel in the river grinds twice as fast as sails.
  water_mill: {
    name: 'Water Mill', kind: 'convert', cost: { plank: 5, stone: 4 }, worker: 'miller',
    onRiver: true, input: { grain: 1 }, output: 'flour', workTicks: 20,
  },
  bakery: {
    name: 'Bakery', kind: 'convert', cost: { plank: 3, stone: 2 }, worker: 'baker',
    input: { flour: 1 }, output: 'bread', workTicks: 50,
  },
  beekeeper: {
    name: 'Beekeeper', kind: 'convert', cost: { plank: 3, stone: 1 }, worker: 'beekeeper',
    input: {}, output: 'honey', yield: 2, workTicks: 110, hqLimit: 20,
  },
  olive_grove: {
    name: 'Olive Grove', kind: 'convert', cost: { plank: 3, stone: 1 }, worker: 'farmer',
    input: {}, output: 'olive', workTicks: 75, hqLimit: 20,
  },
  oil_press: {
    name: 'Oil Press', kind: 'convert', cost: { plank: 3, stone: 2 }, worker: 'oilmaker',
    input: { olive: 2 }, output: 'olive_oil', workTicks: 60, hqLimit: 16,
  },
  pig_farm: {
    name: 'Pig Farm', kind: 'convert', cost: { plank: 3, stone: 2 }, worker: 'pigfarmer',
    input: { grain: 1 }, output: 'pig', workTicks: 80,
  },
  // Cattle are milked for butter, or raised for the butcher. Whichever there is less of comes next.
  cattle_farm: {
    name: 'Cattle Farm', kind: 'convert', cost: { plank: 4, stone: 2 }, worker: 'cowherd',
    output: 'cow', workTicks: 80,
    recipes: [
      { input: { grain: 1 }, output: 'milk', hqLimit: 12 },
      { input: { grain: 2 }, output: 'cow', hqLimit: 8 },
    ],
  },
  goat_farm: {
    name: 'Goat Farm', kind: 'convert', cost: { plank: 3, stone: 2 }, worker: 'goatherd',
    output: 'goat', workTicks: 75,
    recipes: [
      { input: { grain: 1 }, output: 'milk', hqLimit: 12 },
      { input: { grain: 1 }, output: 'goat', hqLimit: 10 },
    ],
  },
  chicken_coop: {
    name: 'Chicken Coop', kind: 'convert', cost: { plank: 3, stone: 1 }, worker: 'poulterer',
    output: 'egg', workTicks: 60,
    recipes: [
      { input: { grain: 1 }, output: 'egg', yield: 2, hqLimit: 16 },
      { input: { grain: 1 }, output: 'chicken', hqLimit: 10 },
    ],
  },
  dairy: {
    name: 'Dairy', kind: 'convert', cost: { plank: 3, stone: 2 }, worker: 'dairymaid',
    input: { milk: 1 }, output: 'butter', workTicks: 50,
  },
  cheesery: {
    name: 'Cheesery', kind: 'convert', cost: { plank: 3, stone: 2 }, worker: 'cheesemaker',
    input: { milk: 1 }, output: 'cheese', workTicks: 55,
  },
  butcher: {
    name: 'Butcher', kind: 'convert', cost: { plank: 3, stone: 2 }, worker: 'butcher',
    output: 'meat', workTicks: 50,
    recipes: [
      { input: { pig: 1 }, output: 'meat', yield: 2 },
      { input: { goat: 1 }, output: 'meat', yield: 2 },
      { input: { chicken: 1 }, output: 'meat', yield: 1 },
      { input: { cow: 1 }, output: 'meat', yield: 3 }, // a cow is a bigger animal
    ],
  },
  coal_mine: {
    name: 'Coal Mine', kind: 'convert', cost: { plank: 3, stone: 2 }, worker: 'miner',
    onMountain: true, deposit: 1, seam: 'a black coal seam',
    eats: true, input: {}, output: 'coal', yield: 2, workTicks: 70, richTicks: 45, hqLimit: 24,
  },
  iron_mine: {
    name: 'Iron Mine', kind: 'convert', cost: { plank: 3, stone: 2 }, worker: 'miner',
    onMountain: true, deposit: 2, seam: 'a silver iron seam',
    eats: true, input: {}, output: 'ore', yield: 2, workTicks: 70, richTicks: 45, hqLimit: 24,
  },
  copper_mine: {
    name: 'Copper Mine', kind: 'convert', cost: { plank: 3, stone: 2 }, worker: 'miner',
    onMountain: true, deposit: 3, seam: 'a rusty copper seam',
    eats: true, input: {}, output: 'copper', yield: 2, workTicks: 70, richTicks: 45, hqLimit: 24,
  },
  gold_mine: {
    name: 'Gold Mine', kind: 'convert', cost: { plank: 4, stone: 4 }, worker: 'miner',
    onMountain: true, deposit: 4, seam: 'a yellow gold seam',
    eats: true, input: {}, output: 'gold', yield: 1, workTicks: 90, richTicks: 60, hqLimit: 24,
  },
  smelter: {
    name: 'Smelter', kind: 'convert', cost: { plank: 3, stone: 3 }, worker: 'smelter',
    output: 'iron', workTicks: 60,
    recipes: [
      { input: { ore: 1, coal: 1 }, output: 'iron', hqLimit: 24 },
      // copper melts easily: the same coal does twice as much
      { input: { copper: 2, coal: 1 }, output: 'copper_ingot', yield: 2, hqLimit: 24, tech: 'copper' },
    ],
  },
  toolsmith: {
    name: 'Toolsmith', kind: 'convert', cost: { plank: 3, stone: 2 }, worker: 'toolsmith',
    output: 'iron_tool', workTicks: 60,
    recipes: [
      { input: { iron: 1, plank: 1 }, output: 'iron_tool', hqLimit: 20 },
      { input: { copper_ingot: 1, plank: 1 }, output: 'copper_tool', hqLimit: 20, tech: 'copper' },
    ],
  },
  weaponsmith: {
    name: 'Weaponsmith', kind: 'convert', cost: { plank: 3, stone: 3 }, worker: 'weaponsmith',
    output: 'sword', workTicks: 70,
    // swords for the Barracks, and armor that gives each soldier sent out (or put in a tower) more hit points
    recipes: [
      { input: { iron: 1, coal: 1 }, output: 'sword', hqLimit: 12 },
      { input: { iron: 2, coal: 1 }, output: 'armor', hqLimit: 8 },
    ],
  },
  barracks: {
    name: 'Barracks', kind: 'convert', cost: { plank: 4, stone: 4 }, worker: 'trainer',
    input: { sword: 1 }, eats: true, output: 'soldier', workTicks: 80, hqLimit: 16,
  },
  guard_tower: {
    name: 'Guard Tower', kind: 'military', cost: { plank: 3, stone: 3 }, worker: 'soldier', territory: 7, capacity: 3,
  },
  // Magic. The mage turns gold and honey into spells, and each spell shields soldiers you
  // send to attack. The healer spends honey or olive oil to mend wounded defenders in the towers nearby.
  mage_hut: {
    name: 'Mage Hut', kind: 'convert', cost: { plank: 4, stone: 4 }, worker: 'mage',
    input: { gold: 1, honey: 1 }, output: 'spell', workTicks: 120, hqLimit: 6,
  },
  healer: {
    name: 'Healer', kind: 'convert', cost: { plank: 3, stone: 3 }, worker: 'healer',
    effect: 'heal', radius: 12, workTicks: 80,
    recipes: [
      { input: { honey: 1 }, effect: 'heal' },
      { input: { olive_oil: 1 }, effect: 'heal' },
      { input: { salve: 1 }, effect: 'heal' },
    ],
  },
  explorer_post: {
    name: "Explorer's Lodge", kind: 'convert', cost: { plank: 4, stone: 2 }, worker: 'explorer',
    output: 'herbs', workTicks: 95,
    recipes: [
      { name: 'Wild Foraging', input: {}, output: 'herbs', hqLimit: 12 },
      { name: 'Spice Trade', input: {}, output: 'spices', hqLimit: 12 },
      { name: 'Salt Panning', input: {}, output: 'salt', hqLimit: 12 },
    ],
  },
  workshop: {
    name: 'Artisan Workshop', kind: 'convert', cost: { plank: 4, stone: 3 }, worker: 'artisan',
    output: 'rations', workTicks: 70,
    recipes: [
      { name: "Wayfarer's Hardtack", input: { flour: 1, egg: 1, salt: 1 }, output: 'rations', yield: 2, hqLimit: 20 },
      { name: 'Spiced Jerky', input: { meat: 1, spices: 1 }, output: 'rations', yield: 2, hqLimit: 20 },
      { name: 'Salted Catch', input: { fish: 1, salt: 1 }, output: 'rations', yield: 2, hqLimit: 20 },
      { name: "Ploughman's Pack", input: { bread: 1, cheese: 1 }, output: 'rations', yield: 2, hqLimit: 20 },
      { name: 'Buttered Brioche', input: { flour: 1, butter: 1, egg: 1 }, output: 'rations', yield: 3, hqLimit: 20 },
      { name: 'Honeyed Fruitcake', input: { fruit: 1, honey: 1, spices: 1 }, output: 'rations', yield: 3, hqLimit: 20 },
      { name: 'Herbal Poultice', input: { herbs: 1, olive_oil: 1 }, output: 'salve', yield: 2, hqLimit: 16 },
      { name: 'Honeyed Balm', input: { herbs: 1, honey: 1 }, output: 'salve', yield: 2, hqLimit: 16 },
      { name: 'Spiced Unguent', input: { spices: 1, olive_oil: 1 }, output: 'salve', yield: 2, hqLimit: 16 },
      { name: "Alchemist's Charm", input: { gold: 1, herbs: 1, spices: 1 }, output: 'spell', yield: 1, hqLimit: 12 },
    ],
  },
  thief_den: {
    name: "Thief's Hideout", kind: 'convert', cost: { plank: 4, stone: 2 }, worker: 'thief',
    output: 'gold', workTicks: 140,
    recipes: [
      { name: 'Gold Heist', input: {}, output: 'gold', hqLimit: 8 },
      { name: 'Armory Pilfer', input: {}, output: 'iron', hqLimit: 10 },
      { name: 'Pantry Raid', input: {}, output: 'spices', hqLimit: 10 },
    ],
  },
  archery_range: {
    name: 'Archery Range', kind: 'convert', cost: { plank: 4, stone: 3 }, worker: 'trainer',
    input: { plank: 2 }, eats: true, output: 'archer', workTicks: 80, hqLimit: 8,
  },
  watchtower: {
    name: 'Watchtower', kind: 'watch', cost: { plank: 4, stone: 4 }, worker: 'archer', capacity: 2, range: 6,
  },
  horse_stable: {
    name: 'Horse Stable', kind: 'convert', cost: { plank: 3, stone: 2 }, worker: 'stablehand',
    input: { grain: 2 }, output: 'horse', workTicks: 150, hqLimit: 6,
  },
  camel_stable: {
    name: 'Camel Stable', kind: 'convert', cost: { plank: 3, stone: 2 }, worker: 'stablehand',
    input: { grain: 2 }, output: 'camel', workTicks: 150, hqLimit: 6,
  },
  carriage_works: {
    name: 'Carriage Works', kind: 'convert', cost: { plank: 4, stone: 3 }, worker: 'wainwright',
    input: { plank: 3, iron: 1 }, output: 'carriage', workTicks: 150, hqLimit: 2,
  },
  // Boats. A shipyard goes on the coast of the open sea. Boats wait at the headquarters like horses; each can be
  // sent out fishing, or carry one archer to shoot an enemy building on the coast (see sim/boats.js).
  shipyard: {
    name: 'Shipyard', kind: 'convert', cost: { plank: 5, stone: 2 }, worker: 'shipwright',
    onShore: true, input: { plank: 4 }, output: 'boat', workTicks: 160, hqLimit: 8,
  },
  // Research. A scholar turns time into research points, which pay for the TECHS below.
  library: {
    name: 'Library', kind: 'convert', cost: { plank: 5, stone: 3 }, worker: 'scholar',
    effect: 'research', workTicks: 250,
    recipes: [{ input: {}, effect: 'research' }],
  },
  // Peaceful win: build the Monument base, then upgrade it to level 3 to win the game.
  monument: {
    name: 'Monument', kind: 'monument', cost: { plank: 30, stone: 30, copper_ingot: 4 }, buildTicks: 1200, minSettlers: 120,
  },
  // The enemy's base. Not buildable; the game places it on the far side of the island.
  stronghold: { name: 'Enemy Stronghold', kind: 'storage', placeable: false, cost: {}, territory: 9 },
};

// Upgrades: a finished building of these kinds can be improved twice, for goods taken from the
// headquarters and stores. `costs[0]` buys level 1, `costs[1]` level 2. Each level multiplies the time
// its work takes by `speed`, and adds `capacity` (people it holds or goods it stores) and `range`.
const FASTER = (speed = 0.8) => ({ costs: [{ plank: 4, stone: 2 }, { plank: 6, stone: 4, iron: 2 }], speed });
// Training buildings also make everyone they train tougher: each level gives every soldier (barracks) or
// archer (archery range) you send out, or put in a tower, `veteran` more hit points.
const TRAINING = { costs: [{ plank: 4, stone: 4, iron: 2 }, { plank: 6, stone: 6, iron: 4, gold: 1 }], speed: 0.8, veteran: 1 };
export const UPGRADES = {
  woodcutter: FASTER(), stonecutter: FASTER(), fisher: FASTER(), hunter: FASTER(), forager: FASTER(),
  quarry: FASTER(), sawmill: FASTER(), farm: FASTER(), mill: FASTER(), water_mill: FASTER(), bakery: FASTER(),
  pig_farm: FASTER(), cattle_farm: FASTER(), goat_farm: FASTER(), chicken_coop: FASTER(), smelter: FASTER(), toolsmith: FASTER(),
  forester: FASTER(), beekeeper: FASTER(), olive_grove: FASTER(), oil_press: FASTER(), dairy: FASTER(), cheesery: FASTER(), butcher: FASTER(),
  explorer_post: FASTER(), workshop: FASTER(), thief_den: FASTER(),
  coal_mine: FASTER(), iron_mine: FASTER(), copper_mine: FASTER(), gold_mine: FASTER(),
  weaponsmith: FASTER(), mage_hut: FASTER(), shipyard: FASTER(),
  horse_stable: FASTER(), camel_stable: FASTER(), carriage_works: FASTER(),
  // One library is enough: instead of more of them, upgrade it. Each level takes 30% off the time per point
  // (25 s, then 17, 12 and 9 s).
  library: { costs: [{ plank: 6, stone: 4 }, { plank: 8, stone: 6, iron: 2 }, { plank: 10, stone: 8, iron: 4 }], speed: 0.7 },
  barracks: TRAINING, archery_range: TRAINING,
  healer: { costs: [{ plank: 4, stone: 3 }, { plank: 6, stone: 5, iron: 2 }], speed: 0.8, radius: 4 },
  storage: { costs: [{ plank: 5, stone: 3 }, { plank: 8, stone: 6 }], capacity: 15 },
  guard_tower: { costs: [{ plank: 4, stone: 5 }, { plank: 6, stone: 8, iron: 2 }], capacity: 1 },
  watchtower: { costs: [{ plank: 5, stone: 5 }, { plank: 8, stone: 8, iron: 2 }], range: 2 },
  monument: { costs: [{ plank: 30, stone: 35, iron: 10, copper_ingot: 6 }, { stone: 45, iron: 15, copper_ingot: 10, gold: 12 }, { plank: 30, stone: 60, iron: 20, copper_ingot: 14, gold: 20 }], win: true },
};

// The research tree. Each step costs research points (one per finished spell of a scholar's work at a
// Library), needs the steps in `needs`, and unlocks the buildings in `unlocks` (and so the goods and
// tools they make). A recipe with `tech: 'x'` is not made until x is researched. Anything in no
// `unlocks` list is there from the start.
export const TECH_GROUPS = ['Mining and metals', 'Farming', 'Transport', 'Magic and sea']; // how the Research panel groups the steps
export const TECHS = {
  mining: { group: 'Mining and metals', name: 'Mining', cost: 6, needs: [], unlocks: ['coal_mine', 'iron_mine'], gives: 'coal and iron ore' },
  smelting: { group: 'Mining and metals', name: 'Smelting', cost: 8, needs: ['mining'], unlocks: ['smelter'], gives: 'iron' },
  arms: { group: 'Mining and metals', name: 'Weaponsmithing', cost: 10, needs: ['smelting'], unlocks: ['weaponsmith', 'thief_den'], gives: 'swords, armor and thief hideout' },
  copper: { group: 'Mining and metals', name: 'Copper working', cost: 10, needs: ['smelting'], unlocks: ['copper_mine'], gives: 'copper ore, copper and copper tools' },
  gold: { group: 'Mining and metals', name: 'Prospecting', cost: 8, needs: ['mining'], unlocks: ['gold_mine'], gives: 'gold' },
  animals: { group: 'Farming', name: 'Animal husbandry', cost: 6, needs: [], unlocks: ['cattle_farm', 'goat_farm', 'chicken_coop', 'dairy', 'cheesery'], gives: 'cows, goats, chickens, eggs, milk, butter and cheese' },
  groves: { group: 'Farming', name: 'Bees and olives', cost: 5, needs: [], unlocks: ['beekeeper', 'olive_grove', 'oil_press'], gives: 'honey, olives and olive oil' },
  crafts: { group: 'Farming', name: 'Artisan crafts', cost: 6, needs: [], unlocks: ['explorer_post', 'workshop'], gives: 'explorer lodge, artisan workshop, rations and salve' },
  horses: { group: 'Transport', name: 'Horse breeding', cost: 8, needs: ['animals'], unlocks: ['horse_stable'], gives: 'horses, which carry two loads' },
  camels: { group: 'Transport', name: 'Camel breeding', cost: 8, needs: ['horses'], unlocks: ['camel_stable'], gives: 'camels, which carry three' },
  wagons: { group: 'Transport', name: 'Carriages', cost: 10, needs: ['horses', 'smelting'], unlocks: ['carriage_works'], gives: 'carriages, which carry four' },
  magic: { group: 'Magic and sea', name: 'Spellcraft', cost: 12, needs: ['gold', 'groves'], unlocks: ['mage_hut'], gives: 'spells to shield your attackers' },
  sailing: { group: 'Magic and sea', name: 'Seafaring', cost: 10, needs: [], unlocks: ['shipyard'], gives: 'boats, to fish at sea or shoot from' },
  trade: { group: 'Transport', name: 'Trade', cost: 6, needs: [], unlocks: ['trading_post'], gives: 'trading posts that earn gold by swapping spare goods with your teammate' },
  roads: { group: 'Transport', name: 'Paved roads', cost: 8, needs: ['mining'], unlocks: [], gives: 'stone-paved roads that speed up carriers' },
};

/** The research that unlocks a building, or '' if it is there from the start. */
export const techOf = (typeId) => Object.keys(TECHS).find((t) => TECHS[t].unlocks.includes(typeId)) || '';

export const GOODS = {
  log: { name: 'Logs', start: 0 },
  plank: { name: 'Planks', start: 30 },
  stone: { name: 'Stone', start: 14 },
  fish: { name: 'Fish', start: 0 },
  fruit: { name: 'Fruit', start: 0 },
  grain: { name: 'Grain', start: 0 },
  flour: { name: 'Flour', start: 0 },
  bread: { name: 'Bread', start: 0 },
  pig: { name: 'Pigs', start: 0 },
  cow: { name: 'Cows', start: 0 },
  goat: { name: 'Goats', start: 0 },
  chicken: { name: 'Chickens', start: 0 },
  egg: { name: 'Eggs', start: 0 },
  milk: { name: 'Milk', start: 0 },
  butter: { name: 'Butter', start: 0 },
  cheese: { name: 'Cheese', start: 0 },
  meat: { name: 'Meat', start: 0 },
  coal: { name: 'Coal', start: 0 },
  ore: { name: 'Iron ore', start: 0 },
  iron: { name: 'Iron', start: 0 },
  copper: { name: 'Copper ore', start: 0 },
  copper_ingot: { name: 'Copper', start: 0 },
  gold: { name: 'Gold', start: 0 },
  honey: { name: 'Honey', start: 0 },
  olive: { name: 'Olives', start: 0 },
  olive_oil: { name: 'Olive oil', start: 0 },
  herbs: { name: 'Wild herbs', start: 0 },
  spices: { name: 'Spices', start: 0 },
  salt: { name: 'Sea salt', start: 0 },
  rations: { name: 'Rations', start: 0 },
  salve: { name: 'Herbal salve', start: 0 },
  spell: { name: 'Spells', start: 0 },
  iron_tool: { name: 'Iron tools', start: 12 },
  copper_tool: { name: 'Copper tools', start: 0 },
  sword: { name: 'Swords', start: 0 },
  armor: { name: 'Armor', start: 0 },
  soldier: { name: 'Soldiers', start: 6 },
  archer: { name: 'Archers', start: 0 },
  horse: { name: 'Horses', start: 0 },
  camel: { name: 'Camels', start: 0 },
  carriage: { name: 'Carriages', start: 0 },
  boat: { name: 'Boats', start: 0 },
};

// What a carrier can ride or drive, and how many goods a carrier takes per trip.
// (How fast each one goes is in sim/settler.js.)
export const MOUNTS = ['carriage', 'horse', 'camel'];
export const CAPACITY = { '': 1, horse: 2, camel: 3, carriage: 4 }; // '' = on foot

// What a carrier collects from the headquarters to set off on each, and hands back afterwards.
export const MOUNT_PARTS = { horse: { horse: 1 }, camel: { camel: 1 }, carriage: { carriage: 1, horse: 2 } };

// What miners and new settlers can eat, in the order it is reached for.
export const FOODS = ['rations', 'bread', 'egg', 'meat', 'fish', 'cheese', 'butter', 'fruit'];

// A miner or trainer who eats bread, eggs, or rations works in this fraction of the usual time (other food gives no bonus).
export const BREAD_DIG_TIME = 0.8;

// The kinds of tool, in the order a new worker reaches for them.
export const TOOLS = ['iron_tool', 'copper_tool'];

// Work with a copper tool takes this many times as long.
export const COPPER_TOOL_TIME = 1.15;

/** What a workshop can make: its `recipes`, or else the single one written on the building. */
export const recipesOf = (def) => def.recipes
  || [{ input: def.input || {}, output: def.output, yield: def.yield, hqLimit: def.hqLimit, effect: def.effect }];

// Troops are trained people: they are kept at the headquarters, never in a Storage.
export const TROOPS = ['soldier', 'archer'];
export const isTroop = (good) => TROOPS.includes(good);

// Troops, riding animals and carriages are kept at the headquarters only, and never lose
// any of their number when a building is demolished.
export const staysAtHq = (good) => isTroop(good) || MOUNTS.includes(good) || good === 'spell' || good === 'boat' || good === 'armor';

/** The troop that mans a building of this kind, or '' for an ordinary building. */
export const troopOf = (def) => (def.kind === 'military' ? 'soldier' : def.kind === 'watch' ? 'archer' : '');

// Every worker except troops takes one tool from the headquarters (or a Storage) when they start the job.
export const needsTool = (def) => !!def.worker && !troopOf(def);

export const goodName = (good) => (GOODS[good] ? GOODS[good].name : good);

/** Goods sorted into groups: the top bar lists them this way, and a Storage can be told which groups to take. */
export const STORE_GROUPS = [
  ['Materials', ['log', 'plank', 'stone']],
  ['Food', ['fish', 'fruit', 'grain', 'flour', 'bread', 'egg', 'rations', 'pig', 'cow', 'goat', 'chicken', 'milk', 'butter', 'cheese', 'meat', 'honey', 'olive', 'olive_oil', 'herbs', 'spices', 'salt', 'salve']],
  ['Metal', ['coal', 'ore', 'iron', 'copper', 'copper_ingot', 'gold']],
  ['Tools', ['iron_tool', 'copper_tool']],
  ['Army', ['sword', 'armor', 'soldier', 'archer', 'spell']],
  ['Transport', ['horse', 'camel', 'carriage', 'boat']],
];
