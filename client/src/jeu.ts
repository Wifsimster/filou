/** Le fil du jeu : d'un écran à l'autre, de la carte au monde, du monde aux épreuves. */

import { api, type Aventure, type Enfant, type RegionVue } from './api';
import { derouler } from './epreuves/deroule';
import { Feuille } from './epreuves/feuille';
import { attendre, h } from './interface/dom';
import * as ecrans from './interface/ecrans';
import { espaceParent, portillon } from './interface/parent';
import type { Lieu, Monde } from './monde/monde';
import type { Moteur } from './rendu/moteur';
import type { Audio } from './son/audio';

/** Au-delà, le jeu propose de s'arrêter. */
const DUREE_SEANCE = 15 * 60_000;

export class Jeu {
  private enfant: Enfant | null = null;
  private aventure: Aventure | null = null;
  private tableau: ecrans.Tableau | null = null;
  private debutSeance = 0;
  private occupe = false;
  private propose: Lieu | null = null;

  constructor(
    private readonly racine: HTMLElement,
    private readonly moteur: Moteur,
    private readonly monde: Monde,
    private readonly audio: Audio,
  ) {
    monde.surPas = () => audio.pas();
    monde.surApproche = (lieu) => this.proposer(lieu);
    monde.surEntree = (lieu) => void this.entrer(lieu);
    moteur.chaqueImage(() => this.propose && this.tableau?.placer(monde.aLEcran(this.propose)));
  }

  private montrer(...elements: HTMLElement[]): void {
    this.racine.replaceChildren(...elements);
  }

  // ───────────────────────── Hors du monde ─────────────────────────

  async titre(): Promise<void> {
    this.monde.promenade = false;
    this.monde.cadrer('titre');
    this.montrer(
      ecrans.titre(
        () => {
          void this.audio.reveiller();
          this.audio.toucher();
          void this.audio.dire({ silence: 250 }, 'bonjour', { silence: 250 }, 'qui');
          void this.profils();
        },
        () => this.parent(() => void this.titre()),
      ),
    );
  }

  private async profils(): Promise<void> {
    this.monde.promenade = false;
    const enfants = await api.enfants();
    if (!enfants.length) return this.nouveau();
    this.montrer(
      ecrans.profils(enfants, {
        choisir: (e) => {
          this.audio.toucher();
          this.enfant = e;
          this.debutSeance = Date.now();
          void this.reprendre();
        },
        nouveau: () => this.nouveau(),
      }),
    );
  }

  private nouveau(): void {
    void this.audio.dire({ silence: 300 }, 'heros');
    this.montrer(
      ecrans.nouveauProfil(
        this.audio,
        async (prenom, avatar) => {
          this.enfant = await api.creerEnfant(prenom, avatar);
          this.debutSeance = Date.now();
          await this.reprendre();
        },
        () => void this.titre(),
      ),
    );
  }

  /** Droit dans la région en cours : moins d'écrans, plus de lecture. */
  private async reprendre(): Promise<void> {
    const aventure = await this.actualiser();
    const enCours = aventure.regions.findLast((r) => r.ouverte)!;
    await this.region(enCours, true);
  }

  private async actualiser(): Promise<Aventure> {
    this.aventure = await api.aventure(this.enfant!.id);
    return this.aventure;
  }

  private async carte(): Promise<void> {
    this.monde.promenade = false;
    this.audio.page();
    const aventure = await this.actualiser();
    void this.audio.dire({ silence: 250 }, 'carte');
    this.montrer(
      ecrans.carte(aventure, {
        aller: (r) => void this.region(r),
        fermee: () => void this.audio.dire('fermee'),
        profils: () => void this.profils(),
        parent: () => this.parent(() => void this.carte()),
      }),
    );
  }

  private parent(retour: () => void): void {
    this.audio.taire();
    const fermer = () => {
      this.moteur.suspendre(false);
      this.audio.musique.baisser(false);
      retour();
    };
    this.montrer(
      portillon(() => {
        // L'espace parent couvre l'écran : inutile de dessiner derrière.
        this.moteur.suspendre(true);
        this.audio.musique.baisser(true);
        this.montrer(espaceParent({ audio: this.audio, moteur: this.moteur, enfant: this.enfant, fermer }));
      }, retour),
    );
  }

  // ───────────────────────── Dans une région ─────────────────────────

  private async region(r: RegionVue, reprise = false): Promise<void> {
    this.monde.promenade = false;
    this.audio.taire();
    const rideau = h('div.rideau', {}, h('span.goutte'));
    this.montrer(rideau);
    await attendre(450);
    const neuve = r.quetes.every((q) => !q.faite);
    await this.monde.entrer(r, this.enfant!.avatar);
    this.audio.musique.aller(r.id, this.part(r));
    this.explorer();
    rideau.style.animation = 'none';
    this.racine.append(rideau);
    void rideau.offsetWidth;
    rideau.classList.add('leve');
    setTimeout(() => rideau.remove(), 950);
    if (neuve) {
      const { intro } = await api.recit(r.id);
      const entier = await this.audio.dire({ silence: 500 }, { texte: intro });
      if (entier && r.id === 'prairie') void this.audio.dire({ silence: 300 }, 'suis_moi', { silence: 400 }, 'touche_pierre');
    } else if (reprise) void this.audio.dire({ silence: 500 }, 'retour');
  }

  private part(r: RegionVue): number {
    return r.finie ? 1 : r.quetes.filter((q) => q.faite).length / (r.quetes.length + 1);
  }

