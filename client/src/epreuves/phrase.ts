/** Découpe une phrase en mots, sans perdre ni répéter un seul signe. */

export interface Morceau {
  /** Ce qui précède le mot : une espace, un guillemet ouvrant. */
  avant: string;
  mot: string;
  /** La ponctuation qui suit et ne doit jamais passer à la ligne. */
  colle: string;
}

export function couper(texte: string, mots: string[]): Morceau[] {
  let reste = texte;
  return mots.map((voulu) => {
    const debut = Math.max(0, reste.toLocaleLowerCase('fr').indexOf(voulu.toLocaleLowerCase('fr')));
    const avant = reste.slice(0, debut);
    const mot = reste.slice(debut, debut + voulu.length);
    reste = reste.slice(debut + voulu.length);
    const [colle = ''] = /^[^\s\p{L}]*(?:\s?[!?:;»])*/u.exec(reste) ?? [];
    reste = reste.slice(colle.length);
    return { avant, mot, colle: colle.replace(/\s/g, '\u00a0') };
  });
}
