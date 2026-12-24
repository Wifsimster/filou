/** L'espace parent : progrès, sons vus en classe, fluence, voix, réglages. */

import { api, ErreurServeur, type CgpProgres, type Enfant, type Progres } from '../api';
import type { Moteur } from '../rendu/moteur';
import type { Audio } from '../son/audio';
import { preparer } from '../son/enregistrement';
import { attendre, h, image } from './dom';
import { portrait } from './portrait';

interface Contexte {
  audio: Audio;
  moteur: Moteur;
  enfant: Enfant | null;
  fermer: () => void;
}

const REGIONS: Record<string, string> = {
  prairie: 'La prairie (période 1)',
  foret: 'La forêt (période 2)',
  montagne: 'La montagne (période 3)',
  rivage: 'Le rivage (période 4)',
  nuages: 'Le château des nuages (période 5)',
};

/** Une multiplication : simple pour un adulte, hors de portée au CP. */
export function portillon(ouvrir: () => void, retour: () => void): HTMLElement {
  const a = 6 + Math.floor(Math.random() * 3);
  const b = 6 + Math.floor(Math.random() * 4);
  const champ = h<HTMLInputElement>('input', { type: 'text', inputMode: 'numeric', maxLength: 3, autocomplete: 'off', 'aria-label': `${a} fois ${b}` });
  const erreur = h('p.aide', { role: 'status' });
  const formulaire = h(
    'form.portillon',
    {
      onsubmit: (e: Event) => {
        e.preventDefault();
        if (Number(champ.value) === a * b) return ouvrir();
        champ.value = '';
        champ.focus();
        erreur.textContent = 'Ce n’est pas le bon résultat.';
      },
    },
    h('h2', {}, 'Espace parent'),
    h('label', {}, `${a} × ${b} = `, champ),
    erreur,
    h('div.rangee', {}, h('button.secondaire', { type: 'button', 'data-touche': 'B', onclick: retour }, 'Retour'), h('button.principal', { type: 'submit' }, 'Entrer')),
  );
  setTimeout(() => champ.focus(), 50);
  return h('section.voile.sur-papier', {}, formulaire);
}

type Onglet = (c: Contexte, enfant: Enfant | null) => Promise<HTMLElement>;

const ONGLETS: [string, Onglet][] = [
  ['Progrès', progres],
  ['Vus en classe', vusEnClasse],
  ['Fluence', fluence],
  ['Voix des sons', studio],
  ['Réglages', reglages],
];

export function espaceParent(c: Contexte): HTMLElement {
  let enfant = c.enfant;
  let actif = 0;
  const contenu = h('div.contenu', { role: 'tabpanel' });
  const enfants = h('div.enfants');
  const onglets = ONGLETS.map(([nom], i) => h('button', { type: 'button', role: 'tab', onclick: () => void aller(i) }, nom));

  const aller = async (i: number) => {
    actif = i;
    c.audio.taire();
    onglets.forEach((o, k) => o.setAttribute('aria-selected', String(k === i)));
    try {
      const [, onglet] = ONGLETS[i]!;
      // Le volume et la mesure de fluidité marchent sans serveur.
      await recenser().catch((e: unknown) => {
        if (!enfant && onglet !== reglages) throw e;
      });
      const page = await onglet(c, enfant);
      if (actif === i) contenu.replaceChildren(page);
    } catch (e) {
      if (actif !== i) return;
      contenu.replaceChildren(h('p.aide', { role: 'alert' }, `Le serveur ne répond pas (${e instanceof Error ? e.message : e}).`));
    }
  };
  const recenser = async () => {
    const liste = await api.enfants();
    enfant = liste.find((e) => e.id === enfant?.id) ?? liste[0] ?? null;
    enfants.replaceChildren(
      ...liste.map((e) =>
        h('button', { type: 'button', 'aria-pressed': String(e.id === enfant?.id), onclick: () => ((enfant = e), void aller(actif)) }, portrait(e.avatar), e.prenom),
      ),
    );
  };
  const element = h(
    'section.parent',
    {},
    h('header', {}, h('h1', {}, 'Espace parent'), enfants, h('button.secondaire', { type: 'button', onclick: c.fermer }, 'Fermer')),
    h('nav', { role: 'tablist' }, ...onglets),
    contenu,
  );
  element.addEventListener('recharger', () => void aller(actif));
  void aller(actif);
  return element;
}

