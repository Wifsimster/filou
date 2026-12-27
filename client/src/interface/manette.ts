/**
 * La manette : marcher, choisir, tracer, sans souris ni clavier.
 *
 * Un bouton de l'écran qui porte `data-touche` répond à la touche du même nom,
 * et une pastille l'affiche (voir style.css) : rien d'autre à apprendre.
 *
 * Au clavier, Échap fait le seul geste qu'un adulte attend : revenir en arrière.
 */

import type { Monde } from '../monde/monde';

export interface Point {
  x: number;
  y: number;
}

/** Numéros des boutons dans la disposition « standard » des navigateurs. */
const TOUCHES: Record<string, number[]> = { A: [0], B: [1], X: [2], Y: [3], '☰': [8, 9] };
const CROIX = { haut: 12, bas: 13, gauche: 14, droite: 15 };
/** Un stick au repos n'est jamais tout à fait au centre. */
const JEU_DU_STICK = 0.22;
const PREMIERE_REPETITION = 420;
const REPETITION = 190;

const CHOIX = 'button:enabled:is(.carte, .bulle, .tuile, .profil, .son, .tome), .a-toucher .graphe';
/** Ce qu'Échap presse : la croix, la flèche de retour, ou à défaut la touche B. */
const ECHAP = 'button.fermer, button.retour, button[data-touche="B"]';
/** Dans le monde, B ouvre un livre : c'est la carte qui ramène d'un cran. */
const ECHAP_MONDE = '[data-touche="☰"]';
/** Un bouton qui a sa propre touche ne se choisit pas au stick : A ne ferme rien par accident. */
const ACTIFS = "button:enabled:not([data-touche]), button:enabled[data-touche='A'], input:enabled, .a-toucher .graphe";

/** Le stick, zone morte ôtée, entre 0 et 1. */
export function stick(x: number, y: number): Point {
  const n = Math.hypot(x, y);
  if (n < JEU_DU_STICK) return { x: 0, y: 0 };
  const force = Math.min(1, (n - JEU_DU_STICK) / (0.95 - JEU_DU_STICK));
  return { x: (x / n) * force, y: (y / n) * force };
}

/** L'élément à choisir dans une direction, ou -1. */
export function voisin(centres: Point[], de: Point, vers: Point): number {
  let possibles = centres.map((c, i) => ({
    i,
    devant: (c.x - de.x) * vers.x + (c.y - de.y) * vers.y,
    cote: Math.abs((c.x - de.x) * vers.y - (c.y - de.y) * vers.x),
  }));
  let cout: (p: (typeof possibles)[number]) => number;
  if (vers.y) {
    // La rangée la plus proche, même très courte, puis la place la plus en face.
    possibles = possibles.filter((p) => p.devant > 24);
    const rangee = Math.min(...possibles.map((p) => p.devant));
    possibles = possibles.filter((p) => p.devant < rangee + 40);
    cout = (p) => p.cote;
  } else {
    // Hors d'un cône de 60° de chaque côté, ce n'est plus « à gauche » ni « à droite ».
    possibles = possibles.filter((p) => p.devant > 4 && p.cote < p.devant * 1.8);
    cout = (p) => p.devant + p.cote * 2;
  }
  return possibles.sort((a, b) => cout(a) - cout(b))[0]?.i ?? -1;
}

/** Une petite secousse de joie. Jamais pour une erreur. */
export function vibrer(): void {
  if (!document.body.classList.contains('manette')) return;
  for (const m of navigator.getGamepads()) {
    void m?.vibrationActuator?.playEffect('dual-rumble', { duration: 160, weakMagnitude: 0.5, strongMagnitude: 0.25 }).catch(() => {});
  }
}

export class Manette {
  private active = false;
  private avant = new Set<string>();
  private derniere = 0;
  private repete = 0;
  private enfonce = false;

  constructor(
    private readonly racine: HTMLElement,
    private readonly monde: Monde,
  ) {
    addEventListener('gamepadconnected', () => {
      if (this.active) return;
      this.active = true;
      this.derniere = performance.now();
      requestAnimationFrame(this.lire);
    });
    // Le doigt ou la souris reprennent la main : les pastilles s'effacent.
    addEventListener('pointerdown', () => document.body.classList.remove('manette'), { capture: true });
    addEventListener('keydown', (e) => e.key === 'Escape' && this.echapper());
  }

  /**
   * Échap referme l'écran du dessus. Dans un navigateur en plein écran, il en
   * sort d'abord : le jeu ne bouge pas pour ce premier appui.
   */
  private echapper(): void {
    if (document.fullscreenElement) return;
    const page = this.page();
    const ou = page.querySelector('.tableau') ? ECHAP_MONDE : ECHAP;
    page.querySelector<HTMLElement>(`:is(${ou}):not(:disabled, [hidden])`)?.click();
  }

