// Tous les plans du film, joués dans le vrai jeu. Chaque plan devient un dossier
// d'images, où montage.js vient le chercher.
import { Plateau } from "./plateau.mjs";

const QUETE = "1-7"; // « ou » : la première graphie de deux lettres, et celle du logo
const HEROS = { prairie: "cannelle", foret: "mirabelle", montagne: "myrtille", rivage: "tilleul", nuages: "prune" };
const HABITS = ["Coiffure 3", "Peau 5", "Tunique 3", "Écharpe 3", "Coiffure 2", "Cheveux 7", "Tunique 6", "Peau 2", "Écharpe 5"];

export async function tourner(navigateur, adresse, sortie) {
  const api = async (methode, chemin, corps) => {
    const r = await fetch(`${adresse}/api${chemin}`, { method: methode, headers: { "content-type": "application/json" }, body: corps && JSON.stringify(corps) });
    const texte = await r.text();
    if (!r.ok) throw new Error(`${methode} ${chemin} : ${r.status} ${texte}`);
    return texte && JSON.parse(texte);
  };
  const enfant = await api("POST", "/enfants", { prenom: "Lou", avatar: HEROS.prairie });
  const { regions } = await api("GET", `/enfants/${enfant.id}/aventure`);
  for (const { etape } of regions[0].quetes) {
    if (etape === QUETE) break;
    await api("POST", `/enfants/${enfant.id}/quetes/${etape}`);
  }

  const p = await Plateau.ouvrir(navigateur, adresse, sortie);
  await monde(p, regions);
  await p.charger();
  await quete(p);
  await livre(p);
  await p.charger();
  await atelier(p);
  await parent(p);
  await p.page.context().close();
}

// ───────────────────────── Le monde, sans interface ─────────────────────────

async function monde(p, regions) {
  await p.page.evaluate(() => void (document.querySelector("#interface").style.visibility = "hidden"));
  const entrer = async (id, avatar, faites = 0) => {
    const region = structuredClone(regions.find((r) => r.id === id));
    region.quetes.forEach((q, i) => Object.assign(q, { faite: i < faites, ouverte: i <= faites, prete: true }));
    Object.assign(region, { finie: false, recit_ouvert: false, ouverte: true });
    await p.page.evaluate(([r, a]) => {
      window.entree = false;
      void monde.entrer(r, a).then(() => (window.entree = true));
    }, [region, avatar]);
    await p.jusqua(() => window.entree);
  };

  // Marcher de la couleur vers le crayon.
  for (const [id, faites] of [["prairie", 0], ["foret", 2]]) {
    await entrer(id, HEROS.prairie, faites);
    await p.page.evaluate(() => {
      monde.promenade = true;
      monde.manche.set(0, -1);
    });
    await p.secondes(0.8);
    await p.commencer(`marche-${id}`);
    await p.filmer(150);
    await p.finir();
    await p.page.evaluate(() => void monde.manche.set(0, 0));
  }

  // La grande vague de la fin d'une région.
  for (const [id, avatar] of Object.entries(HEROS)) {
    await entrer(id, avatar);
    await p.page.evaluate(() => {
      monde.promenade = false;
      monde.coloriage.effacer();
      const fin = monde.placeRecit();
      for (const [qui, dx, dz] of [[monde.enfant, 0, 0.3], [monde.filou, 0.9, 1]]) {
        qui.objet.position.set(fin.x + dx, 0, fin.y + dz);
        monde.poserAuSol(qui.objet);
      }
      monde.epreuve = -1;
      monde.cadrer("fete", true);
    });
    await p.secondes(1.5);
    await p.commencer(`vague-${id}`);
    await p.filmer(30);
    await p.page.evaluate(() => {
      const region = structuredClone(monde.region);
      region.finie = true;
      for (const q of region.quetes) q.faite = true;
      void monde.terminer({ genre: "recit" }, region);
    });
    await p.filmer(180);
    await p.finir();
  }
}

// ───────────────────────── Une quête ─────────────────────────

/** Un tirage qui se lit bien à l'écran : « Filou » à lire, et un mot de deux sons à écrire. */
function convient(epreuves) {
  const premiere = (genre) => epreuves.find((e) => e.genre === genre);
  const sons = premiere("forge")?.mot.syllabes.flat().filter((g) => !g.muet);
  return premiere("image")?.mot.texte === "Filou" && sons?.length === 2 && !!premiere("chasse") && !!premiere("train");
}

