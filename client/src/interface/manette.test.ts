import { expect, test } from 'vitest';
import { stick, voisin } from './manette';

const droite = { x: 1, y: 0 };
const bas = { x: 0, y: 1 };

test('un stick au repos ne bouge pas, et va doucement avant d’aller vite', () => {
  expect(stick(0.1, -0.12)).toEqual({ x: 0, y: 0 });
  expect(stick(0.5, 0).x).toBeGreaterThan(0.2);
  expect(stick(0.5, 0).x).toBeLessThan(0.6);
  expect(stick(1, 0).x).toBe(1);
});

test('la croix va au voisin, pas au plus lointain ni derrière', () => {
  const rangee = [{ x: 0, y: 0 }, { x: 200, y: 30 }, { x: 400, y: -20 }];
  expect(voisin(rangee, { x: 0, y: 0 }, droite)).toBe(1);
  expect(voisin(rangee, { x: 200, y: 30 }, droite)).toBe(2);
  expect(voisin(rangee, { x: 400, y: -20 }, droite)).toBe(-1);
});

test('une tuile seule sur la rangée du dessous reste à portée', () => {
  const tuiles = [{ x: 520, y: 558 }, { x: 628, y: 558 }, { x: 973, y: 558 }, { x: 798, y: 684 }];
  for (const de of tuiles.slice(0, 3)) expect(voisin(tuiles, de, bas)).toBe(3);
  expect(voisin(tuiles, tuiles[0]!, droite)).toBe(1);
  // Les cases remplies, au-dessus, ne font pas sauter la rangée des tuiles.
  const cases = [{ x: 752, y: 407 }, { x: 845, y: 407 }];
  expect(voisin([...cases, ...tuiles], tuiles[3]!, { x: 0, y: -1 })).toBe(3);
  expect(voisin([...cases, ...tuiles], cases[0]!, bas)).toBe(3);
});

test('des bulles au bouton de validation, dessous et au centre', () => {
  const valider = [{ x: 300, y: 400 }];
  expect(voisin(valider, { x: 100, y: 200 }, bas)).toBe(0);
  expect(voisin(valider, { x: 100, y: 200 }, droite)).toBe(0);
  expect(voisin(valider, { x: 100, y: 200 }, { x: 0, y: -1 })).toBe(-1);
});
