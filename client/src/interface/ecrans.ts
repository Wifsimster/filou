/** Les écrans de l'enfant : titre, profils, carte, récit, livre des sons, pause. */

import type { Aventure, CgpProgres, Enfant, Recit, RegionVue } from '../api';
import { afficherPhrase } from '../epreuves/lecture';
import { HEROS } from '../monde/personnages';
import type { Audio } from '../son/audio';
import { animer, attendre, fleche, h, image, rond } from './dom';
import { portrait } from './portrait';

const TEINTES_TITRE = ['#f0693f', '#f2a93b', '#5fae5a', '#3f93b8', '#c65b7c'];

/** Le logo : un tracé au crayon que la couleur remplit lettre par lettre. */
export function logo(): HTMLElement {
  return h(
    'h1.logo',
    { 'aria-label': 'Filou' },
    ...[...'Filou'].map((l, i) => {
      const e = h('span', { 'data-l': l }, l);
      e.style.setProperty('--teinte', TEINTES_TITRE[i]!);
      e.style.setProperty('--rang', String(i));
      return e;
    }),
  );
}

export function titre(jouer: () => void, parent: () => void): HTMLElement {
  return h(
    'section.ecran.titre',
    {},
    logo(),
    h('button.grand-bouton', { type: 'button', 'aria-label': 'Jouer', 'data-touche': 'A', onclick: jouer }, fleche()),
    h('button.lien-parent', { type: 'button', onclick: parent }, 'Espace parent'),
  );
}

/** Le navigateur garde le son coupé tant qu'on n'a touché que la manette. */
export function sonCoupe(reveiller: () => void): HTMLElement {
  return h(
    'section.ecran.son-coupe',
    { onclick: reveiller },
    h('button.grand-bouton', { type: 'button', 'aria-label': 'Activer le son' }, image('1F50A')),
    h('p', {}, 'Pour avoir le son, cliquez ou touchez l’écran une fois.'),
  );
}

export function profils(
  enfants: Enfant[],
  actions: { choisir: (e: Enfant) => void; nouveau: () => void },
): HTMLElement {
  return h(
    'section.ecran.profils',
    {},
    h('h2.cursive', {}, 'Qui joue ?'),
    h(
      'div.rangee',
      {},
      ...enfants.map((e) =>
        h('button.profil', { type: 'button', onclick: () => actions.choisir(e) }, portrait(e.avatar), h('span', {}, e.prenom)),
      ),
      h('button.profil.nouveau', { type: 'button', 'aria-label': 'Nouvel enfant', onclick: actions.nouveau }, h('b', {}, '+')),
    ),
  );
}

/** Prénom et personnage. Le prénom s'écrit avec un parent : pas d'orthographe imposée. */
export function nouveauProfil(audio: Audio, creer: (prenom: string, avatar: string) => void, retour: () => void): HTMLElement {
  const champ = h<HTMLInputElement>('input', {
    type: 'text',
    maxLength: 20,
    autocomplete: 'off',
    spellcheck: false,
    placeholder: 'Prénom',
    'aria-label': 'Prénom',
  });
  let avatar = Object.keys(HEROS)[0]!;
  const choix = Object.keys(HEROS).map((a) =>
    h('button.profil', {
      type: 'button',
      'aria-label': a,
      onclick: () => {
        avatar = a;
        audio.toucher();
        choix.forEach((c, i) => c.classList.toggle('choisi', Object.keys(HEROS)[i] === a));
      },
    }, portrait(a)),
  );
  choix[0]!.classList.add('choisi');
  const valider = h<HTMLButtonElement>('button.grand-bouton', { type: 'submit', 'aria-label': 'Commencer', disabled: true }, fleche());
  champ.addEventListener('input', () => (valider.disabled = !champ.value.trim()));
  return h(
    'form.ecran.creation',
    {
      onsubmit: (e: Event) => {
        e.preventDefault();
        if (champ.value.trim()) creer(champ.value.trim(), avatar);
      },
    },
    rond('1F3E0', 'Retour', retour, '.retour', 'B'),
    champ,
    h('div.rangee.heros', {}, ...choix),
    valider,
  );
}

// ───────────────────────── La carte ─────────────────────────

const EMBLEMES: Record<string, string> = { prairie: '1F33B', foret: '1F333', montagne: '1F3D4', rivage: '1F30A', nuages: '1F3F0' };

