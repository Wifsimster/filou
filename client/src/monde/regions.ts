/** Le caractère de chaque région : couleurs, relief, végétation. */

import { fractal } from '../rendu/bruit';

export interface Palette {
  herbe: [string, string];
  chemin: string;
  terre: string;
  roche: string;
  feuillages: string[];
  tronc: string;
  fleurs: [string, string, string];
  zenith: string;
  horizon: string;
  nuage: string;
  soleil: string;
  /** Lumière du ciel et lumière renvoyée par le sol. */
  lueurs: [string, string];
}

/** Un point du sol, tel que le voit la fonction de relief. */
export interface Lieu {
  x: number;
  z: number;
  /** Distance au sentier. */
  d: number;
  /** Côté du sentier : de -1 à gauche à 1 à droite, sans rupture. */
  cote: number;
  /** Avancée le long du sentier, de 0 à 1. */
  t: number;
}

export type Essence = 'rond' | 'peuplier' | 'chene' | 'sapin' | 'pin' | 'cerisier';
export type Air = 'papillons' | 'feuilles' | 'neige' | 'mouettes' | 'etoiles';

export interface Region {
  id: string;
  palette: Palette;
  /** Altitude du sentier. */
  pente(t: number): number;
  /** Altitude loin du sentier, au-dessus de la pente. */
  relief(lieu: Lieu): number;
  /** Densité d'herbe voulue, de 0 à 1. */
  herbe: number;
  hauteurHerbe: number;
  fleurs: number;
  essences: [Essence, number][];
  rochers: number;
  /** Teinte du sol selon l'altitude et la raideur ; `null` : l'herbe. */
  sol?(lieu: Lieu, h: number, raideur: number): string | null;
  mer?: number;
  air: Air;
}

const vallons = (l: Lieu, force: number) =>
  (fractal(l.x * 0.05 + 7, l.z * 0.05, 3, 11) - 0.5) * force + Math.max(0, l.d - 9) ** 1.35 * 0.05;

/** Des plaques aux bords sinueux : le bruit seul laisserait voir son quadrillage. */
const plaques = (l: Lieu, frequence: number, graine: number) => {
  const tordre = (g: number) => (fractal(l.x * 0.22, l.z * 0.22, 3, g) - 0.5) * 9;
  return fractal((l.x + tordre(graine + 60)) * frequence, (l.z + tordre(graine + 61)) * frequence, 3, graine);
};

