/**
 * Les dessins du menu d'accueil, au trait d'encre et à la gouache, comme le
 * reste du jeu. Ils sont écrits dans la page : rien à télécharger, et les
 * couleurs sont celles de `docs/identite.md`.
 */

const ENCRE = '#3b3547';
const PAPIER = '#fbf5e6';
const CORAIL = '#ee6a42';
const MIEL = '#f6b43a';
const RIVAGE = '#3f93b8';
const SARCELLE = '#2b8c80';

export type Icone = 'heros' | 'joueurs' | 'reglages' | 'parent' | 'arreter';

/** Chaque dessin tient dans un carré de 100, et se referme sur un trait d'encre. */
const DESSINS: Record<Icone, string> = {
  // La tunique du héros, et l'écharpe que l'enfant porte dans le monde.
  heros: `
    <path d="M36 17 17 27 8 49l14 7 6-11v37q0 5 5 5h34q5 0 5-5V45l6 11 14-7-9-22-19-10q-9 9-28 0z" fill="${SARCELLE}"/>
    <path d="M34 22q16 13 32 0l5 10q-21 16-42 0z" fill="${CORAIL}"/>
    <path d="M57 32q9 16 5 30l-12-2q3-12-4-24z" fill="${CORAIL}"/>`,

  // Deux enfants : celui qui joue devant, celui qui attend son tour derrière.
  joueurs: `
    <path d="M57 89q0-17 17-17t17 17z" fill="${MIEL}"/>
    <circle cx="74" cy="51" r="15" fill="#f3c9a0"/>
    <path d="M59 51a15 15 0 0 1 30 0q-5-4-8-9-7 6-22 9z" fill="#8a5a3c" stroke="none"/>
    <path d="M7 89q0-21 21-21t21 21z" fill="${RIVAGE}"/>
    <circle cx="28" cy="45" r="19" fill="#f7d9b8"/>
    <path d="M9 45a19 19 0 0 1 38 0q-6-5-10-12-9 8-28 12z" fill="#4e3a30" stroke="none"/>
    <circle cx="22" cy="48" r="2.6" fill="${ENCRE}" stroke="none"/>
    <circle cx="35" cy="48" r="2.6" fill="${ENCRE}" stroke="none"/>`,

  // Trois curseurs : le son, la voix, l'image. Des mots d'adulte, une image d'adulte.
  reglages: `
    <rect x="11" y="21" width="78" height="12" rx="6" fill="${PAPIER}"/>
    <rect x="11" y="44" width="78" height="12" rx="6" fill="${PAPIER}"/>
    <rect x="11" y="67" width="78" height="12" rx="6" fill="${PAPIER}"/>
    <circle cx="67" cy="27" r="11.5" fill="${CORAIL}"/>
    <circle cx="33" cy="50" r="11.5" fill="${MIEL}"/>
    <circle cx="57" cy="73" r="11.5" fill="${RIVAGE}"/>`,

  // La clé de l'espace parent : ce qui est derrière n'est pas pour l'enfant.
  parent: `
    <path d="M90 42H58a20 20 0 1 0 0 16h6v12h10V58h6v10h8V58h2z" fill="${MIEL}"/>
    <circle cx="39" cy="50" r="7.5" fill="${PAPIER}"/>`,

  // La porte : on s'en va, et le jeu se ferme derrière soi.
  arreter: `
    <path d="M22 87V31q0-16 28-16t28 16v56z" fill="${MIEL}"/>
    <path d="M33 80V33q0-10 17-10t17 10v47z" fill="${PAPIER}" stroke-width="3.5"/>
    <circle cx="60" cy="58" r="4.5" fill="${ENCRE}" stroke="none"/>
    <path d="M10 87h80" stroke-width="5"/>`,
};

/** Le dessin d'un casier de l'accueil. Le nom est porté par le bouton, pas par l'image. */
export function icone(nom: Icone): HTMLElement {
  const span = document.createElement('span');
  span.className = 'icone';
  // Aucune donnée de l'enfant n'entre ici : tout vient de la liste ci-dessus.
  span.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke="${ENCRE}" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round">${DESSINS[nom]}</svg>`;
  return span;
}