const sansEnfant = () => h('p.aide', {}, 'Créez d’abord un profil depuis l’écran d’accueil.');

function parRegion(cgp: CgpProgres[], pastille: (c: CgpProgres) => HTMLElement, entete?: (id: string, l: CgpProgres[]) => HTMLElement): HTMLElement[] {
  return Object.entries(REGIONS).map(([id, nom]) => {
    const liste = cgp.filter((c) => c.region === id);
    return h('section.periode', {}, h('header', {}, h('h3', {}, nom), entete?.(id, liste)), h('div.pastilles', {}, ...liste.map(pastille)));
  });
}

// ───────────────────────── Progrès ─────────────────────────

const etat = (c: CgpProgres) => (c.acquis ? 'acquis' : c.reussites + c.erreurs > 0 ? 'encours' : 'neuf');

async function progres(_c: Contexte, enfant: Enfant | null): Promise<HTMLElement> {
  if (!enfant) return sansEnfant();
  const p = await api.progres(enfant.id);
  const acquis = p.cgp.filter((c) => c.acquis).length;
  const encours = p.cgp.filter((c) => etat(c) === 'encours').length;
  const lus = p.livres.filter((l) => l.lu);
  const graphie = (id: string) => p.cgp.find((c) => c.cgp === id)?.graphie ?? id;
  // Entendre « s » pour « ch » n'est pas la même chose que le lire.
  const confusion = (x: Progres['confusions'][number]): [string, string, string] =>
    x.attendu.startsWith('ecoute:') ? [x.attendu.slice('ecoute:'.length), ' entendu ', x.lu] : [graphie(x.attendu), ' lu ', graphie(x.lu)];
  return h(
    'div',
    {},
    h(
      'p.resume',
      {},
      h('b', {}, String(acquis)),
      ` ${acquis > 1 ? 'sons acquis' : 'son acquis'}, `,
      h('b', {}, String(encours)),
      ` en cours, sur ${p.cgp.length} au programme du CP. `,
      h('b', {}, String(lus.length)),
      ` ${lus.length > 1 ? 'petits livres lus' : 'petit livre lu'} sur ${p.livres.length}.`,
    ),
    h(
      'div.colonnes',
      {},
      h(
        'section',
        {},
        h('h3', {}, 'À surveiller'),
        p.confusions.length
          ? h(
              'ul.confusions',
              {},
              ...p.confusions.slice(0, 6).map((x) => {
                const [attendu, verbe, lu] = confusion(x);
                return h('li', {}, h('b', {}, attendu), verbe, h('b', {}, lu), h('span', {}, `${x.fois} fois`));
              }),
            )
          : h('p.aide', {}, 'Aucune confusion repérée pour l’instant.'),
      ),
      h('section', {}, h('h3', {}, 'Les derniers jours'), journees(p)),
    ),
    h('p.legende', {}, h('span.acquis', {}, 'acquis'), h('span.encours', {}, 'en cours'), h('span.neuf', {}, 'pas encore vu')),
    ...parRegion(p.cgp, (c) =>
      h(`span.pastille.${etat(c)}`, { title: `${c.exemple} : ${c.reussites} réussites, ${c.erreurs} erreurs` }, h('b', {}, c.graphie), h('small', {}, c.exemple)),
    ),
    oreille(p),
    h('p.aide', {}, 'Un son est « acquis » quand il est lu juste plusieurs fois, à plusieurs jours d’intervalle.'),
    lus.length > 0 &&
      h('section.periode', {}, h('header', {}, h('h3', {}, 'Petits livres lus')), h('div.pastilles', {}, ...lus.map((l) => h('span.pastille.titre-lu', {}, image(l.couverture), l.titre)))),
  );
}

