/** Ce qui rend chaque région reconnaissable de loin : moulin, arbre géant, phare… */

import * as THREE from 'three/webgpu';
import { fractal, hasard } from '../rendu/bruit';
import { bruit } from '../rendu/coloriage';
import { Sculpture, boite, boule, cone, cylindre, matierePeinte } from '../rendu/sculpture';
import { abs, fract, mix, positionWorld, saturate, sin, smoothstep, step, texture, time, vec2, vec3 } from '../rendu/tsl';
import type { Region } from './regions';
import type { Terrain } from './terrain';
import { feuillageGeant, semer } from './vegetation';

export interface Decor {
  objets: THREE.Object3D[];
  animer?(dt: number, temps: number): void;
}

/** Un décor posé au bout du sentier, derrière le grand livre. */
function poser(terrain: Terrain, objet: THREE.Object3D, dx: number, dz: number, echelle = 1, enfonce = 0.2): THREE.Object3D {
  const fin = terrain.sentier.etapes.at(-1)!;
  const x = fin.x + dx;
  const z = fin.y + dz;
  objet.position.set(x, terrain.hauteur(x, z) - enfonce, z);
  objet.scale.setScalar(echelle);
  return objet;
}

function paquet(g: THREE.BufferGeometry, poses: THREE.Matrix4[]): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(g, matierePeinte(), poses.length);
  poses.forEach((p, i) => m.setMatrixAt(i, p));
  m.castShadow = m.receiveShadow = true;
  m.frustumCulled = false;
  return m;
}

const pose = (x: number, y: number, z: number, ry = 0, e = 1) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry),
    new THREE.Vector3(e, e, e),
  );

// ───────────────────────── La prairie ─────────────────────────

function prairie(terrain: Terrain): Decor {
  const tour = new Sculpture()
    .ajouter(cylindre(1.35, 2.1, 5.6, 16), '#fbf0d9', { y: 2.8, pied: 0.3 })
    .ajouter(cylindre(2.15, 2.25, 0.5, 16), '#c9b8a2', { y: 0.25 })
    .ajouter(cone(1.75, 1.9, 16), '#d9694a', { y: 6.5, pied: 0.4 })
    .ajouter(boite(0.95, 1.7, 0.3), '#8a5a3c', { y: 0.95, z: 1.98 })
    .ajouter(boite(1.2, 0.18, 0.36), '#a9734d', { y: 1.86, z: 1.98 })
    .ajouter(cylindre(0.3, 0.3, 0.2, 14), '#6fa8c7', { y: 3.5, z: 1.67, rx: Math.PI / 2, pied: 0 })
    .ajouter(cylindre(0.16, 0.16, 1, 8), '#7a4f35', { y: 5.4, z: 1.55, rx: Math.PI / 2 })
    .maillage();
  const ailes = new Sculpture().ajouter(boule(0.27, 2), '#a9734d', {});
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const place = (long: number, travers: number) => ({
      x: Math.cos(a) * long - Math.sin(a) * travers,
      y: Math.sin(a) * long + Math.cos(a) * travers,
      rz: a,
      pied: 0,
    });
    ailes.ajouter(boite(3.5, 0.13, 0.1), '#8a5a3c', place(1.75, 0));
    ailes.ajouter(boite(2.6, 0.85, 0.04), '#fff6e2', { ...place(2.05, 0.5), z: 0.03 });
    for (let b = 0; b < 5; b++) ailes.ajouter(boite(0.06, 0.9, 0.07), '#a9734d', { ...place(0.85 + b * 0.6, 0.5), z: 0.05 });
  }
  const helice = ailes.maillage();
  helice.position.set(0, 5.4, 2.1);
  const moulin = new THREE.Group().add(tour, helice);
  moulin.rotation.y = -0.25;

  // Une barrière longe le sentier par endroits.
  const barriere = new Sculpture()
    .ajouter(cylindre(0.06, 0.075, 0.95, 7), '#b98a60', { x: -0.95, y: 0.4 })
    .ajouter(cylindre(0.06, 0.075, 0.95, 7), '#b98a60', { x: 0.95, y: 0.4 })
    .ajouter(boite(2.1, 0.1, 0.06), '#cfa074', { y: 0.68, rz: 0.03 })
    .ajouter(boite(2.1, 0.1, 0.06), '#cfa074', { y: 0.38, rz: -0.02 })
    .geometrie();
  const poses: THREE.Matrix4[] = [];
  for (let i = 0; i < 34; i++) {
    if (fractal(i * 0.21, 3, 2, 9) < 0.5) continue;
    const z = 4 - i * 2.1;
    const p = terrain.sentier.proche(0, z);
    const q = terrain.sentier.proche(0, z - 2);
    const x = p.x - 3.1;
    poses.push(pose(x, terrain.hauteur(x, z), z, Math.atan2(-(q.z - p.z), q.x - p.x)));
  }
  const botte = new Sculpture()
    .ajouter(cylindre(0.8, 0.8, 1.1, 18), '#ecc964', { y: 0.75, rx: Math.PI / 2, rz: 0.2, pied: 0.2 })
    .geometrie();
  const bottes = semer(terrain, 9, hasard(77), { min: 6, max: 22, ecart: 7, raide: 0.3 });
  return {
    objets: [
      poser(terrain, moulin, 2.5, -17, 1.35),
      paquet(barriere, poses),
      paquet(botte, bottes.map((b) => pose(b.x, terrain.hauteur(b.x, b.z), b.z, b.a))),
    ],
    animer: (dt) => (helice.rotation.z -= dt * 0.7),
  };
}

