import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Chut, decouper, Filou } from './personnages';

const modele = async (nom: string) => {
  const octets = readFileSync(`public/modeles/${nom}.glb`);
  const fichier = await new GLTFLoader().parseAsync(new Uint8Array(octets).buffer, '');
  return decouper(fichier, nom);
};

// Un objet de plusieurs couleurs avalait ses enfants : les yeux, soudés à la
// tête, ne clignaient plus.
test.each([
  ['enfant', ['corps', 'tete', 'yeux', 'pan', 'bras_g', 'bras_d', 'jambe_g', 'jambe_d', 'cheveux_1', 'cheveux_2', 'cheveux_3']],
  ['filou', ['corps', 'tete', 'yeux', 'oreille_g', 'oreille_d', 'queue', 'patte_av_g', 'patte_av_d', 'patte_ar_g', 'patte_ar_d']],
  ['chut', ['corps', 'yeux', 'bouche']],
])('chaque partie mobile de « %s » est séparée', async (nom, attendues) => {
  const p = (await modele(nom)).parties;
  expect([...p.keys()].sort()).toEqual([...attendues].sort());
  // Les deux yeux et leurs reflets.
  expect(p.get('yeux')!.morceaux).toHaveLength(4);
  for (const [partie, { pivot }] of p) if (partie !== 'corps') expect(pivot.length(), partie).toBeGreaterThan(0.1);
});

// La queue sautait de 30 degrés d'une image à l'autre dès que Filou changeait
// d'allure, et de plus en plus souvent quand la partie durait.
test.each([0, 60, 1200])('après %i secondes de jeu, rien ne saute quand l\'allure change', async (age) => {
  const filou = new Filou();
  filou['assembler'](await modele('filou'), {});
  const chut = new Chut();
  chut['assembler'](await modele('chut'), {});
  const poses = () => {
    const [queue, tete] = [filou['parties'].queue!.rotation, filou['parties'].tete!.rotation];
    return [queue.x, queue.z, tete.x, tete.y, tete.z, chut['parties'].corps!.scale.y];
  };
  let avant: number[] | null = null;
  for (let i = 0; i < 360; i++) {
    // Une seconde de repos, trois de course, puis l'arrêt.
    filou.marche += ((i > 60 && i < 240 ? 1 : 0) - filou.marche) * 0.14;
    filou.curieux = i > 280 ? 1 : 0;
    chut.libre = i > 60;
    filou.avancer(1 / 60, age + i / 60);
    chut.avancer(1 / 60, age + i / 60);
    const apres = poses();
    avant?.forEach((v, k) => expect(Math.abs(apres[k]! - v), `mouvement ${k}, image ${i}`).toBeLessThan(0.06));
    avant = apres;
  }
});
