/** L'accueil du jeu : continuer, habiller son héros, régler le jeu. */

import type { Enfant } from '../api';
import { PALETTES, auHasard, choix, ecrire, type Choix, type Coiffure, type Piece } from '../heros';
import { choisirFinesse, finesse, type Finesse } from '../rendu/moteur';
import { VOIX_MINIMALE, type Audio } from '../son/audio';
import { casier, dansLaFenetre, fleche, h, image, rond } from './dom';
import { logo } from './ecrans';
import { portrait } from './portrait';

interface Actions {
  jouer: () => void;
  joueurs: () => void;
  heros: () => void;
  reglages: () => void;
  parent: () => void;
  arreter: () => void;
}

/** Le grand bouton porte le visage du dernier joueur : un toucher, et il retrouve son chemin. */
export function titre(joueur: Enfant | null, actions: Actions, minuteur: HTMLElement): HTMLElement {
  return h(
    'section.ecran.titre',
    {},
    logo(),
    h(
      `button.grand-bouton${joueur ? '.continuer' : ''}`,
      { type: 'button', 'aria-label': joueur ? `Jouer, ${joueur.prenom}` : 'Jouer', 'data-touche': 'A', onclick: actions.jouer },
      joueur && portrait(joueur.avatar),
      joueur && h('span', {}, joueur.prenom),
      fleche(),
    ),
    // Un petit nom sous chaque image, pour le parent : l'enfant, lui, se guide à l'image.
    h(
      'nav.planchette',
      { 'aria-label': 'Menu' },
      h(
        'div.casiers',
        {},
        joueur && casier(image('1F455'), 'Héros', actions.heros, 'Habiller mon héros', 'X'),
        joueur && casier(image('1F465'), 'Joueurs', actions.joueurs, 'Joueurs : changer de joueur', 'Y'),
        casier(image('1F39A'), 'Réglages', actions.reglages, 'Réglages', '☰'),
      ),
      h(
        'div.casiers.du-parent',
        {},
        minuteur,
        casier(image('2699'), 'Parent', actions.parent, 'Espace parent'),
        // Un navigateur a déjà sa croix. Sans touche de manette : un appui de trop fermerait le jeu.
        dansLaFenetre() && casier(image('1F6AA'), 'Arrêter', actions.arreter, 'Arrêter le jeu'),
      ),
    ),
  );
}

/** Le logo seul, le temps que la fenêtre se ferme. */
export const rideau = () => h('section.ecran.titre.attente', {}, logo());

// ───────────────────────── L'atelier du héros ─────────────────────────

const ETAGERES: [Piece, string, string][] = [
  ['cheveux', '1F3A8', 'Cheveux'],
  ['peau', '1F590', 'Peau'],
  ['tunique', '1F455', 'Tunique'],
  ['echarpe', '1F9E3', 'Écharpe'],
  ['foulard', '1F98A', 'Foulard de Filou'],
];

/** Tout se choisit à l'image, et se voit aussitôt sur le héros dans le monde. */
export function atelier(
  avatar: string,
  audio: Audio,
  actions: { essayer: (avatar: string) => void; valider: (avatar: string) => void; retour: () => void },
): HTMLElement {
  let actuel: Choix = choix(avatar);
  let touche = false;
  const coiffures = h('div.etagere', { role: 'group', 'aria-label': 'Coiffure' });
  const pastilles = ETAGERES.map(([piece, , nom]) =>
    PALETTES[piece].map((teinte, i) => {
      const b = h('button.teinte', { type: 'button', 'aria-label': `${nom} ${i + 1}`, onclick: () => essayer({ ...actuel, [piece]: i }) });
      b.style.setProperty('--teinte', teinte);
      return b;
    }),
  );

  const montrer = () => {
    const place = [...coiffures.children].indexOf(document.activeElement!);
    // Les visages prennent les couleurs choisies.
    coiffures.replaceChildren(
      ...([1, 2, 3] as Coiffure[]).map((c) =>
        h('button.tete', { type: 'button', 'aria-label': `Coiffure ${c}`, 'aria-pressed': String(actuel.coiffure === c), onclick: () => essayer({ ...actuel, coiffure: c }) }, portrait(ecrire({ ...actuel, coiffure: c }))),
      ),
    );
    if (place >= 0) (coiffures.children[place] as HTMLElement).focus();
    ETAGERES.forEach(([piece], n) => pastilles[n]!.forEach((b, i) => b.setAttribute('aria-pressed', String(actuel[piece] === i))));
  };
  const essayer = (c: Choix) => {
    actuel = c;
    touche = true;
    audio.toucher();
    montrer();
    actions.essayer(ecrire(c));
  };
  montrer();

  return h(
    'section.ecran.atelier',
    {},
    rond('1F3E0', 'Retour', actions.retour, '.retour', 'B'),
    h(
      'div.penderie',
      {},
      coiffures,
      ...ETAGERES.map(([, icone, nom], n) => h('div.etagere', { role: 'group', 'aria-label': nom }, image(icone), ...pastilles[n]!)),
      h(
        'div.rangee',
        {},
        rond('1F3B2', 'Au hasard', () => essayer(auHasard()), '', 'X'),
        // Sans rien toucher, un héros tout fait garde ses couleurs exactes.
        h('button.grand-bouton', { type: 'button', 'aria-label': 'Garder ce héros', 'data-touche': 'A', onclick: () => actions.valider(touche ? ecrire(actuel) : avatar) }, fleche()),
      ),
    ),
  );
}

