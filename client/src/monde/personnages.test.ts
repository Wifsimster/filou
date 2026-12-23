import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { decouper } from './personnages';

const parties = async (nom: string) => {
  const octets = readFileSync(`public/modeles/${nom}.glb`);
  const fichier = await new GLTFLoader().parseAsync(new Uint8Array(octets).buffer, '');
  return decouper(fichier, nom).parties;
};

// Un objet de plusieurs couleurs avalait ses enfants : les yeux, soudés à la
// tête, ne clignaient plus.
test.each([
  ['enfant', ['corps', 'tete', 'yeux', 'pan', 'bras_g', 'bras_d', 'jambe_g', 'jambe_d', 'cheveux_1', 'cheveux_2', 'cheveux_3']],
  ['filou', ['corps', 'tete', 'yeux', 'oreille_g', 'oreille_d', 'queue', 'patte_av_g', 'patte_av_d', 'patte_ar_g', 'patte_ar_d']],
  ['chut', ['corps', 'yeux', 'bouche']],
])('chaque partie mobile de « %s » est séparée', async (nom, attendues) => {
  const p = await parties(nom);
  expect([...p.keys()].sort()).toEqual([...attendues].sort());
  // Les deux yeux et leurs reflets.
  expect(p.get('yeux')!.morceaux).toHaveLength(4);
  for (const [partie, { pivot }] of p) if (partie !== 'corps') expect(pivot.length(), partie).toBeGreaterThan(0.1);
});
