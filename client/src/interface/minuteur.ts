/**
 * Le minuteur de la partie, façon Time Timer : un disque rouge qui fond.
 *
 * Il mesure la durée de jeu choisie par le parent, jamais une réponse. À zéro,
 * l'exercice commencé se termine toujours.
 */

import { h } from './dom';

const DUREE = 'filou.minuteur.duree';
/** L'heure de fin est gardée : recharger la page ne rend pas du temps. */
const FIN = 'filou.minuteur.fin';
/** Le cadran fait une heure, comme le vrai : cinq minutes ont toujours la même taille. */
export const CADRAN = 60;
const PROPOSEES = [5, 10, 15, 20, 30, 45, 60];
const MINUTE = 60_000;

const memeJour = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

export class Minuteur {
  readonly element = cadran();

  constructor(private readonly maintenant: () => number = Date.now) {}

  /** En minutes ; 0 : pas de minuteur. */
  get duree(): number {
    return Number(localStorage.getItem(DUREE) ?? 0);
  }

  /** La durée choisie par le parent. Elle vaut pour les parties suivantes, et rouvre le jeu. */
  regler(minutes: number): void {
    localStorage.setItem(DUREE, String(Math.min(CADRAN, Math.max(0, Math.round(minutes)))));
    localStorage.removeItem(FIN);
  }

  /** L'heure de fin, oubliée le lendemain. */
  private get fin(): number | null {
    const fin = Number(localStorage.getItem(FIN) ?? 0);
    return this.duree && (fin > this.maintenant() || memeJour(fin, this.maintenant())) ? fin : null;
  }

  /** Démarre avec la partie. Changer de joueur ne remet pas le temps à zéro. */
  lancer(): void {
    if (this.duree && this.fin === null) localStorage.setItem(FIN, String(this.maintenant() + this.duree * MINUTE));
    this.dessiner();
  }

  get fini(): boolean {
    return this.fin !== null && this.fin <= this.maintenant();
  }

  /** Minutes restantes ; `null` sans minuteur. */
  get reste(): number | null {
    return this.fin === null ? null : Math.max(0, (this.fin - this.maintenant()) / MINUTE);
  }

  dessiner(): void {
    const { reste } = this;
    this.element.hidden = reste === null;
    if (reste !== null) regler(this.element, reste);
  }
}

/** Le disque rouge part de midi et se referme vers la droite, comme sur le vrai. */
function cadran(classe = ''): HTMLElement {
  return h(`div.cadran${classe}`, { role: 'timer' }, h('i.rouge'), h('i.bouton'));
}

function regler(e: HTMLElement, minutes: number): void {
  e.style.setProperty('--angle', `${((minutes / CADRAN) * 360).toFixed(2)}deg`);
  e.setAttribute('aria-label', minutes ? `Encore ${Math.ceil(minutes)} min` : 'Temps écoulé');
}

const enMots = (minutes: number) => (minutes ? `${minutes} min` : 'Sans minuteur');

/** Le bouton de l'écran titre : il dit la durée réglée, et l'ouvre au parent. */
export function boutonMinuteur(minuteur: Minuteur, ouvrir: () => void): HTMLElement {
  const petit = cadran('.petit-cadran');
  regler(petit, minuteur.duree);
  return h('button.lien-parent.lien-minuteur', { type: 'button', 'aria-label': `Durée de la partie : ${enMots(minuteur.duree)}`, onclick: ouvrir }, petit, enMots(minuteur.duree));
}

/** Le réglage, à la minute près. */
export function reglageMinuteur(minuteur: Minuteur, fermer: () => void): HTMLElement {
  let minutes = minuteur.duree;
  const grand = cadran('.grand-cadran');
  const texte = h('output.duree');
  const curseur = h<HTMLInputElement>('input', { type: 'range', min: '0', max: String(CADRAN), step: '1', 'aria-label': 'Durée en minutes' });
  const choix = [0, ...PROPOSEES].map((m) => h('button.secondaire.petit', { type: 'button', onclick: () => aller(m) }, enMots(m)));
  const aller = (m: number) => {
    minutes = Math.min(CADRAN, Math.max(0, m));
    regler(grand, minutes);
    texte.textContent = enMots(minutes);
    curseur.value = String(minutes);
    choix.forEach((c, i) => c.setAttribute('aria-pressed', String([0, ...PROPOSEES][i] === minutes)));
  };
  curseur.addEventListener('input', () => aller(Number(curseur.value)));
  aller(minutes);
  return h(
    'section.voile.sur-papier',
    {},
    h(
      'div.portillon.reglage-minuteur',
      { role: 'dialog', 'aria-label': 'Durée de la partie' },
      h('h2', {}, 'Durée de la partie'),
      grand,
      h(
        'div.rangee',
        {},
        h('button.secondaire', { type: 'button', 'aria-label': 'Une minute de moins', onclick: () => aller(minutes - 1) }, '−'),
        texte,
        h('button.secondaire', { type: 'button', 'aria-label': 'Une minute de plus', onclick: () => aller(minutes + 1) }, '+'),
      ),
      curseur,
      h('div.rangee.durees', {}, ...choix),
      h('p.aide', {}, 'À la fin du temps, l’exercice ou l’histoire en cours se termine toujours. La quête reprendra au même endroit.'),
      h(
        'div.rangee',
        {},
        h('button.secondaire', { type: 'button', 'data-touche': 'B', onclick: fermer }, 'Annuler'),
        h('button.principal', { type: 'button', onclick: () => (minuteur.regler(minutes), fermer()) }, 'Valider'),
      ),
    ),
  );
}
