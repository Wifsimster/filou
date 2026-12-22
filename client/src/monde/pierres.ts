/** Les pierres de son : une par quête, gravée des lettres à découvrir. */

import * as THREE from 'three/webgpu';
import { enCouleur } from '../rendu/peinture';
import { Sculpture, boite, boule, matierePeinte } from '../rendu/sculpture';
import { float, sin, time, uniform, uv, vec3, smoothstep, length, atan, step } from '../rendu/tsl';
import type { Terrain } from './terrain';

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
  // Centré sur la hauteur des petites lettres, et non sur leurs jambages.
  c.fillText(texte, 160, 128 + taille * 0.28);
  const t = new THREE.CanvasTexture(toile);
  t.anisotropy = 4;
  return t;
}

export class Pierres {
  readonly objet = new THREE.Group();
  private readonly gravures: THREE.Mesh[] = [];
  private readonly anneau: THREE.Mesh;

  constructor(
    private readonly terrain: Terrain,
    private readonly lieux: THREE.Vector2[],
    lettres: string[][],
  ) {
    const bloc = new Sculpture()
      .ajouter(boite(1.35, 1.5, 0.42), '#d3cbc6', { y: 0.68, bosse: 0.07, pied: 0.35 })
      .ajouter(boule(0.3, 2), '#b9b2ae', { x: -0.68, y: 0.1, z: 0.1, bosse: 0.05, pied: 0.3 })
      .ajouter(boule(0.23, 2), '#c6bfba', { x: 0.7, y: 0.08, z: 0.18, bosse: 0.04, pied: 0.3 })
      .geometrie();
    const blocs = new THREE.InstancedMesh(bloc, matierePeinte(), lieux.length);
    blocs.castShadow = blocs.receiveShadow = true;
    blocs.frustumCulled = false;
    const plan = new THREE.PlaneGeometry(1.12, 0.9);
    lieux.forEach((l, i) => {
      const y = terrain.hauteur(l.x, l.y);
      blocs.setMatrixAt(i, new THREE.Matrix4().makeTranslation(l.x, y - 0.05, l.y));
      const matiere = new THREE.MeshBasicNodeMaterial({ alphaMap: gravure(lettres[i] ?? []), alphaTest: 0.45 });
      matiere.mrtNode = enCouleur(float(1)) as never;
      const g = new THREE.Mesh(plan, matiere);
      g.position.set(l.x, y + 0.76, l.y + 0.33);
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
      g.position.z = l.y + 0.33 + Math.sin(temps * 2 + i) * 0.015;
    });
  }
}