async function quete(p) {
  const { page } = p;
  let epreuves;
  // Le serveur tire les exercices au sort : on redemande jusqu'au bon tirage.
  await page.route(`**/quetes/${QUETE}`, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    for (let essai = 0; essai < 2000; essai++) {
      const reponse = await route.fetch();
      const tirage = await reponse.json();
      if (!convient(tirage)) continue;
      epreuves = tirage;
      return route.fulfill({ response: reponse, json: tirage });
    }
    console.error("Aucun tirage ne convient au film : revoir `convient` dans tournage.mjs.");
    return route.abort();
  });
  await p.presser(/^Jouer/);
  await p.jusqua(() => document.querySelector(".tableau, .profil"));
  if (await page.evaluate(() => !document.querySelector(".tableau"))) await p.presser(/Lou/);
  await p.jusqua(() => document.querySelector(".tableau") && !document.querySelector(".rideau"));
  await page.evaluate(() => void monde.manche.set(0, -1));
  await p.jusqua(() => document.querySelector(".appel:not(.faite)"));
  await page.evaluate(() => {
    monde.manche.set(0, 0);
    document.querySelector(".appel").click();
  });
  await p.jusqua(() => document.querySelector(".feuille"));

  const vus = new Set();
  for (const [i, e] of epreuves.entries()) {
    await p.jusqua(([n, genre]) => {
      const feuille = document.querySelector(".feuille");
      return feuille.querySelectorAll("header .points i.fait").length === n && feuille.dataset.genre === genre;
    }, [i, e.genre]);
    await p.lever();
    // Le premier de chaque genre fait un plan ; les autres finissent la quête.
    await p.commencer(vus.has(e.genre) ? "chutes" : e.genre);
    vus.add(e.genre);
    await resoudre(p, e);
    await p.filmer(8);
    await p.lever();
    await p.filmer(24);
    await p.finir();
  }
  await p.commencer("fete");
  await p.filmer(150);
  await p.finir();
}

async function resoudre(p, e) {
  if (e.genre === "pierre") return tracer(p);
  const juste = e.reponses?.findIndex((r) => r.juste);
  const poserTuile = async (texte) => {
    const rang = await p.page.evaluate((t) => [...document.querySelectorAll(".tuile:enabled")].findIndex((x) => x.textContent.toLowerCase() === t.toLowerCase()), texte);
    await p.toucher(".tuile:enabled", rang);
  };
  await p.filmer(24);
  switch (e.genre) {
    case "forge":
      for (const g of e.mot.syllabes.flat()) if (!g.muet) await poserTuile(g.graphie);
      return;
    case "train":
      for (const m of e.mots) await poserTuile(m.texte);
      return;
    case "sort":
      await p.toucher(".bulle", juste);
      return p.toucher(".valider");
    case "muette":
      return p.toucher(".corps .graphe.muet");
    default:
      return p.toucher(".corps .carte", juste);
  }
}

/** Trace « ou » comme une main : le rond du « o », puis le « u » et son jambage. */
async function tracer(p) {
  const { page } = p;
  await p.filmer(40);
  await p.jusqua(() => document.querySelector(".ardoise"));
  await p.filmer(12);
  const { cadre, mot, o, dessus } = await page.evaluate(() => {
    const r = document.querySelector(".ardoise").getBoundingClientRect();
    const c = document.createElement("canvas").getContext("2d");
    c.font = "700 430px Andika";
    const m = c.measureText("ou");
    return { cadre: [r.x, r.y, r.width, r.height], mot: m.width, o: c.measureText("o").width, dessus: m.actualBoundingBoxAscent };
  });
  const [x, y, l, h] = cadre;
  const f = l / 720;
  const gauche = x + ((720 - mot) / 2) * f;
  const [largeO, largeU, haut] = [o * f, (mot - o) * f, dessus * f];
  const milieu = y + h / 2;
  const suite = (n, point) => Array.from({ length: n + 1 }, (_, i) => point(i / n));
  const rond = suite(34, (k) => {
    const a = -Math.PI / 2 - k * 1.06 * 2 * Math.PI;
    return [gauche + largeO / 2 + Math.cos(a) * largeO * 0.32, milieu + Math.sin(a) * haut * 0.4];
  });
  const [g, d] = [gauche + largeO + largeU * 0.2, gauche + largeO + largeU * 0.76];
  const [cime, creux] = [milieu - haut * 0.45, milieu + haut * 0.24];
  const u = [
    ...suite(9, (k) => [g, cime + (creux - cime) * k]),
    ...suite(9, (k) => [(g + d) / 2 - Math.cos(k * Math.PI) * ((d - g) / 2), creux + Math.sin(k * Math.PI) * haut * 0.17]),
    ...suite(8, (k) => [d, creux + (cime - creux) * k]),
    ...suite(9, (k) => [d + 3, cime + (milieu + haut * 0.46 - cime) * k]),
  ];
  for (const trait of [rond, u]) {
    await p.glisser(...trait[0], 9);
    await page.mouse.move(...trait[0]);
    await page.mouse.down();
    for (const point of trait) {
      await page.mouse.move(...point);
      await p.poser(...point, 1, 0.85);
      await p.filmer();
    }
    await page.mouse.up();
  }
  // Les derniers recoins, entre deux images : le jeu attend une lettre presque pleine.
  await page.mouse.move(x + 5, y + 5);
  await page.mouse.down();
  for (let k = 0; k <= 26; k++) await page.mouse.move(k % 2 ? x + 6 : x + l - 6, y + 6 + ((h - 12) * k) / 26, { steps: 2 });
  await page.mouse.up();
}

