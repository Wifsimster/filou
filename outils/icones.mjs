// Fabrique les icônes de l'application à partir de client/public/icone.svg,
// posée sur le papier du jeu. Les tablettes ne savent pas toutes afficher une
// icône SVG sur leur écran d'accueil.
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
  { nom: "icone-192.png", taille: 192, part: 0.88, coins: 0.2 },
  { nom: "icone-512.png", taille: 512, part: 0.88, coins: 0.2 },
  { nom: "icone-masque.png", taille: 512, part: 0.76, coins: 0 },
  { nom: "apple-touch-icon.png", taille: 180, part: 0.86, coins: 0 },
];

const navigateur = await chromium.launch();
for (const { nom, taille, part, coins } of icones) {
  const page = await navigateur.newPage({ viewport: { width: taille, height: taille } });
  await page.setContent(`<style>
    body { margin: 0 } main { position: relative; width: ${taille}px; height: ${taille}px; background: #fbf5e6; border-radius: ${coins * 100}%; overflow: hidden }
    img { position: absolute; width: ${part * 100}%; left: ${50 - part * 50}%; top: ${50 - part * 50}% }
  </style><main>
    <img src="data:image/svg+xml;base64,${filou}">
  </main>`);
  await page.locator("img").evaluate((i) => i.decode());
  await page.screenshot({ path: join(cible, nom), omitBackground: true });
  await page.close();
}
await navigateur.close();
console.log(icones.map((i) => i.nom).join(", "));