// ───────────────────────── Les réglages ─────────────────────────

const CRANS = 5;
const FINESSES: [Finesse, string][] = [
  ['auto', 'Automatique'],
  ['basse', 'Légère'],
  ['moyenne', 'Équilibrée'],
  ['haute', 'Fine'],
];

/** Dans la fenêtre Windows, le plein écran de la page ne remplit que la fenêtre. */
const pleinEcranPossible = () => document.fullscreenEnabled && !dansLaFenetre();

/** Un volume par crans : au doigt, à la souris ou à la manette, c'est le même geste. */
function volume(icone: string, nom: string, depart: number, minimum: number, regler: (v: number) => void): HTMLElement {
  let cran = Math.round(depart * CRANS);
  const barres = Array.from({ length: CRANS }, () => h('i'));
  const bouton = (signe: string, titre: string, pas: number) =>
    h<HTMLButtonElement>('button.secondaire.cran', { type: 'button', 'aria-label': `${nom} : ${titre}`, onclick: () => aller(cran + pas) }, signe);
  const moins = bouton('−', 'moins fort', -1);
  const plus = bouton('+', 'plus fort', 1);
  const jauge = h('span.jauge', { role: 'meter', 'aria-label': nom, 'aria-valuemin': '0', 'aria-valuemax': String(CRANS) }, ...barres);
  const dessiner = () => {
    barres.forEach((b, i) => b.classList.toggle('plein', i < cran));
    jauge.setAttribute('aria-valuenow', String(cran));
    // Un bouton désactivé perdrait la manette : au bout, il ne fait simplement rien.
    moins.setAttribute('aria-disabled', String(cran <= minimum));
    plus.setAttribute('aria-disabled', String(cran >= CRANS));
  };
  const aller = (n: number) => {
    if (n < minimum || n > CRANS) return;
    cran = n;
    dessiner();
    regler(n / CRANS);
  };
  dessiner();
  return h('div.reglage', {}, image(icone), h('span', {}, nom), h('div.commande', {}, moins, jauge, plus));
}

/** Un choix parmi quelques mots, écrits pour un adulte. */
function options<T extends string>(icone: string, nom: string, choix: [T, string][], actuel: T, choisir: (v: T) => void): HTMLElement {
  const boutons = choix.map(([valeur, texte]) =>
    h('button.secondaire.petit', { type: 'button', 'aria-pressed': String(valeur === actuel), onclick: () => aller(valeur) }, texte),
  );
  const aller = (v: T) => {
    boutons.forEach((b, i) => b.setAttribute('aria-pressed', String(choix[i]![0] === v)));
    choisir(v);
  };
  return h('div.reglage', { role: 'group', 'aria-label': nom }, image(icone), h('span', {}, nom), h('div.commande', {}, ...boutons));
}

/** Les réglages de cet appareil. Chaque son se fait entendre dès qu'on le change. */
export function reglages(audio: Audio, fermer: () => void): HTMLElement {
  const depart = finesse();
  const sortir = () => (finesse() === depart ? fermer() : location.reload());
  return h(
    'section.ecran.sur-papier',
    {},
    h(
      'div.portillon.reglages-jeu',
      { role: 'dialog', 'aria-label': 'Réglages' },
      h('h2', {}, 'Réglages'),
      volume('1F3B5', 'Musique', audio.volumeMusique, 0, (v) => (audio.volumeMusique = v)),
      volume('1F5E3', 'Voix', audio.volumeVoix, VOIX_MINIMALE * CRANS, (v) => {
        audio.volumeVoix = v;
        void audio.dire('bravo_2');
      }),
      volume('1F514', 'Bruitages', audio.volumeBruits, 0, (v) => {
        audio.volumeBruits = v;
        audio.reussite();
      }),
      options('1F5BC', 'Image', FINESSES, depart, choisirFinesse),
      pleinEcranPossible()
        ? options('1F4FA', 'Écran', [['non', 'Fenêtre'], ['oui', 'Plein écran']], document.fullscreenElement ? 'oui' : 'non', (v) => {
            void (v === 'oui' ? document.documentElement.requestFullscreen() : document.exitFullscreen()).catch(console.warn);
          })
        : null,
      h('p.aide', {}, 'Une image plus légère aide une tablette qui ralentit.'),
      h('button.principal', { type: 'button', 'data-touche': 'B', onclick: sortir }, 'Fermer'),
    ),
  );
}
