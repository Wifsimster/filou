import { expect, test, type APIRequestContext } from '@playwright/test';
import type { Aventure, Enfant } from '../src/api';
import { Robot } from './robot';

/** Le plus léger des réglages : la machine de test dessine sans carte graphique. */
const LEGER = '?webgl&qualite=basse';

/** Termine d'avance toutes les quêtes de la première région. */
async function finirLaPrairie(request: APIRequestContext, enfant: Enfant): Promise<void> {
  const aventure = (await (await request.get(`/api/enfants/${enfant.id}/aventure`)).json()) as Aventure;
  for (const q of aventure.regions[0]!.quetes) {
    const r = await request.post(`/api/enfants/${enfant.id}/quetes/${q.etape}`);
    expect(r.ok()).toBe(true);
  }
}

test.beforeEach(({ page }) => {
  // Une seule erreur dans la page, et la partie n'est pas réussie.
  page.on('pageerror', (e) => {
    throw e;
  });
});

test("un enfant crée son profil, lit sa première quête et la retrouve faite", async ({ page }) => {
  const robot = new Robot(page);
  await robot.ouvrir(LEGER);
  await robot.entrer('Lou');
  await robot.marcher();
  const epreuves = await robot.quete();
  expect(epreuves.map((e) => e.genre)).toContain('pierre');
  await robot.retour();

  await robot.ouvrir(LEGER);
  await robot.entrer('Lou');
  await page.getByRole('button', { name: 'La carte' }).click();
  await expect(page.locator('.voyage li').first().locator('.points .fait')).toHaveCount(1);
  // La forêt dort encore.
  await page.getByRole('button', { name: 'La forêt' }).click();
  await expect(page.locator('.voyage')).toBeVisible();
});

test('une erreur de lecture est accompagnée, puis le récit ouvre la région suivante', async ({ page, request }) => {
  const enfant = (await (await request.post('/api/enfants', { data: { prenom: 'Max', avatar: 'prune' } })).json()) as Enfant;
  await finirLaPrairie(request, enfant);
  const robot = new Robot(page);
  await robot.ouvrir(LEGER);
  await robot.entrer('Max');
  await robot.marcher();
  await robot.recit();
  await expect(page.locator('.voyage')).toBeVisible({ timeout: 120_000 });

  await page.getByRole('button', { name: 'La forêt' }).click();
  await expect(page.locator('.tableau')).toBeVisible({ timeout: 120_000 });
  await robot.marcher();
  const epreuves = await robot.quete({ fautes: 1 });
  expect(epreuves.map((e) => e.genre)).toEqual(expect.arrayContaining(['pierre', 'sort', 'image', 'forge', 'phrase']));
  await robot.retour();

  const progres = await (await request.get(`/api/enfants/${enfant.id}/progres`)).json();
  const [jour] = progres.journees;
  expect(jour.justes).toBe(jour.epreuves - 1);
});

test("l'espace parent est protégé, et les sons vus en classe ouvrent la suite", async ({ page, request }) => {
  const enfant = (await (await request.post('/api/enfants', { data: { prenom: 'Nina', avatar: 'tilleul' } })).json()) as Enfant;
  const robot = new Robot(page);
  await robot.ouvrir(LEGER);
  await robot.entrer('Nina');
  await page.getByRole('button', { name: 'La carte' }).click();
  await page.getByRole('button', { name: 'Espace parent' }).click();
  const portillon = page.locator('.portillon');
  await portillon.locator('input').fill('1');
  await page.keyboard.press('Enter');
  await expect(page.locator('.parent')).toHaveCount(0);
  const [a, b] = /(\d+)\s*×\s*(\d+)/.exec(await portillon.innerText())!.slice(1).map(Number) as [number, number];
  await portillon.locator('input').fill(String(a * b));
  await page.keyboard.press('Enter');
  await page.getByRole('tab', { name: 'Vus en classe' }).click();
  await page.getByRole('button', { name: 'Tout cocher ou décocher' }).first().click();
  await expect
    .poll(async () => {
      const aventure = (await (await request.get(`/api/enfants/${enfant.id}/aventure`)).json()) as Aventure;
      return aventure.regions[0]!.quetes.filter((q) => q.ouverte).length;
    })
    .toBeGreaterThan(6);
});
