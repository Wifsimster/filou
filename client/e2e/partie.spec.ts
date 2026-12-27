import { expect, test, type APIRequestContext } from '@playwright/test';
import type { Aventure, Enfant, Epreuve, Livre } from '../src/api';
import { ManetteDeTest } from './manette';
import { Robot } from './robot';

/** Le plus léger des réglages : la machine de test dessine sans carte graphique. */
const LEGER = '?webgl&qualite=basse';

async function creer(request: APIRequestContext, prenom: string): Promise<Enfant> {
  return (await (await request.post('/api/enfants', { data: { prenom, avatar: 'prune' } })).json()) as Enfant;
}

/** Termine d'avance les premières quêtes de la prairie, ou toutes. */
async function avancer(request: APIRequestContext, enfant: Enfant, nombre?: number): Promise<void> {
  const aventure = (await (await request.get(`/api/enfants/${enfant.id}/aventure`)).json()) as Aventure;
  for (const q of aventure.regions[0]!.quetes.slice(0, nombre)) {
    const r = await request.post(`/api/enfants/${enfant.id}/quetes/${q.etape}`);
    expect(r.ok()).toBe(true);
  }
}

test.beforeEach(async ({ page }) => {
  // `FILOU_LENTEUR=12 pnpm e2e` imite la machine de la CI, ou une vieille tablette.
  const rate = Number(process.env.FILOU_LENTEUR ?? 1);
  if (rate > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate });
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
  const enfant = await creer(request, 'Max');
  await avancer(request, enfant);
  const robot = new Robot(page);
  await robot.ouvrir(LEGER);
  await robot.entrer('Max');
  await robot.marcher();
  // Un doigt pressé referme le livre pendant le bravo : l'histoire reste gagnée.
  await robot.recit(async (n) => {
    if (n >= 0) return;
    await page.evaluate(() => {
      const fermer = () => document.querySelector<HTMLElement>('.recit .fermer')!.click();
      for (const c of document.querySelectorAll('.question .carte')) c.addEventListener('click', () => setTimeout(fermer, 300));
    });
  });
  await expect(page.locator('.voyage')).toBeVisible({ timeout: 120_000 });

  await page.getByRole('button', { name: 'La forêt' }).click();
  await expect(page.locator('.tableau')).toBeVisible({ timeout: 120_000 });
  await robot.marcher();
  const epreuves = await robot.quete({ fautes: 1 });
  expect(epreuves.map((e) => e.genre)).toEqual(expect.arrayContaining(['sort', 'image', 'forge', 'phrase']));
  await robot.plusTard();
  await robot.retour();

  const progres = await (await request.get(`/api/enfants/${enfant.id}/progres`)).json();
  const [jour] = progres.journees;
  expect(jour.justes).toBe(jour.epreuves - 1);
});

test('une quête offre un petit livre, rangé ensuite dans la bibliothèque', async ({ page, request }) => {
  const enfant = await creer(request, 'Léa');
  await avancer(request, enfant, 7);
  const robot = new Robot(page);
  await robot.ouvrir(LEGER);
  await robot.entrer('Léa');
  await robot.marcher();
  const epreuves = await robot.quete();
  // Dès la première période, on écrit une phrase entière.
  expect(epreuves.map((e) => e.genre)).toContain('train');
  const livre = (await (await request.get('/api/livres/1-8')).json()) as Livre;
  const lire = page.getByRole('button', { name: 'Lire maintenant' });
  await expect(lire).toBeVisible({ timeout: 90_000 });
  await robot.livre(livre, () => lire.click());
  await robot.retour();

  await page.getByRole('button', { name: 'La bibliothèque' }).click();
  const tome = page.getByRole('button', { name: livre.titre });
  await expect(tome.locator('.etoile')).toBeVisible();
  await expect(page.locator('.tome.ferme')).toHaveCount(0);
  // Un livre déjà lu se rouvre, et se referme quand on veut.
  await tome.click();
  await page.getByRole('button', { name: 'Ouvrir le livre' }).click();
  await expect(page.locator('.numero')).toHaveText(`1 / ${livre.pages.length}`);
  await page.getByRole('button', { name: 'Arrêter' }).click();
  await robot.retour();
  const { livres } = (await (await request.get(`/api/enfants/${enfant.id}/aventure`)).json()) as Aventure;
  expect(livres.filter((l) => l.lu).map((l) => l.etape)).toEqual(['1-8']);
});

