import { expect, test } from 'vitest';
import { bruit2d, fractal, hasard, textureBruit } from './bruit';

test('le même monde à chaque visite', () => {
  const [a, b] = [hasard(7), hasard(7)];
  expect(Array.from({ length: 5 }, a)).toEqual(Array.from({ length: 5 }, b));
});

test('le bruit périodique se raccorde sans couture', () => {
  for (const y of [0.3, 2.7, 5.1]) {
    expect(bruit2d(0, y, 1, 8)).toBeCloseTo(bruit2d(8, y, 1, 8), 10);
    expect(fractal(0, y, 3, 1, 8)).toBeCloseTo(fractal(8, y, 3, 1, 8), 10);
  }
});

test('chaque canal de la texture occupe toute son étendue', () => {
  const { data } = textureBruit(64).image as { data: Uint8Array };
  for (let canal = 0; canal < 4; canal++) {
    const valeurs = data.filter((_, i) => i % 4 === canal);
    expect(Math.min(...valeurs)).toBeLessThan(90);
    expect(Math.max(...valeurs)).toBeGreaterThan(165);
  }
});
