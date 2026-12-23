// Fabrique les icônes de l'application à partir de client/public/icone.svg,
// posée sur le papier du jeu. Les tablettes ne savent pas toutes afficher une
// icône SVG sur leur écran d'accueil. Fabrique aussi l'icône de l'application
// Windows, sur fond transparent.
//   node outils/icones.mjs
import { readFileSync, writeFileSync } from "node:fs";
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

// Un fichier .ico est une table des matières suivie d'images PNG.
const images = [];
for (const taille of [16, 24, 32, 48, 64, 128, 256]) {
  const page = await navigateur.newPage({ viewport: { width: taille, height: taille } });
  await page.setContent(`<style>body { margin: 0 } img { display: block; width: 100% }</style><img src="data:image/svg+xml;base64,${filou}">`);
  await page.locator("img").evaluate((i) => i.decode());
  images.push({ taille, png: await page.screenshot({ omitBackground: true }) });
  await page.close();
}
await navigateur.close();
const entete = Buffer.alloc(6 + 16 * images.length);
entete.writeUInt16LE(1, 2);
entete.writeUInt16LE(images.length, 4);
let position = entete.length;
images.forEach(({ taille, png }, i) => {
  const ligne = 6 + 16 * i;
  entete[ligne] = entete[ligne + 1] = taille % 256; // 0 veut dire 256
  entete.writeUInt16LE(1, ligne + 4);
  entete.writeUInt16LE(32, ligne + 6);
  entete.writeUInt32LE(png.length, ligne + 8);
  entete.writeUInt32LE(position, ligne + 12);
  position += png.length;
});
writeFileSync(join(racine, "crates/application/filou.ico"), Buffer.concat([entete, ...images.map((i) => i.png)]));
console.log([...icones.map((i) => i.nom), "filou.ico"].join(", "));
