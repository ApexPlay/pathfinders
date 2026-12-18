// The kinds of island a game can be played on. Only the shape of the land differs here
// (how much forest, mountain and loose rock there is); what each looks like is in
// view/islandlook.js. Every kind keeps the same promises as the green one: each resource
// within one guard tower of a start, headquarters that can walk to each other, a river bank.

export const ISLANDS = {
  green: { name: 'Green', blurb: 'Meadows, forests and rivers', sea: -0.2, peak: 0.2, forest: 0.08, trees: 0.75, rocks: 0.45 },
  desert: { name: 'Desert', blurb: 'Dry sand and bare hills, few trees', sea: -0.2, peak: 0.26, forest: 0.3, trees: 0.6, rocks: 0.6 },
  snowy: { name: 'Snowy', blurb: 'Frozen ground and snowy pines', sea: -0.2, peak: 0.17, forest: 0.05, trees: 0.8, rocks: 0.45 },
  volcanic: { name: 'Volcanic', blurb: 'Black ash, many mountains, glowing lava', sea: -0.25, peak: 0.1, forest: 0.22, trees: 0.6, rocks: 0.6 },
};

/** What can be picked at the start. The chain of small islands comes with boats. */
export const ISLAND_IDS = ['green', 'desert', 'snowy', 'volcanic'];

/** The island named by `id`, or the green one for anything unknown (an older save has none). */
export const islandOf = (id) => ISLANDS[id] || ISLANDS.green;
export const islandId = (id) => (ISLANDS[id] ? id : 'green');
