/** Un enfant robot : il joue vraiment, avec la souris, mais connaît les réponses. */

import { expect, type Locator, type Page } from '@playwright/test';
import type { Epreuve, Histoire } from '../src/api';
import type { ManetteDeTest } from './manette';

export class Robot {
  constructor(
    readonly page: Page,
    /** Appelé à l'affichage de chaque épreuve, pour prendre une photo. */
    private readonly surEpreuve: (e: Epreuve, rang: number) => Promise<void> = async () => {},
    /** Sans elle, le robot joue à la souris. */
    private readonly manette?: ManetteDeTest,
  ) {}

  private choisir(cible: Locator): Promise<void> {
    return this.manette ? this.manette.choisir(cible) : cible.click();
  }

  async ouvrir(reglages = ''): Promise<void> {
    await this.page.goto(`/${reglages}`);
    await this.page.waitForSelector('body[data-pret]', { timeout: 90_000 });
  }

  /** De l'écran titre à la région en cours, en créant le profil au besoin. */
  async entrer(prenom: string): Promise<void> {
    const jouer = this.page.getByRole('button', { name: 'Jouer' });
    // L'accueil a retenu le dernier joueur : il retrouve son chemin sans se choisir.
    const retenu = (await jouer.getAttribute('aria-label'))!.endsWith(prenom);
    await jouer.click();
    if (retenu) return this.arriver();
    const profil = this.page.getByRole('button', { name: prenom });
    const champ = this.page.getByRole('textbox', { name: 'Prénom' });
    const nouveau = this.page.getByRole('button', { name: 'Nouvel enfant' });
    await expect(champ.or(nouveau)).toBeVisible();
    if (await profil.isVisible()) await profil.click();
    else {
      if (await nouveau.isVisible()) await nouveau.click();
      await champ.fill(prenom);
      await this.page.getByRole('button', { name: 'Commencer' }).click();
    }
    await this.arriver();
  }

  /** Attend que le rideau se lève sur la région. */
  async arriver(): Promise<void> {
    await expect(this.page.locator('.tableau')).toBeVisible({ timeout: 60_000 });
    await expect(this.page.locator('.rideau')).toHaveCount(0, { timeout: 60_000 });
  }

  /** Marche au clavier jusqu'à la prochaine pierre à colorier. */
  async marcher(): Promise<void> {
    const appel = this.page.locator('.appel:not(.faite)');
    await this.page.keyboard.down('ArrowUp');
    await expect(appel).toBeVisible({ timeout: 90_000 });
    await this.page.keyboard.up('ArrowUp');
  }

  async quete(options: { fautes?: number } = {}): Promise<Epreuve[]> {
    const reponse = this.page.waitForResponse((r) => /\/(quetes\/[^/]+|promenade)$/.test(r.url()) && r.request().method() === 'GET');
    await (this.manette ? this.manette.presser('A') : this.page.locator('.appel').click());
    const epreuves = (await (await reponse).json()) as Epreuve[];
    let fautes = options.fautes ?? 0;
    for (const [i, e] of epreuves.entries()) {
      await expect(this.page.locator('.feuille header .points i.ici')).toHaveCount(1);
      await expect(this.page.locator('.feuille header .points i.fait')).toHaveCount(i, { timeout: 60_000 });
      await expect(this.page.locator('.feuille')).toHaveAttribute('data-genre', e.genre, { timeout: 30_000 });
      await this.surEpreuve(e, i);
      const rater = fautes > 0 && e.genre === 'image';
      if (rater) fautes--;
      await this.resoudre(e, rater);
    }
    return epreuves;
  }

  async resoudre(e: Epreuve, rater: boolean): Promise<void> {
    const { page } = this;
    switch (e.genre) {
      case 'pierre':
        return this.tracer();
      case 'chasse':
      case 'image':
      case 'phrase':
      case 'devinette': {
        const cartes = page.locator('.corps .carte');
        const reponses: { juste: boolean }[] = e.reponses;
        if (rater) {
          await this.choisir(cartes.nth(reponses.findIndex((r) => !r.juste)));
          await expect(page.locator('.corps .carte:disabled')).toHaveCount(1);
        }
        return this.choisir(cartes.nth(reponses.findIndex((r) => r.juste)));
      }
      case 'muette':
        return this.choisir(page.locator('.corps .graphe.muet').first());
      case 'sort':
        await this.choisir(page.locator('.bulle').nth(e.reponses.findIndex((r) => r.juste)));
        return this.choisir(page.locator('.valider'));
      case 'forge':
        for (const g of e.mot.syllabes.flat().filter((g) => !g.muet)) {
          await this.choisir(page.locator('.tuile:enabled', { hasText: new RegExp(`^${g.graphie}$`, 'i') }).first());
        }
        return;
      case 'train':
        for (const m of e.mots) await this.choisir(page.locator('.tuile:enabled', { hasText: new RegExp(`^${m.texte}$`) }));
        return;
      case 'bouche':
        // Le son seul, chaque syllabe, puis le mot : le bouton attend la fin du modèle.
        for (let tour = 0; tour < e.syllabes.length + 2; tour++) await this.repeter();
        return;
      case 'virelangue':
        return this.repeter();
      case 'tri':
        await this.choisir(page.locator('.corps .carte').nth(e.reponses.findIndex((r) => r.juste)));
        return this.choisir(page.locator('.valider'));
      case 'oreille':
        return this.choisir(page.locator('.corps .carte').nth(e.reponses.findIndex((r) => r.juste)));
      case 'paire':
        await expect(page.locator('.corps .cartes')).not.toHaveAttribute('inert', { timeout: 30_000 });
        return this.choisir(page.locator('.corps .carte').nth(e.reponses.findIndex((r) => r.juste)));
      case 'surligne': {
        const lettres = page.locator('.corps .graphe');
        const infos = e.mots.flatMap((m) => m.syllabes.flat());
        for (const [i, g] of infos.entries()) if (!g.muet && g.son === e.son) await this.choisir(lettres.nth(i));
      }
    }
  }

