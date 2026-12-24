import { beforeEach, expect, test, vi } from 'vitest';

const garde = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (c: string) => garde.get(c) ?? null,
  setItem: (c: string, v: string) => void garde.set(c, v),
  removeItem: (c: string) => void garde.delete(c),
});
const { Minuteur } = await import('./minuteur');

/** Le dessin n'a pas sa place ici : seul le temps compte. */
vi.mock('./dom', () => ({ h: () => ({ style: { setProperty() {} }, setAttribute() {}, hidden: false }) }));

const MINUTE = 60_000;
let heure = 0;
const nouveau = () => new Minuteur(() => heure);

beforeEach(() => {
  garde.clear();
  heure = new Date(2026, 0, 5, 17).getTime();
});

test('sans durée, le jeu ne finit jamais', () => {
  const m = nouveau();
  m.lancer();
  heure += 300 * MINUTE;
  expect([m.reste, m.fini]).toEqual([null, false]);
});

test('le temps se finit à la minute choisie, et recharger la page n’en rend pas', () => {
  nouveau().regler(12);
  nouveau().lancer();
  heure += 11 * MINUTE;
  const m = nouveau();
  m.lancer();
  expect([m.reste, m.fini]).toEqual([1, false]);
  heure += MINUTE;
  m.lancer();
  expect([m.reste, m.fini]).toEqual([0, true]);
});

test('le parent rouvre le jeu, le lendemain aussi, avec la même durée', () => {
  const m = nouveau();
  m.regler(10);
  m.lancer();
  heure += 20 * MINUTE;
  expect(m.fini).toBe(true);
  m.regler(5);
  expect(m.fini).toBe(false);
  m.lancer();
  expect(m.reste).toBe(5);
  heure += 24 * 60 * MINUTE;
  expect(m.fini).toBe(false);
  m.lancer();
  expect(m.reste).toBe(5);
});

test('une partie peut passer minuit', () => {
  heure = new Date(2026, 0, 5, 23, 55).getTime();
  const m = nouveau();
  m.regler(10);
  m.lancer();
  expect(m.reste).toBe(10);
  heure += 9 * MINUTE;
  expect([m.reste, m.fini]).toEqual([1, false]);
});
