// La bande-son : la musique, les bruitages et la voix du jeu, joués hors ligne.
// Les bruitages tombent sur l'image où le jeu les a déclenchés.
import { monter } from "./montage.js";

const TAUX = 48_000;
const { scenes, duree, debut } = monter(window.rushes);

// Une mélodie tirée au sort, mais toujours la même.
let graine = 11;
Math.random = () => (graine = (graine * 1_664_525 + 1_013_904_223) % 2 ** 32) / 2 ** 32;

const { Musique } = await import("/src/son/musique.ts");
const { Audio } = await import("/src/son/audio.ts");
const { idVoix } = await import("/src/son/voix.ts");

/** Comme dans le jeu, la musique perd et retrouve ses instruments avec les couleurs. */
const COULEUR = [
  [0, 0.35],
  [1, 1],
  [debut("chuts"), 0.1],
  [debut("trace"), 0.5],
  [debut("image"), 0.75],
  [debut("fete"), 1],
  [debut("douceur"), 0.5],
  [debut("douceur") + 2, 1],
];

function musique() {
  const c = new OfflineAudioContext(2, duree * TAUX, TAUX);
  const m = new Musique(c);
  m.sortie.gain.value = 0.5;
  // L'air de la prairie, un peu plus vif.
  m.lieu = { ...m.lieu, noire: 0.44 };
  while (m.prochaine < duree - 1.2) {
    m.couleur = COULEUR.findLast(([t]) => t <= m.prochaine)[1];
    m.croche();
  }
  return c.startRendering();
}

function bruit(nom) {
  const c = new OfflineAudioContext(1, 3.2 * TAUX, TAUX);
  const vrai = window.AudioContext;
  window.AudioContext = function () {
    return c;
  };
  new Audio()[nom](0);
  window.AudioContext = vrai;
  return c.startRendering();
}

/** [instant, bruit, force] : ceux du jeu, et quelques-uns pour le montage. */
function partition() {
  const notes = scenes.flatMap((s) =>
    s.sons
      .map(([image, nom]) => [s.t + (image - s.de) / 30 / s.v, nom, nom === "pas" ? 1.2 : 1])
      .filter(([t]) => t >= s.t && t < s.t + s.d - 0.05),
  );
  for (const id of ["foret", "montagne", "rivage", "nuages"]) notes.push([debut(id) + 0.05, "reussite", 0.75]);
  for (const id of ["chuts", "atelier", "douceur", "parent", "fin"]) notes.push([debut(id), "page", 1.5]);
  notes.push([0.55, "victoire", 0.9], [debut("logo") + 0.1, "chut", 1], [debut("fin") + 0.4, "victoire", 0.9]);
  notes.sort((a, b) => a[0] - b[0]);
  // Les derniers recoins d'une lettre se remplissent d'un coup : une seule note.
  return notes.filter(([t, nom], i) => !(nom === "lettre" && notes[i - 1]?.[1] === nom && t - notes[i - 1][0] < 0.05));
}

const texteDe = async (region, partie) => (await (await fetch(`/api/recits/${region}`)).json())[partie];

/** Rend le mixage : deux voies mêlées de nombres à virgule, en base 64. */
window.mixer = async () => {
  const c = new OfflineAudioContext(2, duree * TAUX, TAUX);
  const charger = async (adresse) => c.decodeAudioData(await (await fetch(adresse)).arrayBuffer());
  const intro = await charger(`/voix/${idVoix(await texteDe("prairie", "intro"))}.mp3`);
  const montagne = await charger(`/voix/${idVoix(await texteDe("montagne", "fin"))}.mp3`);
  const ou = await charger("/voix/sons/ou.mp3");
  // [instant, voix, début, fin] : des phrases coupées à leurs silences. À reprendre
  // si outils/voix.py refait l'un de ces deux fichiers.
  const paroles = [
    [debut("logo") + 0.55, intro, 0.92, 2.06], // Moi, c'est Filou.
    [debut("chuts") + 0.45, intro, 2.17, 4.02], // Les Chuts ont volé tous les sons,
    [debut("chuts") + 2.42, intro, 4.1, 5.8], // et le monde a perdu ses couleurs.
    [debut("trace") + 1.85, ou, 0, ou.duration],
    [debut("fete") + 0.35, intro, 5.88, 7.93], // Quand tu lis, les couleurs reviennent.
    [debut("livre") + 0.9, montagne, 2.31, 3.42], // Tu lis de mieux en mieux.
    [debut("fin") + 2.5, intro, 8.03, 8.79], // Tu viens m'aider ?
  ];

  const sortie = c.createDynamicsCompressor();
  sortie.threshold.value = -10;
  sortie.ratio.value = 3;
  sortie.connect(c.destination);
  const jouer = (tampon, t, force, de = 0, longueur = tampon.duration - de) => {
    const s = c.createBufferSource();
    const g = c.createGain();
    s.buffer = tampon;
    g.gain.value = force;
    s.connect(g).connect(sortie);
    s.start(t, de, longueur);
    return g.gain;
  };

  const fond = jouer(await musique(), 0, 0.8);
  fond.setValueAtTime(0.8, 0);
  for (const [t, voix, de, a] of paroles) {
    const fin = t + a - de;
    const g = jouer(voix, t, 0, de, a - de);
    g.setValueAtTime(0, t);
    g.linearRampToValueAtTime(1.25, t + 0.02);
    g.setValueAtTime(1.25, fin - 0.05);
    g.linearRampToValueAtTime(0, fin);
    // La musique s'efface pendant que Filou parle.
    fond.setTargetAtTime(0.3, t - 0.12, 0.07);
    fond.setTargetAtTime(0.8, fin, 0.3);
  }
  fond.setTargetAtTime(0, duree - 0.8, 0.22);

  const notes = partition();
  const bruits = {};
  for (const nom of new Set(notes.map(([, n]) => n))) bruits[nom] = await bruit(nom);
  for (const [t, nom, force] of notes) jouer(bruits[nom], t, force * 0.8);

  const rendu = await c.startRendering();
  const [gauche, droite] = [rendu.getChannelData(0), rendu.getChannelData(1)];
  const melees = new Float32Array(gauche.length * 2);
  for (let i = 0; i < gauche.length; i++) {
    melees[2 * i] = gauche[i];
    melees[2 * i + 1] = droite[i];
  }
  return new Promise((ok) => {
    const lecteur = new FileReader();
    lecteur.onload = () => ok(lecteur.result.split(",")[1]);
    lecteur.readAsDataURL(new Blob([melees]));
  });
};
