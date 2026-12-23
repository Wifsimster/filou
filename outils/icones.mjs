// Fabrique les icônes de l'application à partir de client/public/icone.svg :
// Filou sur une tache d'aquarelle, le papier tout autour. Les tablettes ne
// savent pas toutes afficher une icône SVG sur leur écran d'accueil.
//   node outils/icones.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(join(racine, "client/package.json"))("@playwright/test");
const cible = join(racine, "client/public");
const filou = readFileSync(join(cible, "icone.svg")).toString("base64");

// part : la place de Filou. Une icône « masquée » peut être rognée en rond, et
// seul son disque central, 80 % de la largeur, est toujours visible.
const icones = [
  { nom: "icone-192.png", taille: 192, part: 0.7, coins: 0.2 },
  { nom: "icone-512.png", taille: 512, part: 0.7, coins: 0.2 },
  { nom: "icone-masque.png", taille: 512, part: 0.54, coins: 0 },
  { nom: "apple-touch-icon.png", taille: 180, part: 0.68, coins: 0 },
];

const tache = (teinte, graine, r, force) => `
  <filter id="f${graine}" x="-30%" y="-30%" width="160%" height="160%">
    <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="4" seed="${graine}"/>
    <feDisplacementMap in="SourceGraphic" scale="34"/>
  </filter>
  <circle cx="100" cy="102" r="${r}" fill="${teinte}" fill-opacity="${force}" stroke="${teinte}" stroke-opacity=".55" stroke-width="2.5" filter="url(#f${graine})"/>`;

const navigateur = await chromium.launch();
for (const { nom, taille, part, coins } of icones) {
  const page = await navigateur.newPage({ viewport: { width: taille, height: taille } });
  await page.setContent(`<style>
    body { margin: 0 } main { position: relative; width: ${taille}px; height: ${taille}px; background: #f6efdf; border-radius: ${coins * 100}%; overflow: hidden }
    svg { position: absolute; inset: 0 } img { position: absolute; width: ${part * 100}%; left: ${50 - part * 50}%; top: ${50 - part * 50}% }
  </style><main>
    <svg viewBox="0 0 200 200">${tache("#7cc4cf", 3, 84 * (part + 0.3), 0.5)}${tache("#a9cf6a", 8, 68 * (part + 0.3), 0.65)}</svg>
    <img src="data:image/svg+xml;base64,${filou}">
  </main>`);
  await page.locator("img").evaluate((i) => i.decode());
  await page.screenshot({ path: join(cible, nom), omitBackground: true });
  await page.close();
}
await navigateur.close();
console.log(icones.map((i) => i.nom).join(", "));