// ───────────────────────── La forêt ─────────────────────────

function champignon(teinte: string): THREE.BufferGeometry {
  const s = new Sculpture()
    .ajouter(cylindre(0.09, 0.13, 0.42, 9), '#fff4e2', { y: 0.2 })
    .ajouter(new THREE.SphereGeometry(0.34, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), teinte, { y: 0.36, e: [1, 0.8, 1], pied: 0.35 });
  for (const [a, h] of [[0.4, 0.72], [1.7, 0.6], [2.9, 0.75], [4.1, 0.58], [5.3, 0.7]] as const) {
    const r = Math.cos(h) * 0.33;
    s.ajouter(boule(0.05, 1), '#fffaf0', { x: Math.cos(a) * r, y: 0.36 + Math.sin(h) * 0.265, z: Math.sin(a) * r, pied: 0 });
  }
  return s.geometrie();
}

function foret(terrain: Terrain): Decor {
  const s = new Sculpture()
    .ajouter(cylindre(1.5, 2.5, 8.5, 18), '#9a6a50', { y: 4, bosse: 0.16, pied: 0.4 })
    .ajouter(boite(1.25, 2, 0.6), '#6b402c', { y: 1, z: 2.18, rx: -0.1 })
    .ajouter(new THREE.CylinderGeometry(0.62, 0.62, 0.6, 18), '#6b402c', { y: 1.95, z: 2.08, rx: Math.PI / 2 - 0.1 })
    .ajouter(boule(0.09, 2), '#f4c44e', { x: 0.36, y: 1.05, z: 2.54 })
    .ajouter(new THREE.CylinderGeometry(0.5, 0.5, 0.3, 18), '#ffd97a', { x: -0.35, y: 4.6, z: 1.95, rx: Math.PI / 2, pied: 0 })
    .ajouter(new THREE.TorusGeometry(0.52, 0.1, 8, 20), '#6b402c', { x: -0.35, y: 4.6, z: 2.08, pied: 0 });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.5;
    if (Math.abs(a - Math.PI / 2) < 0.4) continue;
    s.ajouter(cone(0.6, 3.4, 9), '#8a5d47', { x: Math.cos(a) * 2.6, y: 0.4, z: Math.sin(a) * 2.6, ry: -a, rz: 1.15, bosse: 0.05 });
  }
  for (const [x, rz] of [[1.9, -0.9], [-1.9, 0.85]] as const) {
    s.ajouter(cylindre(0.4, 0.75, 4, 10), '#9a6a50', { x, y: 8.6, rz, bosse: 0.06 });
  }
  const geant = new THREE.Group().add(s.maillage(), feuillageGeant(terrain.region.palette.feuillages[1]!));
  const r = hasard(3);
  const rouges = semer(terrain, 46, r, { min: 2.4, max: 20, ecart: 1.6 });
  const bruns = semer(terrain, 30, r, { min: 2.4, max: 20, ecart: 1.4 }, rouges);
  const poses = (l: typeof rouges, e: number) => l.map((p) => pose(p.x, terrain.hauteur(p.x, p.z), p.z, p.a, p.e * e));
  return {
    objets: [
      poser(terrain, geant, 1, -18, 1.25),
      paquet(champignon('#e05a45'), poses(rouges, 0.85)),
      paquet(champignon('#d99b5b'), poses(bruns, 0.62)),
    ],
  };
}

