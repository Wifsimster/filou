/**
 * Les épreuves de la vallée du vent, comme une séance d'orthophonie : placer sa
 * bouche, écouter, reconnaître, repérer, répéter.
 *
 * Le jeu n'entend pas l'enfant. Il donne le modèle et laisse répéter, sans
 * jamais juger la parole : seule l'écoute se note.
 */

import type { Bouche, Oreille, Paire, Surligne, Tri, Virelangue } from '../api';
import { h, image } from '../interface/dom';
import type { Consigne, Parole } from '../son/audio';
import { choix, type Feuille, type Resultat } from './feuille';
import { afficherPhrase } from './lecture';
import { afficherMot } from './mots';

const valider = (nom: string, touche?: string) =>
  h<HTMLButtonElement>('button.valider', { type: 'button', disabled: true, 'aria-label': nom, 'data-touche': touche }, '✓');

/** Le conseil pour chaque son. « j » et « z » ne se travaillent qu'à côté de « ch » et « s ». */
const CONSEILS: Record<string, Consigne> = { ch: 'bouche_ch', j: 'bouche_j', s: 'bouche_s' };

/** Placer sa bouche, puis répéter : le son seul, des syllabes, un mot. */
export async function bouche(e: Bouche, f: Feuille): Promise<Resultat> {
  const { audio } = f;
  const face = visage(e.son);
  const modele = h('div.modele-dit');
  const pret = valider("J'ai répété", 'A');
  f.poser('bouche', face, modele, pret);

  // Un « c » qui fait « s » ne s'écrit pas « ca » : la syllabe se dit, sans se montrer.
  const change = e.graphie !== e.son;
  const lettre = () => h('span.geante', {}, e.graphie);
  const mot = afficherMot(e.mot, audio, '.repere');
  const tours: [Node[], Parole[]][] = [
    [[lettre()], [{ son: e.son }, { silence: 600 }, { son: e.son }]],
    ...e.syllabes.map((s): [Node[], Parole[]] => [[change ? lettre() : h('span.geante', {}, s.texte)], [{ voix: s.voix }]]),
    [[...(e.mot.image ? [image(e.mot.image)] : []), mot.element], [{ voix: e.mot.voix }]],
  ];
  audio.prevoir(...tours.flatMap(([, paroles]) => paroles));
  for (const [i, [dessin, paroles]] of tours.entries()) {
    pret.disabled = true;
    modele.replaceChildren(...dessin);
    face.classList.add('parle');
    if (i === 0) await f.direEnEntier(...(change ? (['autre_bruit', { silence: 250 }] as const) : []), CONSEILS[e.son] ?? 'bouche_s', { silence: 300 }, ...paroles);
    else await f.direEnEntier(...paroles);
    face.classList.remove('parle');
    // Le bouton s'ouvre avant la consigne : l'enfant qui a compris n'attend pas.
    pret.disabled = false;
    if (i < 2) void f.dire({ silence: 150 }, i === 0 ? 'bouche_repete' : 'a_toi');
    await choix([pret]);
    audio.taire();
    audio.toucher();
  }
  pret.disabled = true;
  await f.feliciter();
  return { juste: true, ecarts: [], note: false };
}

/** Deux syllabes : pareilles, ou pas ? */
export async function oreille(e: Oreille, f: Feuille): Promise<Resultat> {
  const [a, b] = e.syllabes;
  const ecouter = e.syllabes.map((s, i) => {
    const bulle = h<HTMLButtonElement>('button.bulle', { type: 'button', 'aria-label': `Syllabe ${i + 1}` }, image('1F50A'));
    bulle.addEventListener('click', () => void parler(bulle, f, { voix: s.voix }));
    return bulle;
  });
  const boutons = e.reponses.map((r) =>
    h<HTMLButtonElement>('button.carte.pareil', { type: 'button', 'aria-label': r.valeur ? 'Pareil' : 'Pas pareil' }, h('i.forme'), h(`i.forme${r.valeur ? '' : '.autre'}`)),
  );
  f.poser('oreille', h('div.bulles', {}, ...ecouter), h('div.cartes', {}, ...boutons));
  const paire: Parole[] = [{ silence: 250 }, { voix: a.voix }, { silence: 700 }, { voix: b.voix }];
  void f.consigne('oreille', 'oreille_court', ...paire);
  return repondre(e.reponses, boutons, f, { encore: ['ecoute_encore', ...paire], bravo: paire.slice(1) });
}

