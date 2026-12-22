/** Le fil du jeu : d'un écran à l'autre, de la carte au monde, du monde aux épreuves. */

import { api, ErreurServeur, type Aventure, type Enfant, type Epreuve, type RegionVue } from './api';
import { derouler } from './epreuves/deroule';
import { Feuille, type Resultat } from './epreuves/feuille';
import { Envois } from './envois';
import { attendre, h } from './interface/dom';
import * as ecrans from './interface/ecrans';
import { vibrer } from './interface/manette';
import { espaceParent, portillon } from './interface/parent';
import type { Lieu, Monde } from './monde/monde';
import type { Moteur } from './rendu/moteur';
import type { Audio } from './son/audio';

/** Au-delà, le jeu propose de s'arrêter. */
const DUREE_SEANCE = 15 * 60_000;
/** Un enfant n'attend pas le serveur plus longtemps : le jeu continue avec ce qu'il sait. */
const PATIENCE = 2000;

export class Jeu {
  private enfant: Enfant | null = null;
  private aventure: Aventure | null = null;
  private tableau: ecrans.Tableau | null = null;
  private debutSeance = 0;
  private propose: Lieu | null = null;
  /** Un changement d'écran est en cours : les autres touchers attendent. */
  private occupe = false;
  private readonly envois = new Envois();

  constructor(
    private readonly racine: HTMLElement,
    private readonly moteur: Moteur,
    private readonly monde: Monde,
    private readonly audio: Audio,
  ) {
    monde.surPas = () => audio.pas();
    monde.surApproche = (lieu) => this.proposer(lieu);
    monde.surEntree = (lieu) => this.entrer(lieu);
    moteur.chaqueImage(() => this.propose && this.tableau?.placer(monde.aLEcran(this.propose)));
  }

  private montrer(...elements: HTMLElement[]): void {
    this.racine.replaceChildren(...elements);
  }

  /**
   * Joue un changement d'écran, un seul à la fois : un double toucher ne crée
   * ni deux mondes ni deux profils. En cas de panne, l'enfant n'est jamais
   * laissé devant un écran mort : `refuge` le ramène en lieu sûr.
   */
  private async passer(action: () => Promise<void>, refuge: () => void): Promise<void> {
    if (this.occupe) return;
    this.occupe = true;
    try {
      await action();
    } catch (e) {
      console.warn(e);
      this.audio.taire();
      refuge();
      void this.audio.dire('panne');
    } finally {
      this.occupe = false;
    }
  }

  // ───────────────────────── Hors du monde ─────────────────────────

