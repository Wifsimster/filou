/** Herbe, fleurs, arbres et rochers. Tout est dessiné par paquets. */

import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hasard, type Hasard } from '../rendu/bruit';
import { bordCouleur, bruit } from '../rendu/coloriage';
import { traitLeger } from '../rendu/peinture';
import { Sculpture, boule, cone, cylindre, matierePeinte } from '../rendu/sculpture';
import {
  Fn,
  cos,
  float,
  floor,
  hash,
  instanceIndex,
  length,
  mix,
  mod,
  normalize,
  positionGeometry,
  positionLocal,
  sin,
  smoothstep,
  step,
  texture,
  time,
  transformNormalToView,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  type ShaderNodeObject,
} from '../rendu/tsl';
import type { Essence, Region } from './regions';
import type { Terrain } from './terrain';

/** Centre du carré de végétation, et position du héros qui la couche. */
export const centreHerbe = uniform(new THREE.Vector2());
export const pasDuHeros = uniform(new THREE.Vector3());

const alea = (n: ShaderNodeObject, graine: number) => hash(n.add(graine * 65537)).add(0.0001);

/** Souffle du vent en un point : de grandes vagues, plus un frisson. */
const vent = (xz: ShaderNodeObject) =>
  texture(bruit, xz.mul(0.02).add(vec2(time.mul(0.022), time.mul(0.013)))).level(0).r.sub(0.35);

/**
 * Un tapis d'instances qui suit le héros : le carré se replie sur lui-même,
 * si bien que chaque brin garde sa place dans le monde.
 */
function placer(cote: number, etendue: number) {
  const n = float(instanceIndex);
  const colonne = mod(n, cote);
  const ligne = floor(n.div(cote));
  const pas = etendue / cote;
  const libre = vec2(colonne.add(alea(n, 1)), ligne.add(alea(n, 2))).mul(pas);
  const coin = centreHerbe.sub(etendue / 2);
  const xz = coin.add(mod(libre.sub(coin), etendue));
  const loin = length(xz.sub(centreHerbe)).div(etendue / 2);
  return { n, xz, fondu: smoothstep(1, 0.8, loin) };
}

function brins(alea: Hasard): THREE.BufferGeometry {
  const lames: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const g = new THREE.BufferGeometry();
    const l = 0.035 + alea() * 0.022;
    const h = 0.7 + alea() * 0.45;
    const penche = 0.12 + alea() * 0.3;
    // Deux segments et une pointe.
    const p = [-l, 0, 0, l, 0, 0, -l * 0.8, h * 0.5, penche * 0.3, l * 0.8, h * 0.5, penche * 0.3, 0, h, penche];
    const u = [0, 0, 1, 0, 0, 0.5, 1, 0.5, 0.5, 1];
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
    g.rotateY((i / 5) * Math.PI * 2 + alea());
    g.translate((alea() - 0.5) * 0.28, 0, (alea() - 0.5) * 0.28);
    lames.push(g);
  }
  return mergeGeometries(lames);
}

export function herbe(region: Region, terrain: Terrain, part: number): THREE.Mesh {
  const etendue = 46;
  const cote = Math.round(168 * Math.sqrt(part));
  const { n, xz, fondu } = placer(cote, etendue);
  const carte = texture(terrain.carteRelief, terrain.uvCarte(xz)).level(0);
  const tirage = alea(n, 3);
  const couleurVive = smoothstep(0.6, -2.2, bordCouleur(xz));
  // Sur la page blanche, seules quelques touffes sont esquissées.
  const garde = step(tirage, carte.g.mul(smoothstep(1.7, 2.9, carte.a)).mul(mix(0.12, 1, couleurVive)));
  const taille = garde.mul(fondu).mul(mix(0.75, 1, couleurVive)).mul(alea(n, 4).mul(0.6).add(0.7)).mul(region.hauteurHerbe);

  const matiere = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
  const position = Fn(() => {
    const angle = alea(n, 5).mul(6.283);
    const p = positionGeometry;
    const tourne = vec3(p.x.mul(cos(angle)).sub(p.z.mul(sin(angle))), p.y, p.x.mul(sin(angle)).add(p.z.mul(cos(angle))));
    const souple = p.y.mul(p.y);
    const souffle = vent(xz).mul(0.85).add(sin(time.mul(2.3).add(tirage.mul(20))).mul(0.05));
    const ecart = xz.sub(pasDuHeros.xz);
    const pousse = smoothstep(0.9, 0.1, length(ecart)).mul(0.9);
    const penche = vec2(souffle, souffle.mul(0.4)).add(normalize(ecart.add(0.001)).mul(pousse)).mul(souple);
    const large = mix(1.35, 1, couleurVive);
    return vec3(
      xz.x.add(tourne.x.mul(large).add(penche.x).mul(taille)),
      carte.r.add(tourne.y.mul(taille).mul(pousse.mul(0.5).oneMinus())).sub(0.02),
      xz.y.add(tourne.z.mul(large).add(penche.y).mul(taille)),
    );
  });
  matiere.positionNode = position() as never;
  matiere.normalNode = transformNormalToView(vec3(0, 1, 0)) as never;
  const sol = varying(texture(terrain.carteCouleur, terrain.uvCarte(xz)).level(0).rgb);
  const nuance = varying(alea(n, 6).mul(0.24).add(0.88));
  const pointe = vec3(1.16, 1.14, 0.94);
  matiere.colorNode = sol.mul(mix(vec3(0.74, 0.8, 0.78), pointe, uv().y)).mul(nuance) as never;

  matiere.mrtNode = traitLeger() as never;
  return tapis(brins(hasard(4)), matiere, cote * cote);
}

