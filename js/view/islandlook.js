// What each kind of island looks like (the land itself is in sim/islands.js). Colours are
// 0..1 triples. Ground, trees and the minimap read the look of the island being played.

export const LOOKS = {
  green: {
    lush: [0.5, 0.72, 0.32], dry: [0.64, 0.78, 0.36], deep: [0.36, 0.56, 0.26], straw: [0.78, 0.76, 0.4],
    sand: [0.93, 0.87, 0.67], rock: [0.5, 0.47, 0.43], shallow: [0.4, 0.76, 0.84],
    blades: ['rgba(52,104,40,0.42)', 'rgba(190,234,110,0.55)'], grain: ['rgba(32,70,26,0.32)', 'rgba(238,248,150,0.4)'],
    tufts: ['rgba(40,98,34,0.22)', 'rgba(212,212,92,0.26)', 'rgba(134,108,60,0.16)'],
    flowers: true, tone: [0, 0, 0], capAt: 42, cap: 'rgb(246,248,252)', lava: false,
    mini: ['#3576a6', '#8b8378', '#4c843e', '#94c25e'],
  },
  chain: { // the green island's colours, brighter, with turquoise shallows
    lush: [0.52, 0.74, 0.34], dry: [0.66, 0.8, 0.38], deep: [0.38, 0.58, 0.28], straw: [0.8, 0.78, 0.42],
    sand: [0.96, 0.91, 0.72], rock: [0.54, 0.5, 0.44], shallow: [0.36, 0.8, 0.86],
    blades: ['rgba(52,104,40,0.42)', 'rgba(196,238,114,0.55)'], grain: ['rgba(32,70,26,0.32)', 'rgba(240,250,154,0.4)'],
    tufts: ['rgba(40,98,34,0.22)', 'rgba(212,212,92,0.26)', 'rgba(134,108,60,0.16)'],
    flowers: true, tone: [0, 0, 0], capAt: 42, cap: 'rgb(246,248,252)', lava: false,
    mini: ['#308cb0', '#8b8378', '#4c843e', '#98c864'],
  },
  desert: {
    lush: [0.86, 0.73, 0.45], dry: [0.93, 0.8, 0.52], deep: [0.78, 0.62, 0.38], straw: [0.95, 0.86, 0.62],
    sand: [0.97, 0.92, 0.74], rock: [0.62, 0.46, 0.34], shallow: [0.36, 0.74, 0.72],
    blades: ['rgba(120,84,40,0.4)', 'rgba(214,176,98,0.55)'], grain: ['rgba(120,80,40,0.28)', 'rgba(255,238,180,0.4)'],
    tufts: ['rgba(150,100,50,0.2)', 'rgba(250,226,150,0.25)', 'rgba(130,80,40,0.16)'],
    flowers: false, tone: [30, -4, -40], capAt: 999, cap: '', lava: false,
    mini: ['#2f6f87', '#a8805a', '#6f8a3c', '#e0c88a'],
  },
  snowy: {
    lush: [0.9, 0.94, 0.98], dry: [0.8, 0.88, 0.95], deep: [0.7, 0.8, 0.9], straw: [0.95, 0.97, 1],
    sand: [0.78, 0.86, 0.93], rock: [0.5, 0.54, 0.6], shallow: [0.5, 0.74, 0.84],
    blades: ['rgba(110,140,180,0.4)', 'rgba(255,255,255,0.7)'], grain: ['rgba(90,120,170,0.25)', 'rgba(255,255,255,0.6)'],
    tufts: ['rgba(110,140,190,0.2)', 'rgba(255,255,255,0.35)', 'rgba(90,100,130,0.14)'],
    flowers: false, tone: [-6, 4, 22], capAt: 22, cap: 'rgb(250,252,255)', lava: false,
    mini: ['#3c6a92', '#8d97a8', '#4d7a68', '#dfe9f4'],
  },
  volcanic: {
    lush: [0.2, 0.19, 0.2], dry: [0.3, 0.27, 0.25], deep: [0.12, 0.11, 0.13], straw: [0.38, 0.3, 0.25],
    sand: [0.3, 0.26, 0.24], rock: [0.26, 0.2, 0.2], shallow: [0.24, 0.5, 0.58],
    blades: ['rgba(20,16,18,0.5)', 'rgba(110,90,80,0.45)'], grain: ['rgba(8,6,8,0.4)', 'rgba(150,120,110,0.3)'],
    tufts: ['rgba(10,8,10,0.25)', 'rgba(120,70,40,0.2)', 'rgba(60,40,40,0.2)'],
    flowers: false, tone: [-52, -56, -50], capAt: 34, cap: '', lava: true,
    mini: ['#2a5878', '#5a4a48', '#4a4034', '#3e3836'],
  },
};

export const lookOf = (id) => LOOKS[id] || LOOKS.green;
