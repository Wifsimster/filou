# Filou

Jeu 3D de lecture pour le CP : serveur Rust (axum, SQLite), client Three.js,
application Windows (Tauri) installée par un MSI.
Lancer, tester, régénérer les voix : voir `README.md`. Suivi : `tasks/`.

## Règles pédagogiques, à ne jamais casser

- Ne jamais valider une lecture que le jeu vient de dire à voix haute.
- Tout texte montré à l'enfant est déchiffrable à son étape, ou dit à voix haute.
- Mauvaises réponses visuellement proches ; ni vies, ni réponse chronométrée, ni
  score négatif. Le minuteur du parent (`interface/minuteur.ts`) mesure la partie : il
  ne coupe jamais un exercice, et la quête reprend où elle en était.
- Seul le premier essai compte. La découverte d'une lettre n'est pas notée.
- Chaque exercice porte un énoncé écrit pour le parent (`epreuves/enonces.ts`) :
  une phrase, en petit, qui ne donne jamais la réponse.

## Code

- Le code, les commentaires et les messages sont en français, sans tiret long.
- `contenu/cp/` est la source de vérité. Une autre classe est un autre dossier,
  pas une condition dans le moteur.
- `client/src/jeu.ts` : tout changement d'écran passe par `passer()`, qui en
  joue un seul à la fois et ramène en lieu sûr en cas de panne.
- Une épreuve parle par `feuille.dire()`, jamais par `audio.dire()` : une
  épreuve refermée doit se taire.
- Un progrès part par `client/src/envois.ts`, qui le garde sur l'appareil jusqu'à
  ce que le serveur l'ait reçu. Jamais d'appel direct.
- Un bouton utile à la manette porte `data-touche` : la touche et la pastille
  suivent toutes seules.
- Fusionner sur `main`, c'est livrer : les exécutables installés se mettent à jour
  seuls (`crates/serveur/src/maj.rs`). Les tables SQLite ne font que s'ajouter,
  car la version précédente doit pouvoir reprendre la main.
- L'application Windows est le serveur dans une fenêtre, rien de plus : le jeu
  doit rester entier dans un simple navigateur, pour la tablette.
- `filou.msi` s'installe pour une seule personne, jamais dans « Program Files » : le
  jeu remplace lui-même son exécutable, sans mot de passe d'administrateur.
- Le logo suit `docs/identite.md` : une couleur par son, donc une seule pour « ou ».
- Code en MIT, contenu en CC BY-SA 4.0. Une image, un son ou un texte venu
  d'ailleurs doit le permettre, et se cite dans « Sources et crédits ».
- Budget : 60 images/s sur tablette, moins de 150 appels de dessin, moins de
  5 Mo au premier chargement. Vérifier avec `?webgl` et `?qualite=basse`.

## Avant de pousser

```sh
cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace
cd client && pnpm test && pnpm build && pnpm e2e
```

Après un texte modifié : `outils/voix.py`, sinon les tests échouent.