export function carte(
  aventure: Aventure,
  actions: { aller: (r: RegionVue) => void; fermee: () => void; profils: () => void; parent: () => void },
): HTMLElement {
  return h(
    'section.ecran.carte',
    {},
    h(
      'header',
      {},
      h('button.identite', { type: 'button', 'aria-label': 'Changer de joueur', onclick: actions.profils }, portrait(aventure.enfant.avatar), h('span', {}, aventure.enfant.prenom)),
      rond('2699', 'Espace parent', actions.parent),
    ),
    h(
      'ol.voyage',
      {},
      ...aventure.regions.map((r) => {
        const faites = r.quetes.filter((q) => q.faite).length;
        const part = r.finie ? 1 : faites / (r.quetes.length + 1);
        const bouton = h(
          `button.lieu.${r.id}${r.ouverte ? '' : '.ferme'}${r.finie ? '.fini' : ''}`,
          {
            type: 'button',
            'aria-label': r.nom,
            onclick: () => {
              if (r.ouverte) return actions.aller(r);
              animer(bouton, 'non');
              actions.fermee();
            },
          },
          h('span.lavis'),
          image(EMBLEMES[r.id]!, 'crayon'),
          image(EMBLEMES[r.id]!),
          r.finie ? h('span.etoile', {}, image('2B50')) : null,
        );
        bouton.style.setProperty('--part', String(part));
        return h('li', {}, bouton, h('span.nom', {}, r.nom), h('span.points', { 'aria-hidden': 'true' }, ...r.quetes.map((q) => h(`i${q.faite ? '.fait' : ''}`))));
      }),
    ),
  );
}

// ───────────────────────── Dans le monde ─────────────────────────

export class Tableau {
  readonly element: HTMLElement;
  private readonly appel: HTMLButtonElement;
  private action: () => void = () => {};

  constructor(actions: { carte: () => void; livre: () => void; promenade: () => void }, revoir: number) {
    this.appel = h<HTMLButtonElement>('button.appel', { type: 'button', 'data-touche': 'A', hidden: true, onclick: () => this.action() });
    this.element = h(
      'section.tableau',
      {},
      h('nav', {}, rond('1F5FA', 'La carte', actions.carte, '', '☰'), rond('1F4D6', 'Le livre des sons', actions.livre, '', 'X')),
      revoir > 0 ? h('nav.droite', {}, rond('1F43E', 'Promenade avec Filou', actions.promenade, '.promenade', 'Y')) : null,
      this.appel,
    );
  }

  /** Le bouton qui apparaît au-dessus d'un lieu ouvert ; il se fait discret si la quête est déjà faite. */
  proposer(lettres: string[] | null, action: () => void = () => {}, faite = false): void {
    this.action = action;
    this.appel.hidden = lettres === null;
    if (!lettres) return;
    this.appel.classList.toggle('faite', faite);
    this.appel.setAttribute('aria-label', 'Jouer ici');
    this.appel.replaceChildren(
      lettres.length ? h('span.lettres', {}, lettres.join(' ')) : image('1F4D6'),
      h('span.rond-fleche', {}, fleche()),
    );
    animer(this.appel, 'arrive');
  }

  /** Garde le bouton au-dessus de la pierre, sans jamais sortir de l'écran. */
  placer({ x, y }: { x: number; y: number }): void {
    if (this.appel.hidden) return;
    const { offsetWidth: l, offsetHeight: h } = this.appel;
    const gauche = Math.min(innerWidth - l / 2 - 16, Math.max(l / 2 + 16, x));
    const haut = Math.min(innerHeight - 30, Math.max(h + 100, y));
    this.appel.style.translate = `calc(${gauche.toFixed(1)}px - 50%) calc(${haut.toFixed(1)}px - 100%)`;
  }
}

// ───────────────────────── Le grand récit ─────────────────────────

