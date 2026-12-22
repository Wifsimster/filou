/** Le dialogue avec le serveur. Les formes suivent celles de `crates/serveur`. */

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

export interface Aventure {
  enfant: Enfant;
  niveau: string;
  regions: RegionVue[];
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
export type Phrase = Commun & { genre: 'phrase'; texte: string; mots: Mot[]; voix: string; reponses: Reponse<string[]>[] };
export type Epreuve = Pierre | Chasse | Muette | Sort | Forge | Image | Phrase;

export interface Recit {
  intro: string;
  fin: string;
  phrases: { texte: string; voix: string; mots: Mot[] }[];
  question: string;
  reponses: Reponse<string>[];
}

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

export interface Progres {
  enfant: Enfant;
  cgp: CgpProgres[];
  confusions: { attendu: string; lu: string; fois: number }[];
  journees: { jour: string; epreuves: number; justes: number }[];
  fluences: { jour: string; titre: string; mots_par_minute: number; prepare: boolean }[];
}

export interface TexteFluence {
  etape: string;
  titre: string;
  texte: string;
  mots: number;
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

async function appeler<T>(methode: string, chemin: string, corps?: unknown): Promise<T> {
  const brut = corps instanceof Blob;
  const reponse = await fetch(`/api${chemin}`, {
    method: methode,
    headers: corps === undefined || brut ? undefined : { 'Content-Type': 'application/json' },
    body: corps === undefined ? undefined : brut ? corps : JSON.stringify(corps),
  });
  if (!reponse.ok) throw new ErreurServeur(await reponse.text(), reponse.status < 500);
  return (reponse.status === 204 ? undefined : await reponse.json()) as T;
}

export const api = {
  enfants: () => appeler<Enfant[]>('GET', '/enfants'),
  creerEnfant: (prenom: string, avatar: string) => appeler<Enfant>('POST', '/enfants', { prenom, avatar }),
  supprimerEnfant: (id: number) => appeler<void>('DELETE', `/enfants/${id}`),
  aventure: (id: number) => appeler<Aventure>('GET', `/enfants/${id}/aventure`),
  quete: (id: number, etape: string) => appeler<Epreuve[]>('GET', `/enfants/${id}/quetes/${etape}`),
  finirQuete: (id: number, etape: string) => appeler<void>('POST', `/enfants/${id}/quetes/${etape}`),
  promenade: (id: number) => appeler<Epreuve[]>('GET', `/enfants/${id}/promenade`),
  repondre: (id: number, acquis: string[], rates: Ecart[]) =>
    appeler<void>('POST', `/enfants/${id}/reponses`, { acquis, rates }),
  recit: (region: string) => appeler<Recit>('GET', `/recits/${region}`),
  finirRecit: (id: number, region: string) => appeler<void>('POST', `/enfants/${id}/recits/${region}`),
  progres: (id: number) => appeler<Progres>('GET', `/enfants/${id}/progres`),
  noterVus: (id: number, cgp: string[]) => appeler<void>('PUT', `/enfants/${id}/vus`, { cgp }),
  fluences: () => appeler<TexteFluence[]>('GET', '/fluences'),
  mesurerFluence: (id: number, mesure: { titre: string; secondes: number; erreurs: number; prepare: boolean }) =>
    appeler<{ mots_par_minute: number }>('POST', `/enfants/${id}/fluences`, mesure),
  sons: () => appeler<Son[]>('GET', '/sons'),
  enregistrerSon: (id: string, audio: Blob) => appeler<void>('PUT', `/sons/${id}`, audio),
  effacerSon: (id: string) => appeler<void>('DELETE', `/sons/${id}`),
};
