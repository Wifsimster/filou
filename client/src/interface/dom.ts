/** Petits outils pour construire l'interface sans bibliothèque. */

type Enfants = (Node | string | null | undefined | false)[];
type Proprietes = Record<string, unknown>;

/** `h('button.rond', { onclick }, 'Oui')` : une balise, ses classes, son contenu. */
export function h<E extends HTMLElement = HTMLElement>(selecteur: string, proprietes: Proprietes = {}, ...enfants: Enfants): E {
  const [balise = 'div', ...classes] = selecteur.split('.');
  const e = document.createElement(balise || 'div') as E;
  if (classes.length) e.className = classes.join(' ');
  for (const [nom, valeur] of Object.entries(proprietes)) {
    if (valeur === undefined || valeur === false) continue;
    if (nom.startsWith('on')) e.addEventListener(nom.slice(2), valeur as EventListener);
    else if (nom.includes('-') || nom === 'role' || nom === 'for') e.setAttribute(nom, String(valeur));
    else (e as unknown as Proprietes)[nom] = valeur;
  }
  e.append(...enfants.filter((x): x is Node | string => x !== null && x !== undefined && x !== false));
  return e;
}

/** Une image OpenMoji du jeu. */
export function image(code: string, style: 'couleur' | 'crayon' = 'couleur', alt = ''): HTMLImageElement {
  return h<HTMLImageElement>('img', { src: `/images/${style}/${code}.svg`, alt, draggable: false });
}

/** Un bouton rond avec une image, toujours assez grand pour un petit doigt. `touche` : celle de la manette. */
export function rond(code: string, nom: string, action: () => void, classe = '', touche?: string): HTMLButtonElement {
  return h<HTMLButtonElement>(`button.rond${classe}`, { type: 'button', 'aria-label': nom, 'data-touche': touche, onclick: action }, image(code));
}

/** Une image et son nom : un choix de l'accueil. `complet` : ce qu'entend un lecteur d'écran, nom compris. */
export function casier(dessin: HTMLElement, nom: string, action: () => void, complet = nom, touche?: string): HTMLButtonElement {
  return h<HTMLButtonElement>('button.casier', { type: 'button', 'aria-label': complet, 'data-touche': touche, onclick: action }, dessin, h('span', {}, nom));
}

const FLECHE = 'M7 4.5c1.2-.8 12.6 6 12.8 7.4.2 1.3-11.2 8-12.6 7.4C5.9 18.700 5.900 5.200 7 4.500z';

export function fleche(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', FLECHE);
  svg.append(p);
  return svg;
}

/** Le second coup d'un double toucher tombe à côté de la fenêtre qui vient de s'ouvrir. */
const DOUBLE_TOUCHER = 400;

/** Une fenêtre par-dessus le monde, refermée par sa croix ou en touchant à côté. */
export function fenetre(nom: string, classe: string, fermer: () => void, ...contenu: Enfants): HTMLElement {
  const ouverte = performance.now();
  return h(
    'section.voile',
    { onclick: (e: Event) => e.target === e.currentTarget && performance.now() - ouverte > DOUBLE_TOUCHER && fermer() },
    h(
      `div.livre${classe}`,
      { role: 'dialog', 'aria-label': nom },
      h('button.rond.fermer', { type: 'button', 'aria-label': 'Fermer', 'data-touche': 'B', onclick: fermer }, '×'),
      ...contenu,
    ),
  );
}

/** Dans la fenêtre de l'application Windows, et pas dans un navigateur. */
export const dansLaFenetre = () => !!(window as { chrome?: { webview?: unknown } }).chrome?.webview;

export const attendre = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Rejoue une animation CSS, même si elle vient d'avoir lieu. */
export function animer(e: Element, classe: string): void {
  e.classList.remove(classe);
  void (e as HTMLElement).offsetWidth;
  e.classList.add(classe);
  e.addEventListener('animationend', () => e.classList.remove(classe), { once: true });
}
