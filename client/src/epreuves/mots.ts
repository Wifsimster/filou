/** L'affichage des mots à lire : graphèmes, syllabes, lettres muettes. */

import type { Grapheme, Mot } from '../api';
import { h } from '../interface/dom';
import type { Audio, Parole } from '../son/audio';
import type { Feuille } from './feuille';

export interface MotAffiche {
  element: HTMLElement;
  graphemes: { element: HTMLElement; info: Grapheme }[];
}

/**
 * Un mot dont chaque graphème est un élément. Glisser le doigt dessus éclaire
 * les lettres une à une et joue une note, jamais le son : c'est à l'enfant de
 * lire.
 */
export function afficherMot(mot: Mot, audio: Audio, classe = ''): MotAffiche {
  const graphemes: MotAffiche['graphemes'] = [];
  const element = h(`span.mot${classe}`, { 'data-mot': mot.texte });
  for (const syllabe of mot.syllabes) {
    const s = h('span.syllabe');
    for (const info of syllabe) {
      const g = h(`span.graphe${info.muet ? '.muet' : ''}`, { 'data-cgp': info.cgp }, info.graphie);
      graphemes.push({ element: g, info });
      s.append(g);
    }
    element.append(s);
  }
  let dernier = -1;
  const survoler = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.buttons === 0) return;
    const sous = document.elementFromPoint(e.clientX, e.clientY);
    const i = graphemes.findIndex((g) => g.element === sous);
    if (i < 0 || i === dernier) return;
    dernier = i;
    graphemes.forEach((g, k) => g.element.classList.toggle('touche', k === i));
    if (!graphemes[i]!.info.muet) audio.lettre(i);
  };
  const lacher = () => {
    dernier = -1;
    for (const g of graphemes) g.element.classList.remove('touche');
  };
  element.addEventListener('pointerdown', (e) => {
    // Sans cela, le premier élément touché capture tout le glissement.
    if (e.target instanceof Element && e.target.hasPointerCapture(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
    survoler(e);
  });
  element.addEventListener('pointermove', survoler);
  for (const fin of ['pointerup', 'pointerleave', 'pointercancel']) element.addEventListener(fin, lacher);
  return { element, graphemes };
}

/** Éclaire les graphèmes mal lus ; si on ne sait pas lesquels, tous ceux qui s'entendent. */
export function montrer(mot: MotAffiche, cgp: string[]): void {
  for (const { element, info } of mot.graphemes) {
    element.classList.toggle('brille', cgp.length ? cgp.includes(info.cgp) : !info.muet);
  }
}

/** Montre la fusion : chaque son, lettre après lettre, puis le mot entier. */
export async function lireEnsemble(mot: MotAffiche, voix: string, f: Pick<Feuille, 'dire'>): Promise<void> {
  for (const g of mot.graphemes) g.element.classList.remove('brille');
  for (const { element, info } of mot.graphemes) {
    if (info.muet || !info.son) continue;
    element.classList.add('brille');
    const entier = await f.dire({ son: info.son }, { silence: 120 });
    element.classList.remove('brille');
    if (!entier) return;
  }
  mot.element.classList.add('entier');
  await f.dire({ silence: 150 }, { voix });
  mot.element.classList.remove('entier');
}

/** Les sons d'un mot, pour les charger à l'avance. */
export const sonsDuMot = (mot: Mot): Parole[] =>
  mot.syllabes.flat().flatMap((g) => (g.muet || !g.son ? [] : [{ son: g.son }]));
