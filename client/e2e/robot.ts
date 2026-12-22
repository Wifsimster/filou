/** Un enfant robot : il joue vraiment, avec la souris, mais connaît les réponses. */

import { expect, type Locator, type Page } from '@playwright/test';
import type { Epreuve, Recit } from '../src/api';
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
    await this.page.getByRole('button', { name: 'Jouer' }).click();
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

  private async resoudre(e: Epreuve, rater: boolean): Promise<void> {
    const { page } = this;
    switch (e.genre) {
      case 'pierre':
        return this.tracer();
      case 'chasse':
      case 'image':
      case 'phrase': {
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
    }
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

  /** `surPage` reçoit le rang de la phrase, puis -1 devant la question. */
  async recit(surPage: (page: number) => Promise<void> = async () => {}): Promise<void> {
    const reponse = this.page.waitForResponse((r) => /\/api\/recits\//.test(r.url()));
    await (this.manette ? this.manette.presser('A') : this.page.locator('.appel').click());
    const r = (await (await reponse).json()) as Recit;
    for (let i = 0; i < r.phrases.length; i++) {
      await expect(this.page.locator('.numero')).toHaveText(`${i + 1} / ${r.phrases.length}`, { timeout: 30_000 });
      await surPage(i);
      const suite = this.page.getByRole('button', { name: 'Page suivante' });
      await expect(suite).toBeEnabled({ timeout: 30_000 });
      await (this.manette ? this.manette.presser('A') : suite.click());
    }
    await expect(this.page.locator('.question .carte')).toHaveCount(r.reponses.length);
    await surPage(-1);
    await this.choisir(this.page.locator('.question .carte').nth(r.reponses.findIndex((x) => x.juste)));
  }

  /** Attend la fin de la fête et le retour dans le monde. */
  async retour(): Promise<void> {
    await expect(this.page.locator('.tableau')).toBeVisible({ timeout: 90_000 });
  }
}