// ───────────────────────── La montagne ─────────────────────────

function pic(r: number, h: number): THREE.Object3D {
  const s = new Sculpture()
    .ajouter(cone(r, h, 9), '#a9a4bd', { y: h / 2, bosse: r * 0.07, pied: 0.25 })
    .ajouter(cone(r * 0.52, h * 0.5, 9), '#fbfcff', { y: h * 0.765, bosse: r * 0.045, pied: 0.05 })
    .ajouter(cone(r * 0.6, h * 0.55, 8), '#9c97b2', { x: r * 0.6, y: h * 0.25, z: r * 0.25, bosse: r * 0.05 });
  return s.maillage();
}

function montagne(terrain: Terrain): Decor {
  const chalet = new Sculpture()
    .ajouter(boite(3.6, 1, 3), '#b7b0bd', { y: 0.4 })
    .ajouter(boite(3.6, 1.8, 3), '#b8794c', { y: 1.8, pied: 0.2 })
    .ajouter(cylindre(0, 2.75, 1.5, 4), '#b8794c', { y: 3.35, ry: Math.PI / 4, e: [1.02, 1, 0.8], pied: 0 })
    .ajouter(boite(2.9, 0.26, 4), '#fbfcff', { x: -1.05, y: 3.4, rz: 0.72, pied: 0 })
    .ajouter(boite(2.9, 0.26, 4), '#fbfcff', { x: 1.05, y: 3.4, rz: -0.72, pied: 0 })
    .ajouter(boite(0.85, 1.5, 0.15), '#6b402c', { y: 1.55, z: 1.52 })
    .ajouter(boite(0.62, 0.62, 0.12), '#ffd97a', { x: -1.15, y: 1.9, z: 1.5, pied: 0 })
    .ajouter(boite(0.62, 0.62, 0.12), '#ffd97a', { x: 1.15, y: 1.9, z: 1.5, pied: 0 })
    .ajouter(boite(0.5, 1.5, 0.5), '#a59aa8', { x: 1, y: 4, z: -0.6 })
    .maillage();
  chalet.rotation.y = 0.35;
  const objets = [poser(terrain, chalet, -5, -10, 1.3)];
  for (const [dx, dz, r, h] of [[2, -34, 15, 25], [-24, -30, 13, 18], [28, -36, 17, 22]] as const) {
    objets.push(poser(terrain, pic(r, h), dx, dz, 1, 4));
  }
  return { objets };
}

// ───────────────────────── Le rivage ─────────────────────────

function mer(terrain: Terrain, niveau: number): THREE.Mesh {
  const g = new THREE.PlaneGeometry(420, 420).rotateX(-Math.PI / 2);
  const m = new THREE.MeshLambertNodeMaterial();
  const xz = positionWorld.xz;
  const uv = terrain.uvCarte(xz);
  const dedans = step(abs(uv.x.sub(0.5)), 0.5).mul(step(abs(uv.y.sub(0.5)), 0.5));
  const fond = mix(4.5, saturate(texture(terrain.carteRelief, uv).r.negate().div(5)).mul(4.5), dedans);
  const houle = texture(bruit, xz.mul(vec2(0.012, 0.03)).add(vec2(time.mul(0.006), time.mul(0.012)))).g;
  const rides = texture(bruit, xz.mul(vec2(0.05, 0.13)).sub(vec2(time.mul(0.013), 0))).r;
  const profond = mix(vec3(0.42, 0.83, 0.77), vec3(0.05, 0.36, 0.52), smoothstep(0.1, 3.4, fond.add(houle.sub(0.5))));
  // Les vagues arrivent du large en suivant la profondeur, donc la côte.
  const vague = fract(fond.mul(1.1).add(time.mul(0.13)).add(houle.mul(0.7)));
  const ecume = smoothstep(0.1, 0.0, vague).mul(smoothstep(1.7, 0.1, fond)).mul(0.9).add(smoothstep(0.13, 0.02, fond.add(sin(time.mul(1.1)).mul(0.05))));
  const eclat = smoothstep(0.8, 0.9, rides).mul(0.5);
  m.colorNode = mix(profond, vec3(1), saturate(ecume.add(eclat))) as never;
  const nappe = new THREE.Mesh(g, m);
  nappe.position.set(0, niveau, terrain.z0 + terrain.profondeur / 2);
  nappe.receiveShadow = true;
  return nappe;
}

