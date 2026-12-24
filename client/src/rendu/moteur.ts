/** Le moteur graphique : fenêtre, boucle d'affichage, qualité adaptative. */

import * as THREE from 'three/webgpu';
import { Peinture } from './peinture';

export interface Reglage {
  nom: 'basse' | 'moyenne' | 'haute';
  /** Définition maximale, en pixels réels par pixel d'écran. */
  densite: number;
  echantillons: number;
  ombres: number;
  /** Part de la végétation affichée. */
  vegetation: number;
}

const REGLAGES: Record<Reglage['nom'], Reglage> = {
  basse: { nom: 'basse', densite: 1, echantillons: 0, ombres: 512, vegetation: 0.3 },
  moyenne: { nom: 'moyenne', densite: 1.5, echantillons: 4, ombres: 1024, vegetation: 0.55 },
  haute: { nom: 'haute', densite: 2, echantillons: 4, ombres: 2048, vegetation: 1 },
};

/** La finesse choisie dans les réglages ; l'adresse passe avant, pour les essais. */
const QUALITE = 'filou.qualite';

export type Finesse = Reglage['nom'] | 'auto';

export const finesse = (): Finesse => (localStorage.getItem(QUALITE) as Finesse | null) ?? 'auto';

/** Vaut au prochain chargement de la page. */
export function choisirFinesse(f: Finesse): void {
  if (f === 'auto') localStorage.removeItem(QUALITE);
  else localStorage.setItem(QUALITE, f);
}

function reglageDeDepart(): Reglage {
  const demande = new URLSearchParams(location.search).get('qualite') ?? localStorage.getItem(QUALITE);
  if (demande && demande in REGLAGES) return REGLAGES[demande as Reglage['nom']];
  // Un écran tactile sans souris est une tablette ou un téléphone.
  return matchMedia('(pointer: coarse)').matches ? REGLAGES.moyenne : REGLAGES.haute;
}

/** Définitions essayées tour à tour quand l'appareil ne suit pas. */
const ECHELLES = [1, 0.85, 0.7, 0.58];
const PERIODE_MESURE = 1.5;
const IMAGE_LENTE = 1 / 48;
/** Périodes fluides à observer avant de tenter une image plus fine. */
const PATIENCE = 8;

export type Etape = (dt: number, temps: number) => void;

export class Moteur {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.4, 320);
  readonly reglage = reglageDeDepart();
  /** Images par seconde mesurées, pour la page de test du parent. */
  images = 60;
  /** La carte graphique a été reprise par le système : plus rien ne s'affichera. */
  surPerte = () => {};

  private readonly rendu: THREE.WebGPURenderer;
  private peinture!: Peinture;
  private readonly etapes = new Set<Etape>();
  private dernier = 0;
  private temps = 0;
  private mesure = { duree: 0, images: 0 };
  private echelle = 0;
  /** La meilleure définition que l'appareil ait tenue. */
  private plafond = 0;
  private fluides = 0;
  private repit = 2;
  private enPause = false;

  constructor(private readonly toile: HTMLCanvasElement) {
    const parametres = new URLSearchParams(location.search);
    this.rendu = new THREE.WebGPURenderer({
      canvas: toile,
      antialias: false,
      forceWebGL: parametres.has('webgl'),
      powerPreference: 'high-performance',
    });
    this.rendu.toneMapping = THREE.NoToneMapping;
    this.rendu.shadowMap.enabled = true;
    this.rendu.shadowMap.type = THREE.PCFShadowMap;
  }

  async demarrer(): Promise<void> {
    await this.rendu.init();
    this.rendu.onDeviceLost = () => this.surPerte();
    this.peinture = new Peinture(this.rendu, this.scene, this.camera, this.reglage.echantillons);
    this.ajuster();
    addEventListener('resize', () => this.ajuster());
    this.rendu.setAnimationLoop((t: number) => this.image(t / 1000));
  }

  /** « WebGPU » ou « WebGL 2 ». */
  get technique(): string {
    return (this.rendu.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
  }

  get appels(): number {
    return this.rendu.info.render.drawCalls;
  }

  get triangles(): number {
    return this.rendu.info.render.triangles;
  }

  get definition(): number {
    return ECHELLES[this.echelle] ?? 1;
  }

  chaqueImage(etape: Etape): () => void {
    this.etapes.add(etape);
    return () => this.etapes.delete(etape);
  }

  /** L'espace parent couvre tout l'écran : inutile de dessiner derrière. */
  suspendre(pause: boolean): void {
    this.enPause = pause;
  }

  /** Prépare les shaders à l'avance, pour éviter un à-coup à l'arrivée. */
  async preparer(): Promise<void> {
    await this.peinture.preparer(this.rendu);
  }

  /** Après un chargement, l'à-coup ne dit rien de la puissance de l'appareil. */
  souffler(): void {
    this.repit = 2;
    this.mesure = { duree: 0, images: 0 };
  }

  private ajuster(): void {
    const { innerWidth: l, innerHeight: h } = window;
    this.rendu.setPixelRatio(Math.min(devicePixelRatio, this.reglage.densite));
    this.rendu.setSize(l, h, false);
    this.toile.style.width = `${l}px`;
    this.toile.style.height = `${h}px`;
    this.camera.aspect = l / h;
    // En portrait, on élargit pour garder le chemin et les personnages en vue.
    this.camera.fov = l < h ? 54 : 38;
    this.camera.updateProjectionMatrix();
  }

  private image(maintenant: number): void {
    const ecoule = this.dernier ? maintenant - this.dernier : 0;
    this.dernier = maintenant;
    if (this.enPause) return;
    // Un onglet qui revient au premier plan ne doit pas faire bondir le monde.
    const dt = Math.min(ecoule, 0.05);
    this.temps += dt;
    for (const etape of this.etapes) etape(dt, this.temps);
    this.peinture.rendre();
    this.surveiller(ecoule);
  }

  private surveiller(ecoule: number): void {
    if (this.repit > 0) {
      this.repit -= Math.min(ecoule, 0.1);
      return;
    }
    if (ecoule <= 0 || ecoule > 0.4) return;
    this.mesure.duree += ecoule;
    this.mesure.images++;
    if (this.mesure.duree < PERIODE_MESURE) return;
    const moyenne = this.mesure.duree / this.mesure.images;
    this.images = Math.round(1 / moyenne);
    this.mesure = { duree: 0, images: 0 };
    if (moyenne > IMAGE_LENTE) {
      this.fluides = 0;
      if (this.echelle < ECHELLES.length - 1) this.definir(this.echelle + 1);
      this.plafond = this.echelle;
    } else if (++this.fluides >= PATIENCE && this.echelle > this.plafond) {
      this.fluides = 0;
      this.definir(this.echelle - 1);
    }
  }

  private definir(echelle: number): void {
    this.echelle = echelle;
    this.peinture.echelle = this.definition;
  }
}