/**
 * Deux fleurs des champs : la marguerite aux pétales fins, et le coquelicot en
 * coupe. `uv.x` dit la matière (0 tige, 0,5 pétale, 1 cœur), `uv.y` la hauteur
 * dans le pétale.
 */
function corolle(genre: 'marguerite' | 'coquelicot'): THREE.BufferGeometry {
  const points: number[] = [];
  const marques: number[] = [];
  const triangle = (matiere: number, ...sommets: [number, number, number, number][]) => {
    for (const [x, y, z, v] of sommets) {
      points.push(x, y, z);
      marques.push(matiere, v);
    }
  };
  const haut = 0.36;
  // La tige : deux lames croisées, et deux feuilles à mi-hauteur.
  triangle(0, [-0.013, 0, 0, 0], [0.013, 0, 0, 0], [0, haut, 0, 0]);
  triangle(0, [0, 0, -0.013, 0], [0, 0, 0.013, 0], [0, haut, 0, 0]);
  for (const c of [-1, 1]) triangle(0, [0, 0.1, 0, 0], [c * 0.09, 0.2 + c * 0.02, 0.02, 0], [c * 0.03, 0.16, -0.02, 0]);
  const n = genre === 'marguerite' ? 9 : 4;
  const long = genre === 'marguerite' ? 0.092 : 0.1;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.2;
    // Un point du pétale : avancée, écart sur le côté, hauteur.
    const p = (d: number, cote: number, y: number, v: number): [number, number, number, number] => [
      Math.cos(a) * d - Math.sin(a) * cote,
      haut + y,
      Math.sin(a) * d + Math.cos(a) * cote,
      v,
    ];
    if (genre === 'marguerite') {
      triangle(0.5, p(0.012, 0, 0, 0), p(long * 0.7, -0.024, 0.012, 0.7), p(long * 0.7, 0.024, 0.012, 0.7));
      triangle(0.5, p(long * 0.7, -0.024, 0.012, 0.7), p(long, 0, 0.004, 1), p(long * 0.7, 0.024, 0.012, 0.7));
    } else {
      triangle(0.5, p(0, 0, -0.01, 0), p(long * 0.62, -0.074, 0.034, 0.6), p(long * 0.62, 0.074, 0.034, 0.6));
      triangle(0.5, p(long * 0.62, -0.074, 0.034, 0.6), p(long, -0.036, 0.072, 1), p(long * 0.62, 0.074, 0.034, 0.6));
      triangle(0.5, p(long, -0.036, 0.072, 1), p(long, 0.036, 0.072, 1), p(long * 0.62, 0.074, 0.034, 0.6));
    }
  }
  const coeur = genre === 'marguerite' ? 0.028 : 0.022;
  for (let i = 0; i < 5; i++) {
    const [a, b] = [(i / 5) * Math.PI * 2, ((i + 1) / 5) * Math.PI * 2];
    triangle(1, [Math.cos(a) * coeur, haut + 0.012, Math.sin(a) * coeur, 0], [0, haut + 0.032, 0, 1], [Math.cos(b) * coeur, haut + 0.012, Math.sin(b) * coeur, 0]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(marques, 2));
  return g;
}

