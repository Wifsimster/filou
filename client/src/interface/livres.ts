/** Les histoires : grands récits, petits livres, et la bibliothèque où ils se rangent. */

import type { Aventure, Histoire, LivreVu, Page, Question } from '../api';
import { ENONCES } from '../epreuves/enonces';
import { afficherPhrase } from '../epreuves/lecture';
import type { Audio } from '../son/audio';
import { animer, attendre, fenetre, fleche, h, image, rond } from './dom';

export interface Retours {
  /** Toutes les questions sont réussies, tôt ou tard. */
  reussite: () => void;
  hesitation: () => void;
  /** Une page a été dite à voix haute : l'histoire ne prouve plus que l'enfant lit. */
  ecoute: () => void;
  /** Le premier essai, une seule fois : dès l'erreur, ou à la dernière bonne réponse. */
  premier: (juste: boolean) => void;
}

interface Livre {
  audio: Audio;
  /** Les deux pages ouvertes, où tout s'affiche. */
  feuille: HTMLElement;
  retours: Retours;
}

const touche = (e: HTMLElement) => new Promise((ok) => e.addEventListener('click', ok, { once: true }));

const tourner = (nom = 'Page suivante') =>
  h<HTMLButtonElement>('button.tourner', { type: 'button', 'aria-label': nom, 'data-touche': 'A', disabled: true }, fleche());

/** Rend le bouton après un temps. Au clavier, il redevient aussi le bouton choisi. */
function permettre(bouton: HTMLButtonElement, apres: number): void {
  setTimeout(() => {
    bouton.disabled = false;
    if (document.activeElement === document.body) bouton.focus({ preventScroll: true });
  }, apres);
}

/** L'enfant lit l'histoire page après page, puis répond aux questions. */
export async function raconter(histoire: Histoire, livre: Livre, couverture?: { titre: string; couverture: string }): Promise<void> {
  const { audio, feuille, retours } = livre;
  // Tous les dessins d'avance : une coupure en pleine histoire n'en laisse aucun vide.
  const dessins = [...histoire.pages.flatMap((p) => p.images), ...histoire.questions.flatMap((q) => q.reponses.map((r) => r.valeur))];
  feuille.after(h('div', { hidden: true }, ...[...new Set(dessins)].map((d) => image(d))));
  audio.prevoir(...histoire.questions.map(({ texte }) => ({ texte })));

  if (couverture) await ouvrir(couverture, livre);
  else await audio.dire('recit_lis');
  let comprises = 0;
  for (let relecture = false; ; relecture = true) {
    for (const [i, page] of histoire.pages.entries()) {
      await ouvert(feuille);
      await lirePage(page, `${i + 1} / ${histoire.pages.length}`, relecture, livre);
    }
    let juste = true;
    while (juste && comprises < histoire.questions.length) {
      await ouvert(feuille);
      juste = await demander(histoire.questions[comprises]!, comprises > 0, livre);
      if (juste) comprises++;
      const finie = comprises === histoire.questions.length;
      if (!relecture && (finie || !juste)) retours.premier(juste);
      if (finie) retours.reussite();
      if (juste) await attendre(1200);
    }
    if (juste) return;
    await audio.dire({ silence: 300 }, 'recit_erreur');
  }
}

/** Un livre refermé pendant une voix ou un bravo s'arrête là, sans plus rien dire. */
const ouvert = (feuille: HTMLElement) => (feuille.isConnected ? Promise.resolve() : new Promise<never>(() => {}));

/** La couverture. Son titre se lit aussi : le jeu ne le dit jamais. */
async function ouvrir({ titre, couverture }: { titre: string; couverture: string }, { audio, feuille }: Livre): Promise<void> {
  const suite = tourner('Ouvrir le livre');
  feuille.replaceChildren(h('div.page.couverture', {}, h('p.enonce', {}, ENONCES.couverture), h('h2', {}, titre), image(couverture), h('div.bas', {}, h('span'), suite)));
  void audio.dire({ silence: 300 }, 'recit_lis');
  permettre(suite, 1200);
  await touche(suite);
  audio.taire();
}

/**
 * Le dessin n'apparaît qu'une fois la page lue : il récompense la lecture et la
 * confirme, sans jamais permettre de deviner. En relecture, il est déjà là.
 */
