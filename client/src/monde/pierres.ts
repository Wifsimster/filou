/** Les pierres de son : une par quête, gravée des lettres à découvrir. */

import * as THREE from 'three/webgpu';
import { enCouleur } from '../rendu/peinture';
import { Sculpture, boule, extruder, matierePeinte } from '../rendu/sculpture';
import { float, sin, time, uniform, uv, vec3, smoothstep, length, atan, step } from '../rendu/tsl';
import type { Terrain } from './terrain';

/** Où flottent les lettres, juste devant la plaque. */
const AVANT = 0.34;

export type EtatPierre = 'fermee' | 'ouverte' | 'faite';

const TEINTES: Record<EtatPierre, string> = { fermee: '#8d8791', ouverte: '#ff8a3c', faite: '#2f9c8f' };

function gravure(lettres: string[]): THREE.CanvasTexture {
  const toile = document.createElement('canvas');
  toile.width = 320;
  toile.height = 256;
  const c = toile.getContext('2d')!;
  const texte = lettres.join('  ');
  let taille = 210;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  do {
    c.font = `700 ${taille}px Andika, sans-serif`;
    taille -= 8;
  } while (c.measureText(texte).width > 290 && taille > 40);
  c.fillStyle = '#fff';
  // Au milieu de la plaque, que les lettres montent ou descendent.
  const m = c.measureText(texte);
  c.fillText(texte, 160, 128 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  const t = new THREE.CanvasTexture(toile);
  t.anisotropy = 4;
  return t;
}

/** Le bord d'un gros galet dressé : ni rond, ni carré, jamais symétrique. */
function bord(a: number, taille = 1): THREE.Vector2 {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const carre = (Math.abs(c) ** 2.7 + Math.abs(s) ** 2.7) ** (-1 / 2.7);
  const bosse = 1 + Math.sin(a * 2 + 0.6) * 0.035 + Math.sin(a * 3 + 2) * 0.03;
  return new THREE.Vector2(c * carre * bosse * 0.77 * taille, 0.66 + s * carre * bosse * 0.7 * taille);
}

const tour = (de: number, a: number, pas: number, taille?: number) =>
  Array.from({ length: pas + 1 }, (_, i) => bord(de + ((a - de) * i) / pas, taille));

/** La pierre, sa face polie, ce qui a poussé dessus et les cailloux du pied. */
function sculpter(coiffe: string): THREE.BufferGeometry {
  // La mousse, ou la neige, coiffe le galet et dégouline sur sa face.
  const [gauche, droite] = [2.75, 0.62];
  const gouttes = Array.from({ length: 25 }, (_, i) => {
    const t = i / 24;
    return bord(droite + (gauche - droite) * t, 0.86 - Math.abs(Math.sin(t * 13)) * 0.09 - Math.sin(t * Math.PI) * 0.03);
  });
  const chapeau = new THREE.Shape([...gouttes, ...tour(gauche, droite, 24, 1.05)]);
  const s = new Sculpture()
    .ajouter(extruder(new THREE.Shape(tour(0, Math.PI * 2, 40).slice(0, -1)), 0.36, 0.11), '#c3bab6', { z: -0.18, pied: 0.36 })
    .ajouter(extruder(new THREE.Shape(tour(0, Math.PI * 2, 40, 0.8).slice(0, -1)), 0.03, 0.02), '#efe8dd', { z: 0.265, pied: 0.1 })
    .ajouter(extruder(chapeau, 0.44, 0.05), coiffe, { z: -0.2, pied: 0.25 });
  const cailloux = [
    [-0.78, 0.14, 0.24, '#b5ada9', 0.9],
    [-0.52, 0.35, 0.13, '#cfc7c1', 0.8],
    [0.68, 0.24, 0.19, '#c2bab5', 0.75],
    [0.89, 0.06, 0.12, '#b5ada9', 0.85],
    [0.36, 0.36, 0.08, '#d6cec8', 0.8],
  ] as const;
  cailloux.forEach(([x, z, r, teinte, plat], i) =>
    s.ajouter(boule(r, 3), teinte, { x, y: r * 0.4, z, ry: i * 1.7, e: [1.15, plat, 1], bosse: r * 0.16, pied: 0.35 }),
  );
  return s.geometrie();
}

export class Pierres {
  readonly objet = new THREE.Group();
  private readonly gravures: THREE.Mesh[] = [];
  private readonly anneau: THREE.Mesh;

  constructor(
    private readonly terrain: Terrain,
    private readonly lieux: THREE.Vector2[],
    lettres: string[][],
    coiffe: string,
  ) {
    const blocs = new THREE.InstancedMesh(sculpter(coiffe), matierePeinte(), lieux.length);
    blocs.castShadow = blocs.receiveShadow = true;
    blocs.frustumCulled = false;
    const plan = new THREE.PlaneGeometry(1.12, 0.9);
    lieux.forEach((l, i) => {
      const y = terrain.hauteur(l.x, l.y);
      blocs.setMatrixAt(i, new THREE.Matrix4().makeTranslation(l.x, y - 0.05, l.y));
      const matiere = new THREE.MeshBasicNodeMaterial({ alphaMap: gravure(lettres[i] ?? []), alphaTest: 0.45 });
      matiere.mrtNode = enCouleur(float(1)) as never;
      const g = new THREE.Mesh(plan, matiere);
      g.position.set(l.x, y + 0.6, l.y + AVANT);
      this.gravures.push(g);
      this.objet.add(g);
    });

    // Un anneau de lumière tourne autour de la prochaine quête.
    const lueur = new THREE.MeshBasicNodeMaterial();
    const p = uv().sub(0.5).mul(2);
    const r = length(p);
    const tirets = step(0, sin(atan(p.y, p.x).mul(9).add(time.mul(2))));
    lueur.maskNode = smoothstep(0.78, 0.8, r).mul(smoothstep(0.93, 0.91, r)).mul(tirets).greaterThan(0.5) as never;
    lueur.colorNode = vec3(uniform(new THREE.Color('#ffb03a'))) as never;
    lueur.mrtNode = enCouleur(float(1)) as never;
    this.anneau = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6).rotateX(-Math.PI / 2), lueur);
    this.anneau.visible = false;
    this.objet.add(blocs, this.anneau);
  }

  etat(numero: number, etat: EtatPierre): void {
    const g = this.gravures[numero];
    if (!g) return;
    g.visible = etat !== 'fermee';
    (g.material as THREE.MeshBasicNodeMaterial).color.set(TEINTES[etat]);
  }

  /** Montre où aller. `null` : nulle part. */
  signaler(point: THREE.Vector2 | null): void {
    this.anneau.visible = point !== null;
    if (point) this.anneau.position.set(point.x, this.terrain.hauteur(point.x, point.y) + 0.07, point.y);
  }

  avancer(temps: number): void {
    this.anneau.scale.setScalar(1 + Math.sin(temps * 3) * 0.05);
    this.gravures.forEach((g, i) => {
      const l = this.lieux[i]!;
      g.position.z = l.y + AVANT + Math.sin(temps * 2 + i) * 0.008;
    });
  }
}