/** La vallée du vent : ce que l'enfant distingue à l'oreille, et comment l'aider. */
function oreille(p: Progres): HTMLElement {
  const etatDe = (o: Progres['oreille'][number]) => (o.acquis ? 'acquis' : o.reussites + o.erreurs > 0 ? 'encours' : 'neuf');
  return h(
    'section.periode',
    {},
    h('header', {}, h('h3', {}, 'La vallée du vent, à l’oreille (bonus)')),
    h('div.pastilles', {}, ...p.oreille.map((o) =>
      h(`span.pastille.${etatDe(o)}`, { title: `${o.reussites} réussites, ${o.erreurs} erreurs` }, h('b', {}, o.son), h('small', {}, etatDe(o) === 'neuf' ? 'pas encore' : `${o.reussites} sur ${o.reussites + o.erreurs}`)),
    )),
    h('p.aide', {}, 'Le jeu n’entend pas votre enfant : faites les séances à côté de lui. S’il dit « sa » pour « chat », redites le mot juste en appuyant sur le son, sans lui faire répéter. Pour « j », sa main sur la gorge doit la sentir vibrer. Si la confusion dure, parlez-en à un orthophoniste.'),
  );
}

function journees(p: Progres): HTMLElement {
  const jours = p.journees.slice(-10);
  if (!jours.length) return h('p.aide', {}, 'Pas encore de partie jouée.');
  const max = Math.max(...jours.map((j) => j.epreuves));
  return h(
    'ol.jours',
    {},
    ...jours.map((j) => {
      const barre = h('i', {}, h('i'));
      barre.style.height = `${(j.epreuves / max) * 100}%`;
      (barre.firstChild as HTMLElement).style.height = `${(j.justes / j.epreuves) * 100}%`;
      const date = new Date(`${j.jour}T12:00:00`).toLocaleDateString('fr', { day: 'numeric', month: 'short' });
      return h('li', { title: `${j.justes} justes du premier coup sur ${j.epreuves}` }, h('span.barre', {}, barre), h('small', {}, date), h('b', {}, `${j.justes}/${j.epreuves}`));
    }),
  );
}

// ───────────────────────── Vus en classe ─────────────────────────

async function vusEnClasse(_c: Contexte, enfant: Enfant | null): Promise<HTMLElement> {
  if (!enfant) return sansEnfant();
  const { cgp } = await api.progres(enfant.id);
  const vus = new Set(cgp.filter((c) => c.vu).map((c) => c.cgp));
  const statut = h('span.aide', { role: 'status' });
  // L'un après l'autre : deux envois croisés garderaient l'ancienne liste.
  let file = Promise.resolve();
  const enregistrer = () => {
    file = file.then(async () => {
      try {
        await api.noterVus(enfant.id, [...vus]);
        statut.textContent = 'Enregistré.';
      } catch {
        statut.textContent = 'Non enregistré : le serveur ne répond pas.';
      }
    });
  };
  const pastilles = new Map<string, HTMLElement>();
  const peindre = () => pastilles.forEach((p, id) => p.setAttribute('aria-pressed', String(vus.has(id))));
  const page = h(
    'div',
    {},
    h('p.resume', {}, `Cochez les sons déjà appris à l’école. ${enfant.prenom} pourra commencer directement après.`, ' ', statut),
    ...parRegion(
      cgp,
      (c) => {
        const p = h('button.pastille', {
          type: 'button',
          onclick: () => {
            if (!vus.delete(c.cgp)) vus.add(c.cgp);
            peindre();
            enregistrer();
          },
        }, h('b', {}, c.graphie), h('small', {}, c.exemple));
        pastilles.set(c.cgp, p);
        return p;
      },
      (_id, liste) =>
        h('button.secondaire.petit', {
          type: 'button',
          onclick: () => {
            const tous = liste.every((c) => vus.has(c.cgp));
            for (const c of liste) if (tous) vus.delete(c.cgp); else vus.add(c.cgp);
            peindre();
            enregistrer();
          },
        }, 'Tout cocher ou décocher'),
    ),
  );
  peindre();
  return page;
}

