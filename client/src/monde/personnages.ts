/** L'enfant, Filou et les Chuts : modèles, couleurs, animations. */

import * as THREE from 'three/webgpu';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { enCouleur } from '../rendu/peinture';
import { uniform, type ShaderNodeObject } from '../rendu/tsl';

type Teintes = Record<string, string>;

interface Morceau {
  geometrie: THREE.BufferGeometry;
  matiere: string;
}

/** Un modèle découpé en parties mobiles, prêt à être colorié. */
export interface Modele {
  parties: Map<string, { pivot: THREE.Vector3; morceaux: Morceau[] }>;
}

/** À quelle partie mobile appartient chaque objet du fichier. */
const SOUDURES: Record<string, string> = {
  echarpe: 'corps',
  foulard: 'corps',
  joue_g: 'tete',
  joue_d: 'tete',
  sourcil_g: 'tete',
  sourcil_d: 'tete',
  truffe: 'tete',
  oeil_g: 'yeux',
  oeil_d: 'yeux',
  oeil_g_eclat: 'yeux',
  oeil_d_eclat: 'yeux',
  langue: 'bouche',
};

const TEINTES: Teintes = {
  peau: '#f2c6a0',
  cheveux: '#5b3a29',
  tunique: '#3f8f8a',
  pantalon: '#6a6385',
  bottes: '#9a6846',
  echarpe: '#ee6a40',
  oeil: '#2b2530',
  blanc: '#ffffff',
  joue: '#f59b8a',
  bouche: '#a8483f',
  sac: '#d59a58',
  roux: '#f58a3d',
  creme: '#fff3e0',
  brun: '#6d4134',
  nez: '#33262b',
  chut: '#a9b8f0',
  langue: '#ef7f7f',
  semelle: '#5a4034',
  bouton: '#fff3e0',
  lien: '#8a5c3e',
};

/** Une nuance d'une teinte : l'ourlet d'une tunique, le ventre d'un Chut. */
const nuance = (teinte: string, clarte: number) => `#${new THREE.Color(teinte).offsetHSL(0, 0, clarte).getHexString()}`;

const enAttente = new Map<string, Promise<Modele>>();

function charger(nom: string): Promise<Modele> {
  let modele = enAttente.get(nom);
  if (!modele) {
    modele = new GLTFLoader().loadAsync(`/modeles/${nom}.glb`).then((fichier) => decouper(fichier, nom));
    enAttente.set(nom, modele);
  }
  return modele;
}

/** Range les morceaux du fichier par partie mobile. */
export function decouper({ scene, parser }: GLTF, nom: string): Modele {
  scene.updateMatrixWorld(true);
  const parties: Modele['parties'] = new Map();
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    // Un objet à plusieurs matières devient un groupe de morceaux anonymes : son
    // nom est au-dessus. Ses vrais enfants, eux, sont des nœuds du fichier.
    const objet = parser.associations.get(o)?.nodes === undefined ? o.parent! : o;
    let partie = SOUDURES[objet.name] ?? objet.name;
    if (nom === 'chut' && partie === 'tete') partie = 'corps';
    if (nom !== 'chut' && partie === 'bouche') partie = 'tete';
    const geometrie = (o.geometry as THREE.BufferGeometry).clone();
    geometrie.applyMatrix4(o.matrixWorld);
    const matiere = (o.material as THREE.Material).name;
    let p = parties.get(partie);
    if (!p) parties.set(partie, (p = { pivot: new THREE.Vector3(), morceaux: [] }));
    if (objet.name === partie) objet.getWorldPosition(p.pivot);
    if (partie === 'yeux' && objet.name === 'oeil_g') p.pivot.y = objet.getWorldPosition(new THREE.Vector3()).y;
    p.morceaux.push({ geometrie, matiere: `${matiere}|${objet.name}` });
  });
  return { parties };
}

