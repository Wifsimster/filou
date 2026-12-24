// Le plateau de tournage : le jeu dans un navigateur, l'horloge virtuelle, la
// caméra, et le doigt de l'enfant.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const IMAGES_PAR_SECONDE = 30;
/** Deux pas de jeu par image filmée : le jeu croit tourner à 60 images/s et garde sa finesse. */
const PAS = 2;
const BRUITS = ["toucher", "reussite", "presque", "victoire", "pas", "page", "chut", "lettre"];
const horloge = readFileSync(new URL("horloge.js", import.meta.url), "utf8");
const doux = (x) => x * x * (3 - 2 * x);

export class Plateau {
  /** `sortie` reçoit un dossier par plan : ses images, et `sons.json`. */
  static async ouvrir(navigateur, adresse, sortie) {
    const p = new Plateau();
    p.sortie = sortie;
    p.adresse = adresse;
    // 720 points de large, comme une tablette tenue debout ; 1080 pixels filmés.
    const contexte = await navigateur.newContext({ viewport: { width: 720, height: 900 }, deviceScaleFactor: 1.5, locale: "fr-FR" });
    p.page = await contexte.newPage();
    p.page.on("pageerror", (e) => console.error("Erreur dans le jeu :", e.message));
    await p.page.addInitScript(horloge);
    p.camera = await contexte.newCDPSession(p.page);
    await p.charger();
    return p;
  }

  async charger() {
    await this.page.goto(`${this.adresse}/?qualite=haute`);
    await this.jusqua(() => document.body.dataset.pret === "oui");
    // Le son ne suit pas l'horloge virtuelle : on note qui sonne, et à quelle
    // image, pour le mixer ensuite (son.js).
    await this.page.evaluate((bruits) => {
      const { audio } = jeu;
      let tour = 0;
      audio.dire = async () => {
        const n = ++tour;
        await new Promise((ok) => setTimeout(ok, 700));
        return n === tour;
      };
      audio.taire = audio.prevoir = () => {};
      for (const nom of bruits) audio[nom] = () => void window.sons?.push([window.image, nom]);
      const doigt = document.createElement("div");
      doigt.style.cssText =
        "position:fixed;z-index:99999;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;pointer-events:none;opacity:0;" +
        "background:rgba(59,53,71,.28);border:3px solid rgba(255,253,246,.95);box-shadow:0 2px 10px rgba(59,53,71,.35)";
      document.documentElement.append(doigt);
      window.poserDoigt = (x, y, opacite, taille) =>
        Object.assign(doigt.style, { left: `${x}px`, top: `${y}px`, opacity: opacite, transform: `scale(${taille})` });
    }, BRUITS);
  }

  /** Laisse vivre le jeu hors caméra. */
  secondes(s) {
    return this.avancer(Math.round(s * 60));
  }

  avancer(pas) {
    return this.page.evaluate(async (n) => {
      for (let i = 0; i < n; i++) await avancerHorloge(1000 / 60);
    }, pas);
  }

  /** Avance hors caméra jusqu'à ce que la page réponde oui. */
  async jusqua(condition, valeur) {
    for (let i = 0; i < 3000; i++) {
      if (await this.page.evaluate(condition, valeur)) return;
      await this.avancer(2);
    }
    throw new Error(`N'arrive jamais : ${condition} ${JSON.stringify(valeur ?? "")}`);
  }

  // ───────────────────────── Caméra ─────────────────────────

  async commencer(plan) {
    this.dossier = join(this.sortie, plan);
    this.image = 0;
    rmSync(this.dossier, { recursive: true, force: true });
    mkdirSync(this.dossier, { recursive: true });
    await this.page.evaluate(() => Object.assign(window, { sons: [], image: 0 }));
  }

  async filmer(images = 1) {
    for (let i = 0; i < images; i++) {
      const { data } = await this.camera.send("Page.captureScreenshot", { format: "jpeg", quality: 93 });
      writeFileSync(join(this.dossier, `${String(this.image++).padStart(4, "0")}.jpg`), Buffer.from(data, "base64"));
      await this.page.evaluate((n) => (window.image = n), this.image);
      await this.avancer(PAS);
    }
  }

  async finir() {
    const sons = await this.page.evaluate(() => {
      const notes = window.sons;
      window.sons = undefined;
      return notes;
    });
    writeFileSync(join(this.dossier, "sons.json"), JSON.stringify({ images: this.image, sons }));
    console.log(`  ${basename(this.dossier)} : ${(this.image / IMAGES_PAR_SECONDE).toFixed(1)} s`);
  }

  // ───────────────────────── Doigt ─────────────────────────

  /** Touche un bouton hors champ, par son étiquette ou son texte. */
  presser(motif) {
    return this.page.evaluate((m) => {
      const re = new RegExp(m);
      const bouton = [...document.querySelectorAll("button")].find((b) => re.test(b.getAttribute("aria-label") ?? "") || re.test(b.textContent));
      if (!bouton) throw new Error(`Bouton absent : ${m}`);
      bouton.click();
    }, motif.source);
  }

  poser(x, y, opacite = 1, taille = 1) {
    this.doigt = [x, y];
    return this.page.evaluate((a) => void poserDoigt(...a), [x, y, opacite, taille]);
  }

  /** Le doigt attend en bas de l'écran, invisible. */
  lever() {
    return this.poser(560, 960, 0);
  }

  async glisser(x, y, images = 13) {
    const [a, b] = this.doigt;
    for (let i = 1; i <= images; i++) {
      const k = doux(i / images);
      await this.poser(a + (x - a) * k, b + (y - b) * k, Math.min(1, i / 5));
      await this.filmer();
    }
  }

  /** Le doigt vient toucher le n-ième élément, devant la caméra. */
  async toucher(selecteur, n = 0) {
    const [x, y] = await this.page.evaluate(([s, i]) => {
      const r = document.querySelectorAll(s)[i].getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height * 0.6];
    }, [selecteur, n]);
    await this.glisser(x, y);
    for (const taille of [0.9, 0.78]) {
      await this.poser(x, y, 1, taille);
      await this.filmer();
    }
    await this.page.mouse.click(x, y);
    for (const taille of [0.85, 1]) {
      await this.poser(x, y, 1, taille);
      await this.filmer();
    }
  }
}