// ───────────────────────── Fluence ─────────────────────────

async function fluence(_c: Contexte, enfant: Enfant | null): Promise<HTMLElement> {
  if (!enfant) return sansEnfant();
  const [textes, p] = await Promise.all([api.fluences(), api.progres(enfant.id)]);
  let choisi = textes[0]!;
  let debut = 0;
  let secondes = 0;
  let erreurs = 0;
  let minuteur: ReturnType<typeof setInterval> | undefined;

  const lecture = h('p.texte-fluence');
  const chrono = h('output.chrono', {}, '0 s');
  const compte = h('output', {}, '0');
  const resultat = h('p.resume', { role: 'status' });
  const prepare = h<HTMLInputElement>('input', { type: 'checkbox' });
  const lancer = h<HTMLButtonElement>('button.principal', { type: 'button' }, 'Démarrer');
  const historique = h('ul.historique');

  const peindreHistorique = (l: Progres['fluences']) =>
    historique.replaceChildren(
      ...l.slice(-8).reverse().map((f) =>
        h('li', {}, h('b', {}, `${f.mots_par_minute} mots/min`), ` ${f.titre}, ${new Date(`${f.jour}T12:00:00`).toLocaleDateString('fr')}${f.prepare ? ', après préparation' : ''}`),
      ),
    );
  const remettre = () => {
    clearInterval(minuteur);
    debut = secondes = erreurs = 0;
    chrono.textContent = '0 s';
    compte.textContent = '0';
    lancer.textContent = 'Démarrer';
    lecture.classList.remove('cache');
  };
  const choisir = (t: (typeof textes)[number]) => {
    choisi = t;
    lecture.textContent = t.texte;
    resultat.textContent = '';
    remettre();
  };
  const boutons = textes.map((t) =>
    h('button.secondaire.petit', { type: 'button', onclick: () => (choisir(t), boutons.forEach((b, i) => b.setAttribute('aria-pressed', String(textes[i] === t)))) }, t.titre),
  );
  boutons[0]!.setAttribute('aria-pressed', 'true');
  const ajouter = (n: number) => () => {
    erreurs = Math.max(0, erreurs + n);
    compte.textContent = String(erreurs);
  };
  lancer.addEventListener('click', async () => {
    if (!debut) {
      remettre();
      debut = performance.now();
      lancer.textContent = 'Fini';
      minuteur = setInterval(() => (chrono.textContent = `${Math.floor((performance.now() - debut) / 1000)} s`), 200);
      return;
    }
    clearInterval(minuteur);
    secondes = (performance.now() - debut) / 1000;
    debut = 0;
    lancer.textContent = 'Recommencer';
    try {
      const { mots_par_minute: m } = await api.mesurerFluence(enfant.id, { titre: choisi.titre, secondes, erreurs, prepare: prepare.checked });
      const repere = prepare.checked ? 50 : 30;
      resultat.replaceChildren(h('b', {}, `${m} mots par minute.`), ` Repère de fin de CP ${prepare.checked ? 'après préparation' : 'sans préparation'} : ${repere}.`);
      peindreHistorique((await api.progres(enfant.id)).fluences);
    } catch (e) {
      resultat.textContent = e instanceof ErreurServeur && e.refus ? 'La lecture doit durer au moins 5 secondes.' : 'Mesure non enregistrée : le serveur ne répond pas.';
    }
  });
  choisir(choisi);
  peindreHistorique(p.fluences);
  return h(
    'div',
    {},
    h('p.resume', {}, 'L’enfant lit le texte à voix haute. Notez chaque mot mal lu ou sauté pendant la lecture.'),
    h('div.rangee.gauche', {}, ...boutons),
    lecture,
    h(
      'div.rangee.gauche',
      {},
      lancer,
      chrono,
      h('span.compteur', {}, 'Erreurs ', h('button.secondaire.petit', { type: 'button', 'aria-label': 'Une erreur de moins', onclick: ajouter(-1) }, '−'), compte, h('button.secondaire.petit', { type: 'button', 'aria-label': 'Une erreur de plus', onclick: ajouter(1) }, '+')),
      h('label.case-a-cocher', {}, prepare, 'Texte déjà lu avant'),
    ),
    resultat,
    historique,
  );
}