export abstract class Personnage {
  readonly objet = new THREE.Group();
  /** 0 : dessin au crayon hors des zones coloriées ; 1 : toujours en couleur. */
  readonly couleur: ShaderNodeObject = uniform(1);
  /** Vitesse de marche, de 0 à 1. */
  marche = 0;
  protected readonly parties: Record<string, THREE.Object3D> = {};
  private phase = Math.random() * 6;
  private clin = 1 + Math.random() * 3;
  private saut = -1;
  private hauteurSaut = 0.4;

  protected assembler(modele: Modele, teintes: Teintes, garder: (objet: string) => boolean = () => true): void {
    const matiere = new THREE.MeshLambertNodeMaterial({ vertexColors: true });
    matiere.mrtNode = enCouleur(this.couleur) as never;
    for (const [nom, { pivot, morceaux }] of modele.parties) {
      const colories = morceaux
        .filter((m) => garder(m.matiere.split('|')[1]!))
        .map(({ geometrie, matiere: m }) => {
          const nomMatiere = m.split('|')[0]!;
          const g = geometrie.clone();
          const c = new THREE.Color(teintes[nomMatiere] ?? TEINTES[nomMatiere] ?? '#ffffff');
          const n = g.getAttribute('position').count;
          const donnees = new Float32Array(n * 3);
          for (let i = 0; i < n; i++) donnees.set([c.r, c.g, c.b], i * 3);
          g.setAttribute('color', new THREE.BufferAttribute(donnees, 3));
          return g;
        });
      if (!colories.length) continue;
      const g = mergeGeometries(colories);
      g.translate(-pivot.x, -pivot.y, -pivot.z);
      const maille = new THREE.Mesh(g, matiere);
      maille.position.copy(pivot);
      maille.castShadow = nom !== 'yeux' && nom !== 'bouche';
      maille.receiveShadow = nom === 'corps';
      this.parties[nom] = maille;
    }
    // Les yeux et la bouche suivent la tête, ou le corps d'un Chut.
    const tete = this.parties.tete ?? this.parties.corps!;
    for (const [nom, partie] of Object.entries(this.parties)) {
      const porteur = ['yeux', 'bouche', 'oreille_g', 'oreille_d'].includes(nom) ? tete : this.objet;
      if (porteur === tete) partie.position.sub(tete.position);
      porteur.add(partie);
    }
  }

  sauter(hauteur = 0.4): void {
    if (this.saut >= 0) return;
    this.saut = 0;
    this.hauteurSaut = hauteur;
  }

  /** Tourne doucement vers une direction (angle autour de la verticale), sans dépasser `maximum` radians par seconde. */
  tourner(angle: number, dt: number, vivacite = 9, maximum = Infinity): void {
    const ecart = Math.atan2(Math.sin(angle - this.objet.rotation.y), Math.cos(angle - this.objet.rotation.y));
    const pas = ecart * Math.min(1, dt * vivacite);
    this.objet.rotation.y += Math.sign(pas) * Math.min(Math.abs(pas), dt * maximum);
  }

  avancer(dt: number, temps: number): void {
    this.phase += dt * (2 + this.marche * 9);
    this.clin -= dt;
    const yeux = this.parties.yeux;
    if (yeux) yeux.scale.y = this.clin < 0.13 ? 0.12 : 1;
    if (this.clin < 0) this.clin = 1.5 + Math.random() * 4;
    let bond = 0;
    if (this.saut >= 0) {
      this.saut += dt * 2.6;
      bond = Math.max(0, Math.sin(Math.min(1, this.saut) * Math.PI));
      if (this.saut >= 1) this.saut = -1;
    }
    this.animer(dt, temps, this.phase, bond * this.hauteurSaut);
  }

  /**
   * Un battement dont la vitesse change s'ajoute d'image en image, comme `phase`.
   * `Math.sin(temps * vitesse)` sauterait à chaque changement de vitesse, et de plus
   * en plus fort quand la partie dure.
   */
  protected abstract animer(dt: number, temps: number, phase: number, bond: number): void;
}

// ───────────────────────── L'enfant ─────────────────────────

interface Allure {
  coiffure: 1 | 2 | 3;
  teintes: Teintes;
}

