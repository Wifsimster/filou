/** Enchaîne les épreuves d'une quête et transmet ce qu'elles apprennent. */

import type { Epreuve } from '../api';
import { h, image } from '../interface/dom';
import type { Feuille, Resultat } from './feuille';
import { forge, lireImage, phrase, sort } from './lecture';
import { chasse, muette, pierre } from './lettres';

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
      return phrase(e, f);
  }
}

function dessins(e: Epreuve): string[] {
  if (e.genre === 'phrase') return e.reponses.flatMap((r) => r.valeur);
  if (e.genre === 'image') return e.reponses.map((r) => r.valeur);
  return e.genre !== 'chasse' && e.mot.image ? [e.mot.image] : [];
}

/**
 * Joue une suite d'épreuves. `abandon` se résout si l'enfant ferme la feuille.
 * Renvoie `true` si tout a été joué.
 */
export async function derouler(
  epreuves: Epreuve[],
  f: Feuille,
  abandon: Promise<void>,
  surResultat: (e: Epreuve, r: Resultat) => void,
  surProgres: (fait: number, total: number) => void,
): Promise<boolean> {
  let parti = false;
  void abandon.then(() => (parti = true));
  // Tous les dessins d'avance : une coupure en pleine quête n'en laisse aucun vide.
  const reserve = [...new Set(epreuves.flatMap(dessins))].map((d) => image(d));
  f.element.append(h('div', { hidden: true }, ...reserve));
  for (const [i, e] of epreuves.entries()) {
    f.avancement(i, epreuves.length);
    // Partir pendant le bravo n'efface pas la réussite : on le laisse finir.
    const r = await Promise.race([jouer(e, f), abandon.then(() => (f.gagnee ? new Promise<never>(() => {}) : null))]);
    if (!r) return false;
    if (r.note) surResultat(e, r);
    surProgres(i + 1, epreuves.length);
    if (parti && i + 1 < epreuves.length) return false;
  }
  f.avancement(epreuves.length, epreuves.length);
  return true;
}
