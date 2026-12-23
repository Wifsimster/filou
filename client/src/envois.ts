/**
 * Les progrès de l'enfant, en route vers le serveur.
 *
 * Ils sont rangés sur l'appareil jusqu'à ce que le serveur les ait reçus : ni
 * une coupure de wifi ni une tablette refermée ne font perdre une quête.
 */

import { ErreurServeur, poster, type Ecart } from './api';

interface Envoi {
  chemin: string;
  corps?: object;
  /** Quand l'enfant a répondu, à l'horloge de l'appareil. */
  le?: number;
}

const CLE = 'filou.envois';
const RELANCE = 3000;

export class Envois {
  private readonly file: Envoi[];
  private enCours: Promise<void> | null = null;
  private relance: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly envoyer: (chemin: string, corps?: object) => Promise<void> = poster,
    private readonly stockage: Pick<Storage, 'getItem' | 'setItem'> = localStorage,
  ) {
    this.file = JSON.parse(stockage.getItem(CLE) ?? '[]') as Envoi[];
    if (this.file.length) this.essayer();
  }

  /**
   * Le serveur ne compte qu'une fois un même numéro : une réponse renvoyée, ou
   * une histoire dont seule la première lecture est notée.
   */
  reponse(enfant: number, acquis: string[], rates: Ecart[], envoi = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`): void {
    this.ajouter({ chemin: `/enfants/${enfant}/reponses`, corps: { envoi, acquis, rates }, le: Date.now() });
  }

  quete(enfant: number, etape: string): void {
    this.ajouter({ chemin: `/enfants/${enfant}/quetes/${etape}` });
  }

  recit(enfant: number, region: string): void {
    this.ajouter({ chemin: `/enfants/${enfant}/recits/${region}` });
  }

  livre(enfant: number, etape: string): void {
    this.ajouter({ chemin: `/enfants/${enfant}/livres/${etape}` });
  }

  /** Envoie tout ce qui attend, dans l'ordre. Échoue si le serveur ne répond pas. */
  solder(): Promise<void> {
    return (this.enCours ??= this.vider().finally(() => (this.enCours = null)));
  }

  private ajouter(e: Envoi): void {
    this.file.push(e);
    this.ranger();
    this.essayer();
  }

  private essayer(): void {
    clearTimeout(this.relance);
    this.solder().catch((e: unknown) => {
      console.warn(e);
      clearTimeout(this.relance);
      this.relance = setTimeout(() => this.essayer(), RELANCE);
    });
  }

  private async vider(): Promise<void> {
    while (this.file.length) {
      const { chemin, corps, le } = this.file[0]!;
      try {
        await this.envoyer(chemin, le === undefined ? corps : { ...corps, retard: Math.max(0, Math.round((Date.now() - le) / 1000)) });
      } catch (e) {
        // Un refus (profil supprimé entre-temps) ne doit pas bloquer la suite.
        if (!(e instanceof ErreurServeur && e.refus)) throw e;
        console.warn(e);
      }
      this.file.shift();
      this.ranger();
    }
  }

  private ranger(): void {
    this.stockage.setItem(CLE, JSON.stringify(this.file));
  }
}