/** La première page du livre gagné : le dessin n'arrive qu'une fois la page lue. */
async function livre(p) {
  await p.jusqua(() => document.querySelector(".cadeau"));
  await p.presser(/Lire maintenant/);
  await p.jusqua(() => document.querySelector(".tourner:enabled"));
  await p.presser(/Ouvrir le livre/);
  await p.jusqua(() => document.querySelector(".numero"));
  await p.lever();
  await p.commencer("livre");
  await p.filmer(34);
  await p.jusqua(() => document.querySelector(".tourner:enabled"));
  await p.toucher(".tourner");
  await p.lever();
  await p.filmer(45);
  await p.finir();
}

// ───────────────────────── L'atelier, l'espace parent ─────────────────────────

async function atelier(p) {
  await p.secondes(4);
  // La légende du film couvre le haut de l'écran : le héros descend un peu.
  await p.page.evaluate(() => {
    const { camera } = moteur;
    const decaler = camera.setViewOffset.bind(camera);
    camera.setViewOffset = (l, h, x, y, ...reste) => decaler(l, h, x, y - 74, ...reste);
  });
  await p.presser(/Habiller mon héros/);
  await p.secondes(2);
  await p.commencer("atelier");
  await p.filmer(12);
  for (const habit of HABITS) {
    await p.presser(new RegExp(`^${habit}$`));
    await p.page.evaluate(() => jeu.audio.toucher());
    await p.filmer(11);
  }
  await p.finir();
  await p.presser(/^Retour$/);
  await p.secondes(0.5);
}

/** Les progrès d'un enfant inventé, en décembre du CP. Rien n'en est enregistré. */
function exemple(progres) {
  const { cgp, livres } = progres;
  cgp.slice(0, 25).forEach((c, i) => Object.assign(c, { acquis: i < 12 || i % 4 === 0, reussites: 6, erreurs: i % 3, vu: true }));
  const id = (graphie) => cgp.find((c) => c.graphie === graphie).cgp;
  progres.confusions = [["b", "d", 3], ["v", "f", 3], ["d", "b", 2]].map(([attendu, lu, fois]) => ({ attendu: id(attendu), lu: id(lu), fois }));
  const jour = (n) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  progres.journees = [[8, 7], [9, 9], [11, 10], [7, 6], [9, 8], [12, 11]].map(([epreuves, justes], i) => ({ jour: jour(6 - i), epreuves, justes }));
  for (const l of livres.slice(0, 9)) l.lu = true;
  return progres;
}

async function parent(p) {
  const { page } = p;
  await page.route("**/progres", async (route) => {
    const reponse = await route.fetch();
    await route.fulfill({ response: reponse, json: exemple(await reponse.json()) });
  });
  await p.presser(/Espace parent/);
  await p.secondes(0.5);
  await page.evaluate(() => {
    const portillon = document.querySelector(".portillon");
    const [, a, b] = /(\d+)\s*×\s*(\d+)/.exec(portillon.innerText);
    portillon.querySelector("input").value = a * b;
    portillon.requestSubmit();
  });
  await p.jusqua(() => /sons acquis/.test(document.body.innerText));
  await p.secondes(1);
  await p.commencer("parent");
  await p.filmer(30);
  await page.evaluate(() => {
    const defile = (x) => x.scrollHeight > x.clientHeight + 100 && /auto|scroll/.test(getComputedStyle(x).overflowY);
    window.page = [...document.querySelectorAll("*")].find(defile) ?? document.scrollingElement;
  });
  for (let i = 0; i < 75; i++) {
    await page.evaluate((k) => void (window.page.scrollTop = 420 * k * k * (3 - 2 * k)), i / 74);
    await p.filmer();
  }
  await p.finir();
}
