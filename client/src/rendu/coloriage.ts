/**
 * Où le monde est-il déjà en couleur ?
 *
 * Chaque lecture réussie fait grandir une tache d'aquarelle autour d'un lieu.
 * Le même calcul sert à la peinture de l'écran et à la végétation, qui pousse
 * quand la couleur arrive.
 */

import * as THREE from 'three/webgpu';
import { Fn, Loop, float, length, min, texture, uniform, uniformArray, vec2, type ShaderNodeObject } from './tsl';
import { textureBruit } from './bruit';

export const NOMBRE_TACHES = 14;
const ABSENTE = -1000;

export const bruit = textureBruit();

const taches = Array.from({ length: NOMBRE_TACHES }, () => new THREE.Vector4(0, 0, ABSENTE, 0));
const tachesU = uniformArray(taches, 'vec4');

/** 0 : ciel de papier blanc, 1 : ciel peint. */
export const cielPeint = uniform(0);

/** Distance au bord de la couleur, en mètres : négative à l'intérieur. */
export const bordCouleur = Fn(([xz]: [ShaderNodeObject]) => {
  const ondulation = texture(bruit, xz.mul(0.045)).level(0).r.sub(0.5).mul(5);
  const detail = texture(bruit, xz.mul(0.21)).level(0).g.sub(0.5).mul(1.4);
  const proche = float(1000).toVar();
  Loop(NOMBRE_TACHES, ({ i }: { i: ShaderNodeObject }) => {
    const t = tachesU.element(i);
    proche.assign(min(proche, length(xz.sub(vec2(t.x, t.y))).sub(t.z)));
  });
  return proche.add(ondulation).add(detail);
});

interface Croissance {
  tache: THREE.Vector4;
  depart: number;
  arrivee: number;
  debut: number;
  duree: number;
  vague: boolean;
}

export class Coloriage {
  private croissances = new Map<number, Croissance>();
  private ciel = { depart: 0, arrivee: 0, debut: 0, duree: 1 };
  private temps = 0;

  /** Remet la page blanche. */
  effacer(): void {
    this.croissances.clear();
    for (const t of taches) t.set(0, 0, ABSENTE, 0);
    this.peindreCiel(0, 0);
  }

  /**
   * Fait grandir (ou pose d'un coup, si `duree` vaut 0) la tache d'un lieu.
   * Une `vague`, elle, part doucement : c'est le spectacle, il faut la voir passer.
   */
  etendre(numero: number, x: number, z: number, rayon: number, duree = 2.4, vague = false): void {
    const tache = taches[numero];
    if (!tache) return;
    const depart = tache.z === ABSENTE ? -3 : tache.z;
    tache.x = x;
    tache.y = z;
    if (duree <= 0) {
      tache.z = rayon;
      this.croissances.delete(numero);
      return;
    }
    tache.z = depart;
    this.croissances.set(numero, { tache, depart, arrivee: rayon, debut: this.temps, duree, vague });
  }

  peindreCiel(valeur: number, duree = 4): void {
    this.ciel = { depart: cielPeint.value as number, arrivee: valeur, debut: this.temps, duree };
    if (duree <= 0) cielPeint.value = valeur;
  }

  /** La couleur a-t-elle atteint ce point ? (sans les ondulations du bord) */
  estColorie(x: number, z: number): boolean {
    return taches.some((t) => Math.hypot(x - t.x, z - t.y) < t.z);
  }

  avancer(dt: number): void {
    this.temps += dt;
    for (const [numero, c] of this.croissances) {
      const p = Math.min(1, (this.temps - c.debut) / c.duree);
      // L'aquarelle file vite puis ralentit en séchant.
      c.tache.z = c.depart + (c.arrivee - c.depart) * (c.vague ? p * p : 1 - (1 - p) ** 3);
      if (p >= 1) this.croissances.delete(numero);
    }
    const { depart, arrivee, debut, duree } = this.ciel;
    if (duree > 0) {
      const p = Math.min(1, (this.temps - debut) / duree);
      cielPeint.value = depart + (arrivee - depart) * p * p * (3 - 2 * p);
    }
  }
}
