// Fabrique la bande-annonce du jeu pour X : 1080 × 1350, 30 images/s, avec le son.
// Tout vient du jeu lui-même, filmé en train de tourner. Il faut ffmpeg, une carte
// graphique, et `pnpm install` dans client/. Le film arrive dans client/captures/video.
//   node outils/video/film.mjs                  tout refaire : tourner, puis monter
//   node outils/video/film.mjs monter           après un changement de texte ou de rythme
//   node outils/video/film.mjs apercu 0 6 45    quelques instants, en images
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tourner } from "./tournage.mjs";

const ici = dirname(fileURLToPath(import.meta.url));
const racine = join(ici, "../..");
const client = join(racine, "client");
const sortie = join(client, "captures/video");
const plans = join(sortie, "plans");
const exiger = createRequire(join(client, "package.json"));
const { chromium } = exiger("@playwright/test");
const { createServer } = await import(pathToFileURL(join(dirname(exiger.resolve("vite/package.json")), "dist/node/index.js")));

const SERVEUR = "127.0.0.1:3719";
const COUVERTURE = 6; // le logo et la promesse
const [ordre = "tout", ...instants] = process.argv.slice(2);
if (!["tout", "monter", "apercu"].includes(ordre)) throw new Error(`Ordre inconnu : ${ordre}`);
if (ordre !== "tout" && !existsSync(plans)) throw new Error("Rien n'est encore filmé : lancer d'abord sans argument.");

/** Le vrai serveur, avec une sauvegarde à lui : jamais celle de la maison. */
async function lancerServeur() {
  const cargo = (...a) => execFileSync("cargo", a, { cwd: racine, encoding: "utf8", maxBuffer: 1e8, stdio: ["ignore", "pipe", "inherit"] });
  cargo("build", "--release", "-p", "filou-serveur");
  const cible = JSON.parse(cargo("metadata", "--format-version", "1", "--no-deps")).target_directory;
  const programme = join(cible, "release", process.platform === "win32" ? "filou-serveur.exe" : "filou-serveur");
  const donnees = join(sortie, "donnees");
  if (ordre === "tout") rmSync(donnees, { recursive: true, force: true });
  mkdirSync(donnees, { recursive: true });
  const serveur = spawn(programme, { env: { ...process.env, FILOU_ADRESSE: SERVEUR, FILOU_DONNEES: donnees, FILOU_MAJ: "non" }, stdio: "ignore" });
  for (let i = 0; i < 100 && serveur.exitCode === null; i++) {
    await new Promise((ok) => setTimeout(ok, 100));
    if (await fetch(`http://${SERVEUR}/api/enfants`).then((r) => r.ok, () => false)) return serveur;
  }
  serveur.kill();
  throw new Error(`Le serveur ne démarre pas : ${SERVEUR} est peut-être déjà pris.`);
}

/** Lance ffmpeg ; `morceaux` lui arrive sur son entrée. */
async function ffmpeg(options, morceaux = []) {
  const f = spawn("ffmpeg", ["-v", "error", "-y", ...options], { stdio: ["pipe", "inherit", "inherit"] });
  const fin = once(f, "close");
  for await (const m of morceaux) if (!f.stdin.write(m)) await once(f.stdin, "drain");
  f.stdin.end();
  const [code] = await fin;
  if (code) throw new Error(`ffmpeg s'est arrêté : ${code}`);
}

async function monter(navigateur, adresse) {
  const lire = async (chemin) => (await fetch(`${adresse}/api${chemin}`)).json();
  const [enfant] = await lire("/enfants");
  const aventure = await lire(`/enfants/${enfant.id}/aventure`);
  const rushes = Object.fromEntries(readdirSync(plans).map((p) => [p, JSON.parse(readFileSync(join(plans, p, "sons.json"), "utf8"))]));

  const page = await navigateur.newPage({ viewport: { width: 1080, height: 1350 } });
  page.on("pageerror", (e) => console.error("Erreur dans le film :", e.message));
  await page.addInitScript((donnees) => Object.assign(window, donnees), { rushes, aventure });
  const dossier = `${adresse}/@fs/${ici.replaceAll("\\", "/").replace(/^\//, "")}`;
  await page.goto(`${dossier}/film.html`);
  await page.waitForFunction("window.pret");
  const camera = await page.context().newCDPSession(page);
  const photo = async (t, reglages) => {
    await page.evaluate((x) => dessiner(x), t);
    return Buffer.from((await camera.send("Page.captureScreenshot", reglages)).data, "base64");
  };

  if (ordre === "apercu") {
    for (const t of instants) {
      const fichier = join(sortie, `apercu-${t}.png`);
      writeFileSync(fichier, await photo(Number(t), { format: "png" }));
      console.log(fichier);
    }
    return;
  }

  const [muet, son, film] = ["muet.mp4", "son.wav", "filou-x.mp4"].map((f) => join(sortie, f));
  const total = Math.round((await page.evaluate("duree")) * 30);
  writeFileSync(join(sortie, "couverture.png"), await photo(COUVERTURE, { format: "png" }));
  async function* images() {
    for (let i = 0; i < total; i++) yield photo(i / 30, { format: "jpeg", quality: 97 });
  }
  await ffmpeg([
    ...["-f", "image2pipe", "-c:v", "mjpeg", "-framerate", "30", "-i", "-"],
    ...["-vf", "scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p"],
    ...["-c:v", "libx264", "-preset", "slow", "-crf", "18", "-maxrate", "14M", "-bufsize", "20M", "-profile:v", "high", "-level", "4.1", "-g", "60"],
    ...["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", muet],
  ], images());

  await page.evaluate((module) => import(module), `${dossier}/son.js`);
  const mixage = Buffer.from(await page.evaluate("mixer()"), "base64");
  // Le volume habituel des réseaux sociaux, autour de -15 LUFS.
  await ffmpeg(["-f", "f32le", "-ar", "48000", "-ac", "2", "-i", "-", "-af", "volume=5.5dB,alimiter=limit=0.84:level=false:attack=3:release=60", son], [mixage]);
  await ffmpeg(["-i", muet, "-i", son, "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", film]);
  rmSync(muet);
  rmSync(son);
  console.log(`${film} (${(total / 30).toFixed(1)} s)`);
}

let serveur, vite, navigateur;
try {
  serveur = await lancerServeur();
  vite = await createServer({
    root: client,
    configFile: join(client, "vite.config.ts"),
    logLevel: "warn",
    // Rien ne recharge la page au milieu d'une prise.
    server: { host: "127.0.0.1", port: 5399, strictPort: true, hmr: false, watch: null, fs: { allow: [racine] }, proxy: { "/api": `http://${SERVEUR}` } },
  });
  await vite.listen();
  const adresse = "http://127.0.0.1:5399";
  navigateur = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--force-color-profile=srgb", "--mute-audio"] });
  if (ordre === "tout") {
    rmSync(plans, { recursive: true, force: true });
    console.log("Tournage :");
    await tourner(navigateur, adresse, plans);
  }
  await monter(navigateur, adresse);
} finally {
  await navigateur?.close();
  await vite?.close();
  serveur?.kill();
}
