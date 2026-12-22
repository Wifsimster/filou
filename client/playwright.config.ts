import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

/**
 * Le parcours complet, contre le vrai serveur et le client compilé.
 * Compiler d'abord : `pnpm build`, puis `pnpm e2e`.
 */
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  timeout: 12 * 60_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3718',
    viewport: { width: 1024, height: 640 },
    // La machine de la CI dessine sans carte graphique : six fois moins de points à peindre.
    deviceScaleFactor: 0.4,
    trace: 'retain-on-failure',
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: 'cargo run --release -p filou-serveur',
    cwd: '..',
    env: { FILOU_ADRESSE: '127.0.0.1:3718', FILOU_DONNEES: join(tmpdir(), `filou-e2e-${Date.now()}`) },
    url: 'http://127.0.0.1:3718/api/enfants',
    timeout: 10 * 60_000,
    reuseExistingServer: false,
  },
});
