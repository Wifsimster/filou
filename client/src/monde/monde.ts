/** Une région jouable : le décor, les personnages, les déplacements, la caméra. */

import * as THREE from 'three/webgpu';
import type { RegionVue } from '../api';
import { hasard } from '../rendu/bruit';
import type { Coloriage } from '../rendu/coloriage';
import type { Moteur } from '../rendu/moteur';
import { ambiance } from '../rendu/peinture';
import { matierePeinte } from '../rendu/sculpture';
import { Eclaboussures, air, altitudeAir } from './ambiance';
import { Chut, Enfant, Filou } from './personnages';
import { Pierres } from './pierres';
import { REGIONS } from './regions';
import { decor, grandLivre, type Decor } from './reperes';
import { Sentier, Terrain } from './terrain';
import { arbres, centreHerbe, fleurs, herbe, pasDuHeros, rochers } from './vegetation';

export type Cadrage = 'marche' | 'epreuve' | 'fete' | 'titre' | 'atelier';

/** Un lieu où il se passe quelque chose : une quête, ou le grand récit. */
export type Lieu = { genre: 'quete'; numero: number } | { genre: 'recit' };

const VITESSE = 3.9;
const CHUTS_PAR_QUETE = 3;
const RAYON_FINI = 10.5;
const TACHE_DEPART = 12;
const TACHE_RECIT = 11;
/** L'enfant reste sur le sentier et ses abords. */
const ECART_MAX = 4;
/** Distance entre Filou et l'enfant, pour qu'on voie toujours les deux. */
const PLACE_FILOU = 1.35;
/** Filou fait demi-tour en une demi-seconde, sinon sa queue balaie l'écran d'un coup. */
const VIRAGE_FILOU = 8;

const amortir = (vitesse: number, dt: number) => 1 - Math.exp(-vitesse * dt);

export class Monde {
  /** L'enfant arrive près d'un lieu ouvert, ou s'en éloigne (`null`). */
  surApproche: (lieu: Lieu | null) => void = () => {};
  /** L'enfant a touché un lieu ouvert et l'a rejoint. */
  surEntree: (lieu: Lieu) => void = () => {};
  /** Un petit bruit de pas. */
  surPas: () => void = () => {};

  region!: RegionVue;
  private scene = new THREE.Group();
  private terrain!: Terrain;
  private enfant!: Enfant;
  private filou!: Filou;
  private essayage = 0;
  private filouEnRoute = false;
  private pierres!: Pierres;
  private decor!: Decor;
  private chuts: Chut[][] = [];
  private readonly gouttes = new Eclaboussures();
  private readonly soleil = new THREE.DirectionalLight('#fff0d2', 2.6);
  private readonly ciel = new THREE.HemisphereLight('#ffffff', '#ffffff', 2.1);

  private readonly cible = new THREE.Vector2();
  private destination: { point: THREE.Vector2; lieu: Lieu | null } | null = null;
  private lieuProche: Lieu | null = null;
  private readonly touches = new Set<string>();
  /** Le stick de la manette : x vers la droite, y vers nous, longueur 1 au plus. */
  readonly manche = new THREE.Vector2();
  private appui = false;
  private libre = false;
  private distancePas = 0;
  private cadrage: Cadrage = 'titre';
  private epreuve = 0;
  private readonly regard = new THREE.Vector3();
  private readonly decalage = new THREE.Vector2();
  private prete = false;

  constructor(
    private readonly moteur: Moteur,
    private readonly coloriage: Coloriage,
    toile: HTMLCanvasElement,
  ) {
    this.soleil.castShadow = true;
    this.soleil.shadow.mapSize.setScalar(moteur.reglage.ombres);
    const c = this.soleil.shadow.camera;
    c.left = c.bottom = -24;
    c.right = c.top = 24;
    c.near = 1;
    c.far = 80;
    this.soleil.shadow.bias = -0.0006;
    this.soleil.shadow.normalBias = 0.05;
    moteur.scene.add(this.soleil, this.soleil.target, this.ciel, this.gouttes.objet);
    this.ecouter(toile);
    moteur.chaqueImage((dt, t) => this.avancer(dt, t));
  }

  // ───────────────────────── Construction ─────────────────────────

