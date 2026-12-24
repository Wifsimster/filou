// Le plan de montage, partagé par l'image (film.js) et le son (son.js).
//
//   plan    le dossier filmé par tournage.mjs
//   v       la vitesse : 1 est celle du jeu
//   d       la durée à l'écran, en secondes
//   de      la première image, ou bien :
//   vers    [bruit, s] : le bruit tombe s secondes après le début. Un exercice
//           change de longueur avec son tirage ; sa réussite, elle, se retrouve.
//   tache   le plan arrive dans une tache de peinture
const SCENES = [
  { id: "accroche", plan: "vague-prairie", de: 34, v: 1.35, d: 3.9 },
  { id: "logo", plan: "vague-prairie", de: 192, v: 0.22, d: 2.7 },
  { id: "chuts", plan: "marche-foret", de: 6, v: 1, d: 4.3, tache: true },
  { id: "trace", plan: "pierre", vers: ["reussite", 1.6], v: 1.45, d: 2.4 },
  { id: "chasse", plan: "chasse", vers: ["reussite", 0.45], v: 1, d: 1.27 },
  { id: "image", plan: "image", vers: ["reussite", 0.66], v: 1.25, d: 1.4 },
  { id: "forge", plan: "forge", vers: ["reussite", 0.75], v: 1.4, d: 1.4 },
  { id: "train", plan: "train", vers: ["reussite", 0.9], v: 1.6, d: 1.5 },
  { id: "fete", plan: "fete", de: 8, v: 1.1, d: 2.9 },
  { id: "foret", plan: "vague-foret", de: 62, v: 1.6, d: 1.87 },
  { id: "montagne", plan: "vague-montagne", de: 62, v: 1.6, d: 1.87 },
  { id: "rivage", plan: "vague-rivage", de: 62, v: 1.6, d: 1.87 },
  { id: "nuages", plan: "vague-nuages", de: 62, v: 1.6, d: 2.3 },
  { id: "atelier", plan: "atelier", de: 6, v: 1.35, d: 2.6, tache: true },
  { id: "livre", plan: "livre", vers: ["lettre", 1.05], v: 1, d: 2.35 },
  { id: "douceur", plan: "marche-prairie", de: 0, v: 0.8, d: 3.1, tache: true },
  { id: "parent", plan: "parent", de: 14, v: 1, d: 2.9 },
  { id: "fin", plan: "vague-prairie", de: 150, v: 0.35, d: 5.4, tache: true },
];

/** Place chaque scène dans le temps. `rushes` : le `sons.json` de chaque plan. */
export function monter(rushes) {
  let t = 0;
  const scenes = SCENES.map((s) => {
    const { images, sons } = rushes[s.plan];
    const d = Math.round(s.d * 30) / 30;
    let { de } = s;
    if (s.vers) {
      const [bruit, apres] = s.vers;
      const repere = sons.find(([, nom]) => nom === bruit);
      if (!repere) throw new Error(`« ${bruit} » ne s'entend pas dans le plan ${s.plan}`);
      de = Math.max(0, Math.round(repere[0] - apres * 30 * s.v));
    }
    const scene = { ...s, d, de, images, sons, t };
    t += d;
    return scene;
  });
  return { scenes, duree: Math.round(t * 30) / 30, debut: (id) => scenes.find((s) => s.id === id).t };
}