/** Les héros au choix. L'identifiant est enregistré dans le profil. */
export const HEROS: Record<string, Allure> = {
  menthe: { coiffure: 1, teintes: { peau: '#f4c9a4', cheveux: '#6b4430', tunique: '#4aa39a', echarpe: '#f0693f' } },
  mirabelle: { coiffure: 2, teintes: { peau: '#f7d3b4', cheveux: '#c9713a', tunique: '#f2b544', echarpe: '#4a8fb8' } },
  cannelle: { coiffure: 3, teintes: { peau: '#9c6644', cheveux: '#33231f', tunique: '#e5674e', echarpe: '#f5c04d' } },
  myrtille: { coiffure: 2, teintes: { peau: '#d9a074', cheveux: '#2c2530', tunique: '#6f74c4', echarpe: '#f28a5b' } },
  tilleul: { coiffure: 1, teintes: { peau: '#f6d0ae', cheveux: '#e4b25c', tunique: '#86a94c', echarpe: '#c65b7c' } },
  prune: { coiffure: 3, teintes: { peau: '#6e4431', cheveux: '#241b1d', tunique: '#b06bb0', echarpe: '#63bfa9' } },
};

export class Enfant extends Personnage {
  /** 1 : le bras levé, au moment de lancer une formule. */
  geste = 0;

  static async creer(avatar: string): Promise<Enfant> {
    const e = new Enfant();
    const allure = HEROS[avatar] ?? HEROS.menthe!;
    const coiffure = `cheveux_${allure.coiffure}`;
    const modele = await charger('enfant');
    // Les coiffures sont soudées à la tête, mais une seule est gardée.
    const parties: Modele['parties'] = new Map(modele.parties);
    const cheveux = parties.get(coiffure)!;
    for (const i of [1, 2, 3]) parties.delete(`cheveux_${i}`);
    const tete = parties.get('tete')!;
    parties.set('tete', { pivot: tete.pivot, morceaux: [...tete.morceaux, ...cheveux.morceaux] });
    const { tunique, cheveux: poils } = allure.teintes as { tunique: string; cheveux: string };
    e.assembler({ parties }, { ...allure.teintes, ourlet: nuance(tunique, -0.13), sourcil: nuance(poils, -0.07) });
    return e;
  }

  protected animer(dt: number, temps: number, phase: number, bond: number): void {
    const { corps, tete, bras_g, bras_d, jambe_g, jambe_d, pan } = this.parties as Record<string, THREE.Object3D>;
    const m = this.marche;
    const pas = Math.sin(phase);
    const souffle = Math.sin(temps * 2) * 0.012;
    const rebond = Math.abs(Math.cos(phase)) * 0.045 * m + bond;
    corps!.position.y = 0.36 + rebond;
    corps!.scale.set(1 - souffle * 0.4, 1 + souffle, 1 - souffle * 0.4);
    corps!.rotation.set(m * 0.1, pas * 0.1 * m, 0);
    tete!.position.y = 0.74 + rebond + souffle * 0.6;
    tete!.rotation.set(-m * 0.04 + Math.sin(temps * 0.7) * 0.03, Math.sin(temps * 0.43) * 0.12 * (1 - m), pas * 0.03 * m);
    jambe_g!.rotation.x = pas * 0.75 * m;
    jambe_d!.rotation.x = -pas * 0.75 * m;
    jambe_g!.position.y = jambe_d!.position.y = 0.29 + bond;
    bras_g!.position.y = bras_d!.position.y = 0.61 + rebond;
    bras_g!.rotation.x = -pas * 0.65 * m - bond * 2;
    bras_d!.rotation.x = pas * 0.65 * m * (1 - this.geste) - this.geste * 2.5 - bond * 2;
    bras_d!.rotation.z = -this.geste * 0.2;
    pan!.position.y = 0.72 + rebond;
    pan!.rotation.x = -m * 0.75 - Math.sin(temps * 5) * 0.08 * (0.4 + m);
    this.geste = Math.max(0, this.geste - dt * 1.1);
  }
}

// ───────────────────────── Filou ─────────────────────────

export class Filou extends Personnage {
  /** Penche la tête, l'air de réfléchir. */
  curieux = 0;
  private penche = 0;
  private battement = 0;