/** Les fleurs n'éclosent que là où la couleur est revenue. */
export function fleurs(region: Region, terrain: Terrain, part: number): THREE.Mesh[] {
  const etendue = 46;
  const cote = Math.round(72 * Math.sqrt(part));
  const { n, xz, fondu } = placer(cote, etendue);
  const carte = texture(terrain.carteRelief, terrain.uvCarte(xz)).level(0);
  const eclos = smoothstep(-0.4, -3, bordCouleur(xz));
  const garde = step(alea(n, 3), carte.b.mul(smoothstep(2, 2.6, carte.a)).mul(1.5));
  // Une même espèce pousse par taches.
  const espece = texture(bruit, xz.mul(0.07)).level(0).r.add(alea(n, 7).sub(0.5).mul(0.35));
  const [a, b, c] = region.palette.fleurs.map((f) => uniform(new THREE.Color(f))) as ShaderNodeObject[];

  return (['coquelicot', 'marguerite'] as const).map((genre) => {
    const coquelicot = genre === 'coquelicot';
    const sienne = coquelicot ? step(espece, 0.45) : step(0.45, espece);
    const taille = garde.mul(sienne).mul(fondu).mul(eclos).mul(alea(n, 4).mul(0.55).add(0.8));
    const matiere = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
    matiere.positionNode = Fn(() => {
      const p = positionGeometry;
      const angle = alea(n, 8).mul(6.283);
      const x = p.x.mul(cos(angle)).sub(p.z.mul(sin(angle)));
      const z = p.x.mul(sin(angle)).add(p.z.mul(cos(angle)));
      const souffle = vent(xz).mul(0.34).mul(p.y);
      return vec3(xz.x.add(x.add(souffle).mul(taille)), carte.r.add(p.y.mul(taille)), xz.y.add(z.add(souffle.mul(0.4)).mul(taille)));
    })() as never;
    matiere.normalNode = transformNormalToView(vec3(0, 1, 0)) as never;
    const genreUv = uv().x;
    const teinte = coquelicot ? a : varying(mix(b, c, step(0.62, espece)));
    const petale = teinte.mul(mix(coquelicot ? 0.62 : 0.86, 1.06, uv().y));
    const coeur = coquelicot ? vec3(0.05, 0.035, 0.05) : vec3(0.95, 0.62, 0.12);
    matiere.colorNode = mix(mix(vec3(0.16, 0.32, 0.1), petale, step(0.25, genreUv)), coeur, step(0.75, genreUv)) as never;
    matiere.mrtNode = traitLeger() as never;
    return tapis(corolle(genre), matiere, cote * cote);
  });
}

function tapis(g: THREE.BufferGeometry, matiere: THREE.Material, nombre: number): THREE.Mesh {
  const m = new THREE.Mesh(g, matiere);
  m.count = nombre;
  m.frustumCulled = false;
  m.receiveShadow = true;
  return m;
}

// ───────────────────────── Arbres ─────────────────────────

/** Une touche de pinceau : quelques feuilles sur fond transparent. */
function touffe(): THREE.Texture {
  const t = 128;
  const toile = document.createElement('canvas');
  toile.width = toile.height = t;
  const c = toile.getContext('2d')!;
  const r = hasard(12);
  c.fillStyle = '#fff';
  for (let i = 0; i < 21; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * t * 0.36;
    c.save();
    c.translate(t / 2 + Math.cos(a) * d, t / 2 + Math.sin(a) * d);
    c.rotate(a + (r() - 0.5) * 1.6);
    c.beginPath();
    const l = t * (0.095 + r() * 0.055);
    c.moveTo(-l, 0);
    c.quadraticCurveTo(0, -l * 0.75, l, 0);
    c.quadraticCurveTo(0, l * 0.75, -l, 0);
    c.fill();
    c.restore();
  }
  const texture = new THREE.CanvasTexture(toile);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return texture;
}

interface Boule {
  x: number;
  y: number;
  z: number;
  r: number;
  /** Hauteur de la boule par rapport à sa largeur. */
  plat?: number;
}

interface Port {
  tronc?: () => THREE.BufferGeometry;
  boules: Boule[];
  feuilles: number;
  taille: number;
}

