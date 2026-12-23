/** Hasard reproductible et bruit continu : le monde est le même à chaque visite. */

import * as THREE from 'three/webgpu';

export type Hasard = () => number;

export function hasard(graine: number): Hasard {
  let etat = graine >>> 0;
  return () => {
    etat = (etat + 0x6d2b79f5) >>> 0;
    let t = etat;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Passe doucement de 0 à 1 quand `x` va de `a` à `b`. */
export function lisse(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function hachage(x: number, y: number, graine: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(graine, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Bruit de valeur entre 0 et 1. Avec `periode`, il se raccorde à lui-même. */
export function bruit2d(x: number, y: number, graine = 0, periode = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const boucle = (n: number) => (periode ? ((n % periode) + periode) % periode : n);
  const coin = (dx: number, dy: number) => hachage(boucle(xi + dx), boucle(yi + dy), graine);
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const haut = coin(0, 0) * (1 - u) + coin(1, 0) * u;
  const bas = coin(0, 1) * (1 - u) + coin(1, 1) * u;
  return haut * (1 - v) + bas * v;
}

export function fractal(x: number, y: number, octaves: number, graine = 0, periode = 0): number {
  let total = 0;
  let poids = 0;
  let amplitude = 1;
  let frequence = 1;
  for (let o = 0; o < octaves; o++) {
    total += amplitude * bruit2d(x * frequence, y * frequence, graine + o * 17, periode * frequence);
    poids += amplitude;
    amplitude *= 0.5;
    frequence *= 2;
  }
  return total / poids;
}

/**
 * Quatre bruits dans une texture qui se répète : taches larges, taches
 * moyennes, grain du papier, fibres. Lire une texture coûte bien moins cher à
 * une tablette que calculer le bruit pour chaque point de l'écran.
 */
export function textureBruit(taille = 256): THREE.DataTexture {
  const octets = new Uint8Array(taille * taille * 4);
  const canaux = [
    (u: number, v: number) => fractal(u * 4, v * 4, 5, 1, 4),
    (u: number, v: number) => fractal(u * 8, v * 8, 4, 2, 8),
    (u: number, v: number) => fractal(u * 64, v * 64, 2, 3, 64),
    (u: number, v: number) => fractal(u * 12, v * 96, 2, 4, 12),
  ];
  for (let y = 0; y < taille; y++) {
    for (let x = 0; x < taille; x++) {
      const i = (y * taille + x) * 4;
      canaux.forEach((canal, c) => {
        // Le bruit fractal reste groupé autour de 0,5 : on l'étale.
        const v = (canal(x / taille, y / taille) - 0.5) * 1.7 + 0.5;
        octets[i + c] = Math.round(Math.min(1, Math.max(0, v)) * 255);
      });
    }
  }
  const texture = new THREE.DataTexture(octets, taille, taille);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