/** Un mot entendu : lequel des sons proches s'y cache ? Toucher un son le fait entendre. */
export async function tri(e: Tri, f: Feuille): Promise<Resultat> {
  const mot: Parole = { voix: e.mot.voix };
  const dessin = h<HTMLButtonElement>('button.nomme', { type: 'button', 'aria-label': 'Réécouter le mot', onclick: () => void f.dire(mot) }, image(e.mot.image));
  const sons = e.reponses.map((r) => h<HTMLButtonElement>('button.carte.son-vu', { type: 'button', 'aria-label': `Le son ${r.valeur}` }, visage(r.valeur), h('b', {}, r.valeur)));
  const pret = valider("C'est ce son");
  f.poser('tri', dessin, h('div.cartes', {}, ...sons), pret);
  f.audio.prevoir(...e.reponses.map((r) => ({ son: r.valeur })));
  void f.consigne('tri', 'tri_court', { silence: 200 }, mot, { silence: 500 }, mot);

  let choisi = -1;
  sons.forEach((b, i) =>
    b.addEventListener('click', () => {
      choisi = i;
      sons.forEach((x, k) => x.classList.toggle('choisie', k === i));
      pret.disabled = false;
      void parler(b, f, { son: e.reponses[i]!.valeur });
    }),
  );
  const r: Resultat = { juste: true, ecarts: [], note: true };
  for (let essai = 0; ; essai++) {
    await choix([pret]);
    const reponse = e.reponses[choisi]!;
    const carte = sons[choisi]!;
    pret.disabled = true;
    if (reponse.juste) {
      for (const s of sons) s.disabled = true;
      carte.disabled = false;
      carte.classList.replace('choisie', 'juste');
      await f.feliciter({ son: e.son }, { silence: 300 }, 'comme_dans', mot);
      return r;
    }
    if (essai === 0) Object.assign(r, { juste: false, ecarts: reponse.ecarts });
    f.hesiter(carte);
    carte.classList.remove('choisie');
    carte.disabled = true;
    // Le mot redit, puis le son qu'on y cherchait : le modèle, sans reproche.
    void f.dire('ecoute_encore', { silence: 200 }, mot, ...(essai ? [{ silence: 400 }, { son: e.son }] : []));
  }
}

/** Deux mots qui se ressemblent : on les nomme, puis on en demande un. */
export async function paire(e: Paire, f: Feuille): Promise<Resultat> {
  const cartes = e.reponses.map((r, i) => h<HTMLButtonElement>('button.carte.vue', { type: 'button', 'aria-label': `Image ${i + 1}` }, image(r.valeur.image)));
  const rangee = h('div.cartes', {}, ...cartes);
  f.poser('paire', rangee);
  const demande: Parole[] = ['paire_touche', { voix: e.voix }];
  f.audio.prevoir('paire', ...e.reponses.map((r) => ({ voix: r.valeur.voix })), ...demande);
  // Avant que les deux mots soient dits, un doigt pressé répondrait au hasard.
  rangee.inert = true;
  await f.direEnEntier('paire');
  for (const [i, r] of e.reponses.entries()) {
    cartes[i]!.classList.add('nommee');
    await f.direEnEntier({ voix: r.valeur.voix }, { silence: 350 });
    cartes[i]!.classList.remove('nommee');
  }
  rangee.inert = false;
  void f.dire(...demande, { silence: 900 }, { voix: e.voix });
  return repondre(e.reponses, cartes, f, {
    encore: (i) => ['ca_cest', { voix: e.reponses[i]!.valeur.voix }, { silence: 350 }, 'chasse_encore', { voix: e.voix }],
    bravo: [{ voix: e.voix }],
  });
}

/** Lire une phrase, y surligner chaque lettre du son. Elle n'est dite qu'à la fin. */
export function surligne(e: Surligne, f: Feuille): Promise<Resultat> {
  const { element, mots } = afficherPhrase(e.texte, e.mots, f);
  element.classList.add('a-toucher');
  f.poser('surligne', visage(e.son), element);
  void f.consigne('surligne', 'surligne_court', { silence: 150 }, { son: e.son }, { silence: 500 }, { son: e.son });
  const lettres = mots.flatMap((m) => m.graphemes);
  const reste = new Set(lettres.filter(({ info }) => !info.muet && info.son === e.son));
  const r: Resultat = { juste: true, ecarts: [], note: true };
  return new Promise((resoudre) => {
    let erreurs = 0;
    for (const lettre of lettres) {
      lettre.element.addEventListener('click', (clic) => {
        // Le mot, lui, se découpe en syllabes quand on le touche.
        clic.stopPropagation();
        if (!reste.size || lettre.element.classList.contains('surlignee')) return;
        if (reste.delete(lettre)) {
          lettre.element.classList.remove('brille');
          lettre.element.classList.add('surlignee');
          if (reste.size) f.audio.lettre(lettres.indexOf(lettre));
          else void f.feliciter({ voix: e.voix }).then(() => resoudre(r));
          return;
        }
        if (erreurs++ === 0) Object.assign(r, { juste: false, ecarts: [{ attendu: [...reste][0]!.info.cgp, lu: lettre.info.cgp }] });
        f.hesiter(lettre.element);
        if (erreurs >= 2) for (const l of reste) l.element.classList.add('brille');
        const { son, muet } = lettre.info;
        void f.dire(...(son && !muet ? (['chasse_erreur', { son }, { silence: 350 }] as const) : []), 'chasse_encore', { son: e.son });
      });
    }
  });
}

