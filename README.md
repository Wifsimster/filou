# Filou

![Filou, le héros et les Chuts devant une pierre de son, entre le dessin au crayon et la couleur](docs/banniere.jpg)

**Une aventure 3D dans le navigateur pour apprendre à lire au CP.**

Les Chuts ont volé les sons, et le monde n'est plus qu'un dessin au crayon.
Quand l'enfant lit, la couleur revient.

**[Télécharger pour Windows](https://github.com/Wifsimster/filou/releases/latest/download/filou-windows-x86_64.exe)** ·
[Installer](#installer) · [Les épreuves](#ce-que-lenfant-fait) ·
[L'espace parent](#lespace-parent) · [Travailler dessus](#travailler-dessus) ·
[L'identité visuelle](docs/identite.md)

## Lire colorie le monde

<img src="docs/couleur.webp" width="100%" alt="L'enfant répond juste, et la couleur se répand : l'arbre, la mer, puis le phare">

La couleur n'est pas une récompense à côté de la lecture : c'est la lecture qui
la fait couler. D'une épreuve à l'autre, les Chuts retrouvent leur voix. Une
quête finie colorie un bout du chemin, et l'histoire lue à la fin d'une région la
repeint tout entière.

## Cinq régions, une année de CP

![La prairie, la forêt, la montagne, le rivage, le château des nuages, et un chemin à moitié colorié](docs/regions.jpg)

Une région par période de l'année scolaire, de « a » dans la prairie aux
dernières graphies du château des nuages. En tout : 47 quêtes, 116
correspondances entre lettres et sons, 45 petits livres et 5 récits. Chaque texte
est entièrement déchiffrable au moment où l'enfant le rencontre.

## Ce que l'enfant fait

![Six épreuves : tracer, chasser le son, jeter un sort, choisir l'image, forger le mot, lire la phrase](docs/epreuves.jpg)

| Épreuve | Ce qu'elle travaille |
|---|---|
| Pierre de son | découvrir une graphie, l'entendre, la tracer |
| Chasse | reconnaître la graphie d'un son parmi des voisines |
| Lettre muette | repérer ce qui ne se prononce pas |
| Sort | déchiffrer un mot inventé, donc impossible à deviner |
| Image | lire un mot et le comprendre |
| Forge | écrire un mot entendu |
| Phrase | lire sans aide, puis montrer qu'on a compris |
| Devinette | réunir des indices : la réponse n'est jamais écrite |
| Train des mots | écrire une phrase entendue, dans l'ordre, avec un mot de trop |
| Livre, récit | lire une histoire entière et répondre à des questions |

### Les petits livres

Chaque quête, à partir de la troisième, offre un petit livre fait avec les
lettres que l'enfant connaît. Il se range dans la bibliothèque et
se relit quand on veut. Cocher les sons vus en classe ouvre aussi les livres
correspondants.

![Le train des mots, une devinette, une page de livre et la bibliothèque](docs/livres.jpg)

Les règles, vérifiées par les tests quand c'est possible :

- le jeu ne valide jamais une lecture qu'il vient de dire à voix haute : une
  page de livre écoutée, ou une phrase déjà entendue en épreuve, ne compte pas ;
- le dessin d'une page n'apparaît qu'une fois la page lue ;
- tout texte à lire est entièrement déchiffrable à cette étape ;
- ni vies, ni chronomètre, ni score négatif ; une erreur éclaire la lettre mal
  lue, la suivante montre la fusion des sons lentement ;
- chaque son revient à intervalles croissants ;
- une pause est proposée après quinze minutes.

## L'espace parent

![Les progrès : confusions à surveiller, réussite des derniers jours, sons acquis et en cours](docs/parent.jpg)

Derrière une petite multiplication : les progrès et les confusions, les livres
lus, les sons déjà vus en classe (le jeu suit alors l'école), une mesure de
fluence, et l'enregistrement de votre voix pour les sons isolés, que la synthèse
dit moins bien qu'une personne.

## Installer

Un seul fichier contient tout le jeu. Le mettre dans un dossier à lui, le
lancer, puis ouvrir <http://localhost:3717>.

- Windows : [filou-windows-x86_64.exe](https://github.com/Wifsimster/filou/releases/latest/download/filou-windows-x86_64.exe).
  Il n'est pas signé : au premier lancement, Windows demande de confirmer
  (« Informations complémentaires », puis « Exécuter quand même »).
- Linux : [filou-linux-x86_64](https://github.com/Wifsimster/filou/releases/latest/download/filou-linux-x86_64),
  à rendre exécutable avec `chmod +x`.

| Variable | Rôle | Défaut |
|---|---|---|
| `FILOU_ADRESSE` | adresse d'écoute ; `0.0.0.0:3717` pour jouer depuis une tablette de la maison | `127.0.0.1:3717` |
| `FILOU_DONNEES` | dossier des sauvegardes et des sons enregistrés | `./donnees` |
| `FILOU_MAJ` | `non` pour ne jamais se mettre à jour | |

### Les mises à jour

Filou se met à jour tout seul. Il regarde au démarrage, puis toutes les six
heures, si une version plus récente est publiée ici. Il la télécharge, puis
l'installe quand personne n'a joué depuis un quart d'heure, ou au lancement
suivant avant que la page soit ouverte. La coupure dure moins d'une seconde. La
page ouverte sur la tablette suit à son réveil ou au retour à l'écran titre,
jamais pendant une lecture.

- Une version qui s'arrête en erreur dans ses dix premières minutes est écartée,
  et la précédente reprend sa place.
- Les progrès des enfants sont copiés avant chaque installation ; les trois
  dernières copies restent dans `donnees/copies`. Pour en reprendre une : arrêter
  Filou, effacer `filou.db-wal` et `filou.db-shm`, et remplacer `filou.db`.
- Rien n'est envoyé : le jeu ne fait que lire les publications de ce dépôt.
- Le dossier de l'exécutable doit être modifiable, donc pas « Program Files ».

La version installée s'affiche dans les réglages de l'espace parent.

### Sur une tablette

Avec `FILOU_ADRESSE=0.0.0.0:3717`, ouvrir `http://<adresse du PC>:3717` depuis
la tablette. Il n'y a pas de mot de passe : à réserver au réseau de la maison.

En `http://`, les navigateurs bloquent WebGPU et le micro. Le jeu passe alors
tout seul en WebGL 2, et les sons s'enregistrent depuis le PC, sur
`localhost`. Une adresse `https://` (par exemple avec `tailscale serve 3717`)
lève les deux limites.

La qualité s'adapte à l'appareil. Pour la forcer : `?qualite=basse`, `moyenne`
ou `haute`, et `?webgl` pour se passer de WebGPU.

### À la manette

Une manette Xbox se branche en USB ou en Bluetooth : appuyer sur une touche, et
des pastilles apparaissent sur les boutons de l'écran.

![Les pastilles de la manette pendant une épreuve](docs/manette.jpg)

| Touche | Dans le monde | Pendant une épreuve |
|---|---|---|
| Stick gauche ou croix | marcher | passer d'une réponse à l'autre, tracer la lettre |
| A | entrer | valider |
| X | livre des sons | colorer les syllabes |
| Y | promenade avec Filou | réécouter |
| ☰ | carte | arrêter |
| B | bibliothèque | refermer un livre, revenir |

Le prénom, à la création du profil, se tape au clavier. Certains navigateurs
gardent le son coupé tant que personne n'a cliqué : le jeu demande alors un
clic, une seule fois. Comme WebGPU et le micro, la manette demande `localhost`
ou une adresse `https://`.

## Organisation

| Dossier | Contenu |
|---|---|
| `contenu/cp/` | la progression, le lexique découpé, les phrases, les devinettes, les petits livres, les récits, les images à ne pas confondre |
| `crates/lecture/` | le moteur : déchiffrabilité, maîtrise, choix des épreuves |
| `crates/serveur/` | l'API, la base SQLite, le client embarqué |
| `client/` | le monde en 3D (Three.js), les épreuves, l'interface |
| `outils/` | la fabrication des personnages, des images, des icônes et des voix |

Une autre classe est un autre dossier de contenu. Le moteur suit des
*compétences* (correspondance, fluence, compréhension), pas des « lettres du CP ».

## Travailler dessus

Il faut Rust (stable), Node 24 et pnpm.

```sh
cd client && pnpm install && pnpm build && cd ..
cargo run --release -p filou-serveur          # le jeu entier, sur http://localhost:3717
```

```sh
cargo test --workspace                        # contenu, moteur, serveur
cargo run -p filou-serveur                    # l'API, pour le client de développement
cd client && pnpm dev                         # http://localhost:5317
pnpm test && pnpm build && pnpm e2e           # parties complètes, jouées par un robot
```

Après un changement de texte (`contenu/` ou `client/src/consignes.json`), il
faut fabriquer les voix manquantes ; un test le rappelle. Python 3.12 et ffmpeg
sont nécessaires.

```sh
python -m venv outils/.venv
outils/.venv/Scripts/pip install -r outils/exigences.txt   # bin/pip hors de Windows
outils/.venv/Scripts/python outils/voix.py
```

L'outil réécoute chaque fichier et liste ceux à vérifier à l'oreille. Avec
`--croiser`, il cherche les mots que la synthèse lit autrement que le lexique ne
les découpe (« dos » devenait « dosse ») : à lancer avant de fabriquer.

Un livre ou une devinette s'ajoute en quelques lignes de texte, dont le format
est expliqué en tête de `contenu/cp/livres.txt` et `devinettes.txt`. Le
chargement refuse un mot pas encore déchiffrable, et dit lequel.

Après un nouveau mot illustré, copier son image. Si elle peut aussi convenir à
un autre mot, l'ajouter à `contenu/cp/images.txt` : les deux ne seront jamais
proposées ensemble.

```sh
node outils/images.mjs      # images des mots ; un SVG de outils/images remplace OpenMoji
node outils/icones.mjs      # icônes de l'application
```

Chaque changement du jeu fusionné sur `main` publie une version, que les
exécutables installés prennent d'eux-mêmes (`.github/workflows/livraison.yml`).
Un exécutable compilé à la main n'a pas de version et ne se met jamais à jour.

## Licence

- **Le code** est sous licence [MIT](LICENSE) : chacun peut l'utiliser, le modifier
  et le redistribuer, en gardant la mention de copyright.
- **Le contenu** est sous licence [CC BY-SA 4.0](LICENSE-CONTENU) : les textes et les
  histoires (`contenu/`, `client/src/consignes.json`), les images, les voix et les
  personnages (`client/public/`, `outils/images/`), le logo et les captures
  (`client/src/interface/logo.svg`, `docs/`). Chacun peut le reprendre, à condition
  de citer Filou et les sources ci-dessous, et de partager ses versions modifiées
  sous la même licence.

## Sources et crédits

Progression : [livret Français CP 2025](https://eduscol.education.fr/document/66051/download)
et [guide « Pour enseigner la lecture et l'écriture au CP »](https://eduscol.education.fr/document/1508/download).

Images : [OpenMoji](https://openmoji.org) et dessins de `outils/images`, dans le
même style et sous la même licence, CC BY-SA 4.0. Voix :
[Piper](https://github.com/OHF-Voice/piper1-gpl), modèle
[SIWIS](https://huggingface.co/rhasspy/piper-voices/tree/main/fr/fr_FR/siwis),
CC BY 4.0. Polices : Andika (SIL) et Playwrite France (TypeTogether), OFL.