/** Demi-largeur de chaque plante, pour ne jamais cacher l'enfant. */
export const LARGEURS: Record<Essence, number> = {
  rond: 1.5,
  peuplier: 0.8,
  chene: 2.4,
  sapin: 1.35,
  pin: 2.2,
  cerisier: 1.9,
  buisson: 0.7,
  fougere: 0.3,
  pousse: 0.4,
};

/** Trop basses pour gêner la vue pendant la marche. */
const BASSES: readonly Essence[] = ['buisson', 'fougere', 'pousse'];

const PORTS: Record<Exclude<Essence, 'sapin' | 'pousse' | 'fougere'>, Port> = {
  buisson: {
    boules: [
      { x: 0, y: 0.34, z: 0, r: 0.48, plat: 0.85 },
      { x: 0.46, y: 0.24, z: 0.1, r: 0.36, plat: 0.85 },
      { x: -0.42, y: 0.27, z: -0.08, r: 0.38, plat: 0.85 },
    ],
    feuilles: 110,
    taille: 0.4,
  },
  rond: {
    tronc: () => fut(0.13, 0.24, 1.6),
    boules: [
      { x: 0, y: 2.5, z: 0, r: 1.15 },
      { x: 0.75, y: 2.05, z: 0.2, r: 0.75 },
      { x: -0.7, y: 2.15, z: -0.25, r: 0.8 },
      { x: 0.1, y: 3.2, z: 0.1, r: 0.75 },
    ],
    feuilles: 300,
    taille: 0.66,
  },
  peuplier: {
    tronc: () => fut(0.1, 0.2, 1.3),
    boules: [
      { x: 0, y: 1.8, z: 0, r: 0.62 },
      { x: 0.05, y: 2.7, z: 0, r: 0.66 },
      { x: -0.04, y: 3.6, z: 0.05, r: 0.56 },
      { x: 0, y: 4.4, z: 0, r: 0.38 },
    ],
    feuilles: 230,
    taille: 0.52,
  },
  chene: {
    tronc: () => fut(0.2, 0.42, 2.3, [[0.9, 2.2, 0.8], [-0.9, 2.4, -0.7]]),
    boules: [
      { x: 0, y: 4, z: 0, r: 1.5 },
      { x: 1.35, y: 3.3, z: 0.3, r: 1.05 },
      { x: -1.3, y: 3.45, z: -0.3, r: 1.1 },
      { x: 0.2, y: 3.4, z: 1.2, r: 0.95 },
      { x: -0.2, y: 3.5, z: -1.2, r: 0.95 },
    ],
    feuilles: 420,
    taille: 0.82,
  },
  // Le pin parasol du bord de mer : un tronc nu, une cime en nuages plats.
  pin: {
    tronc: () => fut(0.12, 0.24, 3.9, [[1, 3.5, 0.95], [-1.05, 3.3, -0.9]]),
    boules: [
      { x: 0, y: 4.25, z: 0, r: 1.35, plat: 0.5 },
      { x: 1.25, y: 3.95, z: 0.3, r: 0.95, plat: 0.48 },
      { x: -1.3, y: 3.8, z: -0.2, r: 1, plat: 0.48 },
      { x: 0.2, y: 3.95, z: 1.1, r: 0.85, plat: 0.5 },
      { x: -0.2, y: 4, z: -1.1, r: 0.85, plat: 0.5 },
    ],
    feuilles: 400,
    taille: 0.56,
  },
  cerisier: {
    tronc: () => fut(0.14, 0.27, 1.8, [[0.8, 1.9, 0.75], [-0.75, 2, -0.7]]),
    boules: [
      { x: 0, y: 3, z: 0, r: 1.1 },
      { x: 1.1, y: 2.6, z: 0.3, r: 0.85 },
      { x: -1.1, y: 2.7, z: -0.2, r: 0.9 },
      { x: 0.1, y: 2.6, z: -1, r: 0.75 },
    ],
    feuilles: 350,
    taille: 0.62,
  },
};

function fut(haut: number, bas: number, h: number, branches: [number, number, number][] = []): THREE.BufferGeometry {
  const s = new Sculpture().ajouter(cylindre(haut, bas, h, 9), '#ffffff', { y: h / 2 - 0.1, bosse: 0.05, pied: 0.4 });
  for (const [x, y, rz] of branches) {
    s.ajouter(cylindre(haut * 0.45, haut * 0.8, Math.abs(x) * 1.9, 7), '#ffffff', { x: x / 2, y: y - 0.1, rz: -rz, pied: 0.1 });
  }
  return s.geometrie();
}

