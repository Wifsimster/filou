/**
 * Les progrès de l'enfant, en route vers le serveur.
 *
 * Ils sont rangés sur l'appareil jusqu'à ce que le serveur les ait reçus : ni
 * une coupure de wifi ni une tablette refermée ne font perdre une quête.
 */

import { ErreurServeur, poster, type Ecart } from './api';

interface Envoi {
  chemin: string;
  corps?: unknown;
}

const CLE = 'filou.envois';
const RELANCE = 3000;

export class Envois {
  private readonly file: Envoi[];
  private enCours: Promise<void> | null = null;
  private relance: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly envoyer: (chemin: string, corps?: unknown) => Promise<void> = poster,
    private readonly stockage: Pick<Storage, 'getItem' | 'setItem'> = localStorage,
  ) {
    this.file = JSON.parse(stockage.getItem(CLE) ?? '[]') as Envoi[];
    if (this.file.length) this.essayer();
  }

  reponse(enfant: number, acquis: string[], rates: Ecart[]): void {
    this.ajouter({ chemin: `/enfants/${enfant}/reponses`, corps: { acquis, rates } });
  }

  quete(enfant: number, etape: string): void {
    this.ajouter({ chemin: `/enfants/${enfant}/quetes/${etape}` });
  }

  recit(enfant: number, region: string): void {
    this.ajouter({ chemin: `/enfants/${enfant}/recits/${region}` });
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
      const { chemin, corps } = this.file[0]!;
      try {
        await this.envoyer(chemin, corps);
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
