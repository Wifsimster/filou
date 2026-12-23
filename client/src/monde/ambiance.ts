/** La vie de l'air (papillons, feuilles, neige…) et les gouttes de peinture. */

import * as THREE from 'three/webgpu';
import { bordCouleur } from '../rendu/coloriage';
import { enCouleur, traitLeger } from '../rendu/peinture';
import { extruder } from '../rendu/sculpture';
import {
  Fn,
  abs,
  cos,
  float,
  hash,
  instanceIndex,
  max,
  mix,
  mod,
  positionGeometry,
  sin,
  smoothstep,
  step,
  time,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  type ShaderNodeObject,
} from '../rendu/tsl';
import type { Air } from './regions';
import { etoile } from './reperes';
import { centreHerbe } from './vegetation';

export const altitudeAir = uniform(0);

interface Vol {
  nombre: number;
  forme: () => THREE.BufferGeometry;
  teintes: [string, string, string];
  /** N'apparaît que là où la couleur est revenue. */
  colorie: boolean;
}

/**
 * Des plumes et des ailes découpées à plat : chaque contour donne des points
 * (écart avec l'axe, avancée, ombre), l'ombre allant de 0 (clair) à 1 (sombre).
 * Avec `miroir`, la même aile pousse de l'autre côté.
 */
