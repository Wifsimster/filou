import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { REGIONS } from './regions';
import { Sentier } from './terrain';

const progression = readFileSync('../contenu/cp/progression.toml', 'utf8');
const etapes = [...progression.matchAll(/^\[\[etape\]\][^[]*?^region = "(\w+)"/gm)].map((m) => m[1]!);
const regions = [...progression.matchAll(/^\[\[region\]\]\s+id = "(\w+)"/gm)].map((m) => ({
  id: m[1]!,
  quetes: etapes.filter((r) => r === m[1]).length,
}));

test('chaque région du programme a son décor', () => {
  expect(regions.length).toBe(5);
  for (const { id } of regions) expect(REGIONS).toHaveProperty(id);
});

test('le coloriage a une tache pour chaque quête', () => {
  // La 12e est réservée au récit, la 13e au départ.
  for (const { quetes } of regions) {
    expect(quetes).toBeGreaterThan(5);
    expect(quetes).toBeLessThanOrEqual(11);
  }
});

test('le sentier avance toujours, sans virage impossible', () => {
  regions.forEach(({ quetes }, i) => {
    const s = new Sentier(quetes, (i + 1) * 1.7);
    expect(s.etapes).toHaveLength(quetes + 2);
    for (let z = 0; z > -s.longueur; z -= 0.5) expect(Math.abs(s.x(z - 0.5) - s.x(z))).toBeLessThan(0.75);
  });
});