export const REGIONS: Record<string, Region> = {
  prairie: {
    id: 'prairie',
    palette: {
      herbe: ['#8fbf5f', '#d3d873'],
      chemin: '#ecd3a0',
      terre: '#c79a63',
      roche: '#b9b2ae',
      feuillages: ['#86bd5e', '#b3d066', '#ecce62'],
      tronc: '#9a6b4b',
      fleurs: ['#e8594a', '#f9cd4b', '#fffaf0'],
      zenith: '#7cbbe0',
      horizon: '#fbe8c0',
      nuage: '#fffaf0',
      soleil: '#ffdf9a',
      lueurs: ['#cfe4f2', '#c8b77a'],
    },
    pente: () => 0,
    relief: (l) => vallons(l, 3.4),
    herbe: 1,
    hauteurHerbe: 0.42,
    fleurs: 0.75,
    essences: [['rond', 34], ['peuplier', 16]],
    rochers: 16,
    air: 'papillons',
  },
  foret: {
    id: 'foret',
    palette: {
      herbe: ['#a3ad58', '#dcc266'],
      chemin: '#e8c795',
      terre: '#a5714b',
      roche: '#a5a29c',
      feuillages: ['#ec8a3c', '#f4bb4c', '#dd6243', '#a3ad52'],
      tronc: '#7a5140',
      fleurs: ['#d8463a', '#f3e6d0', '#c98bb9'],
      zenith: '#a9cbd6',
      horizon: '#f8d6a2',
      nuage: '#fff1dc',
      soleil: '#ffc978',
      lueurs: ['#dfe0cf', '#b98a55'],
    },
    pente: (t) => Math.sin(t * 7) * 0.6,
    relief: (l) => vallons(l, 4.6),
    herbe: 0.75,
    hauteurHerbe: 0.36,
    fleurs: 0.35,
    essences: [['chene', 78], ['rond', 22]],
    rochers: 26,
    air: 'feuilles',
  },
  montagne: {
    id: 'montagne',
    palette: {
      herbe: ['#8fb0a0', '#c9d8c4'],
      chemin: '#d9cfd0',
      terre: '#a08f94',
      roche: '#9d98ad',
      feuillages: ['#3f7d78', '#5a9385', '#2f6670'],
      tronc: '#6f5350',
      fleurs: ['#7f8fe0', '#fdfdff', '#e9a7c0'],
      zenith: '#6ba3d8',
      horizon: '#fbdcd0',
      nuage: '#ffffff',
      soleil: '#ffe3c0',
      lueurs: ['#d5e2f7', '#c3b6cc'],
    },
    pente: (t) => t * 13,
    relief: (l) =>
      (fractal(l.x * 0.07, l.z * 0.07, 4, 23) - 0.45) * 7 * Math.min(1, l.d / 14) +
      Math.max(0, l.d - 13) ** 1.45 * (0.03 + 0.08 * l.cote),
    herbe: 0.28,
    hauteurHerbe: 0.26,
    fleurs: 0.12,
    essences: [['sapin', 74]],
    rochers: 60,
    sol: (l, _h, raideur) => {
      if (raideur > 0.75) return '#a7a1b6';
      return plaques(l, 0.12, 5) > 0.42 ? '#f4f6fb' : null;
    },
    air: 'neige',
  },
  rivage: {
    id: 'rivage',
    palette: {
      herbe: ['#9fbe6c', '#d9d489'],
      chemin: '#f5dfae',
      terre: '#e8c98d',
      roche: '#a59a97',
      feuillages: ['#5c9a68', '#86b266'],
      tronc: '#a07553',
      fleurs: ['#f08a6a', '#fffdf5', '#f6c84e'],
      zenith: '#5cb2e2',
      horizon: '#fdeecb',
      nuage: '#ffffff',
      soleil: '#ffe7ad',
      lueurs: ['#cfeaf5', '#e8d3a0'],
    },
    pente: () => 1.1,
    relief: (l) => {
      const dunes = vallons(l, 3);
      const plage = Math.max(-4.5, -Math.max(0, l.d - 3.5) * 0.24 - 0.3);
      return dunes + ((plage - dunes) * (l.cote + 1)) / 2;
    },
    herbe: 0.7,
    hauteurHerbe: 0.5,
    fleurs: 0.3,
    essences: [['pin', 26]],
    rochers: 30,
    sol: (l, h) => {
      if (l.d > 3 && h < 0.9) return h < -0.1 ? '#d9c08a' : '#f7e3b4';
      return plaques(l, 0.1, 9) > 0.55 ? '#f3dba6' : null;
    },
    mer: 0,
    air: 'mouettes',
  },
  nuages: {
    id: 'nuages',
    palette: {
      herbe: ['#c9c2ec', '#f6d5e2'],
      chemin: '#fff1d2',
      terre: '#dcb6cf',
      roche: '#b7addb',
      feuillages: ['#f3a3b9', '#f9c6cd', '#e58aa9'],
      tronc: '#a27a86',
      fleurs: ['#fff6c9', '#ffffff', '#f58fae'],
      zenith: '#6f86d6',
      horizon: '#ffdccb',
      nuage: '#fff4ee',
      soleil: '#ffcf9f',
      lueurs: ['#dcd9fb', '#f3c9cf'],
    },
    pente: (t) => Math.sin(t * 5) * 0.8 + t * 5,
    relief: (l) => (fractal(l.x * 0.08, l.z * 0.08, 3, 31) - 0.5) * 2.4 - Math.max(0, l.d - 15) ** 1.6 * 0.4,
    herbe: 0.8,
    hauteurHerbe: 0.34,
    fleurs: 0.55,
    essences: [['cerisier', 34]],
    rochers: 14,
    sol: (_l, _h, raideur) => (raideur > 0.8 ? '#d3c4ea' : null),
    air: 'etoiles',
  },
};
