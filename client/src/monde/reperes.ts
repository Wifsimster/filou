/** Ce qui rend chaque région reconnaissable de loin : moulin, arbre géant, phare… */

import * as THREE from 'three/webgpu';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fractal, hasard, lisse } from '../rendu/bruit';
import { bruit } from '../rendu/coloriage';
import { Sculpture, boite, boule, cone, cylindre, extruder, matierePeinte } from '../rendu/sculpture';
import { abs, fract, mix, positionWorld, saturate, sin, smoothstep, step, texture, time, vec2, vec3 } from '../rendu/tsl';
import type { Region } from './regions';
import type { Terrain } from './terrain';
import { feuillageGeant, semer } from './vegetation';

export interface Decor {
  objets: THREE.Object3D[];
  animer?(dt: number, temps: number): void;
}

/** Un décor posé au bout du sentier, derrière le grand livre. */
function poser(terrain: Terrain, objet: THREE.Object3D, echelle: number): THREE.Object3D {
  const { dx, dz } = terrain.region.repere;
  const fin = terrain.sentier.etapes.at(-1)!;
  const x = fin.x + dx;
  const z = fin.y + dz;
  objet.position.set(x, terrain.hauteur(x, z) - 0.2, z);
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

/** Une porte ou une fenêtre au sommet arrondi. */
function arche(large: number, haut: number): THREE.Shape {
  const s = new THREE.Shape();
  const l = large / 2;
  s.moveTo(-l, 0).lineTo(-l, haut - l).absarc(0, haut - l, l, Math.PI, 0, true).lineTo(l, 0);
  return s;
}

/** Une porte en bois dans son encadrement, posée contre un mur face à nous. */
function porte(s: Sculpture, large: number, haut: number, ou: { x?: number; y?: number; z: number }, bois: string, cadre: string): void {
  const { x = 0, y = 0, z } = ou;
  s.ajouter(extruder(arche(large + 0.3, haut + 0.15), 0.3, 0.04), cadre, { x, y, z: z - 0.3 })
    .ajouter(extruder(arche(large, haut), 0.12, 0.02), bois, { x, y, z: z - 0.04 })
    .ajouter(boule(large * 0.055, 2), '#f4c44e', { x: x + large * 0.3, y: y + haut * 0.42, z: z + 0.12 });
  for (const c of [-0.17, 0.17]) {
    s.ajouter(boite(0.03, haut * 0.8, 0.02), cadre, { x: x + c * large, y: y + haut * 0.42, z: z + 0.095, pied: 0 });
  }
}

/** Une fenêtre éclairée, à quatre carreaux. */
function fenetre(s: Sculpture, taille: number, ou: { x?: number; y: number; z: number; rx?: number }, cadre: string): void {
  const pose = { pied: 0, ...ou };
  const { z } = ou;
  s.ajouter(boite(taille * 1.3, taille * 1.3, 0.14), cadre, pose)
    .ajouter(boite(taille, taille, 0.1), '#ffdc82', { ...pose, z: z + 0.05 })
    .ajouter(boite(taille * 0.1, taille, 0.06), cadre, { ...pose, z: z + 0.1 })
    .ajouter(boite(taille, taille * 0.1, 0.06), cadre, { ...pose, z: z + 0.1 });
}

// ───────────────────────── La prairie ─────────────────────────

function prairie(terrain: Terrain): Decor {
  const tour = new Sculpture()
    .ajouter(cylindre(1.35, 2.1, 5.6, 16), '#fbf0d9', { y: 2.8, pied: 0.3 })
    .ajouter(cylindre(2.15, 2.25, 0.5, 16), '#c9b8a2', { y: 0.25 })
    .ajouter(cone(1.75, 1.9, 16), '#d9694a', { y: 6.5, pied: 0.4 })
    .ajouter(cylindre(1.46, 1.42, 0.2, 16), '#c9b8a2', { y: 5.55 })
    .ajouter(boule(0.2, 2), '#f4c44e', { y: 7.5 })
    .ajouter(cylindre(0.16, 0.16, 1, 8), '#7a4f35', { y: 5.4, z: 1.55, rx: Math.PI / 2 });
  porte(tour, 0.95, 1.75, { y: 0.32, z: 2.22 }, '#a4663f', '#d9c7ae');
  for (let i = 0; i < 2; i++) tour.ajouter(boite(1.6 - i * 0.3, 0.17, 0.5), '#b9a994', { y: 0.08 + i * 0.16, z: 2.62 - i * 0.24 });
  fenetre(tour, 0.5, { y: 3.4, z: 1.62, rx: -0.13 }, '#a4663f');
  // Quelques pierres apparentes sous l'enduit.
  const alea = hasard(31);
  for (let i = 0; i < 16; i++) {
    const a = 0.5 + alea() * 5.3;
    const y = 0.8 + alea() * 4.2;
    const rayon = 2.1 - (y / 5.6) * 0.75 - 0.03;
    tour.ajouter(boite(0.34 + alea() * 0.2, 0.18, 0.1), '#e7d6b8', { x: Math.sin(a) * rayon, y, z: Math.cos(a) * rayon, ry: a, rx: -0.13, pied: 0.1 });
  }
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
  const moulin = new THREE.Group().add(tour.maillage(), helice);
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
    // La barrière s'ouvre devant les pierres.
    if (terrain.degagement(x, z) < 1) continue;
    poses.push(pose(x, terrain.hauteur(x, z), z, Math.atan2(-(q.z - p.z), q.x - p.x)));
  }
  const botte = rouleau();
  const bottes = semer(terrain, 9, hasard(77), { min: 5, max: 14, ecart: 7, raide: 0.3, large: 1.2 });
  return {
    objets: [
      poser(terrain, moulin, 1.35),
      paquet(barriere, poses),
      paquet(botte, bottes.map((b) => pose(b.x, terrain.hauteur(b.x, b.z), b.z, b.a))),
    ],
    animer: (dt) => (helice.rotation.z -= dt * 0.7),
  };
}

