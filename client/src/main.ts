import '@fontsource/andika/latin-400.css';
import '@fontsource/andika/latin-700.css';
import '@fontsource/playwrite-fr-trad/latin-400.css';
import './style.css';
import type { RegionVue } from './api';
import { fleche, h } from './interface/dom';
import { retrouverLaPlace } from './interface/ecran';
import { logo } from './interface/ecrans';
import { Manette } from './interface/manette';
import { Jeu } from './jeu';
import { dernierJoueur } from './joueur';
import { Monde } from './monde/monde';
import { Coloriage } from './rendu/coloriage';
import { Moteur } from './rendu/moteur';
import { Audio } from './son/audio';
import { installerAuDemarrage, suivreLaVersion } from './version';

/** Le décor de l'accueil au premier jour : une prairie à moitié coloriée. */
const VITRINE: RegionVue = {
  id: 'prairie',
  nom: '',
  periode: 1,
  ouverte: true,
  recit_ouvert: false,
  finie: false,
  quetes: ['a', 'i', 'o', 'é', 'u', 'l', 'r', 'f'].map((g, i) => ({ etape: '', graphies: [g], faite: i < 3, ouverte: i <= 3, prete: true })),
};

/**
 * Une tablette peut reprendre sa carte graphique en arrière-plan : on repart de
 * la sauvegarde. Si elle la reprend aussitôt, recharger sans fin n'arrangerait
 * rien : un bouton attend l'enfant.
 */
function relancer(): void {
  const avant = Number(sessionStorage.getItem('filou.relance') ?? 0);
  if (Date.now() - avant > 30_000) {
    sessionStorage.setItem('filou.relance', String(Date.now()));
    return location.reload();
  }
  // Hors de `#interface` : la partie en cours continue d'y changer d'écran.
  document.body.append(
    h('section.voile.sur-papier', {}, h('button.grand-bouton', { type: 'button', 'aria-label': 'Relancer le jeu', 'data-touche': 'A', onclick: () => location.reload() }, fleche())),
  );
}

async function demarrer(): Promise<void> {
  // Avant le monde : la fenêtre reprend sa place pendant que le jeu se charge.
  void retrouverLaPlace().catch(console.warn);
  const toile = document.querySelector<HTMLCanvasElement>('#monde')!;
  const racine = document.querySelector<HTMLElement>('#interface')!;
  racine.replaceChildren(h('section.ecran.titre.attente', {}, logo()));
  // Les pierres sont gravées avec la police : elle doit être là avant.
  const [joueur] = await Promise.all([dernierJoueur(), document.fonts.load('700 80px Andika', 'é'), document.fonts.load('400 40px "Playwrite FR Trad"')]);

  const moteur = new Moteur(toile);
  moteur.surPerte = relancer;
  await moteur.demarrer();
  const monde = new Monde(moteur, new Coloriage(), toile);
  // L'accueil montre le monde tel que l'enfant l'a laissé.
  await monde.entrer(joueur?.regions.findLast((r) => r.ouverte) ?? VITRINE, joueur?.enfant.avatar ?? 'menthe');
  toile.classList.add('visible');
  const jeu = new Jeu(racine, moteur, monde, new Audio(), joueur?.enfant);
  await jeu.titre();
  new Manette(document.body, monde);
  suivreLaVersion(racine);
  void installerAuDemarrage(racine, () => jeu.relancer());
  document.body.dataset.pret = 'oui';
  if (import.meta.env.DEV) Object.assign(window, { moteur, monde, jeu });
}

demarrer().catch((e: unknown) => {
  console.error(e);
  document
    .querySelector('#interface')!
    .replaceChildren(h('p.panne', { role: 'alert' }, 'Le jeu ne peut pas démarrer sur cet appareil. Essayez avec une version récente de Chrome, Edge, Firefox ou Safari.'));
});