  async entrer(region: RegionVue, avatar: string): Promise<void> {
    this.prete = false;
    this.quitter();
    this.region = region;
    const style = REGIONS[region.id]!;
    const part = this.moteur.reglage.vegetation;
    const terrain = new Terrain(style, new Sentier(region.quetes.length, region.periode * 1.7));
    this.terrain = terrain;
    this.decor = decor(style, terrain);

    const lieux = region.quetes.map((_, i) => this.placePierre(i));
    this.pierres = new Pierres(terrain, lieux, region.quetes.map((q) => q.graphies), style.palette.coiffe);
    const livre = grandLivre();
    const fin = this.placeRecit();
    livre.position.set(fin.x, terrain.hauteur(fin.x, fin.y - 1.7), fin.y - 1.7);

    [this.enfant, this.filou] = await Promise.all([Enfant.creer(avatar), Filou.creer(avatar)]);
    this.chuts = await Promise.all(region.quetes.map((_, i) => this.creerChuts(i)));

    this.scene = new THREE.Group();
    this.scene.add(
      terrain.maillage,
      herbe(style, terrain, part),
      ...fleurs(style, terrain, part),
      ...arbres(style, terrain, part),
      rochers(style, terrain),
      air(style.air),
      ...this.decor.objets,
      this.pierres.objet,
      livre,
      this.enfant.objet,
      this.filou.objet,
      ...this.chuts.flat().map((c) => c.objet),
    );
    this.moteur.scene.add(this.scene);

    const p = style.palette;
    ambiance.horizon.value.set(p.horizon);
    ambiance.zenith.value.set(p.zenith);
    ambiance.nuage.value.set(p.nuage);
    ambiance.soleil.value.set(p.soleil);
    ambiance.directionSoleil.value.set(0.36, 0.3, -0.88).normalize();
    this.ciel.color.set(p.lueurs[0]);
    this.ciel.groundColor.set(p.lueurs[1]);

    this.poserLesCouleurs();
    this.placerLeHeros();
    this.cadrer('marche', true);
    this.prete = true;
    await this.moteur.preparer();
    this.moteur.souffler();
  }

  /** Libère la mémoire graphique de la région quittée. */
  private quitter(): void {
    this.essayage++;
    this.moteur.scene.remove(this.scene);
    this.liberer(this.scene);
    this.terrain?.liberer();
    this.chuts = [];
    this.destination = null;
    this.lieuProche = null;
  }

  private liberer(objet: THREE.Object3D): void {
    objet.traverse((o) => {
      // Prévenir le moteur de rendu, qui garderait sinon une trace de chaque objet.
      o.dispose();
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      const m = o.material as THREE.MeshLambertNodeMaterial;
      if (m === matierePeinte()) return;
      m.alphaMap?.dispose();
      m.dispose();
    });
  }

  /** Change l'allure du héros et le foulard de Filou, sans toucher au décor. */
  async habiller(avatar: string): Promise<void> {
    const tour = ++this.essayage;
    const [enfant, filou] = await Promise.all([Enfant.creer(avatar), Filou.creer(avatar)]);
    // Une autre couleur a été touchée entre-temps, ou la région a changé.
    if (tour !== this.essayage) return [enfant, filou].forEach((p) => this.liberer(p.objet));
    for (const [neuf, ancien] of [[enfant, this.enfant], [filou, this.filou]] as const) {
      neuf.objet.position.copy(ancien.objet.position);
      neuf.objet.rotation.copy(ancien.objet.rotation);
      this.scene.remove(ancien.objet);
      this.liberer(ancien.objet);
      this.scene.add(neuf.objet);
    }
    this.enfant = enfant;
    this.filou = filou;
    enfant.sauter(0.18);
  }

  private cote(quete: number): number {
    return this.terrain.sentier.cote(quete);
  }

  private placeQuete(numero: number): THREE.Vector2 {
    return this.terrain.sentier.etapes[numero + 1]!;
  }

  private placePierre(numero: number): THREE.Vector2 {
    return this.terrain.sentier.pierre(numero);
  }

  private placeRecit(): THREE.Vector2 {
    return this.terrain.sentier.etapes.at(-1)!;
  }

  private place(lieu: Lieu): THREE.Vector2 {
    return lieu.genre === 'recit' ? this.placeRecit() : this.placeQuete(lieu.numero);
  }