/** Des touches de feuillage posées sur des boules, éclairées comme elles. */
function feuillage(port: Port, graine: number): THREE.BufferGeometry {
  const r = hasard(graine);
  const surface = port.boules.reduce((s, b) => s + b.r ** 2, 0);
  const bas = Math.min(...port.boules.map((b) => b.y - b.r * (b.plat ?? 1)));
  const haut = Math.max(...port.boules.map((b) => b.y + b.r * (b.plat ?? 1)));
  const touches: THREE.BufferGeometry[] = [];
  const objet = new THREE.Object3D();
  for (const b of port.boules) {
    const nombre = Math.round((port.feuilles * b.r ** 2) / surface);
    for (let i = 0; i < nombre; i++) {
      // Spirale de Fibonacci : une répartition régulière sur la boule.
      const y = 1 - (2 * (i + 0.5)) / nombre;
      const rayon = Math.sqrt(1 - y * y);
      const a = i * 2.39996 + graine;
      const n = new THREE.Vector3(Math.cos(a) * rayon, y, Math.sin(a) * rayon);
      const p = n.clone().multiplyScalar(b.r * (0.82 + r() * 0.24));
      p.y *= b.plat ?? 1;
      p.add(new THREE.Vector3(b.x, b.y, b.z));
      const g = new THREE.PlaneGeometry(port.taille, port.taille);
      objet.position.copy(p);
      objet.lookAt(p.clone().add(n).add(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.1)));
      objet.rotateZ(r() * Math.PI * 2);
      objet.updateMatrix();
      g.applyMatrix4(objet.matrix);
      const normales = g.getAttribute('normal') as THREE.BufferAttribute;
      const teintes = new Float32Array(normales.count * 3);
      const h = (p.y - bas) / (haut - bas);
      const k = (0.72 + 0.42 * h) * (0.9 + r() * 0.2);
      for (let v = 0; v < normales.count; v++) {
        normales.setXYZ(v, n.x, n.y * 0.8 + 0.25, n.z);
        teintes.set([k, k * (0.97 + h * 0.05), k * (1.05 - h * 0.13)], v * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(teintes, 3));
      touches.push(g);
    }
  }
  return mergeGeometries(touches);
}

/** Un étage de sapin : ses branches retombent en pointes. */
function jupe(rayon: number, haut: number, pointes: number): THREE.BufferGeometry {
  const g = cone(rayon, haut, pointes * 2);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const h = 0.5 - p.getY(i) / haut;
    const pointe = Math.cos(Math.atan2(p.getX(i), p.getZ(i)) * pointes);
    const k = 1 + pointe * 0.13 * h;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) - pointe * 0.1 * rayon * h * h, p.getZ(i) * k);
  }
  return g;
}

/** Le sapin et, à part, la neige posée sur chaque étage. */
function sapin(): { branches: THREE.BufferGeometry; neige: THREE.BufferGeometry } {
  const branches = new Sculpture().ajouter(cylindre(0.1, 0.2, 1, 8), '#c98f77', { y: 0.4 });
  const neige = new Sculpture();
  const r = hasard(5);
  for (let i = 0; i < 5; i++) {
    const rayon = 1.3 - i * 0.225;
    const y = 1.1 + i * 0.72;
    const pointes = 10 - i;
    const pose = { ry: r() * 3, rx: (r() - 0.5) * 0.08, rz: (r() - 0.5) * 0.06, bosse: 0.05 };
    branches.ajouter(jupe(rayon, 1.25, pointes), '#ffffff', { ...pose, y, pied: 0.42 });
    neige.ajouter(jupe(rayon * 0.72, 0.8, pointes), '#ffffff', { ...pose, y: y + 0.27, bas: '#cfdcf4' });
  }
  return { branches: branches.geometrie(), neige: neige.geometrie() };
}

