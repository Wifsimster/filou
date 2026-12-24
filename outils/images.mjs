// Copie les images utilisées par le jeu. Un dessin maison de outils/images
// remplace l'image OpenMoji du même code. La version « crayon » (le trait seul)
// ne sert qu'aux régions de la carte. Échoue si une image manque ou ne sert plus.
//   node outils/images.mjs
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(racine, "client/node_modules/openmoji");
const maison = join(racine, "outils/images");
const cible = join(racine, "client/public/images");
const regions = ["1F33B", "1F333", "1F3D4", "1F30A", "1F3F0", "1F32C"];
// Images de l'interface, en plus de celles du contenu.
const interface_ = ["1F98A", "1F50A", "1F3E0", "1F5FA", "2B50", "1F43E", "1F4D6", "1F4DA", "1F682", "2699", "1F319", "1F455", "1F465", "1F39A", "1F6AA", "1F3A8", "1F590", "1F9E3", "1F3B2", "1F3B5", "1F5E3", "1F514", "1F5BC", "1F4FA", ...regions];

const contenu = execFileSync("cargo", ["run", "-q", "-p", "filou-lecture", "--example", "images"], { cwd: racine, encoding: "utf8" })
  .split("\n").map((c) => c.trim()).filter(Boolean);
const codes = [...new Set([...contenu, ...interface_])];
const dessins = readdirSync(maison).map((f) => f.replace(/\.svg$/, ""));

const couleur = (code) => (dessins.includes(code) ? join(maison, `${code}.svg`) : join(source, "color/svg", `${code}.svg`));
const crayon = (code) => join(source, "black/svg", `${code}.svg`);
const absentes = [...codes.map(couleur), ...regions.map(crayon)].filter((f) => !existsSync(f));
const inutiles = dessins.filter((d) => !codes.includes(d));
if (absentes.length || inutiles.length) {
  if (absentes.length) console.error(`Images absentes :\n  ${absentes.join("\n  ")}`);
  if (inutiles.length) console.error(`Dessins maison qui ne servent plus : ${inutiles.join(", ")}`);
  process.exit(1);
}

rmSync(cible, { recursive: true, force: true });
for (const [dossier, liste, fichier] of [["couleur", codes, couleur], ["crayon", regions, crayon]]) {
  mkdirSync(join(cible, dossier), { recursive: true });
  for (const code of liste) copyFileSync(fichier(code), join(cible, dossier, `${code}.svg`));
}
console.log(`${codes.length} images, dont ${dessins.length} dessins maison, et ${regions.length} au crayon`);
