/** Les épreuves d'écriture : construire un mot avec des lettres, une phrase avec des mots. */

import type { Forge, Grapheme, Train } from '../api';
import { animer, attendre, h, image } from '../interface/dom';
import type { Feuille, Resultat } from './feuille';
import { sonsDuMot } from './mots';

interface Chantier {
  /** Ce qui hésite quand la réponse est fausse. */
  cadre: HTMLElement;
  places: HTMLButtonElement[];
  tuiles: HTMLButtonElement[];
  convient: (place: number, tuile: number) => boolean;
  /** Aide l'enfant après un essai raté : le premier vaut 1. */
  aider: (fausses: number[], essai: number) => Promise<void>;
}

const caseVide = (classe = '') => h<HTMLButtonElement>(`button.case${classe}`, { type: 'button' });
const tuile = (texte: string) => h<HTMLButtonElement>('button.tuile', { type: 'button' }, texte);

/**
 * L'enfant pose ses tuiles, la première place libre d'abord, et reprend celles
 * qu'il veut. Se termine quand tout est juste, et renvoie les erreurs du
 * premier essai : la place, et la tuile qui s'y trouvait.
 */
function assembler(f: Feuille, { cadre, places, tuiles, convient, aider }: Chantier): Promise<[number, number][]> {
  const posees: (number | null)[] = places.map(() => null);
  const rendre = () => {
    places.forEach((p, i) => {
      const t = posees[i]!;
      p.textContent = t === null ? '' : tuiles[t]!.textContent;
      p.setAttribute('aria-label', t === null ? 'Case vide' : `Reprendre ${p.textContent}`);
      p.classList.toggle('pleine', t !== null);
    });
    tuiles.forEach((t, i) => (t.disabled = posees.includes(i)));
  };
  let premieres: [number, number][] = [];
  let essai = 0;
  let occupe = false;

  return new Promise((resoudre) => {
    const verifier = async () => {
      occupe = true;
      const erreurs = posees.map((t, p): [number, number] => [p, t!]).filter(([p, t]) => !convient(p, t));
      if (!erreurs.length) {
        for (const p of places) p.classList.add('juste');
        return resoudre(premieres);
      }
      if (essai++ === 0) premieres = erreurs;
      const fausses = erreurs.map(([p]) => p);
      f.hesiter(cadre);
      await attendre(500);
      for (const p of fausses) posees[p] = null;
      rendre();
      for (const p of fausses) places[p]!.classList.add('attend');
      await aider(fausses, essai);
      if (essai >= 3) tuiles.forEach((t, i) => t.classList.toggle('brille', fausses.some((p) => convient(p, i))));
      occupe = false;
    };
    tuiles.forEach((t, i) =>
      t.addEventListener('click', () => {
        const libre = posees.indexOf(null);
        if (occupe || libre < 0) return;
        posees[libre] = i;
        places[libre]!.classList.remove('attend');
        t.classList.remove('brille');
        f.audio.lettre(libre);
        rendre();
        animer(places[libre]!, 'pose');
        if (!posees.includes(null)) void verifier();
      }),
    );
    places.forEach((p, i) =>
      p.addEventListener('click', () => {
        if (occupe || posees[i] === null) return;
        posees[i] = null;
        f.audio.toucher();
        rendre();
      }),
    );
    rendre();
  });
}

/** Entendre un mot, le construire. Les lettres muettes sont déjà posées. */
export async function forge(e: Forge, f: Feuille): Promise<Resultat> {
  const lettres: Grapheme[] = [];
  const places: HTMLButtonElement[] = [];
  const mot = h('div.cases');
  for (const syllabe of e.mot.syllabes) {
    const groupe = h('span.groupe');
    for (const g of syllabe) {
      if (g.muet) {
        groupe.append(h('span.case.muette', {}, g.graphie));
        continue;
      }
      const place = caseVide();
      lettres.push(g);
      places.push(place);
      groupe.append(place);
    }
    mot.append(groupe);
  }
  const tuiles = e.tuiles.map((t) => tuile(t.graphie));
  const repere = h<HTMLButtonElement>(
    'button.modele',
    { type: 'button', 'aria-label': 'Réécouter le mot', onclick: () => void f.dire({ voix: e.mot.voix }) },
    image(e.mot.image ?? '1F50A'),
  );
  f.poser('forge', repere, mot, h('div.tuiles', {}, ...tuiles));
  f.audio.prevoir(...sonsDuMot(e.mot));
  void f.consigne('forge', 'forge_court', { silence: 150 }, { voix: e.mot.voix }, { silence: 700 }, { voix: e.mot.voix });

  const erreurs = await assembler(f, {
    cadre: mot,
    places,
    tuiles,
    convient: (p, t) => e.tuiles[t]!.graphie === lettres[p]!.graphie.toLocaleLowerCase('fr'),
    // On redonne d'abord le mot, puis, si besoin, chaque son manquant.
    aider: async (fausses, essai) => {
      if (essai < 2) return void (await f.dire('ensemble', { silence: 150 }, { voix: e.mot.voix }));
      for (const p of fausses) {
        places[p]!.classList.add('brille');
        await f.dire({ son: lettres[p]!.son! }, { silence: 250 });
        places[p]!.classList.remove('brille');
      }
    },
  });
  await f.feliciter({ voix: e.mot.voix });
  return {
    juste: !erreurs.length,
    ecarts: erreurs.map(([p, t]) => ({ attendu: lettres[p]!.cgp, lu: e.tuiles[t]!.cgp })),
    note: true,
  };
}

/** Entendre une phrase, accrocher ses mots dans l'ordre. Un wagon est de trop. */
export async function train(e: Train, f: Feuille): Promise<Resultat> {
  const places = e.mots.map(() => caseVide('.wagon'));
  const tuiles = e.tuiles.map((m) => tuile(m.texte));
  // Par son texte plutôt que par son fichier : s'il manque, la voix du navigateur la dit.
  const phrase = { texte: e.texte };
  const point = /[^\p{L}]*$/u.exec(e.texte)![0].trim();
  const convoi = h('div.convoi', {}, image('1F682'), ...places, h('span.point', {}, point));
  const ecouter = h<HTMLButtonElement>(
    'button.modele',
    { type: 'button', 'aria-label': 'Réécouter la phrase', onclick: () => void f.dire(phrase) },
    image('1F50A'),
  );
  f.poser('train', ecouter, convoi, h('div.tuiles', {}, ...tuiles));
  f.audio.prevoir(phrase, ...e.mots.map((m) => ({ voix: m.voix })));
  void f.consigne('train', 'train_court', { silence: 250 }, phrase, { silence: 1100 }, phrase);

  const erreurs = await assembler(f, {
    cadre: convoi,
    places,
    tuiles,
    convient: (p, t) => e.tuiles[t]!.texte === e.mots[p]!.texte,
    // On redonne d'abord la phrase, puis, si besoin, chaque mot manquant.
    aider: async (fausses, essai) => {
      if (essai < 2) return void (await f.dire('train_encore', { silence: 200 }, phrase));
      for (const p of fausses) {
        places[p]!.classList.add('brille');
        await f.dire({ voix: e.mots[p]!.voix }, { silence: 300 });
        places[p]!.classList.remove('brille');
      }
    },
  });
  convoi.classList.add('part');
  await f.feliciter(phrase);
  return { juste: !erreurs.length, ecarts: erreurs.length ? [{ attendu: 'ecriture:phrase', lu: null }] : [], note: true };
}
