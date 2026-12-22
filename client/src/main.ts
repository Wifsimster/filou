import '@fontsource/andika/latin-400.css';
import '@fontsource/andika/latin-700.css';
import '@fontsource/playwrite-fr-trad/latin-400.css';
import './style.css';
import type { RegionVue } from './api';
import { h } from './interface/dom';
import { logo } from './interface/ecrans';
import { Manette } from './interface/manette';
import { Jeu } from './jeu';
import { Monde } from './monde/monde';
import { Coloriage } from './rendu/coloriage';
import { Moteur } from './rendu/moteur';
import { Audio } from './son/audio';

/** Le décor de l'écran titre : une prairie à moitié coloriée. */
const VITRINE: RegionVue = {
  id: 'prairie',
  nom: '',
  periode: 1,
  ouverte: true,
  recit_ouvert: false,
  finie: false,
  quetes: Array.from({ length: 8 }, (_, i) => ({ etape: '', graphies: [], faite: i < 3, ouverte: i <= 3 })),
};

async function demarrer(): Promise<void> {
  const toile = document.querySelector<HTMLCanvasElement>('#monde')!;
  const racine = document.querySelector<HTMLElement>('#interface')!;
  racine.replaceChildren(h('section.ecran.titre.attente', {}, logo()));
  // Les pierres sont gravées avec la police : elle doit être là avant.
  await Promise.all([document.fonts.load('700 80px Andika', 'é'), document.fonts.load('400 40px "Playwrite FR Trad"')]);

  const moteur = new Moteur(toile);
  await moteur.demarrer();
  const monde = new Monde(moteur, new Coloriage(), toile);
  await monde.entrer(VITRINE, 'menthe');
  toile.classList.add('visible');
  const jeu = new Jeu(racine, moteur, monde, new Audio());
  await jeu.titre();
  new Manette(racine, monde);
  document.body.dataset.pret = 'oui';
  if (import.meta.env.DEV) Object.assign(window, { moteur, monde, jeu });
}

demarrer().catch((e: unknown) => {
  console.error(e);
  document
    .querySelector('#interface')!
    .replaceChildren(h('p.panne', { role: 'alert' }, 'Le jeu ne peut pas démarrer sur cet appareil. Essayez avec une version récente de Chrome, Edge, Firefox ou Safari.'));
});
