/** Le dernier joueur de cet appareil : l'accueil montre son héros, dans la région où il en est. */

import { api, type Aventure, type Enfant } from './api';
import { attendre } from './interface/dom';

const JOUEUR = 'filou.joueur';
/** L'accueil n'attend pas un serveur lent. */
const PATIENCE = 1500;

export const retenirJoueur = ({ id }: Enfant): void => localStorage.setItem(JOUEUR, String(id));

/** `null` au premier jour, si le profil a disparu, ou si le serveur tarde. */
export async function dernierJoueur(): Promise<Aventure | null> {
  const id = Number(localStorage.getItem(JOUEUR) ?? 0);
  if (!id) return null;
  return Promise.race([api.aventure(id), attendre(PATIENCE).then(() => null)]).catch(() => null);
}
