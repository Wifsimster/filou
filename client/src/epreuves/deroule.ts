/** Enchaîne les épreuves d'une quête et transmet ce qu'elles apprennent. */

import type { Epreuve } from '../api';
import { h, image } from '../interface/dom';
import { forge, train } from './ecriture';
import type { Feuille, Resultat } from './feuille';
import { lireImage, scenes, sort } from './lecture';
import { chasse, muette, pierre } from './lettres';
import { bouche, oreille, paire, surligne, tri, virelangue } from './souffle';

export function jouer(e: Epreuve, f: Feuille): Promise<Resultat> {
  switch (e.genre) {
    case 'pierre':
      return pierre(e, f);
    case 'chasse':
      return chasse(e, f);
    case 'muette':
      return muette(e, f);
    case 'sort':
      return sort(e, f);
    case 'forge':
      return forge(e, f);
    case 'image':
      return lireImage(e, f);
    case 'phrase':
    case 'devinette':
      return scenes(e, f);
    case 'train':
      return train(e, f);
    case 'bouche':
      return bouche(e, f);
    case 'oreille':
      return oreille(e, f);
    case 'tri':
      return tri(e, f);
    case 'paire':
      return paire(e, f);
    case 'surligne':
      return surligne(e, f);
    case 'virelangue':
      return virelangue(e, f);
  }
}

function dessins(e: Epreuve): string[] {
  switch (e.genre) {
    case 'phrase':
    case 'devinette':
      return e.reponses.flatMap((r) => r.valeur);
    case 'image':
      return e.reponses.map((r) => r.valeur);
    case 'train':
      return ['1F682'];
    case 'paire':
      return e.reponses.map((r) => r.valeur.image);
    case 'chasse':
    case 'oreille':
    case 'surligne':
    case 'virelangue':
      return [];
    default:
      return e.mot.image ? [e.mot.image] : [];
  }
}

/**
 * Joue une suite d'épreuves. `abandon` se résout si l'enfant ferme la feuille.
 * `assez` dit, après chaque épreuve, s'il est l'heure d'arrêter.
 * Renvoie `true` si tout a été joué.
 */
export async function derouler(
  epreuves: Epreuve[],
  f: Feuille,
  abandon: Promise<void>,
  surResultat: (e: Epreuve, r: Resultat) => void,
  surProgres: (fait: number, total: number) => void,
  assez: () => boolean = () => false,
): Promise<boolean> {
  let parti = false;
  void abandon.then(() => (parti = true));
  // Tous les dessins d'avance : une coupure en pleine quête n'en laisse aucun vide.
  // Les phrases à écrire aussi : sans elles, l'enfant ne saurait pas quoi écrire.
  const reserve = [...new Set(epreuves.flatMap(dessins))].map((d) => image(d));
  f.element.append(h('div', { hidden: true }, ...reserve));
  f.audio.prevoir(...epreuves.flatMap((e) => (e.genre === 'train' ? [{ texte: e.texte }] : [])));
  for (const [i, e] of epreuves.entries()) {
    f.avancement(i, epreuves.length);
    // Partir pendant le bravo n'efface pas la réussite : on le laisse finir.
    const r = await Promise.race([jouer(e, f), abandon.then(() => (f.gagnee ? new Promise<never>(() => {}) : null))]);
    if (!r) return false;
    if (r.note) surResultat(e, r);
    surProgres(i + 1, epreuves.length);
    if ((parti || assez()) && i + 1 < epreuves.length) return false;
  }
  f.avancement(epreuves.length, epreuves.length);
  return true;
}