async function lirePage(page: Page, numero: string, relecture: boolean, { audio, feuille, retours }: Livre): Promise<void> {
  const { element } = afficherPhrase(page.texte, page.mots, { audio });
  const dessin = h(`div.illustration${relecture ? '.vue' : ''}`, { 'aria-hidden': 'true' }, ...page.images.map((d) => image(d)));
  const suite = tourner();
  const ecouter = h<HTMLButtonElement>(
    'button.rond.ecouter',
    {
      type: 'button',
      'aria-label': 'Écouter la phrase',
      'data-touche': 'Y',
      disabled: true,
      onclick: () => {
        retours.ecoute();
        void audio.dire({ texte: page.texte });
      },
    },
    image('1F50A'),
  );
  feuille.replaceChildren(h('div.page', {}, h('div.fil', {}, h('span.numero', {}, numero), h('p.enonce', {}, ENONCES.page)), element, h('div.bas', {}, ecouter, dessin, suite)));
  audio.page();
  animer(feuille, 'tourne');
  // Le temps de lire d'abord soi-même.
  const temps = relecture ? 300 : 900 + page.mots.length * 450;
  permettre(suite, temps);
  setTimeout(() => (ecouter.disabled = false), temps * 2);
  await touche(suite);
  if (!relecture) {
    suite.disabled = true;
    dessin.classList.add('vue');
    page.images.forEach((_, i) => setTimeout(() => audio.lettre(i * 2), i * 160));
    permettre(suite, 700);
    await touche(suite);
  }
  audio.taire();
}

/** Pose une question sur l'histoire. `false` s'il faut la relire. */
async function demander(question: Question, encore: boolean, { audio, feuille, retours }: Livre): Promise<boolean> {
  const cartes = question.reponses.map((x, i) =>
    h<HTMLButtonElement>('button.carte.vue', { type: 'button', 'aria-label': `Réponse ${i + 1}` }, image(x.valeur)),
  );
  feuille.replaceChildren(
    h('div.page.question', {}, h('p.enonce', {}, ENONCES.question), rond('1F50A', 'Réécouter la question', () => void audio.dire({ texte: question.texte }), '', 'Y'), h('div.cartes', {}, ...cartes)),
  );
  void audio.dire(encore ? 'recit_encore' : 'recit_question', { silence: 150 }, { texte: question.texte });
  const i = await new Promise<number>((ok) => cartes.forEach((c, k) => c.addEventListener('click', () => ok(k), { once: true })));
  if (!question.reponses[i]!.juste) {
    audio.presque();
    retours.hesitation();
    animer(cartes[i]!, 'non');
    return false;
  }
  cartes[i]!.classList.add('juste');
  audio.taire();
  audio.reussite();
  return true;
}

// ───────────────────────── La bibliothèque ─────────────────────────

const dos = (l: LivreVu) => [image(l.couverture), h('span', {}, l.titre), l.lu && h('span.etoile', {}, image('2B50'))];

/** Tous les livres gagnés, la région en cours d'abord. Les autres attendent leur quête. */
export function bibliotheque(
  { regions, livres }: Aventure,
  actions: { ouvrir: (l: LivreVu) => void; ferme: () => void; fermer: () => void },
): HTMLElement {
  const rayons = regions
    .map((r) => ({ nom: r.nom, tomes: livres.filter((l) => l.region === r.id) }))
    .filter(({ tomes }) => tomes.some((l) => l.ouvert))
    .reverse();
  return fenetre(
    'La bibliothèque',
    '.bibliotheque',
    actions.fermer,
    ...rayons.map(({ nom, tomes }) =>
      h(
        'section.rayon',
        {},
        h('h3', {}, nom),
        h(
          'div.tomes',
          {},
          ...tomes.map((l) => {
            const tome = h(
              `button.tome.${l.region}${l.ouvert ? '' : '.ferme'}`,
              {
                type: 'button',
                'aria-label': l.ouvert ? l.titre : 'Livre endormi',
                onclick: () => {
                  if (l.ouvert) return actions.ouvrir(l);
                  animer(tome, 'non');
                  actions.ferme();
                },
              },
              ...(l.ouvert ? dos(l) : []),
            );
            return tome;
          }),
        ),
      ),
    ),
    rayons.length ? null : h('p.vide', {}, image('1F4DA')),
  );
}

/** Le livre gagné à la fin d'une quête : à lire tout de suite, ou plus tard. */
export function cadeau(livre: LivreVu, lire: () => void, plusTard: () => void): HTMLElement {
  return h(
    'section.voile',
    {},
    h(
      'div.cadeau',
      { role: 'dialog', 'aria-label': 'Un livre gagné' },
      h('button.rond.fermer', { type: 'button', 'aria-label': 'Plus tard', 'data-touche': 'B', onclick: plusTard }, '×'),
      h(`div.tome.${livre.region}`, {}, ...dos(livre)),
      h('button.grand-bouton', { type: 'button', 'aria-label': 'Lire maintenant', 'data-touche': 'A', onclick: lire }, fleche()),
    ),
  );
}