  private creerChuts(quete: number): Promise<Chut[]> {
    const pierre = this.placePierre(quete);
    const c = this.cote(quete);
    const places = [
      [-c * 1.2, 0.55],
      [c * 1.25, 0.6],
      [c * 0.35, 1.05],
    ] as const;
    return Promise.all(
      places.slice(0, CHUTS_PAR_QUETE).map(async ([dx, dz], i) => {
        const chut = await Chut.creer(quete * 2 + i);
        const x = pierre.x + dx;
        const z = pierre.y + dz;
        chut.objet.position.set(x, this.terrain.hauteur(x, z), z);
        chut.objet.rotation.y = -dx * 0.16;
        chut.objet.scale.setScalar(1 + ((i * 7 + quete * 3) % 5) * 0.06);
        return chut;
      }),
    );
  }

  /** Remet la page dans l'état où l'enfant l'a laissée. */
  private poserLesCouleurs(): void {
    const { region, coloriage } = this;
    coloriage.effacer();
    const depart = this.terrain.sentier.etapes[0]!;
    coloriage.etendre(TACHE_DEPART, depart.x, depart.y + 3, 4.5, 0);
    region.quetes.forEach((q, i) => {
      const e = this.placeQuete(i);
      if (q.faite) coloriage.etendre(i, e.x, e.y, RAYON_FINI, 0);
      this.pierres.etat(i, q.faite ? 'faite' : q.ouverte ? 'ouverte' : 'fermee');
      if (q.faite) for (const c of this.chuts[i]!) c.liberer(true);
    });
    const fin = this.placeRecit();
    if (region.finie) coloriage.etendre(TACHE_RECIT, fin.x, fin.y, 400, 0);
    coloriage.peindreCiel(this.partDuCiel(), 0);
    this.pierres.signaler(this.prochain() ? this.place(this.prochain()!) : null);
  }

  private partDuCiel(): number {
    if (this.region.finie) return 1;
    return (this.region.quetes.filter((q) => q.faite).length / this.region.quetes.length) * 0.8;
  }

  /** Ce qui reste à faire en premier. */
  prochain(): Lieu | null {
    const numero = this.region.quetes.findIndex((q) => q.ouverte && !q.faite);
    if (numero >= 0) return { genre: 'quete', numero };
    return this.region.recit_ouvert && !this.region.finie ? { genre: 'recit' } : null;
  }

  private placerLeHeros(): void {
    const prochain = this.prochain();
    const etapes = this.terrain.sentier.etapes;
    // Juste avant la prochaine quête : trois secondes de marche. Si la suite
    // attend encore des lettres, on s'arrête à sa porte.
    const fermee = this.region.quetes.findIndex((q) => !q.faite);
    const rang = !prochain ? (fermee < 0 ? etapes.length - 1 : fermee) : prochain.genre === 'recit' ? etapes.length - 2 : prochain.numero;
    const e = etapes[rang]!;
    const p = this.enfant.objet.position;
    p.set(e.x, 0, e.y + 1);
    this.poserAuSol(this.enfant.objet);
    this.enfant.objet.rotation.y = Math.PI;
    this.filou.objet.position.set(e.x + 1.4, 0, e.y - 0.6);
    this.poserAuSol(this.filou.objet);
    this.cible.set(p.x, p.z);
    this.regard.set(p.x, p.y, p.z);
  }

  private poserAuSol(o: THREE.Object3D): void {
    o.position.y = this.terrain.hauteur(o.position.x, o.position.z);
  }

  // ───────────────────────── Commandes ─────────────────────────

  /** L'enfant peut-il se promener ? */
  set promenade(oui: boolean) {
    this.libre = oui;
    this.appui = false;
    this.touches.clear();
    if (!oui) this.destination = null;
    else this.lieuProche = null;
  }

  get enPromenade(): boolean {
    return this.libre && this.prete;
  }

  /** Envoie l'enfant à un lieu, en suivant le sentier. */
  rejoindre(lieu: Lieu): void {
    this.destination = { point: this.place(lieu).clone(), lieu };
  }

  private ecouter(toile: HTMLCanvasElement): void {
    const viser = (e: PointerEvent, touche: boolean) => {
      if (!this.libre || !this.prete) return;
      const point = this.pointer(e);
      if (!point) return;
      const lieu = touche ? this.lieuVise(point) : null;
      this.destination = { point: lieu ? this.place(lieu).clone() : point, lieu };
    };
    toile.addEventListener('pointerdown', (e) => {
      this.appui = true;
      viser(e, true);
    });
    toile.addEventListener('pointermove', (e) => {
      // Garder le doigt posé guide l'enfant, sauf s'il va déjà à une pierre.
      if (this.appui && e.isPrimary && !this.destination?.lieu) viser(e, false);
    });
    for (const fin of ['pointerup', 'pointercancel', 'pointerleave']) {
      toile.addEventListener(fin, () => (this.appui = false));
    }
    addEventListener('keydown', (e) => {
      if (this.libre && !(e.target instanceof HTMLInputElement)) this.touches.add(e.code);
    });
    addEventListener('keyup', (e) => this.touches.delete(e.code));
    addEventListener('blur', () => this.touches.clear());
  }

