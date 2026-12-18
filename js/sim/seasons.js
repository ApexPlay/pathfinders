// Seasons and weather. Both follow from the seed and the tick alone, so nothing here
// is stored or changes anything: ask with seasonOf(world) and weatherOf(world).
const MINUTE = 600; // ticks

// The year, in order. The first winter comes 34 minutes in, after the quiet start.
export const SEASONS = [
  { id: 'spring', name: 'Spring', ticks: 10 * MINUTE, wet: 0.3 },
  { id: 'summer', name: 'Summer', ticks: 12 * MINUTE, wet: 0.18 },
  { id: 'autumn', name: 'Autumn', ticks: 12 * MINUTE, wet: 0.38 },
  { id: 'winter', name: 'Winter', ticks: 6 * MINUTE, wet: 0.75 },
];
export const YEAR_TICKS = SEASONS.reduce((n, s) => n + s.ticks, 0);
export const WINTER_STARTS = YEAR_TICKS - SEASONS[3].ticks; // ticks into the year
export const WINTER_WARNING = 3 * MINUTE; // the last call to store food, before winter
export const WEATHER_TICKS = 900;  // the weather can change every minute and a half
const DRY_START = 5 * MINUTE;      // a new town has fine weather to begin with

/** Ticks since this town's first spring began. */
const age = (world) => Math.max(0, world.tick - (world.seasonStart || 0));

/** A number from 0 to 1 that is always the same for this seed and these two numbers. */
export function chance(seed, a, b = 0) {
  let h = (seed ^ Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca77)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function at(world) {
  let into = age(world) % YEAR_TICKS;
  for (const s of SEASONS) {
    if (into < s.ticks) return { season: s, into };
    into -= s.ticks;
  }
  return { season: SEASONS[0], into: 0 };
}

/** 'spring', 'summer', 'autumn' or 'winter'. */
export function seasonOf(world) {
  return at(world).season.id;
}

/** 'clear', 'rain', 'fog' (spring and autumn) or (only in winter) 'snow'. */
export function weatherOf(world) {
  const t = age(world);
  if (t < DRY_START) return 'clear';
  const { season } = at(world);
  const slot = Math.floor(t / WEATHER_TICKS);
  if (chance(world.seed, slot, 77) >= season.wet) {
    // on some still mornings in spring and autumn a mist lies over the ground
    return (season.id === 'spring' || season.id === 'autumn') && chance(world.seed, slot, 78) < 0.14 ? 'fog' : 'clear';
  }
  return season.id === 'winter' ? 'snow' : 'rain';
}

/** For the HUD: the season's name, how many ticks it has left and how far into it we are. */
export function seasonInfo(world) {
  const { season, into } = at(world);
  return { id: season.id, name: season.name, into, left: season.ticks - into };
}

/** How much a growing field comes on this tick: nothing in winter, half as much again in the rain. */
export function cropGrowth(world) {
  const season = seasonOf(world);
  if (season === 'winter') return 0;
  return weatherOf(world) === 'rain' && world.tick % 2 === 0 ? 2 : 1;
}

/** Tells the people what the year is doing, and warns them ahead of winter. Changes nothing. */
export function announceSeasons(world) {
  if (world.result) return;
  const into = age(world) % YEAR_TICKS;
  let text = '';
  if (into === WINTER_STARTS - SEASONS[2].ticks) text = 'Autumn is here. Farms stop in winter, 12 minutes from now: start storing food';
  else if (into === WINTER_STARTS - WINTER_WARNING) text = 'Winter comes in 3 minutes and the farms will stop. Store up food!';
  else if (into === WINTER_STARTS) text = 'Winter is here. Nothing grows in the fields until spring';
  else if (into === 0 && age(world) > 0) text = 'Spring is here. The fields are growing again';
  if (text) for (const p of world.humans) if (!world.out[p]) world.say(p, text);
}

// Names for whoever draws things (clothes, trees) to use.
export { seasonOf as seasonAt, weatherOf as weatherAt };