  private async repeter(): Promise<void> {
    const pret = this.page.locator('.valider');
    await expect(pret).toBeEnabled({ timeout: 40_000 });
    await (this.manette ? this.manette.presser('A') : pret.click());
  }

  /** Balaie l'ardoise en zigzag jusqu'à ce que la lettre soit remplie. */
  private async tracer(): Promise<void> {
    if (this.manette) return this.manette.tracer();
    const ardoise = this.page.locator('.ardoise');
    await expect(ardoise).toBeVisible({ timeout: 40_000 });
    const b = (await ardoise.boundingBox())!;
    const { mouse } = this.page;
    await mouse.move(b.x + 5, b.y + 5);
    await mouse.down();
    for (let k = 0; k <= 13; k++) {
      const y = b.y + 6 + ((b.height - 12) * k) / 13;
      await mouse.move(k % 2 ? b.x + 6 : b.x + b.width - 6, y, { steps: 3 });
      if (!(await ardoise.isVisible())) break;
    }
    await mouse.up();
  }

  private async tourner(nom = 'Page suivante'): Promise<void> {
    const suite = this.page.getByRole('button', { name: nom });
    await expect(suite).toBeEnabled({ timeout: 30_000 });
    await (this.manette ? this.manette.presser('A') : suite.click());
  }

  /** `surPage` reçoit le rang de la page, puis -1 devant la dernière question. */
  async recit(surPage?: (page: number) => Promise<void>): Promise<void> {
    const reponse = this.page.waitForResponse((r) => /\/api\/recits\//.test(r.url()));
    await (this.manette ? this.manette.presser('A') : this.page.locator('.appel').click());
    await this.raconter((await (await reponse).json()) as Histoire, surPage);
  }

  /** Ouvre le petit livre avec `ouvrir`, et le lit jusqu'au bout. */
  async livre(histoire: Histoire, ouvrir: () => Promise<void>, surPage?: (page: number) => Promise<void>): Promise<void> {
    await ouvrir();
    await this.tourner('Ouvrir le livre');
    await this.raconter(histoire, surPage);
  }

  private async raconter({ pages, questions }: Histoire, surPage: (page: number) => Promise<void> = async () => {}): Promise<void> {
    const { page } = this;
    const dessin = page.locator('.illustration');
    for (let i = 0; i < pages.length; i++) {
      await expect(page.locator('.numero')).toHaveText(`${i + 1} / ${pages.length}`, { timeout: 30_000 });
      // Le dessin attend que la page soit lue : sinon il suffirait de le regarder.
      await expect(dessin).not.toHaveClass(/vue/);
      await surPage(i);
      await this.tourner();
      await expect(dessin).toHaveClass(/vue/);
      await this.tourner();
    }
    for (const [i, q] of questions.entries()) {
      const cartes = page.locator('.question .carte');
      await expect(page.locator('.question .carte.juste')).toHaveCount(0, { timeout: 30_000 });
      await expect(cartes).toHaveCount(q.reponses.length, { timeout: 30_000 });
      if (i === questions.length - 1) await surPage(-1);
      const n = await this.rangDe(cartes, q.reponses.find((r) => r.juste)!.valeur);
      await this.choisir(cartes.nth(n));
    }
  }

  private rangDe(cartes: Locator, image: string): Promise<number> {
    return cartes.evaluateAll((l, code) => l.findIndex((c) => c.querySelector('img')!.src.endsWith(`/${code}.svg`)), image);
  }

  /** Range le livre gagné sans le lire. */
  async plusTard(): Promise<void> {
    await this.page.getByRole('button', { name: 'Plus tard' }).click({ timeout: 90_000 });
  }

  /** Attend la fin de la fête et le retour dans le monde. */
  async retour(): Promise<void> {
    await expect(this.page.locator('.tableau')).toBeVisible({ timeout: 90_000 });
  }
}