function rivage(terrain: Terrain): Decor {
  const phare = new Sculpture()
    .ajouter(cylindre(2.5, 3.1, 1.2, 14), '#a59a97', { y: 0.3, bosse: 0.12 })
    .ajouter(boite(2.6, 1.9, 2.2), '#fffaf0', { x: 2.7, y: 1.3 })
    .ajouter(cylindre(0, 2.1, 1.1, 4), '#e0604a', { x: 2.7, y: 2.75, ry: Math.PI / 4 });
  for (let i = 0; i < 5; i++) {
    const bas = 1.55 - i * 0.14;
    phare.ajouter(cylindre(bas - 0.14, bas, 1.75, 18), i % 2 ? '#e0604a' : '#fffaf0', { y: 1.75 + i * 1.75, pied: 0.08 });
  }
  phare
    .ajouter(cylindre(1.25, 1.1, 0.25, 18), '#5a5064', { y: 9.75 })
    .ajouter(cylindre(0.62, 0.62, 1.1, 14), '#ffe07d', { y: 10.4, pied: 0 })
    .ajouter(cone(1, 0.95, 16), '#e0604a', { y: 11.4 })
    .ajouter(boite(0.8, 1.4, 0.2), '#6fa8c7', { y: 1.55, z: 1.5 });
  const barque = new Sculpture()
    .ajouter(new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), '#e8894a', { y: 0.5, e: [0.62, 0.55, 1.5] })
    .ajouter(boite(1.06, 0.07, 0.3), '#fff0d4', { y: 0.42, z: 0.3 })
    .ajouter(boite(1, 0.07, 0.3), '#fff0d4', { y: 0.42, z: -0.45 });
  const barques = [3, 6, 9].map((k) => {
    const e = terrain.sentier.etapes[k]!;
    const b = barque.maillage();
    b.position.set(e.x + 17 + k, 0, e.y - 4);
    b.rotation.y = k;
    return b;
  });
  const coquille = new Sculpture()
    .ajouter(new THREE.SphereGeometry(0.2, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#ffc9b3', { e: [1.1, 0.5, 0.9], pied: 0.4 })
    .geometrie();
  const r = hasard(8);
  const coquilles = semer(terrain, 60, r, { min: 3.2, max: 13, ecart: 1, mer: -0.4 }).filter((p) => p.x > terrain.sentier.proche(p.x, p.z).x);
  return {
    objets: [
      mer(terrain, 0),
      poser(terrain, phare.maillage(), -7.5, -17, 1.35),
      ...barques,
      paquet(coquille, coquilles.map((p) => pose(p.x, terrain.hauteur(p.x, p.z), p.z, p.a, p.e))),
    ],
    animer: (_dt, t) =>
      barques.forEach((b, i) => {
        b.position.y = -0.12 + Math.sin(t * 1.1 + i * 2) * 0.09;
        b.rotation.z = Math.sin(t * 0.9 + i) * 0.07;
      }),
  };
}

// ───────────────────────── Le château des nuages ─────────────────────────

function nuages(terrain: Terrain): Decor {
  const s = new Sculpture();
  const tour = (x: number, z: number, r: number, h: number, toit: string) => {
    s.ajouter(cylindre(r * 0.94, r, h, 16), '#fff1e6', { x, y: h / 2, z, pied: 0.18 });
    s.ajouter(cylindre(r * 1.18, r * 0.98, 0.45, 16), '#f9d9cf', { x, y: h, z });
    s.ajouter(cone(r * 1.35, r * 2.6, 16), toit, { x, y: h + r * 1.45, z, pied: 0.35 });
    s.ajouter(cylindre(0.05, 0.05, 1.1, 6), '#c9925b', { x, y: h + r * 2.9 + 0.3, z });
    s.ajouter(boite(0.8, 0.42, 0.04), '#ffd166', { x: x + 0.42, y: h + r * 2.9 + 0.6, z });
    s.ajouter(boite(r * 0.42, r * 0.8, 0.2), '#8fa3e0', { x, y: h * 0.72, z: z + r * 0.92 });
  };
  s.ajouter(boite(8, 4, 5), '#fff1e6', { y: 2, pied: 0.2 });
  for (let i = 0; i < 7; i++) s.ajouter(boite(0.7, 0.7, 0.7), '#fbe0d6', { x: -3.6 + i * 1.2, y: 4.3, z: 2.2 });
  s.ajouter(boite(2, 2.5, 0.5), '#b3714f', { y: 1.25, z: 2.45 });
  s.ajouter(new THREE.CylinderGeometry(1, 1, 0.5, 20), '#b3714f', { y: 2.5, z: 2.45, rx: Math.PI / 2 });
  tour(-4.2, 2, 1.25, 5.6, '#7d8fdc');
  tour(4.2, 2, 1.25, 5.6, '#7d8fdc');
  tour(-2.3, -1.6, 1.15, 8, '#f08aa4');
  tour(2.5, -1.4, 1.3, 9.2, '#f08aa4');
  tour(0, -2, 1.6, 11, '#7d8fdc');

  const bourre = new Sculpture()
    .ajouter(boule(1.5, 3), '#ffffff', { pied: 0.3 })
    .ajouter(boule(1.1, 3), '#ffffff', { x: 1.6, y: -0.2, pied: 0.3 })
    .ajouter(boule(1.15, 3), '#ffffff', { x: -1.55, y: -0.15, z: 0.3, pied: 0.3 })
    .ajouter(boule(0.9, 3), '#ffffff', { x: 0.5, y: 0.5, z: 0.8, pied: 0.2 })
    .geometrie();
  const r = hasard(19);
  const poses: THREE.Matrix4[] = [];
  for (let i = 0; i < 150; i++) {
    const t = r();
    const z = 16 - t * (terrain.sentier.longueur + 44);
    const cote = r() < 0.5 ? -1 : 1;
    const loin = 15 + r() ** 1.4 * 26;
    const x = terrain.sentier.proche(0, z).x + cote * loin;
    poses.push(pose(x, terrain.region.pente(Math.min(1, t)) - 2.4 - (loin - 15) * 0.16 + r() * 1.6, z, r() * 6, 1 + r() * 1.7));
  }
  const brume = paquet(bourre, poses);
  brume.castShadow = false;
  // Le château flotte sur son propre nuage, au-delà du bord de l'île.
  const chateau = new THREE.Group().add(s.maillage());
  const socle: THREE.Matrix4[] = [];
  for (let i = 0; i < 26; i++) {
    const a = i * 2.39996;
    const loin = 1.6 + Math.sqrt(i) * 1.25;
    socle.push(pose(Math.cos(a) * loin, -1.5 + (i % 3) * 0.2, Math.sin(a) * loin * 0.75, a, 0.95 + (i % 4) * 0.12));
  }
  chateau.add(paquet(bourre, socle));
  poser(terrain, chateau, 0, -30, 1.7);
  const fin = terrain.sentier.etapes.at(-1)!;
  chateau.position.y = terrain.hauteur(fin.x, fin.y) + 2.2;
  return {
    objets: [chateau, brume],
    animer: (_dt, t) => (chateau.rotation.z = Math.sin(t * 0.4) * 0.008),
  };
}

const DECORS: Record<string, (t: Terrain) => Decor> = { prairie, foret, montagne, rivage, nuages };

export const decor = (region: Region, terrain: Terrain): Decor => DECORS[region.id]!(terrain);

// ───────────────────────── Le grand livre ─────────────────────────

/** Le livre ouvert du grand récit, au bout du sentier. */
export function grandLivre(): THREE.Mesh {
  const s = new Sculpture()
    .ajouter(cylindre(0.55, 0.8, 0.75, 12), '#b9b2ae', { y: 0.3, bosse: 0.05 })
    .ajouter(boite(2.35, 0.12, 1.55), '#d9694a', { y: 0.92, rx: 0.5 });
  for (const c of [-1, 1]) {
    s.ajouter(boite(1.08, 0.16, 1.4), '#fffaf0', { x: c * 0.555, y: 1.03, z: 0.03, rx: 0.5, rz: c * 0.13, pied: 0.05 });
    for (let l = 0; l < 4; l++) {
      s.ajouter(boite(0.74 - (l % 3) * 0.13, 0.03, 0.055), '#6a6280', {
        x: c * 0.555,
        y: 1.28 - l * 0.13,
        z: -0.17 + l * 0.235,
        rx: 0.5,
        rz: c * 0.13,
        pied: 0,
      });
    }
  }
  return s.maillage();
}