  private readonly lire = (t: number): void => {
    const manettes = navigator.getGamepads().filter((m) => m !== null);
    if (!manettes.length) {
      this.active = false;
      this.monde.manche.set(0, 0);
      document.body.classList.remove('manette');
      return;
    }
    requestAnimationFrame(this.lire);
    const dt = Math.min(0.05, (t - this.derniere) / 1000);
    this.derniere = t;

    const appuye = (n: number) => manettes.some((m) => m.buttons[n]?.pressed);
    let vers = manettes.map((m) => stick(m.axes[0] ?? 0, m.axes[1] ?? 0)).reduce((a, b) => (Math.hypot(b.x, b.y) > Math.hypot(a.x, a.y) ? b : a));
    const croix = { x: Number(appuye(CROIX.droite)) - Number(appuye(CROIX.gauche)), y: Number(appuye(CROIX.bas)) - Number(appuye(CROIX.haut)) };
    if (croix.x || croix.y) vers = croix;

    const touches = new Set(Object.keys(TOUCHES).filter((nom) => TOUCHES[nom]!.some(appuye)));
    if (touches.size || vers.x || vers.y) document.body.classList.add('manette');

    this.diriger(vers, t, dt);
    for (const nom of touches) if (!this.avant.has(nom)) this.presser(nom);
    this.avant = touches;
  };

  private diriger(vers: Point, t: number, dt: number): void {
    const libre = this.monde.enPromenade;
    this.monde.manche.set(libre ? vers.x : 0, libre ? vers.y : 0);
    const ardoise = this.racine.querySelector('.ardoise');
    if (libre || ardoise) {
      this.enfonce = false;
      // Une manette posée sur la table ne gêne pas le doigt.
      if (document.body.classList.contains('manette')) ardoise?.dispatchEvent(new CustomEvent<Point>('pinceau', { detail: { x: vers.x * dt, y: vers.y * dt } }));
      return;
    }
    if (Math.max(Math.abs(vers.x), Math.abs(vers.y)) < 0.45) {
      this.enfonce = false;
      return;
    }
    if (this.enfonce && t < this.repete) return;
    this.repete = t + (this.enfonce ? REPETITION : PREMIERE_REPETITION);
    this.enfonce = true;
    this.deplacer(Math.abs(vers.x) > Math.abs(vers.y) ? { x: Math.sign(vers.x), y: 0 } : { x: 0, y: Math.sign(vers.y) });
  }

  private presser(nom: string): void {
    const choisi = document.activeElement;
    if (nom === 'A' && !this.monde.enPromenade && choisi instanceof HTMLElement && this.page().contains(choisi) && choisi.matches(ACTIFS)) {
      choisi.click();
      // Une tuile posée n'est plus là : on passe à sa voisine.
      if (choisi.matches('.tuile:disabled')) this.viser(plusProche(this.lister('.tuile:enabled'), centre(choisi)));
      return;
    }
    this.page().querySelector<HTMLElement>(`[data-touche="${nom}"]:not(:disabled, [hidden])`)?.click();
  }

  /** La page du dessus : un livre ouvert cache ce qui est derrière. */
  private page(): Element {
    return [...this.racine.querySelectorAll('.voile')].at(-1) ?? this.racine;
  }

  private lister(selecteur: string): HTMLElement[] {
    return [...this.page().querySelectorAll<HTMLElement>(selecteur)].filter((e) => e.getClientRects().length > 0);
  }

  private deplacer(vers: Point): void {
    const choisi = document.activeElement;
    const actifs = this.lister(ACTIFS);
    // Rien n'est encore choisi : la région en cours sur la carte, la première réponse ailleurs.
    if (!(choisi instanceof HTMLElement && actifs.includes(choisi))) {
      return this.viser(this.lister('.lieu:not(.ferme, .vent)').at(-1) ?? this.lister(CHOIX)[0] ?? actifs[0]);
    }
    const autres = actifs.filter((e) => e !== choisi);
    this.viser(autres[voisin(autres.map(centre), centre(choisi), vers)]);
  }

  private viser(e: HTMLElement | undefined): void {
    if (!e) return;
    if (!e.matches('button, input')) e.tabIndex = -1;
    e.focus();
  }
}

function plusProche(elements: HTMLElement[], de: Point): HTMLElement | undefined {
  const loin = (e: HTMLElement) => Math.hypot(centre(e).x - de.x, centre(e).y - de.y);
  return elements.sort((a, b) => loin(a) - loin(b))[0];
}

function centre(e: Element): Point {
  const r = e.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}
