// Dessine le film à l'instant voulu : les images filmées, puis les textes.
// `dessiner(t)` ne dépend que de t, donc deux rendus sont identiques.
import dessinLogo from "/src/interface/logo.svg?raw";
import { monter } from "./montage.js";

const [L, H] = [1080, 1350];
const COULEURS = ["#ee6a42", "#f6b43a", "#5dab57", "#3f93b8"];
const DUREE_TACHE = 0.62;
const LEGENDES = { trace: "On trace les lettres", chasse: "On reconnaît les sons", image: "On lit des mots", forge: "On les écrit", train: "On construit des phrases" };
const LIEUX = { foret: "La forêt", montagne: "La montagne", rivage: "Le rivage", nuages: "Le château des nuages" };

const { scenes, duree, debut } = monter(window.rushes);
const { regions, livres } = window.aventure;
const dessous = document.querySelector("#dessous").getContext("2d");
const dessus = document.querySelector("#dessus").getContext("2d");
const textes = document.querySelector("#textes");

const borner = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
const doux = (x) => ((x = borner(x)), x * x * (3 - 2 * x));
/** De 0 à 1, en dépassant un peu : un papier qu'on pose. */
const ressort = (x) => ((x = borner(x)), x === 0 ? 0 : 1 - Math.exp(-6.5 * x) * Math.cos(9 * x));

// ───────────────────────── Images ─────────────────────────

const reserve = new Map();
async function photo(plan, n) {
  const adresse = `/captures/video/plans/${plan}/${String(n).padStart(4, "0")}.jpg`;
  if (!reserve.has(adresse)) {
    reserve.set(adresse, fetch(adresse).then((r) => r.blob()).then(createImageBitmap));
    if (reserve.size > 12) {
      const [ancienne, image] = reserve.entries().next().value;
      reserve.delete(ancienne);
      (await image).close();
    }
  }
  return reserve.get(adresse);
}

/** L'image d'une scène. Entre deux images filmées, on fond l'une dans l'autre. */
async function peindre(c, s, t) {
  const rang = borner(s.de + (t - s.t) * 30 * s.v, 0, s.images - 1);
  const n = Math.floor(rang + 1e-4);
  const reste = s.v === 1 ? 0 : rang - n;
  let [x, y, l, h] = [0, 0, L, H];
  c.save();
  if (s.id === "parent") {
    // L'espace parent se pose comme une feuille, sous sa légende.
    const fond = c.createLinearGradient(0, 0, 0, H);
    fond.addColorStop(0, "#8fc9dd");
    fond.addColorStop(1, "#3f93b8");
    c.fillStyle = fond;
    c.fillRect(0, 0, L, H);
    [x, y, l, h] = [70, 180, 940, 1175];
    c.fillStyle = "#3b3547";
    c.beginPath();
    c.roundRect(x - 5, y - 5, l + 10, H, 34);
    c.fill();
    c.beginPath();
    c.roundRect(x, y, l, H, 30);
    c.clip();
  }
  c.drawImage(await photo(s.plan, n), x, y, l, h);
  if (reste > 0.04) {
    c.globalAlpha = reste;
    c.drawImage(await photo(s.plan, Math.min(n + 1, s.images - 1)), x, y, l, h);
  }
  c.restore();
}

/** Une tache de peinture, au bord irrégulier. */
function tache(c, rayon) {
  c.beginPath();
  for (let i = 0; i <= 140; i++) {
    const a = (i / 140) * Math.PI * 2;
    const r = Math.max(0.1, rayon) * (1 + 0.07 * Math.sin(a * 3 + 1) + 0.045 * Math.sin(a * 7 + 2.2) + 0.022 * Math.sin(a * 17) + 0.012 * Math.sin(a * 31 + 4));
    c.lineTo(540 + Math.cos(a) * r, 720 + Math.sin(a) * r);
  }
  c.closePath();
}

// ───────────────────────── Textes ─────────────────────────

function ajouter(classe, html, style) {
  const e = document.createElement("div");
  e.className = classe;
  e.innerHTML = html;
  Object.assign(e.style, style);
  textes.append(e);
}

