import { beforeEach, expect, test, vi } from 'vitest';

const garde = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (c: string) => garde.get(c) ?? null,
  setItem: (c: string, v: string) => void garde.set(c, v),
  removeItem: (c: string) => void garde.delete(c),
});

/** La page croit être dans la fenêtre Windows, ou dans un navigateur. */
let fenetre = true;
vi.mock('./dom', () => ({ dansLaFenetre: () => fenetre }));

let demandes: string[] = [];
let refus: string | null = null;
vi.mock('../api', () => ({
  api: {
    ecran: (e: string) => {
      demandes.push(e);
      return refus === null ? Promise.resolve() : Promise.reject(new Error(refus));
    },
  },
}));

/** Le plein écran d'un navigateur, en plus simple. */
let plein = false;
vi.stubGlobal('document', {
  fullscreenEnabled: true,
  get fullscreenElement() {
    return plein ? {} : null;
  },
  documentElement: {
    requestFullscreen: () => {
      plein = true;
      return Promise.resolve();
    },
  },
  exitFullscreen: () => {
    plein = false;
    return Promise.resolve();
  },
});

const { choisirEcran, ecranActuel, ecranReglable, ecransPossibles, retrouverLaPlace } = await import('./ecran');

beforeEach(() => {
  garde.clear();
  demandes = [];
  refus = null;
  fenetre = true;
  plein = false;
});

test('dans la fenêtre, le choix part au serveur et se retrouve au lancement suivant', async () => {
  expect(ecransPossibles().map(([e]) => e)).toEqual(['fenetre', 'sans-bordure', 'plein-ecran']);
  expect(ecranActuel()).toBe('fenetre');

  await choisirEcran('sans-bordure');
  expect([demandes, ecranActuel()]).toEqual([['sans-bordure'], 'sans-bordure']);

  // Au lancement d'après, la fenêtre reprend sa place sans que personne y touche.
  demandes = [];
  await retrouverLaPlace();
  expect(demandes).toEqual(['sans-bordure']);
});

test('un refus du serveur ne laisse pas un réglage qui ment', async () => {
  await choisirEcran('plein-ecran');
  refus = "ce serveur n'a pas de fenêtre";
  await expect(choisirEcran('fenetre')).rejects.toThrow();
  expect(ecranActuel()).toBe('plein-ecran');
});

test('une fenêtre laissée telle quelle ne demande rien au serveur', async () => {
  await retrouverLaPlace();
  await choisirEcran('fenetre');
  await retrouverLaPlace();
  expect(demandes).toEqual(['fenetre']);
});

test("dans un navigateur, le plein écran est celui de la page, et rien ne va jusqu'au serveur", async () => {
  fenetre = false;
  expect(ecransPossibles().map(([e]) => e)).toEqual(['fenetre', 'plein-ecran']);

  await choisirEcran('plein-ecran');
  expect([plein, ecranActuel()]).toEqual([true, 'plein-ecran']);
  await choisirEcran('fenetre');
  expect([plein, ecranActuel()]).toEqual([false, 'fenetre']);

  await retrouverLaPlace();
  expect([demandes, ecranReglable()]).toEqual([[], true]);
});
