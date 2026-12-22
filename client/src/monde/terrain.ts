/** Le sentier et le sol d'une région. */

import * as THREE from 'three/webgpu';
import { bruit2d, fractal } from '../rendu/bruit';
import { positionWorld, texture, vec2, type ShaderNodeObject } from '../rendu/tsl';
import type { Lieu, Region } from './regions';

/** Mètres entre deux quêtes. */
const PAS = 11;
const LARGEUR = 104;
const MARGE_AVANT = 26;
const MARGE_ARRIERE = 66;

export class Sentier {
  readonly etapes: THREE.Vector2[] = [];
  readonly longueur: number;
  private readonly points: THREE.Vector2[];

  /** Un lieu de départ, un par quête, puis celui du grand récit. */
  constructor(quetes: number, phase: number) {
    for (let k = 0; k <= quetes + 1; k++) {
      const x = k === 0 ? 0 : Math.sin(k * 1.3 + phase) * 6.5 + Math.sin(k * 0.55 + phase * 2) * 3;
      this.etapes.push(new THREE.Vector2(x, -k * PAS));
    }
    this.longueur = (quetes + 1) * PAS;
    const debut = new THREE.Vector2(this.etapes[0]!.x, MARGE_AVANT);
    const courbe = new THREE.SplineCurve([debut, ...this.etapes]);
    this.points = courbe.getPoints(this.etapes.length * 20);
  }

  /** Où passe le sentier à cette profondeur. */
  x(z: number): number {
    const p = this.points;
    let i = p.findIndex((q) => q.y <= z);
    if (i < 0) i = p.length - 1;
    if (i === 0) return p[0]!.x;
    const [a, b] = [p[i - 1]!, p[i]!];
    const f = (a.y - z) / (a.y - b.y || 1);
    return a.x + (b.x - a.x) * Math.min(1, Math.max(0, f));
  }

  /** Le point du sentier le plus proche. */
  proche(x: number, z: number): { d: number; cote: number; t: number; x: number; z: number } {
    let mieux = Infinity;
    let point = this.points[0]!;
    for (const p of this.points) {
      const d = (p.x - x) ** 2 + (p.y - z) ** 2;
      if (d < mieux) {
        mieux = d;
        point = p;
      }
    }
    const t = Math.min(1, Math.max(0, -point.y / this.longueur));
    const cote = Math.min(1, Math.max(-1, (x - point.x) / 5));
    return { d: Math.sqrt(mieux), cote: cote * (1.5 - 0.5 * cote * cote), t, x: point.x, z: point.y };
  }
}

export class Terrain {
  readonly maillage: THREE.Mesh;
  /** Altitude, densité d'herbe, densité de fleurs, distance au sentier. */
  readonly carteRelief: THREE.DataTexture;
  readonly carteCouleur: THREE.DataTexture;
  readonly x0 = -LARGEUR / 2;
  readonly z0: number;
  readonly profondeur: number;
  private readonly nx = LARGEUR + 1;
  private readonly nz: number;
  private readonly altitudes: Float32Array;
  private readonly lieux: Lieu[] = [];

  constructor(
    readonly region: Region,
    readonly sentier: Sentier,
  ) {
    this.z0 = -(sentier.longueur + MARGE_ARRIERE);
    this.profondeur = Math.round(MARGE_AVANT + sentier.longueur + MARGE_ARRIERE);
    this.nz = this.profondeur + 1;
    this.altitudes = new Float32Array(this.nx * this.nz);
    for (let j = 0; j < this.nz; j++) {
      for (let i = 0; i < this.nx; i++) {
        const x = this.x0 + i;
        const z = this.z0 + j;
        const p = sentier.proche(x, z);
        const lieu: Lieu = { x, z, d: p.d, cote: p.cote, t: p.t };
        this.lieux.push(lieu);
        const pres = Math.min(1, Math.max(0, (p.d - 3) / 9));
        const melange = pres * pres * (3 - 2 * pres);
        const creux = p.d < 2 ? -0.06 : 0;
        this.altitudes[j * this.nx + i] = region.pente(p.t) + creux + region.relief(lieu) * melange;
      }
    }
    this.carteRelief = this.peindreRelief();
    this.carteCouleur = this.peindreCouleur();
    this.maillage = this.mailler();
  }

  hauteur(x: number, z: number): number {
    return this.lire(x, z, (n) => this.altitudes[n]!);
  }

  /** Distance au sentier. */
  distance(x: number, z: number): number {
    return this.lire(x, z, (n) => this.lieux[n]!.d);
  }

  /** Valeur entre quatre points de la grille. */
  private lire(x: number, z: number, valeur: (n: number) => number): number {
    const u = Math.min(this.nx - 1.001, Math.max(0, x - this.x0));
    const v = Math.min(this.nz - 1.001, Math.max(0, z - this.z0));
    const n = Math.floor(v) * this.nx + Math.floor(u);
    const fu = u % 1;
    const fv = v % 1;
    const haut = valeur(n) * (1 - fu) + valeur(n + 1) * fu;
    const bas = valeur(n + this.nx) * (1 - fu) + valeur(n + this.nx + 1) * fu;
    return haut * (1 - fv) + bas * fv;
  }

