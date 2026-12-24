/**
 * L'allure du héros : coiffure, couleurs, et le foulard de Filou.
 *
 * Elle tient dans l'« avatar » du profil : un héros tout fait (« menthe »), ou un
 * héros habillé par l'enfant (« perso-2-31045 » : la coiffure, puis la place de
 * chaque couleur dans sa palette).
 */

export type Coiffure = 1 | 2 | 3;
export type Piece = keyof typeof PALETTES;

export interface Allure {
  coiffure: Coiffure;
  teintes: Record<Piece, string>;
}

/** Une couleur s'ajoute à la fin d'une palette, dix au plus : les profils enregistrés en retiennent la place. */
export const PALETTES = {
  cheveux: ['#6b4430', '#33231f', '#c9713a', '#e4b25c', '#9a9aa8', '#d9688f', '#4f8fc4', '#5aa66a'],
  peau: ['#f7d3b4', '#f0bf95', '#d9a074', '#b98158', '#9c6644', '#6e4431'],
  tunique: ['#4aa39a', '#f2b544', '#e5674e', '#6f74c4', '#86a94c', '#b06bb0', '#4a8fb8', '#59536b'],
  echarpe: ['#f0693f', '#4a8fb8', '#f5c04d', '#c65b7c', '#63bfa9', '#8a6fc0', '#86a94c', '#fff3e0'],
  foulard: ['#ee6a40', '#4a8fb8', '#f5c04d', '#c65b7c', '#63bfa9', '#8a6fc0', '#86a94c', '#3b3547'],
} as const;

export const PIECES = Object.keys(PALETTES) as Piece[];

const ORDINAIRE = PALETTES.foulard[0];
const heros = (coiffure: Coiffure, peau: string, cheveux: string, tunique: string, echarpe: string): Allure => ({
  coiffure,
  teintes: { peau, cheveux, tunique, echarpe, foulard: ORDINAIRE },
});

/** Les héros tout faits. L'identifiant est enregistré dans le profil. */
export const HEROS: Record<string, Allure> = {
  menthe: heros(1, '#f4c9a4', '#6b4430', '#4aa39a', '#f0693f'),
  mirabelle: heros(2, '#f7d3b4', '#c9713a', '#f2b544', '#4a8fb8'),
  cannelle: heros(3, '#9c6644', '#33231f', '#e5674e', '#f5c04d'),
  myrtille: heros(2, '#d9a074', '#2c2530', '#6f74c4', '#f28a5b'),
  tilleul: heros(1, '#f6d0ae', '#e4b25c', '#86a94c', '#c65b7c'),
  prune: heros(3, '#6e4431', '#241b1d', '#b06bb0', '#63bfa9'),
};

/** La place de chaque couleur dans sa palette, et la coiffure. */
export type Choix = { coiffure: Coiffure } & Record<Piece, number>;

const PERSO = new RegExp(`^perso-([123])-(\\d{${PIECES.length}})$`);

export const ecrire = (c: Choix): string => `perso-${c.coiffure}-${PIECES.map((p) => c[p]).join('')}`;

export function allure(avatar: string): Allure {
  const [, coiffure, places] = PERSO.exec(avatar) ?? [];
  if (!coiffure || !places) return HEROS[avatar] ?? HEROS.menthe!;
  const teintes = Object.fromEntries(PIECES.map((p, i) => [p, PALETTES[p][Number(places[i])] ?? PALETTES[p][0]]));
  return { coiffure: Number(coiffure) as Coiffure, teintes: teintes as Allure['teintes'] };
}

/** Pour rhabiller un héros tout fait, on part des couleurs les plus proches des siennes. */
export function choix(avatar: string): Choix {
  const { coiffure, teintes } = allure(avatar);
  return { coiffure, ...Object.fromEntries(PIECES.map((p) => [p, plusProche(PALETTES[p], teintes[p])])) } as Choix;
}

export function auHasard(tirer: () => number = Math.random): Choix {
  const n = (total: number) => Math.floor(tirer() * total);
  return { coiffure: (n(3) + 1) as Coiffure, ...Object.fromEntries(PIECES.map((p) => [p, n(PALETTES[p].length)])) } as Choix;
}

function plusProche(palette: readonly string[], teinte: string): number {
  const rvb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const vise = rvb(teinte);
  const ecarts = palette.map((c) => rvb(c).reduce((s, v, i) => s + (v - vise[i]!) ** 2, 0));
  return ecarts.indexOf(Math.min(...ecarts));
}
