/**
 * L'énoncé écrit de chaque exercice, pour le parent qui accompagne l'enfant.
 *
 * Une phrase courte qui dit quoi faire, jamais la réponse : l'enfant aussi peut
 * la voir. Lui n'en a pas besoin, la voix lui dit la consigne.
 */
export const ENONCES = {
  pierre: 'Un nouveau son : écouter, puis le répéter.',
  trace: 'Repasser la lettre avec le doigt.',
  chasse: "Écouter le son, puis toucher la façon de l'écrire.",
  muette: "Toucher la lettre qu'on n'entend pas.",
  sort: 'Lire ce mot inventé, puis choisir la voix qui le dit bien.',
  image: 'Lire le mot, puis toucher la bonne image.',
  phrase: 'Lire la phrase, puis toucher le bon dessin.',
  devinette: 'Lire les indices, puis toucher la réponse.',
  forge: "Écouter le mot, puis l'écrire avec les lettres.",
  train: 'Écouter la phrase, puis remettre les mots en ordre. Un mot est en trop.',
  bouche: 'Écouter, répéter en regardant la bouche, puis toucher ✓.',
  oreille: 'Écouter les deux syllabes, puis dire si elles sont pareilles.',
  tri: "Écouter le mot, puis choisir le son qu'on y entend.",
  paire: 'Écouter les deux mots, puis toucher celui qui est demandé.',
  surligne: 'Lire la phrase, puis toucher toutes les lettres qui font ce son.',
  virelangue: 'Écouter la phrase, puis la répéter de plus en plus vite.',
  couverture: 'Lire le titre, puis ouvrir le livre.',
  page: 'Lire la page à voix haute, puis toucher la flèche.',
  question: 'Écouter la question, puis toucher la réponse.',
} as const;

export type Exercice = keyof typeof ENONCES;
