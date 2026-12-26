/** Le dialogue avec le serveur. Les formes suivent celles de `crates/serveur`. */

/** La place de la fenêtre Windows (`crates/serveur/src/ecran.rs`). */
export type Ecran = 'fenetre' | 'sans-bordure' | 'plein-ecran';

export interface Enfant {
  id: number;
  prenom: string;
  avatar: string;
}

export interface QueteVue {
  etape: string;
  graphies: string[];
  faite: boolean;
  ouverte: boolean;
  /** Les lettres qu'elle suppose sont connues. */
  prete: boolean;
}

export interface RegionVue {
  id: string;
  nom: string;
  periode: number;
  ouverte: boolean;
  recit_ouvert: boolean;
  finie: boolean;
  quetes: QueteVue[];
}

/** Un petit livre, tel qu'il se range dans la bibliothèque. */
export interface LivreVu {
  etape: string;
  region: string;
  titre: string;
  couverture: string;
  ouvert: boolean;
  lu: boolean;
}

export interface Aventure {
  enfant: Enfant;
  niveau: string;
  regions: RegionVue[];
  /** La vallée du vent, à côté de l'aventure. */
  bonus: RegionVue;
  livres: LivreVu[];
  a_revoir: number;
}

export interface Grapheme {
  graphie: string;
  cgp: string;
  muet: boolean;
  son: string | null;
}

export interface Mot {
  texte: string;
  voix: string;
  image: string | null;
  syllabes: Grapheme[][];
}

export interface Ecart {
  attendu: string;
  lu: string | null;
}

export interface Reponse<T> {
  valeur: T;
  juste: boolean;
  ecarts: Ecart[];
}

export interface Tuile {
  graphie: string;
  cgp: string;
}

interface Commun {
  competences: string[];
}

export type Pierre = Commun & { genre: 'pierre'; cgp: string; graphie: string; son: string; mot: Mot };
export type Chasse = Commun & { genre: 'chasse'; cgp: string; son: string; reponses: Reponse<string>[] };
export type Muette = Commun & { genre: 'muette'; cgp: string; mot: Mot };
export type Sort = Commun & { genre: 'sort'; mot: Mot; reponses: Reponse<string>[] };
export type Forge = Commun & { genre: 'forge'; mot: Mot; tuiles: Tuile[] };
export type Image = Commun & { genre: 'image'; mot: Mot; reponses: Reponse<string>[] };
/** Un texte à lire, et des suites d'images dont une seule convient. */
export type Scenes = Commun & {
  genre: 'phrase' | 'devinette';
  texte: string;
  mots: Mot[];
  voix: string;
  reponses: Reponse<string[]>[];
};
export type Train = Commun & { genre: 'train'; texte: string; mots: Mot[]; voix: string; tuiles: Mot[] };

/** Ce que la voix dit et que l'écran montre : jamais à déchiffrer. */
export interface Dit {
  texte: string;
  voix: string;
}
export interface Portrait {
  image: string;
  voix: string;
}
export type Bouche = Commun & { genre: 'bouche'; son: string; graphie: string; syllabes: Dit[]; mot: Mot };
export type Oreille = Commun & { genre: 'oreille'; son: string; syllabes: [Dit, Dit]; reponses: Reponse<boolean>[] };
export type Tri = Commun & { genre: 'tri'; son: string; mot: Portrait; reponses: Reponse<string>[] };
export type Paire = Commun & { genre: 'paire'; son: string; voix: string; reponses: Reponse<Portrait>[] };
export type Surligne = Commun & { genre: 'surligne'; son: string; cibles: string[]; texte: string; mots: Mot[]; voix: string };
export type Virelangue = Commun & { genre: 'virelangue'; son: string; phrase: Dit };
export type Epreuve = Pierre | Chasse | Muette | Sort | Forge | Image | Scenes | Train | Bouche | Oreille | Tri | Paire | Surligne | Virelangue;

export interface Page {
  texte: string;
  voix: string;
  mots: Mot[];
  images: string[];
}

export interface Question {
  texte: string;
  reponses: Reponse<string>[];
}

export interface Histoire {
  pages: Page[];
  questions: Question[];
}

export type Recit = Histoire & { intro: string; fin: string };
export type Livre = Histoire & { titre: string; couverture: string };

export interface CgpProgres {
  cgp: string;
  graphie: string;
  son: string | null;
  exemple: string;
  region: string;
  niveau: number;
  reussites: number;
  erreurs: number;
  acquis: boolean;
  vu: boolean;
}