/** Une phrase qui fait fourcher la langue, pour finir en riant. */
export async function virelangue(e: Virelangue, f: Feuille): Promise<Resultat> {
  const face = visage(e.son);
  const pret = valider("J'ai répété", 'A');
  const encore = h<HTMLButtonElement>('button.bulle', { type: 'button', 'aria-label': 'Réécouter la phrase' }, image('1F50A'));
  f.poser('virelangue', face, h('p.dite', {}, e.phrase.texte), h('div.rangee', {}, encore, pret));
  const modele: Parole = { voix: e.phrase.voix };
  face.classList.add('parle');
  await f.direEnEntier('virelangue', { silence: 300 }, modele);
  face.classList.remove('parle');
  encore.addEventListener('click', () => void parler(encore, f, modele));
  pret.disabled = false;
  void f.dire({ silence: 200 }, 'virelangue_repete');
  await choix([pret]);
  pret.disabled = true;
  await f.feliciter();
  return { juste: true, ecarts: [], note: false };
}

/** Attend la bonne réponse. Après deux erreurs, elle brille. */
async function repondre(
  reponses: { juste: boolean; ecarts: Resultat['ecarts'] }[],
  boutons: HTMLButtonElement[],
  f: Feuille,
  paroles: { encore: Parole[] | ((touche: number) => Parole[]); bravo: Parole[] },
): Promise<Resultat> {
  const r: Resultat = { juste: true, ecarts: [], note: true };
  for (let essai = 0; ; essai++) {
    const i = await choix(boutons);
    const bouton = boutons[i]!;
    if (reponses[i]!.juste) {
      bouton.classList.add('juste');
      await f.feliciter(...paroles.bravo);
      return r;
    }
    if (essai === 0) Object.assign(r, { juste: false, ecarts: reponses[i]!.ecarts });
    f.hesiter(bouton);
    bouton.disabled = true;
    void f.dire(...(typeof paroles.encore === 'function' ? paroles.encore(i) : paroles.encore));
  }
}

async function parler(e: Element, f: Feuille, ...paroles: Parole[]): Promise<void> {
  e.classList.add('parle');
  await f.dire(...paroles);
  e.classList.remove('parle');
}

// ───────────────────────── La bouche ─────────────────────────

/** Rondes et en avant pour « ch » et « j », étirées pour « s » et « z ». */
const LEVRES = {
  rondes: `<ellipse class="levres" cx="100" cy="112" rx="35" ry="31"/><ellipse class="dedans" cx="100" cy="112" rx="21" ry="17"/>
    <path class="dents" d="M81 105q19-9 38 0v14q-19 9-38 0z"/><path class="trait" d="M81 112h38M91 103v18M100 101v22M109 103v18"/>`,
  etirees: `<path class="levres" d="M44 98q56 14 112 0q-6 40-56 40t-56-40z"/><path class="dents" d="M56 107q44 9 88 0q-8 21-44 21t-44-21z"/>
    <path class="trait" d="M61 116q39 9 78 0M74 111l3 13M87 112l1 15M100 113v15M113 112l-1 15M126 111l-3 13"/>`,
};
const JOUES = '<circle class="joue" cx="42" cy="92" r="13"/><circle class="joue" cx="158" cy="92" r="13"/>';
const AIR = '<path class="air" d="M150 128q14 5 26 0M148 144q18 8 36 0M140 160q14 6 26 0"/>';
/** « j » et « z » font trembler la gorge : c'est tout ce qui les sépare de « ch » et « s ». */
const GORGE = '<path class="gorge" d="M72 186q7-8 14 0t14 0t14 0t14 0M80 197q5-6 10 0t10 0t10 0t10 0"/>';

function visage(son: string): HTMLElement {
  const rondes = son === 'ch' || son === 'j';
  const vibre = son === 'j' || son === 'z';
  const e = h('div.visage', { 'aria-hidden': 'true' });
  // Un gros plan rond, comme dans un miroir : seule la bouche compte.
  e.innerHTML = `<svg viewBox="-4 -4 208 212"><circle class="miroir" cx="100" cy="102" r="100"/>
    <path class="peau" d="M66 150h68v46a100 100 0 0 1-68 0z"/><path class="peau" d="M21.5 40Q14 168 100 168T178.5 40A100 100 0 0 0 21.5 40z"/>
    <path class="menton" d="M70 160q30 14 60 0"/><path class="trait" d="M88 58q-12 15 6 17h12q18-2 6-17"/>${JOUES}${LEVRES[rondes ? 'rondes' : 'etirees']}${vibre ? GORGE : AIR}<circle cx="100" cy="102" r="100"/></svg>`;
  return e;
}