/** Une botte de foin ronde : bords usés, paille enroulée, deux ficelles. */
function rouleau(): THREE.BufferGeometry {
  const profil = [[0, -0.56], [0.62, -0.56], [0.76, -0.48], [0.82, -0.3], [0.82, 0.3], [0.76, 0.48], [0.62, 0.56], [0, 0.56]];
  const couche = { y: 0.74, rx: Math.PI / 2 };
  const s = new Sculpture().ajouter(new THREE.LatheGeometry(profil.map(([x, y]) => new THREE.Vector2(x, y)), 26), '#ecc55c', {
    ...couche,
    bosse: 0.035,
    pied: 0.1,
  });
  for (const c of [-1, 1]) {
    // La paille s'enroule : une spirale, vue de chaque bout.
    const spirale = new THREE.CatmullRomCurve3(
      Array.from({ length: 34 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.62) * (0.05 + i * 0.019), Math.sin(i * 0.62) * (0.05 + i * 0.019), 0)),
    );
    s.ajouter(new THREE.TubeGeometry(spirale, 100, 0.02, 3), '#c08f34', { y: 0.74, z: c * 0.575, pied: 0 });
    s.ajouter(new THREE.TorusGeometry(0.828, 0.018, 4, 30), '#fff3d4', { y: 0.74, z: c * 0.24, pied: 0 });
  }
  const r = hasard(14);
  for (let i = 0; i < 12; i++) {
    const a = r() * Math.PI * 2;
    s.ajouter(cone(0.03, 0.42, 3), '#e3b84f', { x: Math.cos(a) * 0.72, y: 0.05, z: Math.sin(a) * 0.66, ry: -a, rz: -1.25 - r() * 0.25, pied: 0 });
  }
  return s.geometrie();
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