  /** Le point du sol sous le doigt. */
  private pointer(e: PointerEvent): THREE.Vector2 | null {
    const { camera } = this.moteur;
    const ecran = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    const rayon = new THREE.Raycaster();
    rayon.setFromCamera(ecran, camera);
    const p = rayon.ray.origin.clone();
    const pas = rayon.ray.direction.clone().multiplyScalar(0.35);
    for (let i = 0; i < 220; i++) {
      p.add(pas);
      if (p.y < this.terrain.hauteur(p.x, p.z)) return new THREE.Vector2(p.x, p.z);
    }
    return null;
  }

  private lieuVise(point: THREE.Vector2): Lieu | null {
    const quetes = this.region.quetes.flatMap((q, numero): Lieu[] => (q.ouverte ? [{ genre: 'quete', numero }] : []));
    const lieux: Lieu[] = this.region.recit_ouvert ? [...quetes, { genre: 'recit' }] : quetes;
    return lieux.find((l) => {
      const p = this.place(l);
      return Math.hypot(point.x - p.x, point.y - p.y + 1) < 2.9;
    }) ?? null;
  }

  // ───────────────────────── Moments du jeu ─────────────────────────

  cadrer(cadrage: Cadrage, aussitot = false): void {
    this.cadrage = cadrage;
    if (aussitot) this.placerCamera(1);
  }

  /** Où se trouve, à l'écran, le dessus d'un lieu. */
  aLEcran(lieu: Lieu): { x: number; y: number } {
    const p = lieu.genre === 'quete' ? this.placePierre(lieu.numero) : this.placeRecit();
    const haut = lieu.genre === 'quete' ? 1.62 : 2.6;
    const v = new THREE.Vector3(p.x, this.terrain.hauteur(p.x, p.y) + haut, p.y).project(this.moteur.camera);
    return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
  }

  /** L'enfant s'installe devant la pierre ; la caméra s'approche. */
  commencer(lieu: Lieu): void {
    this.promenade = false;
    this.epreuve = lieu.genre === 'quete' ? lieu.numero : -1;
    const p = this.place(lieu);
    this.destination = { point: new THREE.Vector2(p.x + this.cote(Math.max(0, this.epreuve)) * 0.45, p.y + 0.1), lieu: null };
    this.pierres.signaler(null);
    this.cadrer('epreuve');
  }

  /** Une bonne lecture : la couleur gagne, un Chut retrouve sa voix. */
  colorier(part: number): void {
    const n = this.epreuve;
    if (n < 0) return;
    const e = this.placeQuete(n);
    const quete = this.region.quetes[n]!;
    if (!quete.faite) this.coloriage.etendre(n, e.x, e.y - 0.8, 1.6 + part * 5, 1.6);
    const chuts = this.chuts[n]!;
    const liberes = Math.floor(part * chuts.length + 0.001);
    chuts.forEach((c, i) => {
      if (i < liberes && !c.libre) {
        c.liberer();
        this.eclabousser(c.objet.position, 22);
      }
    });
    this.enfant.geste = 1;
  }

  /** Une petite gerbe de couleur autour de la pierre. */
  feter(): void {
    const n = this.epreuve;
    const p = n >= 0 ? this.placePierre(n) : this.placeRecit();
    this.eclabousser(new THREE.Vector3(p.x, this.terrain.hauteur(p.x, p.y) + 0.6, p.y), 18);
    this.filou.sauter(0.35);
  }

  private eclabousser(p: THREE.Vector3, nombre: number, force = 1): void {
    const { feuillages, fleurs: f } = REGIONS[this.region.id]!.palette;
    this.gouttes.jaillir(p.x, p.y + 0.5, p.z, [...f, ...feuillages], nombre, force);
  }

  encourager(): void {
    this.filou.curieux = 1;
    setTimeout(() => (this.filou.curieux = 0), 1800);
  }