function decoupe(contours: { points: [number, number, number][]; miroir?: boolean; y?: number }[]): THREE.BufferGeometry {
  const p: number[] = [];
  const u: number[] = [];
  for (const { points, miroir, y = 0 } of contours) {
    for (const cote of miroir ? [1, -1] : [1]) {
      for (let i = 1; i < points.length - 1; i++) {
        for (const k of [0, i, i + 1]) {
          const [x, z, ombre] = points[k]!;
          p.push(x * cote, y, z);
          u.push(ombre, 0);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
  g.computeVertexNormals();
  return g;
}

/** Une grande aile ronde, une petite, et un corps sombre. */
const papillon = () =>
  decoupe([
    { miroir: true, points: [[0.004, 0.01, 0.15], [0.03, 0.05, 0], [0.075, 0.085, 0.75], [0.105, 0.07, 0.85], [0.105, 0.035, 0.75], [0.07, 0.002, 0.1], [0.004, -0.004, 0.15]] },
    { miroir: true, points: [[0.004, 0.0, 0.15], [0.065, -0.004, 0], [0.085, -0.035, 0.6], [0.065, -0.068, 0.75], [0.035, -0.066, 0.5], [0.004, -0.02, 0.15]] },
    { y: 0.004, points: [[-0.006, -0.05, 1], [-0.008, 0.03, 1], [0, 0.055, 1], [0.008, 0.03, 1], [0.006, -0.05, 1]] },
  ]);

/** Une mouette : corps en fuseau, ailes effilées au bout gris, queue en éventail. */
const mouette = () =>
  decoupe([
    { miroir: true, points: [[0.03, 0.12, 0], [0.24, 0.19, 0.12], [0.36, 0.17, 0.16], [0.36, 0.06, 0.16], [0.2, 0.03, 0.06], [0.03, -0.03, 0]] },
    { miroir: true, points: [[0.36, 0.17, 0.16], [0.54, 0.08, 0.6], [0.68, -0.05, 1], [0.52, 0.01, 0.6], [0.36, 0.06, 0.16]] },
    { y: 0.012, points: [[0, 0.29, 0.1], [0.035, 0.23, 0], [0.055, 0.1, 0], [0.04, -0.08, 0], [0, -0.16, 0], [-0.04, -0.08, 0], [-0.055, 0.1, 0], [-0.035, 0.23, 0]] },
    { points: [[0, -0.1, 0], [0.06, -0.26, 0.1], [0, -0.23, 0.1], [-0.06, -0.26, 0.1]] },
  ]);

/** Une feuille morte, pliée le long de sa nervure. */
function feuille(): THREE.BufferGeometry {
  const g = decoupe([{ miroir: true, points: [[0, 0.1, 0], [0.035, 0.045, 0.1], [0.045, -0.01, 0.2], [0.026, -0.06, 0.3], [0, -0.09, 0.4]] }]);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setY(i, Math.abs(p.getX(i)) * 0.45);
  return g;
}

const VOLS: Record<Air, Vol> = {
  papillons: { nombre: 26, forme: papillon, teintes: ['#f7c948', '#f28a5b', '#ffffff'], colorie: true },
  feuilles: { nombre: 90, forme: feuille, teintes: ['#ec8a3c', '#f4bb4c', '#dd6243'], colorie: true },
  neige: { nombre: 380, forme: () => new THREE.IcosahedronGeometry(0.034, 0), teintes: ['#ffffff', '#ffffff', '#eef4ff'], colorie: false },
  mouettes: { nombre: 14, forme: mouette, teintes: ['#ffffff', '#fdfaf2', '#ffffff'], colorie: false },
  etoiles: { nombre: 120, forme: () => extruder(etoile(0.1, 0.045), 0.012, 0.012), teintes: ['#ffdc7a', '#fff6d8', '#ffc4d6'], colorie: true },
};

export function air(genre: Air): THREE.Mesh {
  const vol = VOLS[genre];
  const etendue = genre === 'mouettes' ? 60 : 34;
  const n = float(instanceIndex);
  const h = (k: number) => hash(n.add(k * 7919));
  const t = time.add(h(9).mul(100));
  const bat = genre === 'papillons' ? sin(t.mul(15)).mul(0.75).add(0.45) : sin(t.mul(4)).mul(0.42).add(0.12);

  let derive: ShaderNodeObject;
  let altitude: ShaderNodeObject;
  if (genre === 'papillons') {
    derive = vec2(sin(t.mul(0.5)).mul(2).add(sin(t.mul(1.7)).mul(0.5)), cos(t.mul(0.43)).mul(2));
    altitude = h(3).mul(1).add(0.7).add(sin(t.mul(2.1)).mul(0.25));
  } else if (genre === 'mouettes') {
    derive = vec2(sin(t.mul(0.16)).mul(12), cos(t.mul(0.16)).mul(12));
    altitude = h(3).mul(5).add(6.5);
  } else {
    // Feuilles, flocons, étincelles : une chute lente, ou une montée.
    const sens = genre === 'etoiles' ? 0.25 : -0.7;
    altitude = mod(h(3).mul(9).add(t.mul(sens).mul(h(4).mul(0.5).add(0.7))), 9).sub(0.3);
    derive = vec2(sin(t.mul(0.8)).mul(0.6).add(t.mul(genre === 'etoiles' ? 0.05 : 0.3)), cos(t.mul(0.6)).mul(0.5));
  }
  const libre = vec2(h(1), h(2)).mul(etendue).add(derive);
  const coin = centreHerbe.sub(etendue / 2);
  const xz = coin.add(mod(libre.sub(coin), etendue));
  const visible = vol.colorie ? smoothstep(0, -2, bordCouleur(xz)) : float(1);

  const matiere = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  matiere.positionNode = Fn(() => {
    const p = positionGeometry.mul(visible).toVar();
    const cap = genre === 'mouettes' ? t.mul(-0.16).add(1.57) : t.mul(0.4).add(h(5).mul(6));
    // Les ailes battent ; les feuilles et les étoiles tournent sur elles-mêmes.
    const large = abs(p.x);
    // Une grande aile plie au poignet : le bout suit avec un temps de retard.
    const pli = genre === 'mouettes' ? max(large.sub(0.3), 0).mul(bat.mul(-0.75).sub(0.1)) : float(0);
    const leve = vec3(p.x.mul(cos(bat)), p.y.add(large.mul(sin(bat))).add(pli), p.z);
    const roule = genre === 'etoiles' ? sin(t.mul(1.3)).mul(0.5) : t.mul(1.6);
    const tourne = vec3(p.x, p.y.mul(cos(roule)).sub(p.z.mul(sin(roule))), p.y.mul(sin(roule)).add(p.z.mul(cos(roule))));
    const q = genre === 'papillons' || genre === 'mouettes' ? leve : tourne;
    return vec3(
      xz.x.add(q.x.mul(cos(cap))).add(q.z.mul(sin(cap))),
      altitudeAir.add(altitude).add(q.y),
      xz.y.sub(q.x.mul(sin(cap))).add(q.z.mul(cos(cap))),
    );
  })() as never;
  const [a, b, c] = vol.teintes.map((x) => uniform(new THREE.Color(x))) as ShaderNodeObject[];
  const choix = varying(h(6));
  // Le bord des ailes est sombre, le bout des plumes est gris.
  const aile = genre === 'neige' || genre === 'etoiles' ? float(1) : uv().x.mul(genre === 'papillons' ? -0.85 : -0.6).add(1);
  matiere.colorNode = mix(mix(a, b, step(0.4, choix)), c, step(0.75, choix)).mul(aile) as never;
  if (genre === 'neige') matiere.mrtNode = traitLeger() as never;
  else matiere.mrtNode = enCouleur(float(genre === 'mouettes' ? 0 : 1)) as never;
  const m = new THREE.Mesh(vol.forme(), matiere);
  m.count = vol.nombre;
  m.frustumCulled = false;
  return m;
}

// ───────────────────────── Gouttes de peinture ─────────────────────────

const GOUTTES = 90;

/** Des gouttes de couleur qui jaillissent quand un mot est lu. */
export class Eclaboussures {
  readonly objet: THREE.InstancedMesh;
  private readonly vies = Array.from({ length: GOUTTES }, () => ({
    p: new THREE.Vector3(),
    v: new THREE.Vector3(),
    r: 0,
    vie: 0,
    sol: 0,
  }));
  private suivante = 0;
  private readonly aide = new THREE.Object3D();
  private readonly teinte = new THREE.Color();

  constructor() {
    const matiere = new THREE.MeshLambertNodeMaterial({ emissive: '#222222' });
    matiere.mrtNode = enCouleur(float(1)) as never;
    this.objet = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), matiere, GOUTTES);
    this.objet.frustumCulled = false;
    this.aide.scale.setScalar(0);
    this.aide.updateMatrix();
    for (let i = 0; i < GOUTTES; i++) {
      this.objet.setMatrixAt(i, this.aide.matrix);
      this.objet.setColorAt(i, this.teinte.set('#ffffff'));
    }
  }

  jaillir(x: number, y: number, z: number, teintes: string[], nombre = 26, force = 1): void {
    for (let i = 0; i < nombre; i++) {
      const n = this.suivante;
      this.suivante = (n + 1) % GOUTTES;
      const g = this.vies[n]!;
      const a = Math.random() * Math.PI * 2;
      const elan = (1 + Math.random() * 2.2) * force;
      g.p.set(x, y, z);
      g.v.set(Math.cos(a) * elan, 3 + Math.random() * 3.4 * force, Math.sin(a) * elan);
      g.r = 0.045 + Math.random() * 0.09;
      g.vie = 1;
      g.sol = y - 0.9;
      this.objet.setColorAt(n, this.teinte.set(teintes[i % teintes.length]!));
    }
    this.objet.instanceColor!.needsUpdate = true;
  }

  avancer(dt: number): void {
    let bouge = false;
    this.vies.forEach((g, i) => {
      if (g.vie <= 0) return;
      bouge = true;
      g.v.y -= 11 * dt;
      g.p.addScaledVector(g.v, dt);
      if (g.p.y < g.sol) {
        g.p.y = g.sol;
        g.v.set(0, 0, 0);
        g.vie -= dt * 2.5;
      } else g.vie -= dt * 0.35;
      const r = g.r * Math.min(1, Math.max(0, g.vie) * 3);
      this.aide.position.copy(g.p);
      this.aide.scale.set(r, r * (1 + Math.min(1, g.v.length() * 0.06)), r);
      this.aide.updateMatrix();
      this.objet.setMatrixAt(i, this.aide.matrix);
    });
    if (bouge) this.objet.instanceMatrix.needsUpdate = true;
  }
}