/** Une souche coupée : ses cernes, ses racines, un peu de mousse. */
function souche(mousse: string): THREE.BufferGeometry {
  const s = new Sculpture()
    .ajouter(cylindre(0.4, 0.5, 0.55, 14), '#8f6249', { y: 0.24, bosse: 0.03, pied: 0.4 })
    .ajouter(cylindre(0.37, 0.37, 0.04, 14), '#f0cf9c', { y: 0.535, pied: 0 })
    .ajouter(boule(0.2, 2), mousse, { x: -0.3, y: 0.5, z: 0.12, e: [1, 0.45, 1.1], bosse: 0.03 });
  for (const rayon of [0.13, 0.25]) s.ajouter(new THREE.TorusGeometry(rayon, 0.012, 4, 20), '#c4915c', { y: 0.56, rx: Math.PI / 2, pied: 0 });
  for (const a of [0.4, 1.9, 3.3, 4.8]) s.ajouter(cone(0.15, 0.7, 7), '#8f6249', { x: Math.cos(a) * 0.52, y: 0.06, z: Math.sin(a) * 0.52, ry: -a, rz: -1.35 });
  return s.geometrie();
}

function foret(terrain: Terrain): Decor {
  const s = new Sculpture()
    .ajouter(cylindre(1.5, 2.5, 8.5, 18), '#9a6a50', { y: 4, bosse: 0.16, pied: 0.4 })
    .ajouter(boite(2, 0.2, 0.8), '#b9a994', { y: 0.12, z: 2.75 })
    .ajouter(new THREE.CylinderGeometry(0.5, 0.5, 0.3, 18), '#ffd97a', { x: -0.35, y: 4.6, z: 1.95, rx: Math.PI / 2, pied: 0 })
    .ajouter(new THREE.TorusGeometry(0.52, 0.1, 8, 20), '#6b402c', { x: -0.35, y: 4.6, z: 2.08, pied: 0 });
  porte(s, 1.3, 2.35, { y: 0.15, z: 2.5 }, '#b3714f', '#6b402c');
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
  const souches = semer(terrain, 16, r, { min: 3, max: 18, ecart: 4 }, [...rouges, ...bruns]);
  const poses = (l: typeof rouges, e: number) => l.map((p) => pose(p.x, terrain.hauteur(p.x, p.z), p.z, p.a, p.e * e));
  return {
    objets: [
      poser(terrain, geant, 1.25),
      paquet(champignon('#e05a45'), poses(rouges, 0.85)),
      paquet(champignon('#d99b5b'), poses(bruns, 0.62)),
      paquet(souche(terrain.region.palette.coiffe), poses(souches, 0.9)),
    ],
  };
}

// ───────────────────────── La montagne ─────────────────────────

/**
 * Un pic aux arêtes creusées. La neige tient en haut et descend plus bas dans
 * les creux : chaque facette est de roche ou de neige, jamais entre les deux.
 */