  /** Grande vague de couleur, une fois la quête ou le récit terminé. */
  async terminer(lieu: Lieu, region: RegionVue): Promise<void> {
    this.region = region;
    this.cadrer('fete');
    const p = this.place(lieu);
    if (lieu.genre === 'quete') {
      this.coloriage.etendre(lieu.numero, p.x, p.y, RAYON_FINI, 3);
      for (const c of this.chuts[lieu.numero]!) if (!c.libre) c.liberer();
      this.pierres.etat(lieu.numero, 'faite');
    } else {
      this.coloriage.etendre(TACHE_RECIT, p.x, p.y, 170, 5, true);
    }
    this.coloriage.peindreCiel(this.partDuCiel(), 5);
    region.quetes.forEach((q, i) => {
      if (q.ouverte && !q.faite) this.pierres.etat(i, 'ouverte');
    });
    this.enfant.sauter(0.55);
    this.filou.sauter(0.5);
    for (let i = 0; i < 4; i++) {
      this.eclabousser(new THREE.Vector3(p.x + (i - 1.5) * 1.6, this.terrain.hauteur(p.x, p.y), p.y - 1), 20, 1.4);
      await new Promise((r) => setTimeout(r, 380));
    }
  }

  /** Rend la main à l'enfant. */
  reprendre(): void {
    this.epreuve = -1;
    const prochain = this.prochain();
    this.pierres.signaler(prochain ? this.place(prochain) : null);
    this.cadrer('marche');
    this.promenade = true;
  }

  // ───────────────────────── Chaque image ─────────────────────────

  private avancer(dt: number, temps: number): void {
    if (!this.prete) return;
    this.marcher(dt);
    this.guider(dt, temps);
    this.enfant.avancer(dt, temps);
    this.filou.avancer(dt, temps);
    const z = this.enfant.objet.position.z;
    for (const groupe of this.chuts) {
      for (const c of groupe) {
        // Au loin, un Chut immobile ne se voit pas : on l'épargne.
        c.objet.visible = Math.abs(c.objet.position.z - z) < 50;
        if (c.objet.visible) c.avancer(dt, temps);
      }
    }
    this.pierres.avancer(temps);
    this.gouttes.avancer(dt);
    this.decor.animer?.(dt, temps);
    this.coloriage.avancer(dt);
    this.placerCamera(dt);
    this.eclairer();
  }

  private marcher(dt: number): void {
    const p = this.enfant.objet.position;
    const elan = new THREE.Vector2();
    const touche = (...codes: string[]) => codes.some((c) => this.touches.has(c));
    // Positions physiques des touches : ZQSD et WASD sont au même endroit.
    if (touche('ArrowUp', 'KeyW')) elan.y -= 1;
    if (touche('ArrowDown', 'KeyS')) elan.y += 1;
    if (touche('ArrowLeft', 'KeyA')) elan.x -= 1;
    if (touche('ArrowRight', 'KeyD')) elan.x += 1;
    if (this.libre) elan.add(this.manche);
    if (elan.lengthSq() > 0) {
      const force = Math.min(1, elan.length());
      // Tout droit, c'est le sentier : une seule touche suffit pour ne rien manquer.
      if (Math.abs(elan.x) < Math.abs(elan.y) * 0.4) this.suivreLeSentier(elan, p);
      elan.setLength(force);
      this.destination = null;
    } else if (this.destination) {
      const { point, lieu } = this.destination;
      const ecart = new THREE.Vector2(point.x - p.x, point.y - p.z);
      const reste = ecart.length();
      if (reste < 0.18) {
        this.destination = null;
        if (lieu && this.libre) this.surEntree(lieu);
      } else {
        // Pour aller loin, on suit le sentier au lieu de couper à travers champs.
        if (Math.abs(ecart.y) > 4.5) this.suivreLeSentier(ecart, p);
        elan.copy(ecart.normalize()).multiplyScalar(Math.min(1, reste / 0.7 + 0.25));
      }
    }
    const allure = elan.length();
    this.enfant.marche += (allure - this.enfant.marche) * amortir(12, dt);
    if (allure > 0.05) {
      this.enfant.tourner(Math.atan2(elan.x, elan.y), dt, 11);
      p.x += elan.x * VITESSE * dt;
      p.z += elan.y * VITESSE * dt;
      this.retenir(p);
      this.distancePas += allure * VITESSE * dt;
      if (this.distancePas > 0.95) {
        this.distancePas = 0;
        this.surPas();
      }
    } else if (this.cadrage !== 'marche') {
      // De trois quarts, pour voir son visage.
      this.enfant.tourner(this.cadrage !== 'epreuve' ? 0.12 : this.cote(Math.max(0, this.epreuve)) * 0.75, dt, 4);
    }
    p.y += (this.terrain.hauteur(p.x, p.z) - p.y) * amortir(18, dt);
    pasDuHeros.value.copy(p);
    if (this.libre) this.surveillerLieux(p);
  }

