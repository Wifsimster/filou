/** La feuille de papier sur laquelle se déroulent les épreuves. */

import type { Ecart } from '../api';
import { animer, attendre, h, rond } from '../interface/dom';
import type { Audio, Consigne, Parole } from '../son/audio';
import { ENONCES, type Exercice } from './enonces';

/** Ce qu'une épreuve apprend sur l'enfant. Seul le premier essai compte. */
export interface Resultat {
  juste: boolean;
  ecarts: Ecart[];
  /** Une découverte n'est pas une évaluation. */
  note: boolean;
}

const BRAVOS: Consigne[] = ['bravo_1', 'bravo_2', 'bravo_4', 'bravo_6'];
/** Réservés à ce qui se lit : un compliment faux ne vaut rien. */
const BRAVOS_LECTURE: Consigne[] = [...BRAVOS, 'bravo_3', 'bravo_5'];
const SANS_LIRE: (string | undefined)[] = ['bouche', 'oreille', 'tri', 'paire', 'virelangue'] satisfies Exercice[];
/** Après quelques fois, l'enfant connaît la règle : la consigne raccourcit. */
const FOIS_LONGUE = 3;

export class Feuille {
  readonly element: HTMLElement;
  private readonly corps = h('div.corps');
  private readonly points = h('div.points', { 'aria-hidden': 'true' });
  private readonly enonce = h('p.enonce');
  private bravo = 0;
  private fermee = false;
  /** La bonne réponse est donnée ; il ne reste que le bravo. */
  gagnee = false;

  constructor(
    readonly audio: Audio,
    private readonly retours: { reussite: () => void; hesitation: () => void },
    quitter: () => void,
    private readonly enfant: number,
  ) {
    const syllabes = h<HTMLButtonElement>(
      'button.rond.syl',
      {
        type: 'button',
        'aria-label': 'Montrer les syllabes',
        'data-touche': 'X',
        onclick: () => {
          audio.toucher();
          this.element.classList.toggle('syllabes');
        },
      },
      h('span', {}, 'la'),
      h('span', {}, 'li'),
    );
    this.element = h(
      'section.feuille',
      { 'aria-label': 'Épreuve' },
      h(
        'header',
        {},
        rond('1F50A', 'Réécouter', () => void audio.repeter(), '.reecouter', 'Y'),
        syllabes,
        h('div.fil', {}, this.points, this.enonce),
        h('button.rond.fermer', { type: 'button', 'aria-label': 'Arrêter', 'data-touche': '☰', onclick: quitter }, '×'),
      ),
      this.corps,
    );
  }

  avancement(fait: number, total: number): void {
    this.points.replaceChildren(...Array.from({ length: total }, (_, i) => h(`i${i < fait ? '.fait' : i === fait ? '.ici' : ''}`)));
  }

  poser(genre: Exercice, ...contenu: Node[]): void {
    this.gagnee = false;
    this.enonce.textContent = ENONCES[genre];
    this.corps.className = `corps ${genre}`;
    this.corps.replaceChildren(...contenu);
    this.element.dataset.genre = genre;
    animer(this.corps, 'arrive');
  }

  /** Une épreuve abandonnée n'a plus rien à dire, et ne reprend jamais. */
  fermer(): void {
    this.fermee = true;
  }

  dire(...paroles: Parole[]): Promise<boolean> {
    return this.fermee ? new Promise(() => {}) : this.audio.dire(...paroles);
  }

  /** Ce que l'enfant doit entendre en entier : si on le coupe, on recommence. */
  async direEnEntier(...paroles: Parole[]): Promise<void> {
    while (!(await this.dire(...paroles))) {
      if (document.hidden) await new Promise((r) => document.addEventListener('visibilitychange', r, { once: true }));
    }
  }

  /** Dit la consigne, longue les premières fois, puis courte. */
  consigne(longue: Consigne, courte: Consigne, ...suite: Parole[]): Promise<boolean> {
    const cle = `filou.${this.enfant}.vu.${longue}`;
    const fois = Number(localStorage.getItem(cle) ?? 0);
    localStorage.setItem(cle, String(fois + 1));
    return this.dire(fois < FOIS_LONGUE ? longue : courte, ...suite);
  }

  /** Une bonne réponse, puis ce qu'il faut entendre. */
  async feliciter(...suite: Parole[]): Promise<void> {
    this.gagnee = true;
    this.audio.reussite();
    this.retours.reussite();
    // Un mot d'encouragement une fois sur deux : il garde sa valeur.
    const bravos = SANS_LIRE.includes(this.element.dataset.genre) ? BRAVOS : BRAVOS_LECTURE;
    const mot: Parole[] = this.bravo++ % 2 === 0 ? [{ silence: 420 }, bravos[Math.floor(Math.random() * bravos.length)]!] : [{ silence: 420 }];
    await this.dire(...suite.length ? [{ silence: 420 }, ...suite, ...mot.slice(1)] : mot);
    await attendre(350);
  }

  hesiter(element: Element): void {
    this.audio.presque();
    this.retours.hesitation();
    animer(element, 'non');
  }
}

/** Attend que l'enfant touche l'un des boutons encore actifs. */
export function choix(boutons: HTMLButtonElement[]): Promise<number> {
  return new Promise((resoudre) => {
    const fin = new AbortController();
    boutons.forEach((b, i) =>
      b.addEventListener(
        'click',
        () => {
          if (b.disabled) return;
          fin.abort();
          resoudre(i);
        },
        { signal: fin.signal },
      ),
    );
  });
}