  private explorer(): void {
    this.occupe = false;
    this.tableau = new ecrans.Tableau(
      { carte: () => void this.carte(), livre: () => void this.livre(), promenade: () => void this.promenade() },
      this.aventure?.a_revoir ?? 0,
    );
    this.montrer(this.tableau.element);
    this.monde.reprendre();
  }

  private proposer(lieu: Lieu | null): void {
    this.propose = lieu;
    if (!lieu) return this.tableau?.proposer(null);
    const { quetes, finie } = this.monde.region;
    const quete = lieu.genre === 'quete' ? quetes[lieu.numero]! : null;
    this.tableau?.proposer(quete?.graphies ?? [], () => void this.entrer(lieu), quete?.faite ?? finie);
  }

  private entrer(lieu: Lieu): Promise<void> {
    if (this.occupe) return Promise.resolve();
    this.occupe = true;
    this.audio.toucher();
    return lieu.genre === 'quete' ? this.quete(lieu.numero) : this.recit();
  }

  private feuille(): { feuille: Feuille; abandon: Promise<void> } {
    let quitter = () => {};
    const abandon = new Promise<void>((r) => (quitter = r));
    const feuille = new Feuille(
      this.audio,
      { reussite: () => this.monde.feter(), hesitation: () => this.monde.encourager() },
      quitter,
      this.enfant!.id,
    );
    return { feuille, abandon };
  }

  private async quete(numero: number): Promise<void> {
    const lieu: Lieu = { genre: 'quete', numero };
    const { etape } = this.monde.region.quetes[numero]!;
    this.audio.taire();
    this.monde.commencer(lieu);
    const epreuves = await api.quete(this.enfant!.id, etape);
    const { feuille, abandon } = this.feuille();
    this.montrer(feuille.element);
    let chuts = 0;
    const finie = await derouler(this.enfant!.id, epreuves, feuille, abandon, (fait, total) => {
      this.monde.colorier(fait / total);
      const liberes = Math.floor((fait / total) * 3 + 0.001);
      if (liberes > chuts) this.audio.chut();
      chuts = liberes;
    });
    this.audio.taire();
    if (!finie) {
      await this.actualiser();
      return this.explorer();
    }
    await api.finirQuete(this.enfant!.id, etape);
    await this.feter(lieu, 'quete_finie');
    if (this.monde.prochain()?.genre === 'recit') void this.audio.dire('recit_ouvert');
  }

  private async recit(): Promise<void> {
    const r = this.monde.region;
    this.audio.taire();
    this.monde.commencer({ genre: 'recit' });
    const histoire = await api.recit(r.id);
    const page = h('div.livre-ouvert');
    let quitter = () => {};
    const abandon = new Promise<null>((ok) => (quitter = () => ok(null)));
    this.montrer(h('section.recit', {}, h('button.rond.fermer', { type: 'button', 'aria-label': 'Arrêter', onclick: () => quitter() }, '×'), page));
    const lu = await Promise.race([
      ecrans.recit(histoire, this.audio, page, {
        reussite: () => this.monde.feter(),
        hesitation: () => this.monde.encourager(),
      }),
      abandon,
    ]);
    this.audio.taire();
    if (!lu) return this.explorer();
    const { id } = this.enfant!;
    api
      .repondre(id, lu.juste ? ['comprehension:recit'] : [], lu.juste ? [] : [{ attendu: 'comprehension:recit', lu: null }])
      .catch(console.warn);
    await api.finirRecit(id, r.id);
    await this.feter({ genre: 'recit' }, { texte: histoire.fin });
    if (this.aventure!.regions.every((x) => x.finie)) await this.audio.dire('tout_fini');
    await this.carte();
  }

  /** La vague de couleur, puis la main revient à l'enfant. */
  private async feter(lieu: Lieu, parole: Parameters<Audio['dire']>[0]): Promise<void> {
    const aventure = await this.actualiser();
    const region = aventure.regions.find((x) => x.id === this.monde.region.id)!;
    this.montrer();
    this.audio.victoire();
    this.audio.musique.aller(region.id, this.part(region));
    await Promise.all([
      this.monde.terminer(lieu, region),
      attendre(1500).then(() => this.audio.dire(parole)),
      attendre(lieu.genre === 'recit' ? 7500 : 4200),
    ]);
    if (Date.now() - this.debutSeance > DUREE_SEANCE) await this.pause();
    this.explorer();
  }

  private pause(): Promise<void> {
    return new Promise((reprendre) => {
      void this.audio.dire('pause');
      this.montrer(
        ecrans.pause(
          () => {
            this.debutSeance = Date.now();
            reprendre();
          },
          () => void this.titre(),
        ),
      );
    });
  }

  /** Révision : uniquement des sons déjà rencontrés, au plus près de l'enfant. */
  private async promenade(): Promise<void> {
    if (this.occupe) return;
    this.occupe = true;
    const epreuves = await api.promenade(this.enfant!.id);
    this.monde.commencer(this.monde.lieuDePromenade());
    this.montrer();
    await this.audio.dire('promenade');
    const { feuille, abandon } = this.feuille();
    this.montrer(feuille.element);
    const finie = await derouler(this.enfant!.id, epreuves, feuille, abandon, () => {});
    this.audio.taire();
    if (finie) {
      this.audio.victoire();
      void this.audio.dire({ silence: 900 }, 'promenade_finie');
    }
    await this.actualiser();
    this.explorer();
  }

  private async livre(): Promise<void> {
    this.audio.page();
    const { cgp } = await api.progres(this.enfant!.id);
    const livre = ecrans.livreDesSons(cgp, this.audio, () => {
      this.audio.taire();
      livre.remove();
      this.monde.promenade = true;
    });
    this.monde.promenade = false;
    this.racine.append(livre);
    void this.audio.dire('livre_sons');
  }
}
