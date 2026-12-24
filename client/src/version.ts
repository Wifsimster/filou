/**
 * Le serveur se met à jour tout seul (`crates/serveur/src/maj.rs`). La page le
 * suit en se rechargeant, mais jamais pendant une épreuve ou une histoire.
 */

import { api } from './api';
import { attendre, dansLaFenetre } from './interface/dom';

/** La version de cette page, inscrite à la compilation. */
const PAGE = import.meta.env.FILOU_VERSION ?? 'dev';
const PERIODE = 10 * 60_000;
const TITRE = '.ecran.titre';
/** Le titre, ou le monde sans rien d'ouvert par-dessus. */
const CALME = `${TITRE}, .tableau:not([inert])`;
const DEJA = 'filou.version';

/** Passé ce temps, le parent fait peut-être autre chose : la fenêtre ne se rouvre pas sous ses yeux. */
const DEMARRAGE = 2 * 60_000;
const COUP_D_OEIL = 1000;

/**
 * Dans la fenêtre Windows, la nouvelle version arrive pendant que le jeu s'ouvre.
 * Tant que personne n'a quitté l'accueil, `relancer` l'installe tout de suite.
 * Ensuite, elle attend la prochaine ouverture.
 */
export async function installerAuDemarrage(racine: HTMLElement, relancer: () => void): Promise<void> {
  if (!dansLaFenetre()) return;
  const fin = Date.now() + DEMARRAGE;
  while (Date.now() < fin && racine.querySelector(TITRE)) {
    const prete = await api.version().then((v) => v.prete, () => null);
    if (prete && !document.hidden) return relancer();
    await attendre(COUP_D_OEIL);
  }
}

export function suivreLaVersion(racine: HTMLElement): void {
  const verifier = async (ecrans: string) => {
    const auRepos = () => !document.hidden && racine.querySelector(ecrans) !== null;
    if (!auRepos()) return;
    // Sans serveur, rien à suivre : on redemandera.
    const version = await api.version().then((v) => v.version, () => PAGE);
    // Une seule fois par version : si la page reste différente, insister n'y changerait rien.
    if (version === PAGE || sessionStorage.getItem(DEJA) === version || !auRepos()) return;
    sessionStorage.setItem(DEJA, version);
    location.reload();
  };
  const auTitre = () => void verifier(TITRE);
  new MutationObserver(auTitre).observe(racine, { childList: true });
  setInterval(auTitre, PERIODE);
  auTitre();
  // La tablette se réveille : l'enfant n'a pas encore recommencé à marcher.
  document.addEventListener('visibilitychange', () => void verifier(CALME));
}
