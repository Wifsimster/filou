/** Les épreuves de lecture : formule, mot, phrase, devinette. */

import type { Image, Mot, Scenes, Sort } from '../api';
import { animer, h, image } from '../interface/dom';
import { choix, type Feuille, type Resultat } from './feuille';
import { afficherMot, lireEnsemble, montrer, sonsDuMot } from './mots';
import { couper } from './phrase';

/** Lire une formule inventée, puis reconnaître la voix qui la dit. */
export async function sort(e: Sort, f: Feuille): Promise<Resultat> {
  const { audio } = f;
  const mot = afficherMot(e.mot, audio, '.grand.formule');
  const bulles = e.reponses.map((_, i) =>
    h<HTMLButtonElement>('button.bulle', { type: 'button', 'aria-label': `Voix ${i + 1}` }, image('1F50A')),
  );
  const valider = h<HTMLButtonElement>('button.valider', { type: 'button', disabled: true, 'aria-label': "C'est cette voix" }, '✓');
  f.poser('sort', mot.element, h('div.bulles', {}, ...bulles), valider);
  audio.prevoir(...e.reponses.map((r) => ({ voix: r.valeur })), ...sonsDuMot(e.mot));
  void f.consigne('sort', 'sort_court');

  let choisie = -1;
  bulles.forEach((b, i) =>
    b.addEventListener('click', () => {
      choisie = i;
      bulles.forEach((x, k) => x.classList.toggle('choisie', k === i));
      valider.disabled = false;
      b.classList.add('parle');
      void f.dire({ voix: e.reponses[i]!.valeur }).then(() => b.classList.remove('parle'));
    }),
  );
  const r: Resultat = { juste: true, ecarts: [], note: true };
  for (let essai = 0; ; essai++) {
    await choix([valider]);
    const reponse = e.reponses[choisie]!;
    const bulle = bulles[choisie]!;
    if (reponse.juste) {
      bulle.classList.add('juste');
      mot.element.classList.add('lance');
      await f.feliciter({ voix: reponse.valeur });
      return r;
    }
    if (essai === 0) Object.assign(r, { juste: false, ecarts: reponse.ecarts });
    f.hesiter(bulle);
    valider.disabled = true;
    bulle.classList.remove('choisie');
    if (essai === 0) {
      montrer(mot, reponse.ecarts.map((x) => x.attendu));
      void f.dire('regarde');
    } else {
      bulle.disabled = true;
      await f.dire('ensemble', { silence: 200 });
      await lireEnsemble(mot, e.mot.voix, f);
      void f.dire('a_toi');
    }
  }
}

/** Lire un mot, choisir son image. */
export async function lireImage(e: Image, f: Feuille): Promise<Resultat> {
  const { audio } = f;
  const mot = afficherMot(e.mot, audio, '.grand');
  const cartes = e.reponses.map((r, i) =>
    h<HTMLButtonElement>('button.carte.vue', { type: 'button', 'aria-label': `Image ${i + 1}` }, image(r.valeur)),
  );
  f.poser('image', mot.element, h('div.cartes', {}, ...cartes));
  void f.consigne('image', 'image_court');
  const r: Resultat = { juste: true, ecarts: [], note: true };
  for (let essai = 0; ; essai++) {
    const i = await choix(cartes);
    const reponse = e.reponses[i]!;
    if (reponse.juste) {
      cartes[i]!.classList.add('juste');
      await f.feliciter({ voix: e.mot.voix });
      return r;
    }
    if (essai === 0) Object.assign(r, { juste: false, ecarts: reponse.ecarts });
    f.hesiter(cartes[i]!);
    cartes[i]!.disabled = true;
    if (essai === 0) {
      montrer(mot, reponse.ecarts.map((x) => x.attendu));
      void f.dire('regarde');
    } else {
      await f.dire('ensemble', { silence: 200 });
      await lireEnsemble(mot, e.mot.voix, f);
    }
  }
}

/** Lire une phrase ou une devinette sans aide, puis choisir ce qu'elle raconte. */
export async function scenes(e: Scenes, f: Feuille): Promise<Resultat> {
  const { element, mots } = afficherPhrase(e.texte, e.mots, f);
  const cartes = e.reponses.map((r, i) =>
    h<HTMLButtonElement>('button.carte.scene', { type: 'button', 'aria-label': `Scène ${i + 1}` }, ...r.valeur.map((c) => image(c))),
  );
  f.poser(e.genre, element, h('div.cartes', {}, ...cartes));
  void f.consigne(e.genre, `${e.genre}_court`);
  const r: Resultat = { juste: true, ecarts: [], note: true };
  for (let essai = 0; ; essai++) {
    const i = await choix(cartes);
    if (e.reponses[i]!.juste) {
      cartes[i]!.classList.add('juste');
      await f.feliciter({ voix: e.voix });
      return r;
    }
    if (essai === 0) Object.assign(r, { juste: false, ecarts: [{ attendu: 'comprehension:phrase', lu: null }] });
    f.hesiter(cartes[i]!);
    cartes[i]!.disabled = true;
    if (essai === 0) {
      void f.dire('relis');
      for (const m of mots) animer(m.element, 'invite');
    } else {
      await f.dire('ensemble', { silence: 200 });
      for (const [k, m] of mots.entries()) {
        m.element.classList.add('brille');
        // « l' » ne se dit pas seul : on en fait entendre le son.
        const lu = e.mots[k]!;
        await f.dire(...(lu.texte.endsWith("'") ? sonsDuMot(lu) : [{ voix: lu.voix }]), { silence: 160 });
        m.element.classList.remove('brille');
      }
    }
  }
}

/** Une phrase avec sa ponctuation, dont chaque mot peut être touché. */
export function afficherPhrase(texte: string, mots: Mot[], f: Pick<Feuille, 'audio'>) {
  const element = h('p.phrase-a-lire');
  const affiches = mots.map((m) => afficherMot(m, f.audio));
  couper(texte, mots.map((m) => m.texte)).forEach(({ avant, colle }, i) => {
    const { element: mot } = affiches[i]!;
    element.append(avant, h(/[.!?]$/.test(colle) ? 'span.bloc.fin' : 'span.bloc', {}, mot, colle));
    mot.addEventListener('click', () => mot.classList.toggle('decoupe'));
  });
  return { element, mots: affiches };
}