/** Des mots qui se posent l'un après l'autre. *mot* est en couleur, « _ » est insécable. */
function phrase(lignes, haut, taille, age) {
  let rang = 0;
  const mot = (m) => {
    const x = (age - rang++ * 0.075) / 0.5;
    const k = ressort(x);
    const texte = m.replace(/\*(.+?)\*/, "<b>$1</b>").replaceAll("_", "\u00a0");
    return `<span style="opacity:${borner(x * 6)};transform:translateY(${(1 - k) * 34}px) scale(${0.8 + 0.2 * k})">${texte}</span>`;
  };
  ajouter("phrase", lignes.map((l) => `<div>${l.split(" ").map(mot).join("")}</div>`).join(""), { top: `${haut}px`, fontSize: `${taille}px` });
}

function legende(texte, age, bas = false) {
  const k = 1 - ressort(age / 0.55);
  ajouter(bas ? "legende bas" : "legende", texte, { transform: `translate(-50%, ${k * (bas ? 160 : -170)}px) rotate(${k * -3}deg)` });
}

function carton(html, age) {
  if (age > 0) ajouter("carton", html, { transform: `translateY(${(1 - ressort(age / 0.7)) * 620}px)` });
}

function logo(haut, age) {
  const k = ressort(age / 0.8);
  ajouter("logo", dessinLogo, { top: `${haut}px`, opacity: borner(k * 4), transform: `scale(${0.55 + 0.45 * k})` });
}

function ecrire(id, age, t) {
  switch (id) {
    case "accroche":
      // La première image sert souvent d'aperçu : elle porte déjà des mots.
      phrase(["Et si *lire*"], 88, 128, 9);
      phrase(["coloriait le monde_?"], 238, 100, age - 0.75);
      break;
    case "logo":
      logo(120, age);
      carton('<h2 class="promesse">Une aventure 3D<br>pour apprendre à lire au CP</h2>', age - 0.6);
      break;
    case "chuts":
      if (age < 2.4) phrase(["Les *Chuts* ont volé", "tous les sons…"], 120, 92, age - 0.4);
      else phrase(["…et le monde a perdu", "ses couleurs."], 120, 92, age - 2.4);
      break;
    case "fete":
      phrase(["Quand on lit,", "les *couleurs* reviennent_!"], 84, 80, age - 0.15);
      break;
    case "atelier":
      legende("Un héros à son image", age - 0.3);
      break;
    case "livre":
      legende(`${livres.length} petits livres à lire seul`, age);
      break;
    case "douceur":
      phrase(["Ni vies perdues."], 78, 92, age - 0.4);
      phrase(["Ni score négatif."], 190, 92, age - 1.05);
      phrase(["Le *plaisir* de lire."], 302, 92, age - 1.75);
      break;
    case "parent":
      legende("Et vous suivez ses progrès", age);
      break;
    case "fin":
      logo(56, age - 0.35);
      carton("<h2>Gratuit et open source</h2><p>Windows et Linux, ou sur tablette<br>depuis le navigateur</p><strong>github.com/Wifsimster/filou</strong>", age - 0.8);
  }
  if (LEGENDES[id]) legende(LEGENDES[id], age);
  if (LIEUX[id]) {
    legende(LIEUX[id], age, true);
    legende(`${regions.length} régions, une année de CP`, t - debut("foret") - 0.1);
  }
}

// ───────────────────────── Le film ─────────────────────────

window.duree = duree;
window.dessiner = async (t) => {
  const n = scenes.findLastIndex((s) => s.t <= t + 1e-6);
  const s = scenes[n];
  const age = t - s.t;
  dessus.clearRect(0, 0, L, H);
  if (s.tache && age < DUREE_TACHE) {
    await peindre(dessous, scenes[n - 1], t);
    const rayon = (avance) => doux((age + avance) / DUREE_TACHE) * 1050;
    COULEURS.forEach((couleur, i) => {
      dessus.fillStyle = couleur;
      tache(dessus, rayon(0.13 - i * 0.035));
      dessus.fill();
    });
    dessus.save();
    tache(dessus, rayon(-0.04));
    dessus.clip();
    await peindre(dessus, s, t);
    dessus.restore();
  } else await peindre(dessous, s, t);
  textes.replaceChildren();
  ecrire(s.id, age, t);
};

await Promise.all([400, 700].map((graisse) => document.fonts.load(`${graisse} 40px Andika`)));
window.pret = true;
