/** La vie de l'air (papillons, feuilles, neige…) et les gouttes de peinture. */

import * as THREE from 'three/webgpu';
import { bordCouleur } from '../rendu/coloriage';
import { enCouleur } from '../rendu/peinture';
import {
  Fn,
  abs,
  cos,
  float,
  hash,
  instanceIndex,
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
import { centreHerbe } from './vegetation';

export const altitudeAir = uniform(0);

interface Vol {
  nombre: number;
  forme: () => THREE.BufferGeometry;
  teintes: [string, string, string];
  /** N'apparaît que là où la couleur est revenue. */
  colorie: boolean;
}

/** Deux ailes reliées par le milieu. */
function ailes(large: number, long: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const p = [0, 0, -long, large, 0.0, -long * 1.2, 0, 0, long, large * 0.8, 0, long, 0, 0, -long, -large, 0, -long * 1.2, 0, 0, long, -large * 0.8, 0, long];
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0, 0, 1, 1, 1], 2));
  g.setIndex([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6]);
  g.computeVertexNormals();
  return g;
}

const VOLS: Record<Air, Vol> = {
  papillons: { nombre: 26, forme: () => ailes(0.13, 0.075), teintes: ['#f7c948', '#f28a5b', '#ffffff'], colorie: true },
  feuilles: { nombre: 90, forme: () => new THREE.CircleGeometry(0.075, 5).scale(0.7, 1.3, 1), teintes: ['#ec8a3c', '#f4bb4c', '#dd6243'], colorie: true },
  neige: { nombre: 380, forme: () => new THREE.IcosahedronGeometry(0.034, 0), teintes: ['#ffffff', '#ffffff', '#eef4ff'], colorie: false },
  mouettes: { nombre: 14, forme: () => ailes(0.52, 0.1), teintes: ['#ffffff', '#fdfaf2', '#ffffff'], colorie: false },
  etoiles: { nombre: 120, forme: () => new THREE.OctahedronGeometry(0.055, 0), teintes: ['#ffe9a8', '#ffffff', '#ffd0dd'], colorie: true },
};

export function air(genre: Air): THREE.Mesh {
  const vol = VOLS[genre];
  const etendue = genre === 'mouettes' ? 60 : 34;
  const n = float(instanceIndex);
  const h = (k: number) => hash(n.add(k * 7919));
  const t = time.add(h(9).mul(100));
  const bat = genre === 'papillons' ? sin(t.mul(17)).mul(0.9) : sin(t.mul(4)).mul(0.45);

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
    const leve = vec3(p.x, p.y.add(abs(p.x).mul(bat)), p.z);
    const roule = t.mul(1.6);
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
  const aile = genre === 'papillons' ? smoothstep(0.75, 1, uv().x).mul(-0.75).add(1) : float(1);
  matiere.colorNode = mix(mix(a, b, step(0.4, choix)), c, step(0.75, choix)).mul(aile) as never;
  if (genre !== 'neige') matiere.mrtNode = enCouleur(float(genre === 'mouettes' ? 0 : 1)) as never;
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