  async titre(): Promise<void> {
    this.audio.prevoir('panne');
    this.monde.promenade = false;
    this.monde.cadrer('titre');
    this.montrer(
      ecrans.titre(
        () => {
          void this.passer(async () => {
            if (this.audio.bloque) {
              await new Promise<void>((ok) => this.montrer(ecrans.sonCoupe(() => this.audio.bloque || ok())));
            }
            void this.audio.reveiller();
            this.audio.toucher();
            void this.audio.dire({ silence: 250 }, 'bonjour', { silence: 250 }, 'qui');
            await this.profils();
          }, () => void this.titre());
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
          void this.passer(() => this.accueillir(e), () => void this.titre());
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
        (prenom, avatar) =>
          void this.passer(async () => this.accueillir(await api.creerEnfant(prenom, avatar)), () => void this.titre()),
        () => void this.titre(),
      ),
    );
  }

  /** Droit dans la région en cours : moins d'écrans, plus de lecture. */
  private async accueillir(enfant: Enfant): Promise<void> {
    this.enfant = enfant;
    this.debutSeance = Date.now();
    // Sans serveur, mieux vaut réessayer que montrer une aventure en retard. S'il
    // répond mais échoue à ranger un progrès, l'enfant peut jouer quand même.
    await this.envois.solder().catch((e: unknown) => {
      if (!(e instanceof ErreurServeur)) throw e;
      console.warn(e);
    });
    const aventure = await this.actualiser();
    const enCours = aventure.regions.findLast((r) => r.ouverte)!;
    await this.region(enCours, true);
  }

  private async actualiser(): Promise<Aventure> {
    const { id } = this.enfant!;
    const aventure = await api.aventure(id);
    // Une réponse tardive ne doit pas donner à un enfant l'aventure d'un autre.
    if (this.enfant!.id === id) this.aventure = aventure;
    return aventure;
  }

  /** L'aventure à jour, ou telle que le jeu la connaît si le serveur tarde. */
  private async aJour(): Promise<Aventure> {
    const lent = attendre(PATIENCE).then(() => Promise.reject(new Error('serveur lent')));
    return Promise.race([this.envois.solder().then(() => this.actualiser()), lent]).catch((e: unknown) => {
      if (e instanceof ErreurServeur && e.refus) throw e;
      console.warn(e);
      return this.aventure!;
    });
  }

  private async carte(): Promise<void> {
    this.audio.page();
    const aventure = await this.aJour();
    this.monde.promenade = false;
    void this.audio.dire({ silence: 250 }, 'carte');
    this.montrer(
      ecrans.carte(aventure, {
        aller: (r) => void this.passer(() => this.region(r), () => void this.titre()),
        fermee: () => void this.audio.dire('fermee'),
        profils: () => void this.passer(() => this.profils(), () => void this.titre()),
        // Le parent a pu supprimer ce profil : on repart alors du titre.
        parent: () => this.parent(() => void this.passer(() => this.carte(), () => void this.titre())),
      }),
    );
  }

  private parent(retour: () => void): void {
    // Un écran est en train d'arriver : il remplacerait celui-ci sans prévenir.
    if (this.occupe) return;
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
    this.propose = null;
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
    if (neuve) void this.presenter(r).catch(console.warn);
    else if (reprise) void this.audio.dire({ silence: 500 }, 'retour');
  }

  private async presenter(r: RegionVue): Promise<void> {
    const { intro } = await api.recit(r.id);
    const entier = await this.audio.dire({ silence: 500 }, { texte: intro });
    if (entier && r.id === 'prairie') void this.audio.dire({ silence: 300 }, 'suis_moi', { silence: 400 }, 'touche_pierre');
  }

  private part(r: RegionVue): number {
    return r.finie ? 1 : r.quetes.filter((q) => q.faite).length / (r.quetes.length + 1);
  }

  private explorer(): void {
    const explorer = () => this.explorer();
    this.propose = null;
    this.tableau = new ecrans.Tableau(
      {
        carte: () => void this.passer(() => this.carte(), explorer),
        livre: () => void this.passer(() => this.livre(), explorer),
        promenade: () => void this.passer(() => this.promenade(), explorer),
      },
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
    this.tableau?.proposer(quete?.graphies ?? [], () => this.entrer(lieu), quete?.faite ?? finie);
  }

  private entrer(lieu: Lieu): void {
    void this.passer(
      () => {
        this.audio.toucher();
        return lieu.genre === 'quete' ? this.quete(lieu.numero) : this.recit();
      },
      () => this.explorer(),
    );
  }

  private reussir(): void {
    this.monde.feter();
    vibrer();
  }

  /** Joue des épreuves sur la feuille. `false` si l'enfant s'est arrêté avant la fin. */
  private async jouer(epreuves: Epreuve[], surProgres: (fait: number, total: number) => void): Promise<boolean> {
    let quitter = () => {};
    const abandon = new Promise<void>((r) => (quitter = r));
    const feuille = new Feuille(
      this.audio,
      { reussite: () => this.reussir(), hesitation: () => this.monde.encourager() },
      quitter,
      this.enfant!.id,
    );
    this.montrer(feuille.element);
    const { id } = this.enfant!;
    const noter = (e: Epreuve, r: Resultat) => this.envois.reponse(id, r.juste ? e.competences : [], r.ecarts);
    const finie = await derouler(epreuves, feuille, abandon, noter, surProgres);
    feuille.fermer();
    this.audio.taire();
    return finie;
  }

  /** Retour dans le monde. `false` si l'enfant a préféré s'arrêter là. */
  private async revenir(): Promise<boolean> {
    if (await this.assez()) return false;
    this.explorer();
    return true;
  }

  private async quete(numero: number): Promise<void> {
    const lieu: Lieu = { genre: 'quete', numero };
    const { etape } = this.monde.region.quetes[numero]!;
    this.audio.taire();
    this.monde.commencer(lieu);
    this.montrer();
    const epreuves = await api.quete(this.enfant!.id, etape);
    let chuts = 0;
    const finie = await this.jouer(epreuves, (fait, total) => {
      this.monde.colorier(fait / total);
      const liberes = Math.floor((fait / total) * 3 + 0.001);
      if (liberes > chuts) this.audio.chut();
      chuts = liberes;
    });
    if (!finie) return void (await this.revenir());
    this.envois.quete(this.enfant!.id, etape);
    await this.feter(lieu, 'quete_finie');
    if ((await this.revenir()) && this.monde.prochain()?.genre === 'recit') void this.audio.dire('recit_ouvert');
  }

  private async recit(): Promise<void> {
    const r = this.monde.region;
    this.audio.taire();
    this.monde.commencer({ genre: 'recit' });
    this.montrer();
    const histoire = await api.recit(r.id);
    const page = h('div.livre-ouvert');
    let quitter = () => {};
    let gagne = false;
    // Refermer le livre pendant le bravo ne reprend pas l'histoire à l'enfant.
    const abandon = new Promise<null>((ok) => (quitter = () => gagne || ok(null)));
    this.montrer(h('section.recit', {}, h('button.rond.fermer', { type: 'button', 'aria-label': 'Arrêter', 'data-touche': '☰', onclick: () => quitter() }, '×'), page));
    const lu = await Promise.race([
      ecrans.recit(histoire, this.audio, page, {
        reussite: () => {
          gagne = true;
          this.reussir();
        },
        hesitation: () => this.monde.encourager(),
      }),
      abandon,
    ]);
    this.montrer();
    this.audio.taire();
    if (!lu) return void (await this.revenir());
    const { id } = this.enfant!;
    // Un récit écouté reste un plaisir, mais ne prouve pas que l'enfant l'a lu.
    if (!lu.ecoute) {
      const acquis = ['comprehension:recit'];
      this.envois.reponse(id, lu.juste ? acquis : [], lu.juste ? [] : [{ attendu: acquis[0]!, lu: null }]);
    }
    this.envois.recit(id, r.id);
    await this.feter({ genre: 'recit' }, { texte: histoire.fin });
    if (this.aventure!.regions.every((x) => x.finie)) await this.audio.dire('tout_fini');
    if (!(await this.assez())) await this.carte();
  }

  /** Avance dans l'aventure sans attendre le serveur : la fête n'attend pas le wifi. */
  private avancer(lieu: Lieu): void {
    const { regions } = this.aventure!;
    const i = regions.findIndex((x) => x.id === this.monde.region.id);
    const region = regions[i]!;
    if (lieu.genre === 'recit') {
      region.finie = true;
      const suivante = regions[i + 1];
      if (suivante) {
        suivante.ouverte = true;
        suivante.quetes[0]!.ouverte = true;
      }
    } else {
      region.quetes[lieu.numero]!.faite = true;
      const suivante = region.quetes[lieu.numero + 1];
      if (suivante) suivante.ouverte = true;
      region.recit_ouvert ||= region.quetes.every((q) => q.faite);
    }
  }

  /** La vague de couleur. */
  private async feter(lieu: Lieu, parole: Parameters<Audio['dire']>[0]): Promise<void> {
    this.avancer(lieu);
    const aventure = await this.aJour().catch(() => this.aventure!);
    const region = aventure.regions.find((x) => x.id === this.monde.region.id)!;
    this.montrer();
    this.audio.victoire();
    this.audio.musique.aller(region.id, this.part(region));
    await Promise.all([
      this.monde.terminer(lieu, region),
      attendre(1500).then(() => this.audio.dire(parole)),
      attendre(lieu.genre === 'recit' ? 7500 : 4200),
    ]);
  }

  /** Après un long moment, propose une pause. `true` si l'enfant la prend. */
  private async assez(): Promise<boolean> {
    if (Date.now() - this.debutSeance < DUREE_SEANCE) return false;
    this.debutSeance = Date.now();
    void this.audio.dire('pause');
    const arret = await new Promise<boolean>((r) => this.montrer(ecrans.pause(() => r(false), () => r(true))));
    this.audio.taire();
    if (arret) await this.titre();
    return arret;
  }

  /** Révision : uniquement des sons déjà rencontrés, au plus près de l'enfant. */
  private async promenade(): Promise<void> {
    const epreuves = await api.promenade(this.enfant!.id);
    this.monde.commencer(this.monde.lieuDePromenade());
    this.montrer();
    await this.audio.dire('promenade');
    const finie = await this.jouer(epreuves, () => {});
    await this.aJour().catch(console.warn);
    if (!(await this.revenir()) || !finie) return;
    this.audio.victoire();
    void this.audio.dire({ silence: 900 }, 'promenade_finie');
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
