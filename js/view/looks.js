// How each settler looks, worked out from its id alone. Nothing here touches the
// simulation or the save: the same id always gives the same face, name and build.

export const SKINS = [[0.96, 0.8, 0.66], [0.9, 0.72, 0.55], [0.8, 0.6, 0.42], [0.62, 0.43, 0.29], [0.44, 0.29, 0.2]];
export const HAIRS = [[0.2, 0.13, 0.08], [0.42, 0.26, 0.12], [0.86, 0.7, 0.34], [0.12, 0.1, 0.1], [0.66, 0.28, 0.12], [0.3, 0.2, 0.12]];
export const GREY = [0.78, 0.78, 0.8];

const NAMES = [
  'Ada', 'Bram', 'Cora', 'Dunstan', 'Edda', 'Falk', 'Greta', 'Hale', 'Ines', 'Joren', 'Kára', 'Leif', 'Mabel', 'Nils', 'Orla',
  'Piet', 'Quill', 'Rhea', 'Sten', 'Tilda', 'Ulf', 'Vera', 'Wren', 'Yorick', 'Zita', 'Alder', 'Brenna', 'Corwin', 'Dagna',
  'Elric', 'Fenna', 'Garrick', 'Hilde', 'Ivo', 'Jessa', 'Knut', 'Lysa', 'Marek', 'Nessa', 'Osric', 'Petra', 'Rurik', 'Sunniva',
  'Torin', 'Una', 'Viggo', 'Wilda', 'Aldous', 'Birgit', 'Colm', 'Dara', 'Emmet', 'Freya', 'Gunnar', 'Hanna', 'Isolde', 'Jory',
  'Karin', 'Lorcan', 'Mira',
];
const SURNAMES = ['Miller', 'Reed', 'Ashby', 'Holt', 'Marsh', 'Thorne', 'Weaver', 'Fenwick', 'Brook', 'Cobb', 'Dale', 'Fell'];

const mixBits = (id, salt) => {
  let h = Math.imul(id + 1, 2654435761) ^ Math.imul(salt + 7, 40503);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  return (h ^ (h >>> 16)) >>> 0;
};

export const DIRTY_TRADES = new Set(['miner', 'smelter', 'toolsmith', 'weaponsmith', 'stonecutter']);
const cache = new Map();

/** Everything fixed about one settler's looks. Cached: the same object comes back each frame. */
export function looksOf(id, role = 'carrier') {
  const key = id * 64 + (role === 'carrier' ? 1 : role === 'soldier' || role === 'archer' ? 2 : 0);
  let l = cache.get(key);
  if (l) return l;
  const h = mixBits(id, 1);
  const g = mixBits(id, 2);
  const military = role === 'soldier' || role === 'archer';
  const woman = ((h >>> 12) & 1) === 1;
  const ageRoll = (g >>> 4) % 100;
  const age = military ? 1 : role === 'carrier' && ageRoll < 12 ? 0 : ageRoll >= 88 ? 2 : 1; // 0 kid, 1 adult, 2 elder
  const style = (h >>> 16) % 4;
  l = {
    woman,
    age,
    skin: SKINS[(g >>> 12) % SKINS.length],
    hair: age === 2 ? GREY : HAIRS[(h >>> 20) % HAIRS.length],
    style, // men: 0 short, 1 shaggy, 2 bald; women: 0 long, 1 bun, 2 plait, 3 bob
    beard: !woman && age !== 0 && ((h >>> 24) % 5) < 2,
    build: ((g >>> 20) & 3) === 0 ? 0 : ((g >>> 20) & 3) === 1 ? 2 : 1, // 0 slim, 1 average, 2 stocky
    mood: ((g >>> 24) % 4) === 0 ? 'tired' : ((g >>> 24) % 4) === 1 ? 'cheerful' : 'calm',
    trim: [0.3 + ((h >>> 8) & 7) * 0.06, 0.2 + ((h >>> 11) & 7) * 0.05, 0.12 + ((g >>> 8) & 7) * 0.04], // belt and cuffs
    shade: (((h >>> 2) & 7) - 3.5) * 0.025, // each tunic a touch lighter or darker than its trade's colour
    outfit: (g >>> 16) % 4, // 0 plain, 1 vest, 2 stripe, 3 patch
    rank: military ? ((h >>> 5) % 100 < 55 ? 0 : (h >>> 5) % 100 < 85 ? 1 : (h >>> 5) % 100 < 96 ? 2 : 3) : 0,
    size: age === 0 ? 0.68 : age === 2 ? 0.93 : 1,
  };
  cache.set(key, l);
  return l;
}

/** A name that goes with the id. */
export function nameOf(id) {
  const h = mixBits(id, 3);
  return `${NAMES[h % NAMES.length]} ${SURNAMES[(h >>> 8) % SURNAMES.length]}`;
}

const titleCase = (s) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** [name, line, mood] shown when a settler is hovered or tapped. */
export function describeSettler(s) {
  const l = looksOf(s.id, s.role);
  const age = l.age === 0 ? 'young helper' : l.age === 2 ? 'elder' : '';
  const rank = ['', 'Veteran', 'Sergeant', 'Captain'][l.rank];
  const job = `${rank ? `${rank} ` : ''}${titleCase(s.role)}`;
  return [nameOf(s.id), age ? `${job}, ${age}` : job, l.mood === 'tired' ? 'Looks tired' : l.mood === 'cheerful' ? 'In good spirits' : 'Steady'];
}

// --- Pets: purely for show, never part of the world -------------------------------
const PET_NAMES = ['Biscuit', 'Pepper', 'Maple', 'Barley', 'Button', 'Nutmeg', 'Clover', 'Sooty', 'Mochi', 'Rusty', 'Pip', 'Bramble', 'Hazel', 'Tansy', 'Moss', 'Ember'];

/** The pet at a house, or null. About one house in two has a dog or a cat. */
export function petOf(b) {
  const h = mixBits(b.id ?? (b.x * 977 + b.y), 9);
  if (h % 2 !== 0) return null;
  return { kind: (h >>> 4) & 1 ? 'dog' : 'cat', tone: (h >>> 8) % 4, seed: h >>> 12, name: PET_NAMES[(h >>> 14) % PET_NAMES.length] };
}

/** [name, line] for the hover card of a pet. */
export function describePet(pet) {
  return [pet.name, `A ${['ginger', 'grey', 'white', 'tan'][pet.tone]} ${pet.kind}, lives in the house nearby`];
}

/** Where a pet is, as an offset from its house in world units, and which way it faces. */
export function petAt(pet, t) {
  const u = t * 0.22 + (pet.seed % 100);
  const x = Math.sin(u * 1.3) * 26 + Math.sin(u * 0.45) * 14;
  const y = 14 + Math.cos(u * 1.1) * 8;
  const moving = Math.cos(u * 1.3) * 26 * 1.3 * 0.22 > 0 ? 1 : -1;
  const rest = Math.sin(u * 0.9) > 0.55; // now and then it sits down
  return { x, y, way: moving, rest };
}
