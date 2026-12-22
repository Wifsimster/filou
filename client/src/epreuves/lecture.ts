/** Les épreuves de lecture et d'écriture : formule, mot, phrase, forge. */

import type { Ecart, Forge, Grapheme, Image, Phrase, Sort } from '../api';
import { animer, attendre, h, image } from '../interface/dom';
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

/** Lire une phrase sans aide, puis choisir ce qu'elle raconte. */
export async function phrase(e: Phrase, f: Feuille): Promise<Resultat> {
  const { element, mots } = afficherPhrase(e.texte, e.mots, f);
  const cartes = e.reponses.map((r, i) =>
    h<HTMLButtonElement>('button.carte.scene', { type: 'button', 'aria-label': `Scène ${i + 1}` }, ...r.valeur.map((c) => image(c))),
  );
  f.poser('phrase', element, h('div.cartes', {}, ...cartes));
  void f.consigne('phrase', 'phrase_court');
  const r: Resultat = { juste: true, ecarts: [], note: true };
  for (let essai = 0; ; essai++) {
    const i = await choix(cartes);
    if (e.reponses[i]!.juste) {
      cartes[i]!.classList.add('juste');
      await f.feliciter({ voix: e.voix });
      return r;
    }
    if (essai === 0) Object.assign(r, { juste: false, ecarts: [{ attendu: 'comprehension:phrase', lu: null } satisfies Ecart] });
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
export function afficherPhrase(texte: string, mots: Phrase['mots'], f: Pick<Feuille, 'audio'>) {
  const element = h('p.phrase-a-lire');
  const affiches = mots.map((m) => afficherMot(m, f.audio));
  couper(texte, mots.map((m) => m.texte)).forEach(({ avant, colle }, i) => {
    const { element: mot } = affiches[i]!;
    element.append(avant, h('span.bloc', {}, mot, colle));
    mot.addEventListener('click', () => mot.classList.toggle('decoupe'));
  });
  return { element, mots: affiches };
}

/** Entendre un mot, le construire. Les lettres muettes sont déjà posées. */
export async function forge(e: Forge, f: Feuille): Promise<Resultat> {
  const { audio } = f;
  const cases: { element: HTMLButtonElement; attendu: Grapheme; tuile: number | null }[] = [];
  const mot = h('div.cases');
  for (const syllabe of e.mot.syllabes) {
    const groupe = h('span.groupe');
    for (const g of syllabe) {
      if (g.muet) {
        groupe.append(h('span.case.muette', {}, g.graphie));
        continue;
      }
      const element = h<HTMLButtonElement>('button.case', { type: 'button', 'aria-label': 'Case vide' });
      cases.push({ element, attendu: g, tuile: null });
      groupe.append(element);
    }
    mot.append(groupe);
  }
  const tuiles = e.tuiles.map((t) => h<HTMLButtonElement>('button.tuile', { type: 'button' }, t.graphie));
  const repere = h<HTMLButtonElement>(
    'button.modele',
    { type: 'button', 'aria-label': 'Réécouter le mot', onclick: () => void f.dire({ voix: e.mot.voix }) },
    image(e.mot.image ?? '1F50A'),
  );
  f.poser('forge', repere, mot, h('div.tuiles', {}, ...tuiles));
  audio.prevoir(...sonsDuMot(e.mot));
  void f.consigne('forge', 'forge_court', { silence: 150 }, { voix: e.mot.voix }, { silence: 700 }, { voix: e.mot.voix });

  const r: Resultat = { juste: true, ecarts: [], note: true };
  const rendre = () => {
    for (const c of cases) {
      c.element.textContent = c.tuile === null ? '' : e.tuiles[c.tuile]!.graphie;
      c.element.classList.toggle('pleine', c.tuile !== null);
    }
    tuiles.forEach((t, i) => (t.disabled = cases.some((c) => c.tuile === i)));
  };

  return new Promise((resoudre) => {
    let essai = 0;
    let occupe = false;
    const verifier = async () => {
      occupe = true;
      const faux = cases.filter((c) => e.tuiles[c.tuile!]!.graphie !== c.attendu.graphie.toLocaleLowerCase('fr'));
      if (!faux.length) {
        for (const c of cases) c.element.classList.add('juste');
        await f.feliciter({ voix: e.mot.voix });
        return resoudre(r);
      }
      if (essai++ === 0) {
        Object.assign(r, { juste: false, ecarts: faux.map((c) => ({ attendu: c.attendu.cgp, lu: e.tuiles[c.tuile!]!.cgp })) });
      }
      f.hesiter(mot);
      await attendre(500);
      for (const c of faux) c.tuile = null;
      rendre();
      for (const c of faux) c.element.classList.add('attend');
      // On redonne d'abord le mot, puis, si besoin, chaque son manquant.
      if (essai < 2) await f.dire('ensemble', { silence: 150 }, { voix: e.mot.voix });
      else {
        for (const c of faux) {
          c.element.classList.add('brille');
          await f.dire({ son: c.attendu.son! }, { silence: 250 });
          c.element.classList.remove('brille');
        }
        if (essai >= 3) {
          tuiles.forEach((t, i) => t.classList.toggle('brille', faux.some((c) => c.attendu.cgp === e.tuiles[i]!.cgp)));
        }
      }
      occupe = false;
    };
    tuiles.forEach((t, i) =>
      t.addEventListener('click', () => {
        const libre = cases.find((c) => c.tuile === null);
        if (occupe || !libre) return;
        libre.tuile = i;
        libre.element.classList.remove('attend');
        t.classList.remove('brille');
        audio.lettre(cases.indexOf(libre));
        rendre();
        animer(libre.element, 'pose');
        if (cases.every((c) => c.tuile !== null)) void verifier();
      }),
    );
    for (const c of cases) {
      c.element.addEventListener('click', () => {
        if (occupe || c.tuile === null) return;
        c.tuile = null;
        audio.toucher();
        rendre();
      });
    }
    rendre();
  });
}
