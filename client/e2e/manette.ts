/** Une fausse manette Xbox, tenue par un robot. */

import { expect, type Locator, type Page } from '@playwright/test';

const BOUTONS = { A: 0, B: 1, X: 2, Y: 3, menu: 9, haut: 12, bas: 13, gauche: 14, droite: 15 };
type Bouton = keyof typeof BOUTONS;

interface Etat {
  axes: number[];
  presses: number[];
  secousses: number;
}

declare global {
  interface Window {
    manetteDeTest: Etat;
  }
}

export class ManetteDeTest {
  constructor(private readonly page: Page) {}

  /** À appeler avant d'ouvrir la page. */
  async installer(): Promise<void> {
    await this.page.addInitScript(() => {
      const etat: Etat = { axes: [0, 0, 0, 0], presses: [], secousses: 0 };
      window.manetteDeTest = etat;
      const vibrationActuator = { playEffect: async () => (etat.secousses++, 'complete') };
      const manette = () => ({
        id: 'Xbox Wireless Controller',
        index: 0,
        connected: true,
        mapping: 'standard',
        axes: etat.axes,
        buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: etat.presses.includes(i), touched: false, value: 0 })),
        vibrationActuator,
      });
      navigator.getGamepads = () => [manette(), null, null, null] as unknown as (Gamepad | null)[];
    });
  }

  async brancher(): Promise<void> {
    await this.page.evaluate(() => dispatchEvent(new Event('gamepadconnected')));
  }

  /** Attend que le jeu ait vu l'état : deux images au moins, même sur une machine lente. */
  private async regler(etat: Partial<Etat>): Promise<void> {
    await this.page.evaluate(async (e) => {
      Object.assign(window.manetteDeTest, e);
      for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
    }, etat);
  }

  async presser(bouton: Bouton): Promise<void> {
    await this.regler({ presses: [BOUTONS[bouton]] });
    await this.regler({ presses: [] });
  }

  pousser(x: number, y: number): Promise<void> {
    return this.regler({ axes: [x, y, 0, 0] });
  }

  /** Déplace le choix à la croix jusqu'à l'élément, puis le valide. */
  async choisir(cible: Locator): Promise<void> {
    await expect(cible).toBeEnabled();
    for (let i = 0; i < 20; i++) {
      const vers = await cible.evaluate((c): 'haut' | 'bas' | 'gauche' | 'droite' | null => {
        const a = document.activeElement;
        if (a === c) return null;
        if (!a || a === document.body) return 'droite';
        const [de, but] = [a.getBoundingClientRect(), c.getBoundingClientRect()];
        const dx = but.x + but.width / 2 - de.x - de.width / 2;
        const dy = but.y + but.height / 2 - de.y - de.height / 2;
        // La bonne rangée d'abord, puis la bonne place dans la rangée.
        return Math.abs(dy) < 40 ? (dx > 0 ? 'droite' : 'gauche') : dy > 0 ? 'bas' : 'haut';
      });
      if (!vers) return this.presser('A');
      await this.presser(vers);
    }
    throw new Error(`La croix n'atteint pas ${cible}`);
  }

  /** Tient le stick pendant un temps compté comme le jeu : une image lente ne vaut pas plus de 50 ms. */
  private glisser(x: number, y: number, secondes: number): Promise<void> {
    return this.page.evaluate(
      async ([x, y, secondes]) => {
        window.manetteDeTest.axes = [x, y, 0, 0];
        let avant = performance.now();
        for (let total = 0; total < secondes; ) {
          const t = await new Promise<number>((r) => requestAnimationFrame(r));
          total += Math.min(0.05, (t - avant) / 1000);
          avant = t;
        }
      },
      [x, y, secondes] as const,
    );
  }

  /** Balaie l'ardoise au stick. */
  async tracer(): Promise<void> {
    const ardoise = this.page.locator('.ardoise');
    await expect(ardoise).toBeVisible({ timeout: 40_000 });
    // Du centre au coin, puis des allers-retours de haut en bas.
    await this.glisser(-1, -1, 1.3);
    await this.glisser(-1, 0, 0.6);
    for (let k = 0; k < 12 && (await ardoise.isVisible()); k++) {
      await this.glisser(k % 2 ? -1 : 1, 0, 1.75);
      await this.glisser(0, 0.4, 0.45);
    }
    await this.pousser(0, 0);
  }

  secousses(): Promise<number> {
    return this.page.evaluate(() => window.manetteDeTest.secousses);
  }
}