  /** Remplace une direction par celle du sentier, dans le même sens. */
  private suivreLeSentier(elan: THREE.Vector2, p: THREE.Vector3): void {
    const z = p.z + Math.sign(elan.y) * 2.6;
    elan.set(this.terrain.sentier.x(z) - p.x, z - p.z);
  }

  private retenir(p: THREE.Vector3): void {
    const { sentier } = this.terrain;
    const s = sentier.proche(p.x, p.z);
    if (s.d > ECART_MAX) {
      p.x = s.x + ((p.x - s.x) / s.d) * ECART_MAX;
      p.z = s.z + ((p.z - s.z) / s.d) * ECART_MAX;
    }
    p.z = Math.min(7, Math.max(this.placeRecit().y - 0.4, p.z));
  }

  private surveillerLieux(p: THREE.Vector3): void {
    const lieu = this.lieuVise(new THREE.Vector2(p.x, p.z - 0.6));
    const meme =
      lieu?.genre === this.lieuProche?.genre &&
      (lieu?.genre !== 'quete' || (this.lieuProche as { numero: number }).numero === lieu.numero);
    if (meme) return;
    this.lieuProche = lieu;
    this.surApproche(lieu);
  }

  /** Filou montre le chemin, attend, et se retourne vers l'enfant et vers nous. */
  private guider(dt: number, temps: number): void {
    const f = this.filou.objet;
    const h = this.enfant.objet.position;
    const but = new THREE.Vector2();
    if (this.cadrage !== 'marche') {
      but.set(h.x - this.cote(Math.max(0, this.epreuve)) * 0.75, h.z + 1);
    } else {
      const prochain = this.prochain();
      const z = prochain ? this.place(prochain).y : h.z - 2;
      const avance = Math.max(-3.1, Math.min(3.1, z - h.z));
      if (Math.abs(avance) < PLACE_FILOU) {
        // Arrivés ensemble : il s'assoit à côté, sans cacher la pierre ni l'enfant.
        but.set(h.x - (prochain?.genre === 'quete' ? this.cote(prochain.numero) : 1) * PLACE_FILOU, h.z + 0.3);
      } else but.set(this.terrain.sentier.x(h.z + avance) + 0.35, h.z + avance);
    }
    const dx = but.x - f.position.x;
    const dz = but.y - f.position.z;
    const reste = Math.hypot(dx, dz);
    // Parti, il va jusqu'au bout. Avec un seul seuil, il s'arrêtait et se retournait
    // sans cesse devant un enfant qui marche lentement.
    this.filouEnRoute = reste > (this.filouEnRoute ? 0.08 : 0.35);
    const allure = this.filouEnRoute ? Math.min(1.25, reste * 0.8) : 0;
    this.filou.marche += (Math.min(1, allure) - this.filou.marche) * amortir(9, dt);
    if (allure > 0) {
      f.position.x += (dx / reste) * allure * VITESSE * dt;
      f.position.z += (dz / reste) * allure * VITESSE * dt;
      this.filou.tourner(Math.atan2(dx, dz), dt, 10, VIRAGE_FILOU);
    } else {
      this.filou.tourner(Math.atan2(h.x - f.position.x, h.z - f.position.z + 2.5), dt, 5, VIRAGE_FILOU);
      if (this.libre && Math.sin(temps * 0.8) > 0.997) this.filou.sauter(0.25);
    }
    f.position.y += (this.terrain.hauteur(f.position.x, f.position.z) - f.position.y) * amortir(18, dt);
  }