/** Une fougère : des palmes dentelées qui retombent en rosette. */
function fougere(): THREE.BufferGeometry {
  const r = hasard(21);
  const points: number[] = [];
  const teintes: number[] = [];
  const palmes = 9;
  for (let f = 0; f < palmes; f++) {
    const a = (f / palmes) * Math.PI * 2 + r() * 0.4;
    const long = 0.6 + r() * 0.28;
    const point = (s: number, cote: number) => {
      const d = long * s;
      const y = long * (1.55 * s - 1.45 * s * s) - Math.abs(cote) * 0.35;
      return [Math.cos(a) * d - Math.sin(a) * cote, y, Math.sin(a) * d + Math.cos(a) * cote] as const;
    };
    const clarte = 0.9 + r() * 0.2;
    const poser = (...sommets: (readonly [number, number])[]) => {
      for (const [s, cote] of sommets) {
        points.push(...point(s, cote));
        const k = (0.62 + 0.42 * s + Math.abs(cote) * 0.8) * clarte;
        teintes.push(k, k, k * 0.95);
      }
    };
    poser([0, -0.012], [0, 0.012], [1, 0]);
    for (let s = 0.16; s < 0.95; s += 0.1) {
      const large = long * 0.3 * Math.sin(Math.PI * Math.min(1, s * 0.86 + 0.12)) ** 0.8;
      for (const c of [-1, 1]) poser([s - 0.045, 0], [s + 0.055, 0], [s + 0.07, c * large]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(teintes, 3));
  g.computeVertexNormals();
  return g;
}

interface Plant {
  x: number;
  z: number;
  e: number;
  a: number;
}

/** Tire des emplacements loin du sentier et loin les uns des autres. */
export function semer(
  terrain: Terrain,
  nombre: number,
  r: Hasard,
  /** `large` : demi-largeur de ce qui pousse ; `arbre` : assez haut pour gêner aussi pendant la marche. */
  options: { min: number; max: number; ecart: number; mer?: number; raide?: number; large?: number; arbre?: boolean },
  occupes: Plant[] = [],
): Plant[] {
  const plants: Plant[] = [];
  const zMin = terrain.z0 + 8;
  const zMax = terrain.z0 + terrain.profondeur - 4;
  for (let essai = 0; plants.length < nombre && essai < nombre * 40; essai++) {
    const x = (r() - 0.5) * 96;
    const z = zMin + r() * (zMax - zMin);
    const d = terrain.distance(x, z);
    const e = 0.75 + r() * 0.6;
    const large = (options.large ?? 0) * e;
    // Plus dense près du sentier, là où l'enfant regarde.
    if (d < options.min + large || d > options.max || r() < ((d - options.min) / options.max) * 0.6) continue;
    if (terrain.degagement(x, z) < large) continue;
    if (large && terrain.ecartEpreuve(x, z) < large + 0.2) continue;
    if (options.arbre && terrain.ecartMarche(x, z) < large + 0.5) continue;
    if (options.mer !== undefined && terrain.hauteur(x, z) < options.mer + 0.6) continue;
    if (terrain.raideur(x, z) > (options.raide ?? 0.9)) continue;
    const trop = (p: Plant) => Math.hypot(p.x - x, p.z - z) < options.ecart * (0.5 + p.e * 0.5);
    if (plants.some(trop) || occupes.some(trop)) continue;
    plants.push({ x, z, e, a: r() * Math.PI * 2 });
  }
  return plants;
}

function planter(
  terrain: Terrain,
  plants: Plant[],
  g: THREE.BufferGeometry,
  matiere: THREE.Material,
  teinte: (i: number) => THREE.Color,
): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(g, matiere, plants.length);
  const o = new THREE.Object3D();
  plants.forEach((p, i) => {
    o.position.set(p.x, terrain.hauteur(p.x, p.z) - 0.06, p.z);
    o.rotation.set(0, p.a, 0);
    o.scale.set(p.e, p.e * (0.92 + (i % 5) * 0.05), p.e);
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
    m.setColorAt(i, teinte(i));
  });
  m.castShadow = m.receiveShadow = true;
  // Le paquet couvre toute la région : le trier ne ferait rien gagner.
  m.frustumCulled = false;
  return m;
}

function matiereFeuillage(): THREE.MeshLambertNodeMaterial {
  const matiere = new THREE.MeshLambertNodeMaterial({
    side: THREE.DoubleSide,
    vertexColors: true,
    alphaMap: touffe(),
    alphaTest: 0.5,
  });
  const balance = vent(positionLocal.xz).mul(positionLocal.y.mul(0.035));
  matiere.mrtNode = traitLeger() as never;
  matiere.positionNode = positionLocal.add(vec3(balance, 0, balance.mul(0.5))) as never;
  return matiere;
}

/** La couronne de l'arbre géant, au bout de la forêt. */
export function feuillageGeant(teinte: string): THREE.Mesh {
  const boules: Boule[] = [
    { x: 0, y: 12, z: 0, r: 4.4 },
    { x: 4, y: 10.4, z: 0.6, r: 3 },
    { x: -4.1, y: 10.7, z: 0.4, r: 3.1 },
    { x: 0.4, y: 10.6, z: 2.9, r: 2.8 },
    { x: -0.6, y: 14.6, z: 0, r: 3 },
  ];
  const matiere = matiereFeuillage();
  matiere.color.set(teinte);
  const m = new THREE.Mesh(feuillage({ boules, feuilles: 1000, taille: 1.6 }, 6), matiere);
  m.castShadow = true;
  return m;
}

export function arbres(region: Region, terrain: Terrain, part: number): THREE.Object3D[] {
  const r = hasard(region.id.length * 97 + 5);
  const objets: THREE.Object3D[] = [];
  const occupes: Plant[] = [];
  const matiereFeuilles = matiereFeuillage();
  const nuancier = (couleurs: string[]) => {
    const teintes = couleurs.map((f) => new THREE.Color(f));
    return () => teintes[Math.floor(r() * teintes.length)]!.clone().offsetHSL((r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.07);
  };
  const cime = nuancier(region.palette.feuillages);
  const sousBois = nuancier(region.palette.sousBois);
  const tronc = new THREE.Color(region.palette.tronc);

  for (const [essence, nombre] of region.essences) {
    const large = LARGEURS[essence];
    const arbre = !BASSES.includes(essence);
    const plants = semer(terrain, Math.round(nombre * (0.5 + part / 2)), r, {
      min: 2.4,
      max: arbre ? 44 : 26,
      ecart: arbre ? 1.1 + large : 1.2,
      mer: region.mer,
      large,
      arbre,
    }, occupes);
    occupes.push(...plants);
    if (essence === 'sapin' || essence === 'pousse') {
      const { branches, neige } = sapin();
      const blanc = new THREE.Color('#fbfcff');
      if (essence === 'pousse') for (const p of plants) p.e *= 0.3;
      objets.push(planter(terrain, plants, branches, matierePeinte(), essence === 'sapin' ? cime : sousBois));
      objets.push(planter(terrain, plants, neige, matierePeinte(), () => blanc));
      continue;
    }
    if (essence === 'fougere') {
      const matiere = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide, vertexColors: true });
      matiere.normalNode = transformNormalToView(vec3(0, 1, 0)) as never;
      matiere.mrtNode = traitLeger() as never;
      const touffes = planter(terrain, plants, fougere(), matiere, sousBois);
      touffes.castShadow = false;
      objets.push(touffes);
      continue;
    }
    const port = PORTS[essence];
    if (port.tronc) objets.push(planter(terrain, plants, port.tronc(), matierePeinte(), () => tronc));
    const feuilles = planter(terrain, plants, feuillage(port, essence.length), matiereFeuilles, large ? cime : sousBois);
    // L'ombre d'une feuille sur sa voisine salirait l'aplat de couleur.
    feuilles.receiveShadow = false;
    objets.push(feuilles);
  }
  return objets;
}

