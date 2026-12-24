/** Le caractère de chaque région : couleurs, relief, végétation. */

import { fractal, lisse } from '../rendu/bruit';

export interface Palette {
  herbe: [string, string];
  chemin: string;
  terre: string;
  roche: string;
  feuillages: string[];
  tronc: string;
  fleurs: [string, string, string];
  /** Buissons, fougères et jeunes pousses. */
  sousBois: string[];
  /** Ce qui se pose sur les pierres : mousse, neige, sable… */
  coiffe: string;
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

export type Essence = 'rond' | 'peuplier' | 'chene' | 'sapin' | 'pin' | 'cerisier' | 'buisson' | 'fougere' | 'pousse';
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
  /** Ce qui recouvre l'herbe, couche par couche : une teinte et sa part, de 0 à 1. */
  sol?(lieu: Lieu, h: number, raideur: number): [string, number][];
  /** Le grand décor du bout du sentier : écart avec le livre, et place qu'il prend. */
  repere: { dx: number; dz: number; rayon: number };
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
      sousBois: ['#7fb457', '#9cc765', '#8ebd5c'],
      coiffe: '#9cc25f',
      zenith: '#5fb0e4',
      horizon: '#fdedc9',
      nuage: '#fffaf0',
      soleil: '#ffdf9a',
      lueurs: ['#cfe4f2', '#c8b77a'],
    },
    pente: () => 0,
    relief: (l) => vallons(l, 3.4),
    herbe: 1,
    hauteurHerbe: 0.42,
    fleurs: 0.75,
    essences: [['rond', 34], ['peuplier', 16], ['buisson', 34]],
    rochers: 16,
    air: 'papillons',
    repere: { dx: 2.5, dz: -17, rayon: 4.5 },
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
      sousBois: ['#a7ab4c', '#d2a546', '#c27a3f'],
      coiffe: '#a8b04e',
      zenith: '#7fc0dc',
      horizon: '#fbdfae',
      nuage: '#fff1dc',
      soleil: '#ffc978',
      lueurs: ['#dfe0cf', '#b98a55'],
    },
    pente: (t) => Math.sin(t * 7) * 0.6,
    relief: (l) => vallons(l, 4.6),
    herbe: 0.75,
    hauteurHerbe: 0.36,
    fleurs: 0.35,
    essences: [['chene', 110], ['rond', 34], ['buisson', 44], ['fougere', 130]],
    rochers: 26,
    air: 'feuilles',
    repere: { dx: 1, dz: -18, rayon: 6 },
  },
  montagne: {
    id: 'montagne',
    palette: {
      herbe: ['#8fb0a0', '#c9d8c4'],
      chemin: '#d9cfd0',
      terre: '#a08f94',
      roche: '#9d98ad',
      feuillages: ['#4a9086', '#68a591', '#3b7a80'],
      tronc: '#6f5350',
      fleurs: ['#7f8fe0', '#fdfdff', '#e9a7c0'],
      sousBois: ['#68a591', '#7fb59a'],
      coiffe: '#fbfcff',
      zenith: '#5a9ee0',
      horizon: '#fde3d6',
      nuage: '#ffffff',
      soleil: '#ffe3c0',
      lueurs: ['#d5e2f7', '#c3b6cc'],
    },
    pente: (t) => t * 13,
    relief: (l) =>
      (fractal(l.x * 0.07, l.z * 0.07, 4, 23) - 0.45) * 7 * Math.min(1, l.d / 14) +
      Math.max(0, l.d - 13) ** 1.45 * (0.03 + 0.08 * l.cote),
    herbe: 0.55,
    hauteurHerbe: 0.26,
    fleurs: 0.4,
    essences: [['sapin', 74], ['pousse', 34]],
    rochers: 60,
    sol: (l, _h, raideur) => {
      const neige = lisse(0.4, 0.45, plaques(l, 0.12, 5));
      // Le vent creuse la neige : ses creux prennent le bleu du ciel.
      const creux = lisse(0.45, 0.62, fractal(l.x * 0.16 + l.z * 0.07, l.z * 0.3, 2, 27));
      return [['#f6f8fd', neige], ['#d3def3', neige * creux * 0.75], ['#a7a1b6', lisse(0.66, 0.84, raideur)]];
    },
    air: 'neige',
    repere: { dx: -5, dz: -10, rayon: 4.2 },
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
      sousBois: ['#8db173', '#b0bd7c', '#79a677'],
      coiffe: '#f3dfae',
      zenith: '#45a8e6',
      horizon: '#fef2d6',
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
    essences: [['pin', 30], ['buisson', 34]],
    rochers: 30,
    sol: (l, h) => [
      ['#f3dba6', lisse(0.53, 0.58, plaques(l, 0.1, 9))],
      ['#f7e3b4', lisse(2.6, 3.4, l.d) * lisse(1.05, 0.8, h)],
      ['#d9c08a', lisse(0.05, -0.2, h)],
    ],
    mer: 0,
    air: 'mouettes',
    repere: { dx: -7.5, dz: -17, rayon: 5.5 },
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
      fleurs: ['#f58fae', '#fff2b8', '#ffffff'],
      sousBois: ['#f3b3d0', '#d8b4ec', '#bfb3f0'],
      coiffe: '#f8d3e4',
      zenith: '#6a86e2',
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
    essences: [['cerisier', 34], ['buisson', 34]],
    rochers: 14,
    sol: (_l, _h, raideur) => [['#d3c4ea', lisse(0.7, 0.9, raideur)]],
    air: 'etoiles',
    repere: { dx: 0, dz: -30, rayon: 8 },
  },
  vent: {
    id: 'vent',
    palette: {
      herbe: ['#7cc3a0', '#d6e59a'],
      chemin: '#f6e2b4',
      terre: '#cfa777',
      roche: '#aab4bd',
      feuillages: ['#f4b95f', '#f5d57a', '#ef8f6b'],
      tronc: '#94694f',
      fleurs: ['#fffdf5', '#f58a7a', '#8c86dd'],
      sousBois: ['#79bd95', '#a5cf8c', '#e6c86f'],
      coiffe: '#9fd0a0',
      zenith: '#3fb4d0',
      horizon: '#fff0cf',
      nuage: '#ffffff',
      soleil: '#ffe3a1',
      lueurs: ['#cdeef0', '#cfd19a'],
    },
    pente: (t) => Math.sin(t * 6) * 1.1,
    // Une vallée : le vent court au milieu, les collines montent de chaque côté.
    relief: (l) => vallons(l, 3.8) + Math.max(0, l.d - 11) ** 1.3 * 0.12,
    herbe: 1,
    hauteurHerbe: 0.55,
    fleurs: 0.6,
    essences: [['peuplier', 40], ['buisson', 30]],
    rochers: 18,
    air: 'feuilles',
    repere: { dx: 2, dz: -17, rayon: 5 },
  },
};