  private placerCamera(dt: number): void {
    const { camera } = this.moteur;
    const h = this.enfant.objet.position;
    const portrait = innerWidth < innerHeight;
    const vise = new THREE.Vector3();
    const recul = new THREE.Vector3();
    const decale = new THREE.Vector2();
    let vivacite = 3.2;
    if (this.cadrage === 'epreuve') {
      const n = this.epreuve;
      const pierre = n >= 0 ? this.placePierre(n) : new THREE.Vector2(h.x, h.z - 1.6);
      // De Filou, derrière l'enfant, jusqu'au Chut de l'autre côté de la pierre.
      const c = Math.sign(pierre.x - h.x) || 1;
      const [a, b] = n >= 0 ? [h.x - c * 1.3, pierre.x + c * 1.5] : [h.x - 1.9, h.x + 1.9];
      vise.set((a + b) / 2, h.y + 0.78, (h.z + pierre.y) / 2);
      // On recule d'autant plus que la bande laissée libre est étroite.
      const libre = portrait ? innerWidth : innerWidth * 0.37;
      const ouverture = 2 * Math.tan((camera.fov * Math.PI) / 360);
      recul.set(0.4, 2, Math.min(17, (Math.abs(b - a) * innerHeight) / libre / ouverture));
      // La feuille d'exercice prend le reste de l'écran.
      if (portrait) decale.set(0, 0.3);
      else decale.set(0.31, 0);
      vivacite = 2.4;
    } else if (this.cadrage === 'fete') {
      // Le récit fini, on découvre le grand décor du bout du chemin.
      const large = this.epreuve < 0;
      vise.set(h.x, h.y + (large ? 5.2 : 2.2), h.z - (large ? 12 : 7));
      recul.set(0, large ? 3.6 : 5.2, (portrait ? 21 : 18.5) + (large ? 16 : 0));
      vivacite = 1.3;
    } else if (this.cadrage === 'titre') {
      vise.set(h.x + 0.4, h.y + 1.55, h.z - 2);
      recul.set(0.5, 0.7, portrait ? 9.5 : 8);
      // Le menu tient le milieu : le héros se range sur le bord gauche.
      if (!portrait) decale.set(0.2, 0);
    } else if (this.cadrage === 'atelier') {
      // Le héros en pied ; les palettes prennent la droite, ou le bas.
      vise.set(h.x - 0.35, h.y + 0.62, h.z);
      recul.set(0.2, 0.7, portrait ? 5.4 : 4.4);
      if (portrait) decale.set(0, 0.27);
      else decale.set(0.25, 0);
    } else {
      vise.set(h.x * 0.8 + this.terrain.sentier.x(h.z - 6) * 0.2, h.y + 1.75, h.z - 4);
      recul.set(0.3, 2.5, portrait ? 13.4 : 11.6);
    }
    const k = dt >= 1 ? 1 : amortir(vivacite, dt);
    this.regard.lerp(vise, k);
    const place = vise.clone().add(recul);
    place.y = Math.max(place.y, this.terrain.hauteur(place.x, place.z) + 1.1);
    camera.position.lerp(place, k);
    camera.lookAt(this.regard);
    this.decalage.lerp(decale, k);
    camera.setViewOffset(innerWidth, innerHeight, this.decalage.x * innerWidth, this.decalage.y * innerHeight, innerWidth, innerHeight);
  }

  private eclairer(): void {
    const p = this.regard;
    // Le tapis d'herbe s'étend devant l'enfant, ou autour de lui quand on prend du recul.
    centreHerbe.value.set(p.x, p.z + (this.cadrage === 'fete' && this.epreuve < 0 ? 5 : -11));
    altitudeAir.value = this.enfant.objet.position.y;
    // La carte d'ombre avance par crans entiers, sinon les ombres frémissent.
    const cran = 48 / this.moteur.reglage.ombres;
    const x = Math.round(p.x / cran) * cran;
    const z = Math.round((p.z - 6) / cran) * cran;
    this.soleil.target.position.set(x, p.y, z);
    this.soleil.position.set(x - 17, p.y + 27, z + 13);
  }

  /** Une promenade de révision commence là où se trouve l'enfant. */
  lieuDePromenade(): Lieu {
    const p = this.enfant.objet.position;
    const ouvertes = this.region.quetes.map((q, i) => ({ q, i })).filter(({ q }) => q.ouverte);
    const tri = hasard(1);
    const proche = ouvertes.sort((a, b) => {
      const da = Math.abs(this.placeQuete(a.i).y - p.z);
      const db = Math.abs(this.placeQuete(b.i).y - p.z);
      return da - db || tri() - 0.5;
    })[0];
    return { genre: 'quete', numero: proche?.i ?? 0 };
  }
}