/** L'enfant raconte l'histoire, une page par phrase, puis répond à une question. */
export async function recit(
  r: Recit,
  audio: Audio,
  feuille: HTMLElement,
  retours: { reussite: () => void; hesitation: () => void },
): Promise<{ juste: boolean; ecoute: boolean }> {
  let juste = true;
  let ecoute = false;
  await audio.dire('recit_lis');
  for (let lecture = 0; ; lecture++) {
    // Le livre a pu être refermé pendant la consigne.
    if (!feuille.isConnected) return new Promise(() => {});
    for (const [i, p] of r.phrases.entries()) {
      const { element } = afficherPhrase(p.texte, p.mots, { audio });
      const suite = h<HTMLButtonElement>('button.tourner', { type: 'button', 'aria-label': 'Page suivante', 'data-touche': 'A', disabled: true }, fleche());
      const ecouter = h<HTMLButtonElement>(
        'button.rond.ecouter',
        {
          type: 'button',
          'aria-label': 'Écouter la phrase',
          'data-touche': 'Y',
          disabled: true,
          onclick: () => {
            ecoute = true;
            void audio.dire({ voix: p.voix });
          },
        },
        image('1F50A'),
      );
      feuille.replaceChildren(
        h('div.page', {}, h('span.numero', {}, `${i + 1} / ${r.phrases.length}`), element, h('div.bas', {}, ecouter, suite)),
      );
      audio.page();
      animer(feuille, 'tourne');
      // Le temps de lire d'abord soi-même.
      const temps = lecture ? 300 : 900 + p.mots.length * 450;
      setTimeout(() => (suite.disabled = false), temps);
      setTimeout(() => (ecouter.disabled = false), temps * 2);
      await new Promise((ok) => suite.addEventListener('click', ok, { once: true }));
      audio.taire();
    }
    const cartes = r.reponses.map((x, i) => h<HTMLButtonElement>('button.carte.vue', { type: 'button', 'aria-label': `Réponse ${i + 1}` }, image(x.valeur)));
    feuille.replaceChildren(
      h('div.page.question', {}, rond('1F50A', 'Réécouter la question', () => void audio.dire({ texte: r.question }), '', 'Y'), h('div.cartes', {}, ...cartes)),
    );
    void audio.dire('recit_question', { silence: 150 }, { texte: r.question });
    const i = await new Promise<number>((ok) => cartes.forEach((c, k) => c.addEventListener('click', () => ok(k), { once: true })));
    if (r.reponses[i]!.juste) {
      cartes[i]!.classList.add('juste');
      audio.reussite();
      retours.reussite();
      await attendre(1200);
      return { juste, ecoute };
    }
    juste = false;
    audio.presque();
    retours.hesitation();
    animer(cartes[i]!, 'non');
    await audio.dire({ silence: 300 }, 'recit_erreur');
  }
}

// ───────────────────────── Le livre des sons ─────────────────────────

export function livreDesSons(cgp: CgpProgres[], audio: Audio, fermer: () => void): HTMLElement {
  const connus = cgp.filter((c) => c.reussites + c.erreurs > 0 || c.vu);
  return h(
    'section.voile',
    { onclick: (e: Event) => e.target === e.currentTarget && fermer() },
    h(
      'div.livre',
      { role: 'dialog', 'aria-label': 'Le livre des sons' },
      h('button.rond.fermer', { type: 'button', 'aria-label': 'Fermer', 'data-touche': 'B', onclick: fermer }, '×'),
      connus.length
        ? h(
            'div.sons',
            {},
            ...connus.map((c) => {
              const b = h(
                `button.son${c.acquis ? '.acquis' : ''}${c.son ? '' : '.muet'}`,
                {
                  type: 'button',
                  onclick: () => {
                    animer(b, 'pose');
                    if (c.son) void audio.dire({ son: c.son }, { silence: 300 }, { texte: c.exemple });
                    else audio.presque();
                  },
                },
                h('b', {}, c.graphie),
                h('small', {}, c.exemple),
              );
              return b;
            }),
          )
        : h('p.vide', {}, image('1F43E')),
    ),
  );
}

export function pause(continuer: () => void, arreter: () => void): HTMLElement {
  return h(
    'section.voile.pause',
    {},
    h(
      'div.repos',
      { role: 'dialog', 'aria-label': 'Pause' },
      h('div.dodo', {}, image('1F98A'), image('1F319')),
      h('div.rangee', {}, h('button.oui', { type: 'button', 'aria-label': 'Arrêter', 'data-touche': 'A', onclick: arreter }, image('1F3E0')), h('button.non', { type: 'button', 'aria-label': 'Continuer', onclick: continuer }, fleche())),
    ),
  );
}
