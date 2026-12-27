/** Le fil du jeu : d'un écran à l'autre, de la carte au monde, du monde aux épreuves. */

import { api, ErreurServeur, type Aventure, type Enfant, type Epreuve, type Histoire, type Livre, type LivreVu, type RegionVue } from './api';
import { derouler } from './epreuves/deroule';
import { Feuille, type Resultat } from './epreuves/feuille';
import { Envois } from './envois';
import { attendre, h } from './interface/dom';
import * as ecrans from './interface/ecrans';
import * as livres from './interface/livres';
import { vibrer } from './interface/manette';
import * as menu from './interface/menu';
import { Minuteur, boutonMinuteur, reglageMinuteur } from './interface/minuteur';
import { espaceParent, portillon } from './interface/parent';
import { retenirJoueur } from './joueur';
import type { Lieu, Monde } from './monde/monde';
import type { Moteur } from './rendu/moteur';
import { garder, reprendre } from './reprise';
import type { Audio, Parole } from './son/audio';

/** Au-delà, le jeu propose de s'arrêter, si le parent n'a pas réglé de minuteur. */
const DUREE_SEANCE = 15 * 60_000;
/** Un enfant n'attend pas le serveur plus longtemps : le jeu continue avec ce qu'il sait. */
const PATIENCE = 2000;
/** La fenêtre se ferme bien plus vite, copie des progrès comprise. */
const FERMETURE = 15_000;

export class Jeu {
  private aventure: Aventure | null = null;
  private tableau: ecrans.Tableau | null = null;
  private debutSeance = 0;
  private propose: Lieu | null = null;
  /** Un changement d'écran est en cours : les autres touchers attendent. */
  private occupe = false;
  private readonly envois = new Envois();
  private readonly minuteur = new Minuteur();
  /** Les histoires que le jeu a lues à voix haute : elles ne prouvent plus rien. */
  private readonly entendues = new Set<string>();

  constructor(
    private readonly racine: HTMLElement,
    private readonly moteur: Moteur,
    private readonly monde: Monde,
    private readonly audio: Audio,
    private enfant: Enfant | null = null,
  ) {
    monde.surPas = () => audio.pas();
    monde.surApproche = (lieu) => this.proposer(lieu);
    monde.surEntree = (lieu) => this.entrer(lieu);
    // Hors de la racine : il reste en place quand les écrans changent.
    document.body.append(this.minuteur.element);
    setInterval(() => this.surveiller(), 1000);
    this.surveiller();
    moteur.chaqueImage(() => this.propose && this.tableau?.placer(monde.aLEcran(this.propose)));
  }

  private montrer(...elements: HTMLElement[]): void {
    this.racine.replaceChildren(...elements);
    this.montrerLeTemps();
  }

  /** Le disque fond en jeu, et la fin du temps arrête la promenade. Une épreuve, elle, se termine d'abord. */
  private surveiller(): void {
    this.montrerLeTemps();
    if (this.enJeu() && !this.occupe && this.minuteur.fini) void this.passer(() => this.tempsFini(), () => void this.titre());
  }

  private montrerLeTemps(): void {
    this.minuteur.dessiner();
    this.minuteur.element.hidden ||= !this.enJeu();
  }

  /** Dans une partie, et pas devant le titre, les profils ou l'espace parent. */
  private enJeu(): boolean {
    return !!this.enfant && !this.racine.querySelector('.ecran:not(.carte), .portillon, .parent, .temps-fini');
  }

  private async tempsFini(): Promise<void> {
    this.monde.promenade = false;
    this.propose = null;
    const titre = () => void this.titre();
    this.montrer(ecrans.tempsFini(titre, () => this.reglerLeTemps(titre)));
    void this.audio.dire({ silence: 400 }, 'temps_fini');
  }

