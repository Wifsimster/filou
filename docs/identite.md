# L'identité de Filou

![Le logo, l'icône, les versions, les couleurs et les polices](identite.jpg)

## L'idée

**Lire colorie le monde.** Le logo raconte la même chose que le jeu : un mot au
crayon, que la couleur remplit son par son.

- **Une couleur par son, pas par lettre.** « Filou » a cinq lettres et quatre
  sons : f, i, l, ou. « ou » n'a donc qu'une couleur : c'est la première graphie
  de deux lettres que l'enfant apprend.
- **La queue de Filou est le pinceau.** Elle pose sous le mot les quatre
  couleurs, dans l'ordre où on les lit.
- **Filou se cache derrière « ou »** et regarde l'enfant : c'est un filou, et
  c'est lui qui accompagne.
- Le mot est écrit en Andika, la police des textes du jeu. L'enfant retrouve
  dans le titre les lettres qu'il apprend.

## Les fichiers

| Fichier | Usage |
|---|---|
| `client/src/interface/logo.svg` | le logo, et sa source : il se modifie directement |
| `client/src/interface/icones.ts` | les dessins du menu d'accueil, aux couleurs ci-dessous |
| `client/public/icone.svg` | l'icône : Filou dans la boucle que peint sa queue |
| `client/public/icone-*.png`, `apple-touch-icon.png` | les icônes des tablettes, fabriquées par `node outils/icones.mjs` |
| `docs/banniere.jpg` | l'image d'en-tête, au format 2:1 des aperçus de lien |

Le liseré couleur papier fait partie du logo : il le détache de n'importe quel
fond, clair, sombre ou coloré.

## Les couleurs

Les lettres ajoutent à chaque couleur un léger dégradé, plus clair en haut.

| Nom | Valeur | Dans le logo |
|---|---|---|
| Corail | `#ee6a42` | f |
| Miel | `#f6b43a` | i |
| Pré | `#5dab57` | l |
| Rivage | `#3f93b8` | ou |
| Renard | `#ee7f35` | Filou |
| Encre | `#3b3547` | tous les contours, jamais de noir pur |
| Papier | `#fbf5e6` | le liseré et le fond, jamais de blanc pur |

Le texte à lire reste à l'encre sur papier. Les quatre couleurs servent au logo
et au décor, pas à écrire des phrases : le miel, surtout, est trop clair.

## Les polices

- **Andika** pour tout ce que l'enfant lit : dessinée pour les lecteurs
  débutants, elle distingue bien les lettres proches.
- **Playwrite France** pour montrer la même lettre en cursive d'école.

## Le mouvement

Pendant le chargement, le mot n'est qu'un trait de crayon. Puis chaque son se
remplit, le pinceau passe, la queue se déploie et Filou montre son nez. La scène
dure moins de trois secondes, une fois par arrivée sur l'écran titre, et ne bloque
jamais le bouton. Ensuite, Filou cligne des yeux, rien de plus.

## À ne pas faire

- Donner deux couleurs à « ou », ou changer l'ordre des couleurs.
- Étirer, pencher ou recomposer le mot dans une autre police.
- Retirer le liseré sur une photo ou un fond coloré.
- Descendre sous 120 pixels de large : prendre l'icône.