function pic(r: number, h: number, graine: number): THREE.Mesh {
  const PIED = 12;
  const lisseG = new THREE.CylinderGeometry(0, r * (1 + PIED / h), h + PIED, 44, 26, true);
  lisseG.deleteAttribute('uv');
  const g0 = mergeVertices(lisseG.deleteAttribute('normal'), 0.001);
  const p = g0.getAttribute('position') as THREE.BufferAttribute;
  const altitude = (y: number) => (y + (h + PIED) / 2 - PIED) / h;
  const arete = (a: number) => Math.abs(((a * 7) / (Math.PI * 2) + graine * 0.37) % 1 * 2 - 1);
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const a = Math.atan2(z, x) + Math.PI;
    const t = altitude(y);
    const creuse = (arete(a + (fractal(t * 5, graine, 2, graine) - 0.5) * 0.7) - 0.5) * 0.32 + (fractal(a * 3, t * 6, 3, graine + 3) - 0.5) * 0.26;
    const k = 1 + creuse * lisse(1.02, 0.75, t);
    // Le sommet penche un peu, et les épaules s'arrondissent.
    const epaule = 1 + 0.22 * Math.sin(Math.min(1, Math.max(0, t)) * Math.PI);
    p.setXYZ(i, x * k * epaule + Math.sin(graine) * t * t * r * 0.16, y + (fractal(a * 2, graine, 2, 5) - 0.5) * h * 0.05 * (1 - t), z * k * epaule);
  }
  g0.computeVertexNormals();
  const g = g0.toNonIndexed();
  const q = g.getAttribute('position') as THREE.BufferAttribute;
  const teintes = new Float32Array(q.count * 3);
  const [neige, ombre, roche, sombre] = ['#fbfcff', '#cddaf3', '#b0abc6', '#8a84a3'].map((c) => new THREE.Color(c)) as [THREE.Color, THREE.Color, THREE.Color, THREE.Color];
  const teinte = new THREE.Color();
  for (let i = 0; i < q.count; i += 3) {
    const centre = [0, 1, 2].reduce((v, k) => v.add(new THREE.Vector3().fromBufferAttribute(q, i + k)), new THREE.Vector3()).divideScalar(3);
    const a = Math.atan2(centre.z, centre.x) + Math.PI;
    const t = altitude(centre.y);
    const creux = 1 - arete(a);
    const enneige = t > 0.44 - creux * 0.24 + (fractal(a * 4, t * 6, 2, graine + 9) - 0.5) * 0.22;
    if (enneige) teinte.copy(ombre).lerp(neige, lisse(0.35, 0.75, t));
    else teinte.copy(sombre).lerp(roche, lisse(-0.1, 0.6, t));
    for (let k = 0; k < 3; k++) teinte.toArray(teintes, (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(teintes, 3));
  g.translate(0, (h + PIED) / 2 - PIED, 0);
  const m = new THREE.Mesh(g, matierePeinte());
  m.receiveShadow = true;
  return m;
}

function montagne(terrain: Terrain): Decor {
  const s = new Sculpture()
    .ajouter(boite(3.6, 1, 3), '#b7b0bd', { y: 0.4 })
    .ajouter(boite(3.6, 1.8, 3), '#c48453', { y: 1.8, pied: 0.2 })
    .ajouter(cylindre(0, 2.75, 1.5, 4), '#c48453', { y: 3.35, ry: Math.PI / 4, e: [1.02, 1, 0.8], pied: 0 })
    .ajouter(boite(2.9, 0.26, 4), '#fbfcff', { x: -1.05, y: 3.4, rz: 0.72, pied: 0 })
    .ajouter(boite(2.9, 0.26, 4), '#fbfcff', { x: 1.05, y: 3.4, rz: -0.72, pied: 0 })
    .ajouter(cylindre(0.2, 0.2, 4, 10), '#fbfcff', { y: 4.33, rx: Math.PI / 2, pied: 0 })
    .ajouter(boite(0.5, 1.5, 0.5), '#a59aa8', { x: 1, y: 4, z: -0.6 })
    .ajouter(boite(0.66, 0.16, 0.66), '#fbfcff', { x: 1, y: 4.8, z: -0.6, pied: 0 })
    .ajouter(boite(1.5, 0.22, 0.7), '#b7b0bd', { y: 0.62, z: 1.95 })
    .ajouter(boite(1.9, 0.22, 0.7), '#b7b0bd', { y: 0.4, z: 2.35 });
  // Les rondins de la façade, puis la porte et les fenêtres.
  for (let i = 0; i < 4; i++) s.ajouter(cylindre(0.05, 0.05, 3.7, 6), '#9c6440', { y: 1.15 + i * 0.44, z: 1.5, rz: Math.PI / 2, pied: 0 });
  porte(s, 0.85, 1.6, { y: 0.75, z: 1.62 }, '#8a4f36', '#efe3d6');
  fenetre(s, 0.55, { x: -1.2, y: 1.85, z: 1.53 }, '#efe3d6');
  fenetre(s, 0.55, { x: 1.2, y: 1.85, z: 1.53 }, '#efe3d6');
  fenetre(s, 0.36, { y: 3.1, z: 1.58 }, '#efe3d6');
  // Du bois coupé pour l'hiver, contre le mur.
  for (let i = 0; i < 9; i++) {
    const rang = i < 4 ? 0 : i < 7 ? 1 : 2;
    const n = i - [0, 4, 7][rang]!;
    s.ajouter(cylindre(0.15, 0.15, 0.7, 9), '#e9c08a', { x: -2.55 + n * 0.3 + rang * 0.15, y: 0.25 + rang * 0.26, z: 1, rx: Math.PI / 2, pied: 0.2 });
  }
  const chalet = s.maillage();
  chalet.rotation.y = 0.35;
  const objets: THREE.Object3D[] = [poser(terrain, chalet, 1.3)];
  const livre = terrain.sentier.etapes.at(-1)!;
  const sol = terrain.hauteur(livre.x, livre.y);
  for (const [dx, dz, r, h, graine] of [[9, -54, 18, 23, 2], [-24, -44, 14, 16, 1], [38, -50, 17, 19, 4]] as const) {
    const m = pic(r, h, graine);
    m.position.set(livre.x + dx, sol - 1, livre.y + dz);
    objets.push(m);
  }
  // Des congères : la neige n'est pas une page blanche.
  const congere = new Sculpture()
    .ajouter(boule(1, 3), '#fbfcff', { e: [1.7, 0.4, 1.05], bosse: 0.05, bas: '#bccdee' })
    .ajouter(boule(0.6, 2), '#fbfcff', { x: 1.25, y: -0.04, z: 0.35, e: [1.3, 0.42, 1], bosse: 0.06, bas: '#bccdee' })
    .geometrie();
  const tas = semer(terrain, 46, hasard(12), { min: 3.4, max: 24, ecart: 3.4 });
  const congeres = paquet(congere, tas.map((p) => pose(p.x, terrain.hauteur(p.x, p.z) - 0.14, p.z, p.a, p.e * 0.85)));
  congeres.castShadow = false;
  objets.push(congeres);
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

/** Une voile gonflée par le vent. */
function voile(large: number, haut: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0).lineTo(large, 0).quadraticCurveTo(large * 0.72, haut * 0.5, 0, haut);
  return extruder(s, 0.03, 0.01);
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
    .ajouter(cylindre(1.3, 1.05, 0.28, 20), '#5a5064', { y: 9.75 })
    .ajouter(new THREE.TorusGeometry(1.24, 0.04, 6, 28), '#5a5064', { y: 10.35, rx: Math.PI / 2, pied: 0 })
    .ajouter(cylindre(0.62, 0.62, 1.1, 14), '#ffe58c', { y: 10.4, pied: 0 })
    .ajouter(cone(1.02, 0.95, 18), '#e0604a', { y: 11.4 })
    .ajouter(boule(0.16, 2), '#5a5064', { y: 11.95 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    phare.ajouter(cylindre(0.03, 0.03, 0.5, 5), '#5a5064', { x: Math.cos(a) * 1.24, y: 10.1, z: Math.sin(a) * 1.24, pied: 0 });
    if (i % 3 === 0) phare.ajouter(cylindre(0.045, 0.045, 1.1, 5), '#5a5064', { x: Math.cos(a) * 0.63, y: 10.4, z: Math.sin(a) * 0.63, pied: 0 });
  }
  porte(phare, 0.85, 1.6, { y: 0.8, z: 1.66 }, '#4f95bd', '#d8cdbf');
  fenetre(phare, 0.42, { y: 4.3, z: 1.32, rx: -0.08 }, '#5a5064');
  fenetre(phare, 0.36, { y: 7.8, z: 1.04, rx: -0.08 }, '#5a5064');
  fenetre(phare, 0.55, { x: 3.1, y: 1.5, z: 1.12 }, '#4f95bd');
  const barque = new Sculpture()
    .ajouter(new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), '#e8894a', { y: 0.5, e: [0.62, 0.55, 1.5] })
    .ajouter(boite(1.06, 0.07, 0.3), '#fff0d4', { y: 0.42, z: 0.3 })
    .ajouter(boite(1, 0.07, 0.3), '#fff0d4', { y: 0.42, z: -0.45 })
    .ajouter(cylindre(0.045, 0.055, 3, 7), '#a9734d', { y: 1.9, z: 0.1 })
    .ajouter(voile(1.25, 2.3), '#fffaf0', { x: 0.03, y: 0.85, z: 0.02, ry: Math.PI / 2, pied: 0.12 })
    .ajouter(voile(0.75, 1.7), '#e0604a', { x: 0.03, y: 0.85, z: 0.2, ry: -Math.PI / 2, pied: 0.12 })
    .ajouter(boite(0.03, 0.2, 0.34), '#ffd166', { y: 3.3, z: 0.28, pied: 0 });
  const barques = [3, 6, 9].map((k) => {
    const e = terrain.sentier.etapes[k]!;
    const b = barque.maillage();
    b.position.set(e.x + 17 + k, 0, e.y - 4);
    b.rotation.y = k;
    return b;
  });
  // Une coquille en éventail, et une étoile de mer à côté.
  const coquille = new Sculpture();
  for (let i = 0; i < 7; i++) {
    const a = ((i - 3) / 3) * 0.95;
    coquille.ajouter(boule(0.045, 1), i % 2 ? '#ffd9c7' : '#ffb79c', { x: Math.sin(a) * 0.12, y: 0.015, z: -Math.cos(a) * 0.12, ry: -a, e: [0.85, 0.8, 3], pied: 0.2 });
  }
  coquille.ajouter(boule(0.05, 1), '#ffb79c', { y: 0.015, z: 0.02, e: [1.3, 0.7, 0.8] });
  coquille.ajouter(extruder(etoile(0.17, 0.075), 0.03, 0.02), '#f08a5c', { x: 0.55, y: 0, z: 0.3, rx: -Math.PI / 2 });
  const r = hasard(8);
  const coquilles = semer(terrain, 60, r, { min: 3.2, max: 13, ecart: 1, mer: -0.4 }).filter((p) => p.x > terrain.sentier.proche(p.x, p.z).x);
  return {
    objets: [
      mer(terrain, 0),
      poser(terrain, phare.maillage(), 1.35),
      ...barques,
      paquet(coquille.geometrie(), coquilles.map((p) => pose(p.x, terrain.hauteur(p.x, p.z), p.z, p.a, p.e))),
    ],
    animer: (_dt, t) =>
      barques.forEach((b, i) => {
        b.position.y = -0.12 + Math.sin(t * 1.1 + i * 2) * 0.09;
        b.rotation.z = Math.sin(t * 0.9 + i) * 0.07;
      }),
  };
}

// ───────────────────────── Le château des nuages ─────────────────────────

/** Une étoile à cinq branches, aux creux plus ou moins profonds. */
export function etoile(grand: number, petit: number): THREE.Shape {
  const points = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? petit : grand;
    return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
  });
  return new THREE.Shape(points);
}