test('seul le premier essai de lecture compte, et une erreur fait relire le livre', async ({ page, request }) => {
  const enfant = await creer(request, 'Tom');
  await avancer(request, enfant, 6);
  const robot = new Robot(page);
  await robot.ouvrir(LEGER);
  await robot.entrer('Tom');
  const lire = async (etape: string, surPage?: (n: number, livre: Livre) => Promise<void>) => {
    const livre = (await (await request.get(`/api/livres/${etape}`)).json()) as Livre;
    await page.getByRole('button', { name: 'La bibliothèque' }).click();
    await expect(page.locator('.tome:not(.ferme)')).toHaveCount(4);
    await robot.livre(livre, () => page.getByRole('button', { name: livre.titre, exact: true }).click(), (n) => surPage?.(n, livre) ?? Promise.resolve());
    await robot.retour();
    return (await (await request.get(`/api/enfants/${enfant.id}/progres`)).json()).journees as { epreuves: number; justes: number }[];
  };

  // Une page dite par le jeu : l'histoire reste un plaisir, sans rien prouver.
  const ecoute = await lire('1-3', async (n) => {
    if (n === 0) await page.getByRole('button', { name: 'Écouter la phrase' }).click({ timeout: 30_000 });
  });
  expect(ecoute).toEqual([]);

  // La première question est réussie, la seconde ratée : on relit, dessins compris.
  const ratee = await lire('1-6', async (n, livre) => {
    if (n >= 0) return;
    const mauvaise = livre.questions.at(-1)!.reponses.find((r) => !r.juste)!.valeur;
    await page.locator('.question .carte', { has: page.locator(`img[src$="/${mauvaise}.svg"]`) }).click();
    for (const i of livre.pages.keys()) {
      await expect(page.locator('.numero')).toHaveText(`${i + 1} / ${livre.pages.length}`, { timeout: 30_000 });
      await expect(page.locator('.illustration')).toHaveClass(/vue/);
      await page.getByRole('button', { name: 'Page suivante' }).click();
    }
    await expect(page.locator('.question .carte')).toHaveCount(3);
  });
  expect(ratee).toMatchObject([{ epreuves: 1, justes: 0 }]);

  // Le relire sans faute n'efface pas la première lecture et n'en ajoute pas.
  expect(await lire('1-6')).toMatchObject([{ epreuves: 1, justes: 0 }]);
});

test('une quête entière se joue à la manette', async ({ page, request }) => {
  const enfant = await creer(request, 'Kim');
  await avancer(request, enfant, 2);
  const manette = new ManetteDeTest(page);
  await manette.installer();
  const robot = new Robot(page, undefined, manette);
  await robot.ouvrir(LEGER);
  await manette.brancher();
  await manette.presser('A');
  await manette.choisir(page.getByRole('button', { name: 'Kim' }));
  await robot.arriver();

  // La touche affichée sur le bouton est celle qui marche, et B referme.
  await expect(page.getByRole('button', { name: 'Le livre des sons' })).toHaveAttribute('data-touche', 'X');
  await manette.presser('X');
  await expect(page.locator('.livre')).toBeVisible();
  await manette.presser('B');
  await expect(page.locator('.livre')).toHaveCount(0);

  await manette.pousser(0, -1);
  await expect(page.locator('.appel:not(.faite)')).toBeVisible({ timeout: 90_000 });
  await manette.pousser(0, 0);
  const epreuves = await robot.quete({ fautes: 1 });
  expect(epreuves.map((e) => e.genre)).toEqual(expect.arrayContaining(['pierre', 'chasse', 'sort', 'image', 'forge', 'phrase']));
  // Le livre gagné attendra : B, comme partout, referme.
  await expect(page.locator('.cadeau')).toBeVisible({ timeout: 90_000 });
  await manette.presser('B');
  await robot.retour();
  // Une secousse par réussite, aucune pour l'erreur.
  expect(await manette.secousses()).toBe(epreuves.length);
});

