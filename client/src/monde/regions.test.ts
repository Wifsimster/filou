import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { REGIONS } from './regions';
import { Sentier, Terrain } from './terrain';
import { hasard } from '../rendu/bruit';
import { LARGEURS, semer } from './vegetation';

const progression = readFileSync('../contenu/cp/progression.toml', 'utf8');
const etapes = [...progression.matchAll(/^\[\[etape\]\][^[]*?^region = "(\w+)"/gm)].map((m) => m[1]!);
const regions = [...progression.matchAll(/^\[\[region\]\]\s+id = "(\w+)"/gm)].map((m) => ({
  id: m[1]!,
  quetes: etapes.filter((r) => r === m[1]).length,
}));
const bonus = readFileSync('../contenu/cp/bonus.toml', 'utf8');
regions.push({ id: /^\[region\]\s+id = "(\w+)"/m.exec(bonus)![1]!, quetes: bonus.match(/^\[\[seance\]\]/gm)!.length });

test('chaque région du programme a son décor', () => {
  expect(regions.length).toBe(6);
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

/** Distance d'un point au segment [a, b], vus de dessus. */
function ecart(p: { x: number; z: number }, a: [number, number], b: [number, number]): number {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.min(1, Math.max(0, ((p.x - a[0]) * dx + (p.z - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p.x - a[0] - dx * t, p.z - a[1] - dz * t);
}

// Un chêne poussait devant la caméra : on ne voyait plus que ses feuilles.
test.each(regions.map((r, i) => [r.id, r.quetes, i] as const))('%s : aucun arbre devant la caméra', (id, quetes, i) => {
  const region = REGIONS[id]!;
  const sentier = new Sentier(quetes, (i + 1) * 1.7);
  const terrain = new Terrain(region, sentier);
  const large = Math.max(...region.essences.map(([e]) => LARGEURS[e]));
  const arbres = [1, 2, 3].flatMap((graine) => semer(terrain, 80, hasard(graine), { min: 2.4, max: 44, ecart: 3, large, arbre: true }));
  expect(arbres.length).toBeGreaterThan(60);
  const marge = (a: [number, number], b: [number, number]) => Math.min(...arbres.map((arbre) => ecart(arbre, a, b) - large * arbre.e));
  for (let q = 0; q < quetes; q++) {
    const pierre = sentier.pierre(q);
    const enfant = pierre.x - sentier.cote(q) * 2.45;
    for (const recul of [8, 13, 17]) {
      const camera: [number, number] = [(enfant + pierre.x) / 2 + 0.4, pierre.y + 0.8 + recul];
      for (const x of [enfant, pierre.x]) expect(marge(camera, [x, pierre.y + 0.5])).toBeGreaterThan(0);
    }
  }
  // En marchant, au milieu du sentier ou au bord.
  for (let z = -3; z > -sentier.longueur; z -= 1) {
    for (const bord of [-2.4, 0, 2.4]) {
      const x = sentier.x(z) + bord;
      const camera: [number, number] = [x * 0.8 + sentier.x(z - 6) * 0.2 + 0.3, z + 7.6];
      expect(marge(camera, [x, z])).toBeGreaterThan(-0.1);
    }
  }
});
