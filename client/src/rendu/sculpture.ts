/** Assemble des volumes simples et colorés en un seul objet : un seul appel de dessin. */

import * as THREE from 'three/webgpu';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

export interface Pose {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  /** Étirement : un nombre, ou un par axe. */
  e?: number | [number, number, number];
  /** Assombrit le bas du volume, comme une ombre peinte. */
  pied?: number;
  /** Teinte vers laquelle glisse le bas du volume, au lieu de noircir. */
  bas?: THREE.ColorRepresentation;
  /** Déforme un peu les points, pour ôter l'aspect mécanique. */
  bosse?: number;
}

export class Sculpture {
  private readonly morceaux: THREE.BufferGeometry[] = [];

  ajouter(forme: THREE.BufferGeometry, teinte: THREE.ColorRepresentation, pose: Pose = {}): this {
    let g = forme.clone();
    g.deleteAttribute('uv');
    if (pose.bosse) {
      // Souder les sommets donne une surface lisse une fois déformée.
      g.deleteAttribute('normal');
      g = mergeVertices(g, 0.001);
    }
    if (g.index && !pose.bosse) g = g.toNonIndexed();
    let positions = g.getAttribute('position') as THREE.BufferAttribute;
    if (pose.bosse) {
      const v = new THREE.Vector3();
      for (let i = 0; i < positions.count; i++) {
        v.fromBufferAttribute(positions, i);
        const n = Math.sin(v.x * 5.1 + v.z * 3.7) * Math.cos(v.y * 4.3 - v.x * 2.9);
        v.addScaledVector(v.clone().normalize(), n * pose.bosse);
        positions.setXYZ(i, v.x, v.y, v.z);
      }
      g.computeVertexNormals();
      g = g.toNonIndexed();
      positions = g.getAttribute('position') as THREE.BufferAttribute;
    }
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    const couleur = new THREE.Color(teinte);
    const teintes = new Float32Array(positions.count * 3);
    const pied = pose.pied ?? 0.25;
    const fond = pose.bas ? new THREE.Color(pose.bas) : couleur.clone().multiplyScalar(1 - pied);
    const melange = new THREE.Color();
    for (let i = 0; i < positions.count; i++) {
      const h = (positions.getY(i) - min.y) / Math.max(0.0001, max.y - min.y);
      melange.copy(couleur).lerp(fond, (1 - h) ** 1.5).toArray(teintes, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(teintes, 3));
    const e = pose.e ?? 1;
    g.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(pose.x ?? 0, pose.y ?? 0, pose.z ?? 0),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(pose.rx ?? 0, pose.ry ?? 0, pose.rz ?? 0, 'YXZ')),
        Array.isArray(e) ? new THREE.Vector3(...e) : new THREE.Vector3(e, e, e),
      ),
    );
    this.morceaux.push(g);
    return this;
  }

  geometrie(): THREE.BufferGeometry {
    return mergeGeometries(this.morceaux);
  }

  maillage(): THREE.Mesh {
    const m = new THREE.Mesh(this.geometrie(), matierePeinte());
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}

let commune: THREE.MeshLambertNodeMaterial | undefined;

/** La matière des objets sculptés : la couleur vient des sommets. */
export function matierePeinte(): THREE.MeshLambertNodeMaterial {
  commune ??= new THREE.MeshLambertNodeMaterial({ vertexColors: true });
  return commune;
}

export const boite = (l: number, h: number, p: number) => new THREE.BoxGeometry(l, h, p, 2, 2, 2);
export const boule = (r: number, detail = 3) => new THREE.IcosahedronGeometry(r, detail);
export const cylindre = (haut: number, bas: number, h: number, cotes = 14) =>
  new THREE.CylinderGeometry(haut, bas, h, cotes, 3);
/** Une découpe épaisse aux bords adoucis. */
export const extruder = (forme: THREE.Shape, epaisseur: number, biseau: number) =>
  toCreasedNormals(
    new THREE.ExtrudeGeometry(forme, { depth: epaisseur, bevelSize: biseau, bevelThickness: biseau, bevelOffset: -biseau, bevelSegments: 2, curveSegments: 7 }),
    0.9,
  );
export const cone = (r: number, h: number, cotes = 12) => new THREE.ConeGeometry(r, h, cotes, 3);
