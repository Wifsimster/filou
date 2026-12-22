/** Enchaîne les épreuves d'une quête et transmet ce qu'elles apprennent. */

import { api, type Epreuve } from '../api';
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

/**
 * Joue une suite d'épreuves. `abandon` se résout si l'enfant ferme la feuille.
 * Renvoie `true` si tout a été joué.
 */
export async function derouler(
  enfant: number,
  epreuves: Epreuve[],
  f: Feuille,
  abandon: Promise<void>,
  surProgres: (fait: number, total: number) => void,
): Promise<boolean> {
  for (const [i, e] of epreuves.entries()) {
    f.avancement(i, epreuves.length);
    const r = await Promise.race([jouer(e, f), abandon.then(() => null)]);
    if (!r) return false;
    if (r.note) {
      // Une panne de réseau ne doit pas arrêter la partie d'un enfant.
      api.repondre(enfant, r.juste ? e.competences : [], r.ecarts).catch(console.warn);
    }
    surProgres(i + 1, epreuves.length);
  }
  f.avancement(epreuves.length, epreuves.length);
  return true;
}