  /** Derrière la multiplication : c'est le parent qui décide. */
  private reglerLeTemps(retour: () => void): void {
    if (this.occupe) return;
    this.audio.taire();
    this.montrer(portillon(() => this.montrer(reglageMinuteur(this.minuteur, retour)), retour));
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
      menu.titre(
        this.enfant,
        {
          jouer: () => this.ouvrir(async () => {
            if (this.minuteur.fini) return this.tempsFini();
            const joueur = await this.verifier();
            if (joueur) return this.accueillir(joueur);
            void this.audio.dire({ silence: 250 }, 'bonjour', { silence: 250 }, 'qui');
            await this.profils();
          }),
          joueurs: () => this.ouvrir(async () => {
            void this.audio.dire({ silence: 250 }, 'qui');
            await this.profils();
          }),
          heros: () => this.ouvrir(async () => {
            const joueur = await this.verifier();
            if (joueur) this.atelier(joueur);
            else await this.titre();
          }),
          reglages: () => this.ouvrir(async () => this.montrer(menu.reglages(this.audio, () => (this.audio.taire(), void this.titre())))),
          parent: () => this.parent(() => void this.revenirAuTitre()),
          arreter: () => this.baisserLeRideau(api.arreter),
        },
        boutonMinuteur(this.minuteur, () => this.reglerLeTemps(() => void this.titre())),
      ),
    );
  }

  /** Une nouvelle version est prête : l'installer, si personne n'a encore quitté l'accueil. */
  relancer(): void {
    if (this.racine.querySelector('.ecran.titre')) this.baisserLeRideau(api.relancer);
  }

  /** Le serveur ferme la fenêtre. S'il ne le fait pas, l'accueil revient. */
  private baisserLeRideau(fermer: () => Promise<void>): void {
    void this.passer(async () => {
      this.audio.taire();
      this.montrer(menu.rideau());
      // Ce qui n'est pas arrivé reste sur l'appareil, pour la prochaine fois.
      await this.envois.solder().catch(console.warn);
      await fermer();
      await attendre(FERMETURE);
      throw new Error('la fenêtre est restée ouverte');
    }, () => void this.titre());
  }

  /** Quitte l'accueil. C'est le premier toucher : il réveille aussi le son. */
  private ouvrir(action: () => Promise<void>): void {
    void this.passer(async () => {
      if (this.audio.bloque) {
        await new Promise<void>((ok) => this.montrer(ecrans.sonCoupe(() => this.audio.bloque || ok())));
      }
      void this.audio.reveiller();
      this.audio.toucher();
      await action();
    }, () => void this.titre());
  }

  /** Le joueur de l'accueil, s'il existe encore : un parent a pu supprimer son profil. */
  private async verifier(): Promise<Enfant | null> {
    const { enfant } = this;
    this.enfant = enfant && ((await api.enfants()).find((e) => e.id === enfant.id) ?? null);
    return this.enfant;
  }

  private async revenirAuTitre(): Promise<void> {
    await this.verifier().catch(console.warn);
    await this.titre();
  }

  private atelier(joueur: Enfant): void {
    this.monde.cadrer('atelier');
    const essayer = (avatar: string) => void this.monde.habiller(avatar).catch(console.warn);
    this.montrer(
      menu.atelier(joueur.avatar, this.audio, {
        essayer,
        valider: (avatar) =>
          void this.passer(async () => {
            this.audio.reussite();
            if (avatar !== joueur.avatar) await api.habiller(joueur.id, avatar);
            this.enfant = { ...joueur, avatar };
            await this.titre();
          }, () => {
            essayer(joueur.avatar);
            void this.titre();
          }),
        retour: () => {
          this.audio.taire();
          essayer(joueur.avatar);
          void this.titre();
        },
      }),
    );
    void this.audio.dire({ silence: 250 }, 'atelier');
  }

  /** `retour` : d'où l'on vient, pour que personne ne reste coincé devant la liste. */
  private async profils(retour: () => void = () => void this.titre()): Promise<void> {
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
        retour: () => {
          this.audio.taire();
          retour();
        },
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
    retenirJoueur(enfant);
    this.debutSeance = Date.now();
    // Sans serveur, mieux vaut réessayer que montrer une aventure en retard. S'il
    // répond mais échoue à ranger un progrès, l'enfant peut jouer quand même.
    await this.envois.solder().catch((e: unknown) => {
      if (!(e instanceof ErreurServeur)) throw e;
      console.warn(e);
    });
    const aventure = await this.actualiser();
    const enCours = aventure.regions.findLast((r) => r.ouverte)!;
    this.minuteur.lancer();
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
    // Le parent a pu supprimer ce profil : on repart alors du titre.
    const revenir = () => void this.passer(() => this.carte(), () => void this.titre());
    this.montrer(
      ecrans.carte(aventure, {
        aller: (r) => void this.passer(() => this.region(r), () => void this.titre()),
        fermee: () => void this.audio.dire('fermee'),
        profils: () => void this.passer(() => this.profils(revenir), () => void this.titre()),
        parent: () => this.parent(revenir),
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
    // Au début de la partie, l'enfant apprend à lire le disque rouge.
    const temps: Parole[] = reprise && this.minuteur.reste !== null ? [{ silence: 300 }, 'minuteur'] : [];
    if (neuve) void this.presenter(r, temps).catch(console.warn);
    else if (reprise) void this.audio.dire({ silence: 500 }, 'retour', ...temps);
  }

  private async presenter(r: RegionVue, suite: Parole[]): Promise<void> {
    const { intro } = await api.recit(r.id);
    const entier = await this.audio.dire({ silence: 500 }, { texte: intro }, ...suite);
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
        bibliotheque: () => void this.passer(() => this.bibliotheque(), explorer),
        promenade: () => void this.passer(() => this.promenade(), explorer),
      },
      { revoir: !!this.aventure?.a_revoir, livreNeuf: !!this.aventure?.livres.some((l) => l.ouvert && !l.lu) },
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
    const finie = await derouler(epreuves, feuille, abandon, noter, surProgres, () => this.minuteur.fini);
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
    const { id } = this.enfant!;
    const epreuves = reprendre(id, etape) ?? (await api.quete(id, etape));
    let chuts = 0;
    let faites = 0;
    const finie = await this.jouer(epreuves, (fait, total) => {
      faites = fait;
      this.monde.colorier(fait / total);
      const liberes = Math.floor((fait / total) * 3 + 0.001);
      if (liberes > chuts) this.audio.chut();
      chuts = liberes;
    });
    if (!finie) {
      if (this.minuteur.fini) garder(id, etape, epreuves.slice(faites));
      return void (await this.revenir());
    }
    this.envois.quete(id, etape);
    const gagne = this.aventure!.livres.find((l) => l.etape === etape && !l.lu);
    // Le livre arrive pendant la fête. Sans lui, la quête reste une victoire.
    const livre = gagne && api.livre(etape).catch((e: unknown) => (console.warn(e), null));
    await this.feter(lieu, 'quete_finie');
    const contenu = await livre;
    // Un livre de plus, ce serait du temps de plus : il attendra dans la bibliothèque.
    if (gagne && contenu && !this.minuteur.fini && (await this.offrir(gagne))) await this.lire(gagne, contenu);
    if (!(await this.revenir())) return;
    if (this.monde.prochain()?.genre === 'recit') void this.audio.dire('recit_ouvert');
    else if (this.ici().quetes.some((q) => !q.faite && !q.prete) && !this.monde.prochain()) void this.audio.dire('vent_attend');
  }

  /** Le livre de la quête, en cadeau. `true` si l'enfant veut le lire tout de suite. */
  private async offrir(livre: LivreVu): Promise<boolean> {
    void this.audio.dire({ silence: 300 }, 'livre_gagne');
    const oui = await new Promise<boolean>((r) => this.montrer(livres.cadeau(livre, () => r(true), () => r(false))));
    this.audio.taire();
    return oui;
  }

  /** L'enfant lit un petit livre, puis le range. */
  private async lire({ etape, lu }: LivreVu, contenu: Livre): Promise<void> {
    this.monde.commencer(this.monde.lieuDePromenade());
    if (!(await this.raconter(`livre-${etape}`, !lu, contenu, contenu))) return;
    this.envois.livre(this.enfant!.id, etape);
    for (const l of this.aventure!.livres) if (l.etape === etape) l.lu = true;
    this.audio.victoire();
    await this.audio.dire({ silence: 900 }, 'livre_fini');
  }

  private async recit(): Promise<void> {
    const r = this.monde.region;
    this.audio.taire();
    this.monde.commencer({ genre: 'recit' });
    this.montrer();
    const histoire = await api.recit(r.id);
    if (!(await this.raconter(`recit-${r.id}`, !r.finie, histoire))) return void (await this.revenir());
    this.envois.recit(this.enfant!.id, r.id);
    await this.feter({ genre: 'recit' }, { texte: histoire.fin });
    if (r.id !== this.aventure!.bonus.id && this.aventure!.regions.every((x) => x.finie)) await this.audio.dire('tout_fini');
    if (!(await this.assez())) await this.carte();
  }

  /**
   * Ouvre une histoire à l'écran. `false` si l'enfant la referme avant la fin.
   * Seul le premier essai est noté, même si le livre est refermé puis rouvert :
   * relire son histoire préférée est un plaisir, plus une preuve.
   */
  private async raconter(cle: string, notee: boolean, histoire: Histoire, couverture?: Livre): Promise<boolean> {
    const { id } = this.enfant!;
    const unique = `${id}/${cle}`;
    const feuille = h('div.livre-ouvert');
    let quitter = () => {};
    let gagne = false;
    // Refermer le livre pendant le bravo ne reprend pas l'histoire à l'enfant.
    const abandon = new Promise<false>((ok) => (quitter = () => gagne || ok(false)));
    this.montrer(h('section.recit', {}, h('button.rond.fermer', { type: 'button', 'aria-label': 'Arrêter', 'data-touche': '☰', onclick: () => quitter() }, '×'), feuille));
    const lu = await Promise.race([
      livres.raconter(histoire, { audio: this.audio, feuille, retours: {
        reussite: () => {
          gagne = true;
          this.reussir();
        },
        hesitation: () => this.monde.encourager(),
        ecoute: () => this.entendues.add(unique),
        premier: (juste) => {
          if (!notee || this.entendues.has(unique)) return;
          const attendu = 'comprehension:recit';
          this.envois.reponse(id, juste ? [attendu] : [], juste ? [] : [{ attendu, lu: null }], cle);
        },
      } }, couverture).then(() => true),
      abandon,
    ]);
    this.montrer();
    this.audio.taire();
    return lu;
  }

  /** La région où se trouve l'enfant, telle que l'aventure la connaît. */
  private ici(): RegionVue {
    const { regions, bonus } = this.aventure!;
    return [...regions, bonus].find((x) => x.id === this.monde.region.id)!;
  }

  /** Avance dans l'aventure sans attendre le serveur : la fête n'attend pas le wifi. */
  private avancer(lieu: Lieu): void {
    const { regions, livres: etagere } = this.aventure!;
    const region = this.ici();
    if (lieu.genre === 'recit') {
      region.finie = true;
      // Rien ne suit la vallée du vent : elle est à côté du chemin.
      const suivante = regions.includes(region) && regions[regions.indexOf(region) + 1];
      if (suivante) {
        suivante.ouverte = true;
        suivante.quetes[0]!.ouverte = true;
      }
    } else {
      const quete = region.quetes[lieu.numero]!;
      quete.faite = true;
      for (const l of etagere) if (l.etape === quete.etape) l.ouvert = true;
      const suivante = region.quetes[lieu.numero + 1];
      if (suivante?.prete) suivante.ouverte = true;
      region.recit_ouvert ||= region.quetes.every((q) => q.faite);
    }
  }

  /** La vague de couleur. */
  private async feter(lieu: Lieu, parole: Parameters<Audio['dire']>[0]): Promise<void> {
    this.avancer(lieu);
    await this.aJour().catch(console.warn);
    const region = this.ici();
    this.montrer();
    this.audio.victoire();
    this.audio.musique.aller(region.id, this.part(region));
    await Promise.all([
      this.monde.terminer(lieu, region),
      attendre(1500).then(() => this.audio.dire(parole)),
      attendre(lieu.genre === 'recit' ? 7500 : 4200),
    ]);
  }

  /** Arrête quand le minuteur est fini ; sans lui, propose une pause après un long moment. `true` si on s'arrête. */
  private async assez(): Promise<boolean> {
    if (this.minuteur.fini) {
      await this.tempsFini();
      return true;
    }
    if (this.minuteur.reste !== null) return false;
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

  /** Tous les livres gagnés, à relire quand on veut. */
  private async bibliotheque(): Promise<void> {
    this.audio.page();
    const aventure = this.aventure!;
    const page = livres.bibliotheque(aventure, {
      ouvrir: (l) => {
        this.audio.toucher();
        const lire = async () => {
          const contenu = await api.livre(l.etape);
          // Refermée pendant que le livre arrivait : l'enfant marche déjà.
          if (!page.isConnected) return;
          await this.lire(l, contenu);
          await this.revenir();
        };
        void this.passer(lire, () => this.explorer());
      },
      ferme: () => void this.audio.dire('livre_ferme'),
      fermer: () => this.decouvrir(page),
    });
    this.couvrir(page);
    void this.audio.dire(aventure.livres.some((l) => l.ouvert) ? 'bibliotheque' : 'bibliotheque_vide');
  }

  private async livre(): Promise<void> {
    this.audio.page();
    const { cgp } = await api.progres(this.enfant!.id);
    const livre = ecrans.livreDesSons(cgp, this.audio, () => this.decouvrir(livre));
    this.couvrir(livre);
    void this.audio.dire('livre_sons');
  }

  /** Pose une fenêtre sur le monde, qui attend derrière sans plus répondre. */
  private couvrir(fenetre: HTMLElement): void {
    this.monde.promenade = false;
    this.tableau!.element.inert = true;
    this.racine.append(fenetre);
  }

  private decouvrir(fenetre: HTMLElement): void {
    this.audio.taire();
    fenetre.remove();
    this.tableau!.element.inert = false;
    this.monde.promenade = true;
  }
}
