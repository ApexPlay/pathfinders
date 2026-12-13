// Building and goods definitions. Adding a building is mostly a matter of
// adding an entry here (and a look for it in view/art.js).
//
// kind:
//   storage  - holds goods (the headquarters)
//   gather   - worker walks out to a tree or rock and brings back a good
//   plant    - worker walks out and plants a tree
//   convert  - worker turns inputs into an output inside the building
//   military - a soldier moves in and the land around it is claimed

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
  sawmill: {
    name: 'Sawmill', kind: 'convert', cost: { plank: 2, stone: 2 }, worker: 'sawyer',
    input: { log: 1 }, output: 'plank', workTicks: 40,
  },
  guard_tower: {
    name: 'Guard Tower', kind: 'military', cost: { plank: 3, stone: 3 }, worker: 'soldier', territory: 7,
  },
};

export const GOODS = {
  log: { name: 'Logs', start: 0 },
  plank: { name: 'Planks', start: 20 },
  stone: { name: 'Stone', start: 12 },
};

export const goodName = (good) => (GOODS[good] ? GOODS[good].name : good);
