// Copie les images OpenMoji utilisées par le contenu, en deux versions :
// « crayon » (le trait seul) et « couleur ». Échoue si une image manque.
//   node outils/images.mjs
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(racine, "client/node_modules/openmoji");
const cible = join(racine, "client/public/images");
// Images de l'interface, en plus de celles du contenu.
const interface_ = ["1F98A", "1F9D2", "1F478", "1F934", "1F9D1-200D-1F680", "1F9DA", "1F9D9", "1F9B8", "1F43C", "1F50A", "1F3E0", "1F5FA", "1F512", "2B50", "1F399"];

const codes = execFileSync("cargo", ["run", "-q", "-p", "filou-lecture", "--example", "images"], { cwd: racine, encoding: "utf8" })
  .split("\n").map((c) => c.trim()).filter(Boolean);

rmSync(cible, { recursive: true, force: true });
const absentes = [];
for (const [style, dossier] of [["black", "crayon"], ["color", "couleur"]]) {
  mkdirSync(join(cible, dossier), { recursive: true });
  for (const code of new Set([...codes, ...interface_])) {
    const fichier = join(source, style, "svg", `${code}.svg`);
    if (existsSync(fichier)) copyFileSync(fichier, join(cible, dossier, `${code}.svg`));
    else if (style === "color") absentes.push(code);
  }
}
if (absentes.length) {
  console.error(`Images absentes d'OpenMoji : ${absentes.map((c) => `${c} ${String.fromCodePoint(...c.split("-").map((h) => parseInt(h, 16)))}`).join(", ")}`);
  process.exit(1);
}
console.log(`${new Set([...codes, ...interface_]).size} images copiées`);