/** Un son distingué à l'oreille, dans la vallée du vent. */
export interface OreilleProgres {
  son: string;
  reussites: number;
  erreurs: number;
  acquis: boolean;
}

export interface Progres {
  enfant: Enfant;
  cgp: CgpProgres[];
  oreille: OreilleProgres[];
  confusions: { attendu: string; lu: string; fois: number }[];
  journees: { jour: string; epreuves: number; justes: number }[];
  fluences: { jour: string; titre: string; mots_par_minute: number; prepare: boolean }[];
  livres: LivreVu[];
}

export interface TexteFluence {
  etape: string;
  titre: string;
  texte: string;
  mots: number;
}

export interface Version {
  version: string;
  /** Celle qui s'installera entre deux parties. */
  prete: string | null;
}

export interface Son {
  id: string;
  conseil: string;
  enregistre: boolean;
}

/** Le serveur a répondu, mais n'a pas voulu. Une coupure lève une autre erreur. */
export class ErreurServeur extends Error {
  constructor(
    message: string,
    /** La demande elle-même est en cause : la répéter n'y changera rien. */
    readonly refus: boolean,
  ) {
    super(message);
  }
}

/** Un serveur endormi ne répond ni oui ni non : au-delà, on fait sans lui. */
const PATIENCE = 6000;
const PATIENCE_FICHIER = 20_000;

async function appeler<T>(methode: string, chemin: string, corps?: unknown): Promise<T> {
  const brut = corps instanceof Blob;
  const reponse = await fetch(`/api${chemin}`, {
    method: methode,
    signal: AbortSignal.timeout(brut ? PATIENCE_FICHIER : PATIENCE),
    headers: corps === undefined || brut ? undefined : { 'Content-Type': 'application/json' },
    body: corps === undefined ? undefined : brut ? corps : JSON.stringify(corps),
  });
  if (!reponse.ok) throw new ErreurServeur(await reponse.text(), reponse.status < 500);
  return (reponse.status === 202 || reponse.status === 204 ? undefined : await reponse.json()) as T;
}

/** Pour les progrès, qui passent par `Envois`. */
export const poster = (chemin: string, corps?: unknown) => appeler<void>('POST', chemin, corps);

export const api = {
  enfants: () => appeler<Enfant[]>('GET', '/enfants'),
  creerEnfant: (prenom: string, avatar: string) => appeler<Enfant>('POST', '/enfants', { prenom, avatar }),
  habiller: (id: number, avatar: string) => appeler<void>('PUT', `/enfants/${id}/avatar`, { avatar }),
  supprimerEnfant: (id: number) => appeler<void>('DELETE', `/enfants/${id}`),
  aventure: (id: number) => appeler<Aventure>('GET', `/enfants/${id}/aventure`),
  quete: (id: number, etape: string) => appeler<Epreuve[]>('GET', `/enfants/${id}/quetes/${etape}`),
  promenade: (id: number) => appeler<Epreuve[]>('GET', `/enfants/${id}/promenade`),
  recit: (region: string) => appeler<Recit>('GET', `/recits/${region}`),
  livre: (etape: string) => appeler<Livre>('GET', `/livres/${etape}`),
  progres: (id: number) => appeler<Progres>('GET', `/enfants/${id}/progres`),
  noterVus: (id: number, cgp: string[]) => appeler<void>('PUT', `/enfants/${id}/vus`, { cgp }),
  fluences: () => appeler<TexteFluence[]>('GET', '/fluences'),
  mesurerFluence: (id: number, mesure: { titre: string; secondes: number; erreurs: number; prepare: boolean }) =>
    appeler<{ mots_par_minute: number }>('POST', `/enfants/${id}/fluences`, mesure),
  sons: () => appeler<Son[]>('GET', '/sons'),
  enregistrerSon: (id: string, audio: Blob) => appeler<void>('PUT', `/sons/${id}`, audio),
  effacerSon: (id: string) => appeler<void>('DELETE', `/sons/${id}`),
  version: () => appeler<Version>('GET', '/version'),
  /** Dans la fenêtre Windows seulement : installer la version prête, fermer le jeu,
      ou lui donner sa place sur l'écran (`interface/ecran.ts`). */
  relancer: () => appeler<void>('POST', '/relance'),
  arreter: () => appeler<void>('POST', '/arret'),
  ecran: (ecran: Ecran) => appeler<void>('PUT', '/ecran', { ecran }),
};