  private lieu(x: number, z: number): Lieu {
    const i = Math.min(this.nx - 1, Math.max(0, Math.round(x - this.x0)));
    const j = Math.min(this.nz - 1, Math.max(0, Math.round(z - this.z0)));
    return this.lieux[j * this.nx + i]!;
  }

  /** De 0 (plat) à plus de 1 (falaise). */
  raideur(x: number, z: number): number {
    const dx = this.hauteur(x + 0.8, z) - this.hauteur(x - 0.8, z);
    const dz = this.hauteur(x, z + 0.8) - this.hauteur(x, z - 0.8);
    return Math.hypot(dx, dz) / 1.6;
  }

  /** Coordonnées de texture d'un point du monde, dans un shader. */
  readonly uvCarte = (xz: ShaderNodeObject): ShaderNodeObject =>
    xz.sub(vec2(this.x0 - 0.5, this.z0 - 0.5)).div(vec2(this.nx, this.nz));

  liberer(): void {
    this.maillage.geometry.dispose();
    (this.maillage.material as THREE.Material).dispose();
    this.carteRelief.dispose();
    this.carteCouleur.dispose();
  }

  private densiteHerbe(l: Lieu): number {
    if (l.d < 1.2) return 0;
    const h = this.altitudes[Math.round(l.z - this.z0) * this.nx + Math.round(l.x - this.x0)]!;
    if (this.region.sol?.(l, h, this.raideur(l.x, l.z))) return 0;
    const touffes = fractal(l.x * 0.13, l.z * 0.13, 3, 41);
    return this.region.herbe * (0.35 + touffes * 1.1);
  }

  private peindreRelief(): THREE.DataTexture {
    const demi = THREE.DataUtils.toHalfFloat;
    const donnees = new Uint16Array(this.lieux.length * 4);
    this.lieux.forEach((l, i) => {
      const herbe = this.densiteHerbe(l);
      const parterre = Math.max(0, bruit2d(l.x * 0.17 + 50, l.z * 0.17, 77) * 1.7 - 0.7);
      donnees.set([demi(this.altitudes[i]!), demi(herbe), demi(herbe > 0 ? parterre * this.region.fleurs : 0), demi(Math.min(l.d, 50))], i * 4);
    });
    const t = new THREE.DataTexture(donnees, this.nx, this.nz, THREE.RGBAFormat, THREE.HalfFloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }

  /** La couleur du sol, au quart de mètre : herbe, sentier, sable, neige. */
  private peindreCouleur(): THREE.DataTexture {
    const finesse = 4;
    const l = this.nx * finesse;
    const h = this.nz * finesse;
    const octets = new Uint8Array(l * h * 4);
    const p = this.region.palette;
    const [sombre, clair] = p.herbe.map((c) => new THREE.Color(c)) as [THREE.Color, THREE.Color];
    const chemin = new THREE.Color(p.chemin);
    const terre = new THREE.Color(p.terre);
    const teinte = new THREE.Color();
    const autre = new THREE.Color();
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < l; i++) {
        const x = this.x0 - 0.5 + (i + 0.5) / finesse;
        const z = this.z0 - 0.5 + (j + 0.5) / finesse;
        const d = this.distance(x, z);
        const altitude = this.hauteur(x, z);
        const grand = fractal(x * 0.06, z * 0.06, 3, 3);
        const petit = fractal(x * 0.45, z * 0.45, 2, 8);
        teinte.copy(sombre).lerp(clair, Math.min(1, Math.max(0, grand * 1.7 - 0.35 + (petit - 0.5) * 0.5)));
        const special = this.region.sol?.({ ...this.lieu(x, z), x, z, d }, altitude, this.raideur(x, z));
        if (special) teinte.set(special).multiplyScalar(0.94 + petit * 0.1);
        // Le sentier a un bord irrégulier, ourlé de terre.
        const bord = d + (petit - 0.5) * 1.5;
        if (bord < 2) teinte.lerp(terre, Math.min(1, (2 - bord) / 0.4) * 0.6);
        if (bord < 1.7) teinte.lerp(autre.copy(chemin).multiplyScalar(0.92 + petit * 0.14), Math.min(1, (1.7 - bord) / 0.45));
        const n = (j * l + i) * 4;
        teinte.convertLinearToSRGB();
        octets[n] = Math.min(255, teinte.r * 255);
        octets[n + 1] = Math.min(255, teinte.g * 255);
        octets[n + 2] = Math.min(255, teinte.b * 255);
        octets[n + 3] = 255;
      }
    }
    const t = new THREE.DataTexture(octets, l, h);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  }

  private mailler(): THREE.Mesh {
    const g = new THREE.PlaneGeometry(this.nx - 1, this.nz - 1, this.nx - 1, this.nz - 1);
    g.rotateX(-Math.PI / 2);
    g.translate(this.x0 + (this.nx - 1) / 2, 0, this.z0 + (this.nz - 1) / 2);
    const positions = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < positions.count; i++) positions.setY(i, this.altitudes[i]!);
    g.computeVertexNormals();
    const matiere = new THREE.MeshLambertNodeMaterial();
    matiere.colorNode = texture(this.carteCouleur, this.uvCarte(positionWorld.xz)) as never;
    const m = new THREE.Mesh(g, matiere);
    m.receiveShadow = true;
    return m;
  }
}