export function rochers(region: Region, terrain: Terrain): THREE.InstancedMesh {
  const r = hasard(region.id.length * 31 + 9);
  const { roche, coiffe } = region.palette;
  const claire = new THREE.Color(roche).offsetHSL(0, 0, 0.05);
  const g = new Sculpture()
    .ajouter(boule(0.6, 2), roche, { y: 0.14, e: [1.2, 0.85, 1], bosse: 0.13, pied: 0.4 })
    .ajouter(boule(0.32, 1), claire, { x: 0.7, y: 0.04, z: 0.25, bosse: 0.06, pied: 0.4 })
    .ajouter(boule(0.17, 1), claire, { x: 0.42, y: 0, z: 0.62, bosse: 0.03, pied: 0.4 })
    .ajouter(boule(0.46, 2), coiffe, { x: -0.06, y: 0.5, z: -0.05, e: [1.15, 0.33, 0.95], bosse: 0.09, pied: 0.25 })
    .geometrie();
  const plants = semer(terrain, region.rochers, r, { min: 1.7, max: 38, ecart: 2, raide: 3, large: 0.9 });
  for (const p of plants) p.e *= 0.6 + r() * 1.1;
  return planter(terrain, plants, g, matierePeinte(), () => new THREE.Color().setScalar(0.94 + r() * 0.12));
}
