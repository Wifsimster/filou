/**
 * Une quête arrêtée par le minuteur reprend où elle en était : l'enfant ne
 * refait pas ce qu'il a déjà réussi.
 */

import type { Epreuve } from './api';

const cle = (enfant: number) => `filou.${enfant}.reprise`;
/** Au-delà, l'enfant a oublié, et le jeu a pu changer. */
const DUREE = 2 * 86_400_000;

interface Gardee {
  etape: string;
  epreuves: Epreuve[];
  quand: number;
}

export function garder(enfant: number, etape: string, epreuves: Epreuve[]): void {
  localStorage.setItem(cle(enfant), JSON.stringify({ etape, epreuves, quand: Date.now() } satisfies Gardee));
}

/** La fin de la quête, une seule fois : si elle ne marche plus, la suivante sera neuve. */
export function reprendre(enfant: number, etape: string): Epreuve[] | null {
  const brut = localStorage.getItem(cle(enfant));
  if (!brut) return null;
  const gardee = JSON.parse(brut) as Gardee;
  if (gardee.etape !== etape) return null;
  localStorage.removeItem(cle(enfant));
  return Date.now() - gardee.quand < DUREE ? gardee.epreuves : null;
}