test('la vallée du vent se joue dès le premier jour, sans connaître une lettre', async ({ page, request }) => {
  const enfant = await creer(request, 'Ava');
  const robot = new Robot(page);
  await robot.ouvrir(LEGER);
  await robot.entrer('Ava');
  await page.getByRole('button', { name: 'La carte' }).click();
  await page.getByRole('button', { name: 'La vallée du vent' }).click();
  await expect(page.locator('.voyage')).toHaveCount(0);
  await robot.arriver();
  await robot.marcher();
  const epreuves = await robot.quete();
  const genres = epreuves.map((e) => e.genre);
  expect(genres).toEqual(expect.arrayContaining(['bouche', 'oreille', 'tri', 'paire', 'virelangue']));
  // Rien à lire : l'enfant ne connaît encore aucune lettre.
  expect(genres).not.toEqual(expect.arrayContaining(['image']));
  await robot.retour();

  const { bonus, regions } = (await (await request.get(`/api/enfants/${enfant.id}/aventure`)).json()) as Aventure;
  expect(bonus.quetes.map((q) => [q.faite, q.ouverte]).slice(0, 3)).toEqual([[true, true], [false, true], [false, false]]);
  expect(regions[0]!.quetes.some((q) => q.faite)).toBe(false);
  // Répéter n'est pas noté, écouter l'est.
  const { journees, oreille } = await (await request.get(`/api/enfants/${enfant.id}/progres`)).json();
  const notees = genres.filter((g) => ['oreille', 'tri', 'paire'].includes(g)).length;
  expect(journees).toMatchObject([{ epreuves: notees, justes: notees }]);
  expect(oreille.reduce((n: number, o: { reussites: number }) => n + o.reussites, 0)).toBe(notees);
});

test('la dernière séance fait aussi lire, à la manette, et ouvre le récit du vent', async ({ page, request }) => {
  const enfant = await creer(request, 'Noé');
  const { cgp } = await (await request.get(`/api/enfants/${enfant.id}/progres`)).json();
  await request.put(`/api/enfants/${enfant.id}/vus`, { data: { cgp: cgp.map((c: { cgp: string }) => c.cgp) } });
  const { bonus } = (await (await request.get(`/api/enfants/${enfant.id}/aventure`)).json()) as Aventure;
  for (const q of bonus.quetes.slice(0, -1)) await request.post(`/api/enfants/${enfant.id}/quetes/${q.etape}`);
  const manette = new ManetteDeTest(page);
  await manette.installer();
  const robot = new Robot(page, undefined, manette);
  await robot.ouvrir(LEGER);
  await manette.brancher();
  await manette.presser('A');
  await manette.choisir(page.getByRole('button', { name: 'Noé' }));
  await robot.arriver();
  await manette.presser('menu');
  await manette.choisir(page.getByRole('button', { name: 'La vallée du vent' }));
  await expect(page.locator('.voyage')).toHaveCount(0);
  await robot.arriver();
  await manette.pousser(0, -1);
  await expect(page.locator('.appel:not(.faite)')).toBeVisible({ timeout: 90_000 });
  await manette.pousser(0, 0);
  const epreuves = await robot.quete();
  expect(epreuves.map((e) => e.genre)).toEqual(expect.arrayContaining(['tri', 'chasse', 'image', 'surligne', 'phrase', 'virelangue']));
  await robot.retour();
  const apres = (await (await request.get(`/api/enfants/${enfant.id}/aventure`)).json()) as Aventure;
  expect(apres.bonus.recit_ouvert).toBe(true);
});

