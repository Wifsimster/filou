/**
 * La place du jeu sur l'écran. Un navigateur la prend lui-même, sur un geste du
 * parent ; dans la fenêtre Windows, seul Windows peut la donner : la page la
 * demande, et `crates/application/src/fenetre.rs` l'applique.
 */

import { api, type Ecran } from '../api';
import { dansLaFenetre } from './dom';

export type { Ecran };

/** Les mots sont pour un adulte : l'enfant ne vient pas dans les réglages. */
const TOUS: [Ecran, string][] = [
  ['fenetre', 'Fenêtre'],
  ['sans-bordure', 'Sans bordure'],
  ['plein-ecran', 'Plein écran'],
];
/** Le choix reste sur l'appareil, comme la finesse de l'image. */
const GARDE = 'filou.ecran';

/** Un navigateur qui refuse le plein écran n'a rien à proposer. */
export const ecranReglable = (): boolean => dansLaFenetre() || document.fullscreenEnabled;

/** Sans bordure ne veut rien dire pour une page : c'est une fenêtre sans barre de titre. */
export const ecransPossibles = (): [Ecran, string][] =>
  dansLaFenetre() ? TOUS : TOUS.filter(([e]) => e !== 'sans-bordure');

/** Dans un navigateur, lui seul sait : l'enfant a pu sortir du plein écran avec Échap. */
export function ecranActuel(): Ecran {
  if (!dansLaFenetre()) return document.fullscreenElement ? 'plein-ecran' : 'fenetre';
  return (localStorage.getItem(GARDE) as Ecran | null) ?? 'fenetre';
}

/** Gardé une fois la fenêtre réglée : un refus ne doit pas laisser un réglage qui ment. */
export async function choisirEcran(ecran: Ecran): Promise<void> {
  if (!dansLaFenetre()) {
    await (ecran === 'plein-ecran' ? document.documentElement.requestFullscreen() : document.exitFullscreen());
    return;
  }
  await api.ecran(ecran);
  localStorage.setItem(GARDE, ecran);
}

/**
 * Au lancement, la fenêtre reprend la place que le parent lui a laissée. Un
 * navigateur, lui, ne donne le plein écran que sur un geste : il n'y a rien à
 * retrouver, et rien à demander au serveur de la maison.
 */
export async function retrouverLaPlace(): Promise<void> {
  const ecran = ecranActuel();
  if (dansLaFenetre() && ecran !== 'fenetre') await api.ecran(ecran);
}