function nuages(terrain: Terrain): Decor {
  const s = new Sculpture();
  const tour = (x: number, z: number, r: number, h: number, toit: string) => {
    s.ajouter(cylindre(r * 0.94, r, h, 16), '#fff1e6', { x, y: h / 2, z, pied: 0.18 });
    s.ajouter(cylindre(r * 1.18, r * 0.98, 0.45, 16), '#f9d9cf', { x, y: h, z });
    s.ajouter(cone(r * 1.35, r * 2.6, 16), toit, { x, y: h + r * 1.45, z, pied: 0.35 });
    s.ajouter(cylindre(0.05, 0.05, 1.1, 6), '#c9925b', { x, y: h + r * 2.9 + 0.3, z });
    s.ajouter(boite(0.8, 0.42, 0.04), '#ffd166', { x: x + 0.42, y: h + r * 2.9 + 0.6, z });
    s.ajouter(extruder(arche(r * 0.62, r * 1.15), 0.12, 0.02), '#f9d9cf', { x, y: h * 0.7 - 0.1, z: z + r * 0.88, pied: 0 });
    s.ajouter(extruder(arche(r * 0.42, r * 0.9), 0.1, 0.02), '#6f83cf', { x, y: h * 0.7, z: z + r * 0.96, pied: 0 });
  };
  s.ajouter(boite(8, 4, 5), '#fff1e6', { y: 2, pied: 0.2 });
  for (let i = 0; i < 7; i++) s.ajouter(boite(0.7, 0.7, 0.7), '#fbe0d6', { x: -3.6 + i * 1.2, y: 4.3, z: 2.2 });
  porte(s, 2, 3.3, { z: 2.75 }, '#b3714f', '#f3c9c0');
  for (const x of [-2.3, 2.3]) {
    s.ajouter(extruder(arche(0.7, 1.3), 0.1, 0.02), '#8fa3e0', { x, y: 1.5, z: 2.46, pied: 0 });
    s.ajouter(boite(0.62, 1.5, 0.05), '#f08aa4', { x: x * 1.13 - 0.06, y: 3.1, z: 2.52, pied: 0.1 });
  }
  tour(-4.2, 2, 1.25, 5.6, '#7d8fdc');
  tour(4.2, 2, 1.25, 5.6, '#7d8fdc');
  tour(-2.3, -1.6, 1.15, 8, '#f08aa4');
  tour(2.5, -1.4, 1.3, 9.2, '#f08aa4');
  tour(0, -2, 1.6, 11, '#7d8fdc');

  // Un nuage joufflu, au ventre mauve.
  const ventre = '#c3b7ee';
  const bourre = new Sculpture()
    .ajouter(boule(1.5, 4), '#ffffff', { bas: ventre })
    .ajouter(boule(1.1, 3), '#ffffff', { x: 1.6, y: -0.2, bas: ventre })
    .ajouter(boule(1.15, 3), '#ffffff', { x: -1.55, y: -0.15, z: 0.3, bas: ventre })
    .ajouter(boule(0.9, 3), '#ffffff', { x: 0.5, y: 0.5, z: 0.8, bas: '#e6e0fb' })
    .geometrie();
  const r = hasard(19);
  const poses: THREE.Matrix4[] = [];
  for (let i = 0; i < 120; i++) {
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
  poser(terrain, chateau, 1.7);
  const fin = terrain.sentier.etapes.at(-1)!;
  chateau.position.y = terrain.hauteur(fin.x, fin.y) + 2.2;
  return {
    objets: [chateau, brume],
    animer: (_dt, t) => (chateau.rotation.z = Math.sin(t * 0.4) * 0.008),
  };
}

// ───────────────────────── La vallée du vent ─────────────────────────

/** Les ailes repliées d'un moulin de papier, tournées vers nous. */
function ailesDePapier(teintes: string[], rayon: number): Sculpture {
  const aile = new THREE.Shape();
  aile.moveTo(0, 0).lineTo(rayon * 0.98, 0).quadraticCurveTo(rayon * 0.9, rayon * 0.42, rayon * 0.42, rayon * 0.44).lineTo(0, 0);
  const s = new Sculpture().ajouter(boule(rayon * 0.1, 2), '#fffaf0', { z: rayon * 0.12, pied: 0 });
  teintes.forEach((teinte, i) => {
    const rz = (i / teintes.length) * Math.PI * 2;
    s.ajouter(extruder(aile, rayon * 0.03, rayon * 0.01), teinte, { rz, pied: 0.12 });
    // Le coin replié vers le centre, plus clair.
    s.ajouter(boule(rayon * 0.16, 2), '#fffaf0', { x: Math.cos(rz + 0.42) * rayon * 0.4, y: Math.sin(rz + 0.42) * rayon * 0.4, z: rayon * 0.05, e: [1, 1, 0.3], pied: 0 });
  });
  return s;
}

/** Un cerf-volant en losange, et sa queue de nœuds. */
function cerfVolant(): THREE.BufferGeometry {
  const moitie = (cote: number) => {
    const s = new THREE.Shape();
    s.moveTo(0, 1.1).lineTo(cote * 0.75, 0.25).lineTo(0, -1.2).lineTo(0, 1.1);
    return extruder(s, 0.04, 0.01);
  };
  const s = new Sculpture().ajouter(moitie(1), '#ee6f57', { pied: 0 }).ajouter(moitie(-1), '#f7c653', { pied: 0 });
  for (let i = 0; i < 6; i++) {
    const [x, y] = [Math.sin(i * 1.1) * 0.22, -1.5 - i * 0.42];
    for (const c of [-1, 1]) s.ajouter(cone(0.11, 0.26, 6), i % 2 ? '#6f8fdc' : '#fffaf0', { x: x + c * 0.12, y, rz: (c * Math.PI) / 2, pied: 0 });
  }
  return s.geometrie();
}

function vent(terrain: Terrain): Decor {
  // Un moulin de papier haut comme une maison, planté dans sa butte.
  const mat = new Sculpture()
    .ajouter(boule(2.6, 3), '#8fc99a', { y: -0.8, e: [1, 0.6, 1], bosse: 0.05, pied: 0.1 })
    .ajouter(cylindre(0.2, 0.28, 6, 12), '#fff6e2', { y: 3.2, pied: 0.2 });
  for (let i = 0; i < 5; i++) mat.ajouter(cylindre(0.225 + (4 - i) * 0.014, 0.235 + (4 - i) * 0.014, 0.5, 12), '#ee6f57', { y: 1.4 + i, pied: 0 });
  const roue = ailesDePapier(['#ee6f57', '#f7c653', '#5bb8a6', '#6f8fdc', '#f29ab0', '#f7a34f'], 2.7).maillage();
  roue.position.set(0, 6, 0.4);
  const geant = new THREE.Group().add(mat.maillage(), roue);

  const r = hasard(41);
  const petits = semer(terrain, 26, r, { min: 2.6, max: 13, ecart: 3.4, large: 0.6 });
  const base = petits.map((p) => ({ x: p.x, y: terrain.hauteur(p.x, p.z), z: p.z, ry: Math.sin(p.a) * 0.5, e: p.e }));
  const tiges = paquet(new Sculpture().ajouter(cylindre(0.035, 0.045, 1.5, 6), '#b98a60', { y: 0.7 }).geometrie(), base.map((b) => pose(b.x, b.y, b.z, b.ry, b.e)));
  const helices = paquet(ailesDePapier(['#ee6f57', '#f7c653', '#5bb8a6', '#6f8fdc'], 0.55).geometrie(), base.map((b) => pose(b.x, b.y, b.z)));

  const volants = Array.from({ length: 6 }, (_, i) => {
    const z = -6 - (i / 5) * (terrain.sentier.longueur + 6);
    const x = terrain.sentier.proche(0, z).x + (i % 2 ? 1 : -1) * (8 + r() * 5);
    return { x, y: terrain.hauteur(x, z) + 6.5 + r() * 2.5, z, e: 1.1 + r() * 0.5 };
  });
  const ciel = paquet(cerfVolant(), volants.map((v) => pose(v.x, v.y, v.z)));
  ciel.castShadow = false;

  const m = new THREE.Matrix4();
  const tour = new THREE.Matrix4();
  return {
    objets: [poser(terrain, geant, 1.2), tiges, helices, ciel],
    animer: (dt, t) => {
      // Le vent souffle par bouffées.
      roue.rotation.z -= dt * (0.7 + Math.sin(t * 0.5) * 0.35);
      base.forEach((b, i) => {
        m.copy(pose(b.x, b.y, b.z, b.ry, b.e)).multiply(tour.makeTranslation(0, 1.42, 0.07)).multiply(tour.makeRotationZ(-t * 2.2 - i));
        helices.setMatrixAt(i, m);
      });
      volants.forEach((v, i) => {
        const o = i * 1.9;
        m.copy(pose(v.x + Math.sin(t * 0.5 + o) * 1.1, v.y + Math.sin(t * 0.8 + o) * 0.5, v.z, 0, v.e)).multiply(tour.makeRotationZ(-0.35 + Math.sin(t * 1.1 + o) * 0.22));
        ciel.setMatrixAt(i, m);
      });
      helices.instanceMatrix.needsUpdate = ciel.instanceMatrix.needsUpdate = true;
    },
  };
}

const DECORS: Record<string, (t: Terrain) => Decor> = { prairie, foret, montagne, rivage, nuages, vent };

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