// ───────────────────────── Voix des sons ─────────────────────────

async function studio(c: Contexte): Promise<HTMLElement> {
  const sons = await api.sons();
  const possible = !!navigator.mediaDevices?.getUserMedia;
  const statut = h('p.aide', { role: 'status' });
  let enCours: MediaRecorder | null = null;

  const enregistrer = async (id: string, bouton: HTMLButtonElement, fini: () => void) => {
    if (enCours) return enCours.stop();
    let flux: MediaStream;
    try {
      flux = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
    } catch {
      statut.textContent = 'Pas d’accès au micro. Autorisez-le dans les réglages du navigateur ou de l’appareil.';
      return;
    }
    const format = ['audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m));
    const machine = new MediaRecorder(flux, format ? { mimeType: format } : undefined);
    const morceaux: Blob[] = [];
    machine.ondataavailable = (e) => morceaux.push(e.data);
    machine.onstop = async () => {
      enCours = null;
      flux.getTracks().forEach((t) => t.stop());
      bouton.classList.remove('actif');
      bouton.textContent = 'Enregistrer';
      try {
        const son = await preparer(new Blob(morceaux, { type: machine.mimeType }));
        if (!son) {
          statut.textContent = 'Rien entendu. Vérifiez le micro, puis recommencez.';
          return;
        }
        await api.enregistrerSon(id, son);
        c.audio.oublierSon(id);
        statut.textContent = '';
        fini();
        void c.audio.dire({ son: id });
      } catch {
        statut.textContent = 'L’enregistrement n’a pas pu être sauvegardé.';
      }
    };
    machine.start();
    enCours = machine;
    bouton.classList.add('actif');
    bouton.textContent = 'Arrêter';
    // Un son isolé dure moins de deux secondes : inutile d'oublier le micro.
    setTimeout(() => machine.state === 'recording' && machine.stop(), 2500);
  };

  const ligne = (s: (typeof sons)[number]) => {
    const marque = h('span.marque');
    const effacer = h<HTMLButtonElement>('button.secondaire.petit', { type: 'button' }, 'Effacer');
    const peindre = () => {
      marque.textContent = s.enregistre ? 'Votre voix' : 'Voix de synthèse';
      marque.classList.toggle('faite', s.enregistre);
      effacer.hidden = !s.enregistre;
    };
    effacer.addEventListener('click', async () => {
      try {
        await api.effacerSon(s.id);
      } catch {
        statut.textContent = 'Son non effacé : le serveur ne répond pas.';
        return;
      }
      s.enregistre = false;
      c.audio.oublierSon(s.id);
      peindre();
    });
    const micro = h<HTMLButtonElement>('button.principal.petit', { type: 'button', disabled: !possible }, 'Enregistrer');
    micro.addEventListener('click', () => void enregistrer(s.id, micro, () => ((s.enregistre = true), peindre())));
    peindre();
    return h('li', {}, h('span.conseil', {}, s.conseil), marque, h('button.secondaire.petit', { type: 'button', onclick: () => void c.audio.dire({ son: s.id }) }, 'Écouter'), micro, effacer);
  };
  return h(
    'div',
    {},
    h(
      'p.resume',
      {},
      'Les sons isolés sont la seule chose que la voix de synthèse dit mal. Écoutez-les, puis remplacez ceux qui ne conviennent pas. Le jeu fonctionne aussi sans rien enregistrer.',
    ),
    possible
      ? null
      : h('p.alerte', {}, 'Le micro n’est disponible que sur l’ordinateur qui héberge le jeu, à l’adresse http://localhost:3717, ou en HTTPS. Les sons enregistrés là-bas s’entendront aussi ici.'),
    statut,
    h('ul.studio', {}, ...sons.map(ligne)),
  );
}

// ───────────────────────── Réglages ─────────────────────────

async function reglages(c: Contexte, enfant: Enfant | null): Promise<HTMLElement> {
  const volume = h<HTMLInputElement>('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(c.audio.volumeMusique) });
  volume.addEventListener('input', () => (c.audio.volumeMusique = Number(volume.value)));
  const mesure = h('p.resume', { role: 'status' });
  const tester = h<HTMLButtonElement>('button.secondaire', { type: 'button' }, 'Mesurer la fluidité');
  tester.addEventListener('click', async () => {
    tester.disabled = true;
    mesure.textContent = 'Mesure en cours…';
    c.moteur.suspendre(false);
    await attendre(6500);
    // L'espace parent a pu être refermé entre-temps : ne pas figer le jeu.
    if (!tester.isConnected) return;
    c.moteur.suspendre(true);
    const { images, technique, definition, appels } = c.moteur;
    mesure.replaceChildren(
      h('b', {}, `${images} images par seconde`),
      ` avec ${technique}, à ${Math.round(definition * 100)} % de la définition (${appels} appels de dessin). `,
      images >= 50 ? 'Tout est fluide.' : images >= 28 ? 'Correct : le jeu a réduit la finesse de l’image.' : 'Trop lent : essayez l’adresse avec « ?qualite=basse ».',
    );
    tester.disabled = false;
  });

  const supprimer = h<HTMLButtonElement>('button.danger', { type: 'button' }, enfant ? `Supprimer le profil de ${enfant.prenom}` : '');
  let certain = false;
  supprimer.addEventListener('click', async () => {
    if (!enfant) return;
    if (!certain) {
      certain = true;
      supprimer.textContent = 'Toucher encore pour effacer définitivement ses progrès';
      setTimeout(() => {
        certain = false;
        supprimer.textContent = `Supprimer le profil de ${enfant.prenom}`;
      }, 4000);
      return;
    }
    try {
      await api.supprimerEnfant(enfant.id);
    } catch {
      supprimer.textContent = 'Non supprimé : le serveur ne répond pas';
      return;
    }
    supprimer.dispatchEvent(new CustomEvent('recharger', { bubbles: true }));
  });
  const version = h('p');
  api.version().then(
    (v) => {
      const suite = v.prete ? ` La version ${v.prete} est prête : elle s’installera entre deux parties, ou à la prochaine ouverture du jeu.` : '';
      version.textContent = `Filou, version ${v.version}.${suite}`;
    },
    () => version.remove(),
  );
  return h(
    'div.reglages',
    {},
    h('label', {}, 'Volume de la musique', volume),
    h('div', {}, tester, mesure),
    enfant ? supprimer : null,
    h(
      'section.credits',
      {},
      h('h3', {}, 'Crédits'),
      h('p', {}, 'Images : OpenMoji, dont certaines redessinées pour Filou, licence CC BY-SA 4.0. Voix de synthèse : Piper, modèle SIWIS, licence CC BY 4.0. Polices : Andika (SIL) et Playwrite France (TypeTogether), licence OFL.'),
      h('p', {}, 'Progression : programmes de cycle 2 et guide « Pour enseigner la lecture et l’écriture au CP » du ministère de l’Éducation nationale.'),
      version,
    ),
  );
}