  static async creer(): Promise<Filou> {
    const f = new Filou();
    f.assembler(await charger('filou'), {});
    return f;
  }

  protected animer(dt: number, temps: number, phase: number, bond: number): void {
    const p = this.parties as Record<string, THREE.Object3D>;
    const m = this.marche;
    this.penche += (this.curieux - this.penche) * (1 - Math.exp(-9 * dt));
    this.battement += dt * (3 + m * 4);
    const pas = Math.sin(phase * 1.15);
    const rebond = Math.abs(Math.cos(phase * 1.15)) * 0.04 * m + bond;
    p.corps!.position.y = 0.32 + rebond;
    p.corps!.rotation.x = pas * 0.05 * m;
    p.tete!.position.y = 0.5 + rebond + Math.sin(temps * 2.1) * 0.006;
    p.tete!.rotation.set(Math.sin(temps * 0.9) * 0.05, Math.sin(temps * 0.6) * 0.16 * (1 - m), this.penche * 0.32);
    p.patte_av_g!.rotation.x = p.patte_ar_d!.rotation.x = pas * 0.75 * m;
    p.patte_av_d!.rotation.x = p.patte_ar_g!.rotation.x = -pas * 0.75 * m;
    for (const n of ['patte_av_g', 'patte_av_d', 'patte_ar_g', 'patte_ar_d']) p[n]!.position.y = 0.28 + bond;
    p.queue!.position.y = 0.37 + rebond;
    p.queue!.rotation.set(-0.14 + Math.sin(temps * 1.7) * 0.07 + m * -0.35, 0, Math.sin(this.battement) * (0.2 + m * 0.1));
    // Une oreille frémit de temps en temps.
    const fremit = Math.max(0, Math.sin(temps * 1.3) - 0.93) * 6;
    p.oreille_g!.rotation.z = Math.sin(temps * 38) * fremit * 0.4;
    p.oreille_d!.rotation.z = -0.03 - m * 0.05;
  }
}

// ───────────────────────── Les Chuts ─────────────────────────

const TEINTES_CHUT = ['#f7a8b8', '#ffd166', '#8ecae6', '#b8e0a0', '#cdb4f0', '#ffb385'];

export class Chut extends Personnage {
  /** A-t-il retrouvé sa voix ? */
  libre = false;
  private eveil = 0;
  private battement = 0;

  static async creer(numero: number): Promise<Chut> {
    const c = new Chut();
    const teinte = TEINTES_CHUT[numero % TEINTES_CHUT.length]!;
    c.assembler(await charger('chut'), { chut: teinte, ventre: nuance(teinte, 0.1) });
    c.couleur.value = 0;
    c.parties.bouche!.scale.setScalar(0.001);
    return c;
  }

  liberer(tout_de_suite = false): void {
    this.libre = true;
    if (tout_de_suite) this.eveil = 1;
    else this.sauter(0.7);
  }

  protected animer(dt: number, temps: number, phase: number, bond: number): void {
    const { corps, bouche } = this.parties as Record<string, THREE.Object3D>;
    if (this.libre) this.eveil = Math.min(1, this.eveil + dt * 1.4);
    this.couleur.value = this.eveil;
    // Libre, il chante et se dandine ; silencieux, il se tasse et tremblote.
    const chant = Math.max(0, Math.sin(temps * 5 + phase * 0.1)) * this.eveil;
    bouche!.scale.set(this.eveil * (0.9 + chant * 0.2) + 0.001, this.eveil * (0.55 + chant * 0.75) + 0.001, 1);
    this.battement += dt * (2.4 + this.eveil * 2.6);
    const elan = Math.sin(this.battement + phase * 0.02);
    const ecrase = elan * (0.025 + this.eveil * 0.04) - (1 - this.eveil) * 0.06 + bond * 0.25;
    corps!.scale.set(1 - ecrase * 0.6, 1 + ecrase, 1 - ecrase * 0.6);
    corps!.position.y = bond + Math.max(0, elan) * 0.05 * this.eveil;
    corps!.rotation.z = Math.sin(temps * 2.5) * 0.1 * this.eveil;
  }
}