test("l'accueil retient le joueur, son héros habillé et les réglages, à la manette aussi", async ({ page, request }) => {
  const enfant = await creer(request, 'Mia');
  const manette = new ManetteDeTest(page);
  await manette.installer();
  const robot = new Robot(page);
  await robot.ouvrir(LEGER);
  // Le premier jour, il n'y a encore personne à habiller.
  await expect(page.getByRole('button', { name: 'Habiller mon héros' })).toHaveCount(0);
  await robot.entrer('Mia');

  await robot.ouvrir(LEGER);
  await expect(page.getByRole('button', { name: 'Jouer, Mia' })).toBeVisible();
  await page.getByRole('button', { name: 'Habiller mon héros' }).click();
  // Prune a la troisième coiffure : rien ne change tant que l'enfant ne touche à rien.
  await expect(page.getByRole('button', { name: 'Coiffure 3' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Habiller mon héros' }).click();
  await page.getByRole('button', { name: 'Retour' }).click();
  await page.getByRole('button', { name: 'Habiller mon héros' }).click();
  await page.getByRole('button', { name: 'Coiffure 2' }).click();
  await page.getByRole('button', { name: 'Tunique 7' }).click();
  const envoi = page.waitForRequest((r) => r.url().endsWith(`/enfants/${enfant.id}/avatar`));
  await page.getByRole('button', { name: 'Garder ce héros' }).click();
  const { avatar } = (await envoi).postDataJSON() as { avatar: string };
  expect(avatar).toMatch(/^perso-2-\d\d6\d\d$/);
  await expect(page.getByRole('button', { name: 'Jouer, Mia' })).toBeVisible();

  // La liste des joueurs se quitte sans rien choisir, au doigt comme à Échap.
  const quiJoue = page.getByRole('heading', { name: 'Qui joue ?' });
  await page.getByRole('button', { name: 'Joueurs' }).click();
  await expect(quiJoue).toBeVisible();
  await page.getByRole('button', { name: 'Retour' }).click();
  await expect(page.getByRole('button', { name: 'Jouer, Mia' })).toBeVisible();
  await page.getByRole('button', { name: 'Joueurs' }).click();
  await expect(quiJoue).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Jouer, Mia' })).toBeVisible();

  // Les réglages, sans souris.
  await manette.brancher();
  await manette.presser('menu');
  await expect(page.getByRole('dialog', { name: 'Réglages' })).toBeVisible();
  await manette.choisir(page.getByRole('button', { name: 'Musique : moins fort' }));
  await expect(page.getByRole('meter', { name: 'Musique' })).toHaveAttribute('aria-valuenow', '2');
  await manette.presser('B');

  await robot.ouvrir(LEGER);
  await page.getByRole('button', { name: 'Réglages' }).click();
  await expect(page.getByRole('meter', { name: 'Musique' })).toHaveAttribute('aria-valuenow', '2');
  // La voix ne se coupe pas : un enfant qui ne lit pas encore serait perdu.
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Voix : moins fort' }).click();
  await expect(page.getByRole('button', { name: 'Voix : moins fort' })).toBeDisabled();
  await expect(page.getByRole('meter', { name: 'Voix' })).toHaveAttribute('aria-valuenow', '1');
  await page.getByRole('button', { name: 'Fermer' }).click();

  const enfants = (await (await request.get('/api/enfants')).json()) as Enfant[];
  expect(enfants.find((e) => e.id === enfant.id)!.avatar).toBe(avatar);
  // Un profil supprimé ne laisse pas l'enfant devant une porte fermée.
  await request.delete(`/api/enfants/${enfant.id}`);
  await page.getByRole('button', { name: 'Jouer, Mia' }).click();
  await expect(page.getByRole('button', { name: 'Nouvel enfant' }).or(page.getByRole('textbox', { name: 'Prénom' }))).toBeVisible();
});

test('dans la fenêtre Windows, le jeu se relance pour une nouvelle version, et un bouton l’arrête', async ({ page }) => {
  let prete: string | null = null;
  const demandes: string[] = [];
  const ecrans: string[] = [];
  await page.route('**/api/version', (r) => r.fulfill({ json: { version: 'dev', prete } }));
  // Le vrai serveur refuse : il n'a pas de fenêtre.
  await page.route(/\/api\/(relance|arret)$/, (r) => {
    demandes.push(new URL(r.request().url()).pathname);
    return r.fulfill({ status: 202 });
  });
  await page.route('**/api/ecran', (r) => {
    ecrans.push((r.request().postDataJSON() as { ecran: string }).ecran);
    return r.fulfill({ status: 204 });
  });
  const robot = new Robot(page);
  const arreter = page.getByRole('button', { name: 'Arrêter le jeu' });
  const reglages = page.getByRole('button', { name: 'Réglages' });
  const sansBordure = page.getByRole('button', { name: 'Sans bordure' });

  // Dans un navigateur, ni bouton ni relance ; le plein écran est celui de la page.
  prete = '9.9.9';
  await robot.ouvrir(LEGER);
  await expect(reglages).toBeVisible();
  await expect(arreter).toHaveCount(0);
  await reglages.click();
  await expect(page.getByRole('button', { name: 'Plein écran' })).toBeVisible();
  await expect(sansBordure).toHaveCount(0);
  await page.getByRole('button', { name: 'Fermer' }).click();
  await page.waitForTimeout(2500);
  expect([demandes, ecrans]).toEqual([[], []]);

  await page.addInitScript(() => Object.assign(((window as { chrome?: object }).chrome ??= {}), { webview: {} }));
  prete = null;
  await robot.ouvrir(LEGER);

  // La fenêtre se déshabille, et retrouve sa place toute seule au lancement d'après.
  await reglages.click();
  await sansBordure.click();
  await expect(sansBordure).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => ecrans).toEqual(['sans-bordure']);
  await page.getByRole('button', { name: 'Fermer' }).click();
  await robot.ouvrir(LEGER);
  await expect.poll(() => ecrans).toEqual(['sans-bordure', 'sans-bordure']);

  await arreter.click();
  await expect.poll(() => demandes).toEqual(['/api/arret']);
  await expect(page.locator('.titre.attente')).toBeVisible();

  // La version arrive pendant que l'accueil attend.
  await robot.ouvrir(LEGER);
  await expect(arreter).toBeVisible();
  prete = '9.9.9';
  await expect.poll(() => demandes).toEqual(['/api/arret', '/api/relance']);

  // L'enfant est déjà parti jouer : elle attendra.
  prete = null;
  await robot.ouvrir(LEGER);
  await robot.entrer('Noé');
  prete = '9.9.9';
  await page.waitForTimeout(2500);
  expect(demandes).toHaveLength(2);
});

test('le minuteur du parent arrête la partie sans couper un exercice, et la quête reprend', async ({ page, request }) => {
  await creer(request, 'Eva');
  const robot = new Robot(page);
  await robot.ouvrir(LEGER);
  const ouvrirLePortillon = async () => {
    const [a, b] = /(\d+)\s*×\s*(\d+)/.exec(await page.locator('.portillon').innerText())!.slice(1).map(Number) as [number, number];
    await page.locator('.portillon input').fill(String(a * b));
    await page.keyboard.press('Enter');
  };
  await page.getByRole('button', { name: 'Durée de la partie' }).click();
  await ouvrirLePortillon();
  await page.getByRole('button', { name: '10 min' }).click();
  await page.getByRole('button', { name: 'Une minute de plus' }).click();
  await expect(page.locator('.duree')).toHaveText('11 min');
  await page.getByRole('button', { name: 'Valider' }).click();
  await expect(page.getByRole('button', { name: 'Durée de la partie : 11 min' })).toBeVisible();

  await robot.entrer('Eva');
  await expect(page.getByRole('timer')).toHaveAttribute('aria-label', /Encore 1[01] min/);
  await robot.marcher();
  const reponse = page.waitForResponse((r) => /\/quetes\/1-1$/.test(r.url()));
  await page.locator('.appel').click();
  const epreuves = (await (await reponse).json()) as Epreuve[];
  await expect(page.locator('.feuille')).toBeVisible();
  // Le temps finit pendant l'exercice : il reste à l'écran, et compte.
  await page.evaluate(() => localStorage.setItem('filou.minuteur.fin', String(Date.now())));
  await expect(page.getByRole('timer')).toHaveAttribute('aria-label', 'Temps écoulé');
  await expect(page.locator('.feuille')).toBeVisible();
  await robot.resoudre(epreuves[0]!, false);
  await expect(page.locator('.temps-fini')).toBeVisible({ timeout: 60_000 });

  // L'enfant seul ne peut pas relancer, même en rechargeant la page.
  await robot.ouvrir(LEGER);
  await page.getByRole('button', { name: 'Jouer' }).click();
  await expect(page.locator('.temps-fini')).toBeVisible();
  await page.getByRole('button', { name: 'Parent' }).click();
  await ouvrirLePortillon();
  await page.getByRole('button', { name: 'Sans minuteur' }).click();
  await page.getByRole('button', { name: 'Valider' }).click();
  await robot.entrer('Eva');
  await expect(page.getByRole('timer')).toHaveCount(0);
  await robot.marcher();
  await page.locator('.appel').click();
  await expect(page.locator('.feuille header .points i')).toHaveCount(epreuves.length - 1);
  await expect(page.locator('.feuille')).toHaveAttribute('data-genre', epreuves[1]!.genre);
});

test('un stick bousculé pendant le récit ne ferme pas le livre', async ({ page, request }) => {
  const enfant = await creer(request, 'Sam');
  await avancer(request, enfant);
  const manette = new ManetteDeTest(page);
  await manette.installer();
  const robot = new Robot(page, undefined, manette);
  await robot.ouvrir(LEGER);
  await manette.brancher();
  await manette.presser('A');
  await manette.choisir(page.getByRole('button', { name: 'Sam' }));
  await robot.arriver();
  await manette.pousser(0, -1);
  await expect(page.locator('.appel:not(.faite)')).toBeVisible({ timeout: 90_000 });
  await manette.pousser(0, 0);
  await robot.recit(async () => {
    await manette.presser('haut');
    await manette.presser('droite');
  });
  await expect(page.locator('.voyage')).toBeVisible({ timeout: 120_000 });
});

test('une coupure du serveur ne bloque jamais le jeu', async ({ page, request }) => {
  const enfant = await creer(request, 'Zoé');
  const robot = new Robot(page);
  await robot.ouvrir(LEGER);
  await robot.entrer('Zoé');
  await robot.marcher();
  // Un serveur endormi, qui ne répond ni oui ni non : retour au monde, où tout marche encore.
  const quetes = /\/api\/enfants\/\d+\/quetes\//;
  await page.route(quetes, () => {});
  await page.locator('.appel').click();
  await expect(page.locator('.feuille')).toHaveCount(0);
  await expect(page.locator('.appel')).toBeVisible({ timeout: 60_000 });
  // Le progrès ne part pas du premier coup : il est renvoyé.
  await page.unroute(quetes);
  let refus = 0;
  await page.route(quetes, (r) => (r.request().method() === 'POST' && refus++ < 2 ? r.abort() : r.continue()));
  await robot.quete();
  await robot.retour();
  await expect
    .poll(async () => {
      const aventure = (await (await request.get(`/api/enfants/${enfant.id}/aventure`)).json()) as Aventure;
      return aventure.regions[0]!.quetes[0]!.faite;
    })
    .toBe(true);
  expect(refus).toBe(3);
});

test("l'espace parent est protégé, et les sons vus en classe ouvrent la suite", async ({ page, request }) => {
  const enfant = await creer(request, 'Nina');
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

test('la page suit une nouvelle version du serveur, sans couper une lecture', async ({ page, request }) => {
  await creer(request, 'Inès');
  let version = 'dev';
  await page.route('**/api/version', (r) => r.fulfill({ json: { version, prete: null } }));
  const robot = new Robot(page);
  await robot.ouvrir(LEGER);
  await robot.entrer('Inès');
  await robot.marcher();
  await page.locator('.appel').click();
  await expect(page.locator('.feuille')).toBeVisible();

  version = '9.9.9';
  const reveiller = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await reveiller();
  await page.waitForTimeout(1500);
  await expect(page.locator('.feuille')).toBeVisible();

  await page.getByRole('button', { name: 'Arrêter' }).click();
  await robot.retour();
  const demande = page.waitForEvent('load');
  await reveiller();
  await demande;
  await page.waitForSelector('body[data-pret]', { timeout: 90_000 });
  // Toujours différente après le rechargement : ne pas tourner en rond.
  await reveiller();
  await page.waitForTimeout(1500);
  await expect(page.getByRole('button', { name: 'Jouer' })).toBeVisible();
});

test('un dessin corrigé arrive tout de suite, les autres ne se rechargent pas', async ({ request }) => {
  const adresse = '/images/couleur/1F98A.svg';
  const { etag, 'cache-control': cache } = (await request.get(adresse)).headers() as Record<string, string>;
  expect(cache).toBe('no-cache');
  expect((await request.get(adresse, { headers: { 'If-None-Match': etag! } })).status()).toBe(304);
  expect((await request.get(adresse, { headers: { 'If-None-Match': 'W/"ancien"' } })).status()).toBe(200);
});
