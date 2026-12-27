# Filou : suivi

- [x] 1. Socle : dépôt, compilation, tests automatiques, serveur
- [x] 2. Moteur de lecture : progression CP complète, déchiffrabilité, maîtrise, épreuves
- [x] 3. Monde : rendu gouache et papier, coloriage, héros, Filou, déplacement, caméra
- [x] 4. Jeu : épreuves, Chuts, quêtes, récits, sauvegarde
- [x] 5. Voix : phrases, mots et formules générés, studio du parent
- [x] 6. Espace parent : profils, sons vus en classe, progrès, confusions, fluence
- [x] 7. Les cinq régions, de la prairie au château des nuages
- [x] 8. Vérification de bout en bout : formats PC et tablette, WebGPU et WebGL 2
- [x] 9. Manette Xbox : marche, choix, tracé, pastilles, vibration

Ensuite, hors de cette livraison : jeu hors ligne (moteur en WebAssembly), CE1.

## Bilan

- Les 47 quêtes et les cinq récits joués par un robot, à la souris ou à la manette.
- Deux relectures indépendantes. La seconde a trouvé des défauts que les tests
  ne voyaient pas : un mot relu dans une phrase, puis redemandé juste après ; un
  récit perdu en refermant le livre pendant le bravo ; une réponse comptée deux
  fois après une coupure. Chacun a maintenant son test.
- À vérifier par un humain : les sons isolés à l'oreille, la fluidité sur la
  vraie tablette, une vraie manette.

# Passe sur les assets

Constat fait en regardant chaque modèle, chaque région et les 381 images.

- [x] A. Personnages : frontières de couleur nettes, sourcils, mains, tenue ;
      Filou sans joints visibles
- [x] B. Repères : pierres moins nues, porte du moulin, bottes de foin, pics,
      rien de planté devant la porte du chalet ou de l'arbre géant
- [x] C. Végétation : fleurs plus petites et variées, rien devant les Chuts ni la
      pierre, pin parasol, buissons et sous-bois, neige qui a du relief
- [x] D. Air et ciel : vrais papillons, mouettes et étoiles ; ciel plus bleu
- [x] E. Images des mots : phare, marmite et soupe, cahier, lampe ; héros
      dessinés pour le jeu ; deux images qui se valent jamais ensemble
- [x] F. Icône PNG pour la tablette ; images au crayon inutiles retirées
- [x] G. Voix : volume et silences réguliers
- [x] I. Trouvé en jouant : un chêne poussait entre la caméra et la pierre ; le
      bout du monde se voyait coupé net en montagne
- [x] H. Vérifier : budgets (appels de dessin, poids, 60 images/s), parties
      complètes, relecture

## Bilan

- **Lecture juste, réponse fausse** : 17 800 épreuves tirées, puis relues. Une oie
  à côté d'un oiseau, un livre à côté de « lire », un miroir à côté de « glace ».
  `contenu/cp/images.txt` liste ces voisines. Le tirage les évite et le
  chargement refuse une phrase qui en contient ; il en a trouvé trois.
- **Images** : 23 dessins maison, six mots qui changent d'image, « vilage »
  corrigé en « village ».
- **Personnages** : dans un modèle de plusieurs couleurs, les yeux et les
  oreilles restaient soudés à la tête. Filou cligne des yeux et bouge les
  oreilles, et un test le garde.
- **Caméra** : aucun arbre ne pousse plus entre la caméra et l'enfant, en quête
  comme en marche, même au bord du chemin. Un test le vérifie dans les cinq
  régions.
- **Coupure de réseau** : les images d'une quête sont chargées dès son début.
  Vérifié en coupant le réseau après la première épreuve.
- **Voix** : 1 769 fichiers mesurés. Volume régulier, aucune saturation, silences
  courts. Rien à refaire.
- **Budgets** : 119 à 131 appels de dessin (limite 150), 60 images/s sur ce PC en
  WebGPU et en WebGL 2. À confirmer sur la vraie tablette.

# Plus de contenu

Constat : 47 quêtes, mais 5 histoires et 137 phrases. Une quête rejouée redonne
les mêmes, et une fois le château atteint il n'y a plus rien à lire.

- [x] A. Moteur : `Histoire` (pages illustrées, questions), `Livre`, format
      `livres.txt` ; les grands récits passent au même format
- [x] B. Un petit livre par quête, de 1-3 à 5-10 : 45 livres
- [x] C. Deux épreuves : la devinette (inférer) et le train des mots (écrire une
      phrase entendue)
- [x] D. Phrases : au moins cinq par étape à partir de la forêt
- [x] E. Lexique : fautes corrigées, étapes maigres complétées
- [x] F. Bibliothèque : livre offert après la quête, rangé, relisible, manette
- [x] G. Quatre textes de fluence en plus, livres lus dans l'espace parent
- [x] H. Voix, images, tests, parties complètes, relecture indépendante

## Bilan

- **À lire** : 45 livres (254 pages, 85 questions), 90 devinettes, 314 phrases au
  lieu de 138, 8 textes de fluence au lieu de 4, 180 mots de plus au lexique.
- **Relecture du français** : 8 réponses ambiguës, invisibles sans regarder les
  dessins (un bus de profil a deux roues, un « pyjama » dessiné en polo).
- **Relecture du code** : les premiers livres reprenaient les phrases que la
  quête venait de dire à voix haute. Le chargement le refuse maintenant. Un
  livre s'ouvrait aussi avec des lettres vues en classe sans celles d'avant, et
  refermer un livre effaçait une erreur.
- **Voix** : l'oreille automatique ne voit pas un mot que la synthèse se trompe à
  lire. `voix.py --croiser` compare maintenant chaque phrase au lexique : « dos »
  était dit « dosse », « les Chuts », « les chu », et « Brrr » était épelé.
  « klaxon », dont le « on » se prononce « one », a quitté le lexique.
- **Formats** : en 1024 × 768, la troisième réponse passait à la ligne, y compris
  dans l'ancienne épreuve de la phrase. Une phrase tient maintenant sur sa ligne.
- À vérifier par un humain : la voix des nouveaux textes, et si l'enfant a envie
  de lire le livre juste après une quête, ou plus tard.

Règles tenues : tout est déchiffrable à son étape (le chargement le vérifie) ; le
dessin d'une page n'apparaît qu'après la lecture ; le titre d'un livre n'est
jamais lu à voix haute ; une seule bonne réponse par question.

# Mise à jour automatique

- [x] A. Une version publiée à chaque changement du jeu sur `main` : Windows et
      Linux, avec les empreintes
- [x] B. Le serveur cherche, vérifie, essaie et attend un quart d'heure de calme
- [x] C. Le lanceur installe, et revient en arrière si la version tombe dans ses
      dix premières minutes, même après une coupure de courant
- [x] D. La page suit au retour à l'écran titre, jamais pendant une lecture
- [x] E. Version visible dans l'espace parent, `FILOU_MAJ=non` pour refuser

## Bilan

- Répétée sous Windows avec deux exécutables réels et une copie locale des
  publications : 0.1.1 devient 0.1.2 en 130 ms de coupure ; une 0.1.3 qui tombe
  est écartée et la 0.1.2 reprend ; un enfant qui joue retarde l'installation.
- L'exécutable garde son nom et sa place. Le ranger dans un dossier par version
  aurait été plus simple, mais le pare-feu de Windows autorise un fichier précis :
  la tablette aurait perdu l'accès à chaque mise à jour.
- Une relecture indépendante a trouvé ce que la répétition ne montrait pas : la
  page ouverte pendant le téléchargement recevait la moitié d'une autre version,
  un antivirus pouvait bloquer le retour en arrière, et l'ancienne version était
  effacée trop tôt. L'essai est maintenant noté sur le disque.
- L'empreinte vient du même endroit que le fichier : elle protège d'un
  téléchargement abîmé, pas d'un compte GitHub volé.

# Identité et vitrine

- [x] A. Le logo : un son, une couleur ; la queue de Filou sert de pinceau
- [x] B. L'icône, l'écran titre animé, le mot au crayon pendant le chargement
- [x] C. `docs/identite.md` : l'idée, les couleurs, les polices, les interdits
- [x] D. Le README montre le jeu avant de l'expliquer : bannière, couleur qui se
      répand, régions, épreuves, livres, espace parent

## Bilan

- Une couleur par lettre était jolie et fausse : « ou » est un seul son. Le logo
  suit maintenant la même règle que le jeu.
- Filmer la fin d'un récit a montré que la vague de couleur, le plus beau moment
  du jeu, passait en une demi-seconde. Elle part maintenant doucement, et on la
  voit atteindre l'arbre, la mer, puis le phare.
- Photographier l'espace parent avec une vraie semaine de jeu a montré des dates
  sur une ou deux lignes, donc des barres qui n'étaient plus à la même hauteur.
- La relecture a trouvé le bouton « Jouer » écrasé en ovale sur un écran de 520 px
  de haut : le logo laisse maintenant leur place au bouton et au lien.
- L'image d'aperçu des liens se dépose à la main dans les réglages du dépôt
  GitHub : `docs/banniere.jpg` est au bon format.

# Application Windows

- [x] A. Le serveur devient une bibliothèque ; l'application Tauri l'ouvre dans sa fenêtre
- [x] B. `filou.msi` : sans mot de passe ni question, raccourcis, puis le jeu s'ouvre
- [x] C. Mise à jour : téléchargée pendant la partie, installée à l'ouverture
      suivante, avec le même retour en arrière
- [x] D. Livraison : MSI installé, ouvert, fermé et désinstallé avant de publier
- [x] E. Répétition sur un vrai Windows, de l'installation à la mise à jour

## Bilan

- L'outil de mise à jour de Tauri a été écarté : son MSI s'installe pour tout
  l'ordinateur, demande un mot de passe à chaque version, et ferme le jeu en pleine
  partie. Celui de Filou existait déjà, avec le retour en arrière en plus.
- La nouvelle version s'installe à l'ouverture, pas à la fermeture : l'ancien
  lanceur est encore là pour la remplacer si elle ne démarre pas.
- Un enfant clique cinq fois sur l'icône. Chaque clic lançait un lanceur entier, et
  deux d'entre eux pouvaient installer en même temps : un verrou l'empêche.
- La relecture a trouvé que la deuxième livraison aurait échoué : le cache de la CI
  garde l'installateur précédent, et `*.msi` en désignait alors deux.
- Répéter l'installation des dizaines de fois, jeu ouvert, a montré un échec : le
  fichier n'était pas encore libéré. D'où trois secondes de pause.
- Sur ce même PC, elle attendait parfois plusieurs minutes. Trois explications
  plausibles étaient fausses ; regarder ce que faisait Windows Installer a donné la
  bonne en une mesure : il passait en revue 1,4 million de fichiers ouverts, dont
  1,1 par un OneDrive malade. Observer d'abord, comparer des chronos ensuite.
- Pas vérifié sur un ordinateur sans WebView2 : l'installateur de Microsoft est
  embarqué, mais ce PC et la machine de la CI l'ont déjà.

# La vallée du vent : ch, j, s, comme chez l'orthophoniste

Un monde bonus, à part du chemin : il n'est jamais obligatoire et ne bloque rien.

- [x] A. Contenu `bonus.toml` : six séances, paires de mots, phrases, récit ; tout vérifié
      au chargement
- [x] B. Moteur : la séance suit la fiche d'orthophonie (écouter, dire le son seul, le
      mot, lire, repérer dans la phrase, répéter)
- [x] C. Serveur : région bonus à part, écoute suivie sans fausser les sons lus
- [x] D. Client : six épreuves, la bouche dessinée, le décor, la carte, l'espace parent
- [x] E. Voix, images, tests, partie jouée à l'écran, captures

## Bilan

- Une séance se joue sans connaître une lettre ; les épreuves de lecture s'ajoutent
  toutes seules quand les étapes sont lues, par l'école ou par le jeu.
- « c » fait « s », mais « sapin » ne s'écrit pas avec « c » : les réponses d'écoute
  montrent la lettre du son, jamais la graphie de la séance.
- Le son se choisit, s'écoute, puis se valide : une réponse au premier toucher aurait
  demandé de connaître la lettre pour l'essayer.
- L'étoile d'une région finie était invisible sur la carte depuis toujours : la règle
  qui cache le dessin au crayon cachait aussi la sienne.
- Pas vérifié par un orthophoniste, ni avec un enfant.

# Le minuteur du parent, façon Time Timer

- [x] A. Durée réglée à la minute sur l'écran titre, derrière la multiplication, retenue
- [x] B. Un disque rouge qui fond, visible en jeu, caché aux écrans du parent
- [x] C. À zéro : l'exercice finit, le jeu s'arrête, seul le parent remet du temps
- [x] D. La quête interrompue reprend où elle en était
- [x] E. Voix, tests, partie jouée à l'écran, captures

## Bilan

- La règle « pas de chronomètre » vise les réponses : elle le dit maintenant. Le
  minuteur ne presse aucun exercice et n'en coupe aucun.
- Le cadran vaut une heure, comme le vrai : cinq minutes ont toujours la même taille.
- La fin de partie n'offre plus le petit livre gagné : il attend dans la bibliothèque.

# Un accueil de jeu vidéo

- [x] A. Accueil : le dernier joueur sur le grand bouton, sa région derrière
- [x] B. Atelier : coiffure, quatre couleurs, foulard de Filou, essayés en direct
- [x] C. Réglages : volumes par crans, finesse de l'image, plein écran
- [x] D. Manette, tablette debout, petit écran ; tests et captures

## Bilan

- L'allure tient dans l'avatar du profil (« perso-2-31045 ») : aucune table ne change,
  et une version plus ancienne du jeu montre un héros tout fait au lieu d'échouer.
- Les volumes vont par crans, pas par glissière : la manette ne sait pas glisser.
- Le minuteur reste sur l'accueil, à un toucher : c'est au lancement que le parent y pense.

# La vidéo de présentation

- [x] A. Filmer le vrai jeu, image par image, avec une horloge virtuelle
- [x] B. Monter en 4:5 pour X, compréhensible sans le son
- [x] C. Musique, bruitages et voix du jeu, calés sur l'image
- [x] D. Une seule commande : `node outils/video/film.mjs`

## Bilan

- Les coupes visent un événement du jeu (« la réussite tombe à 0,66 s »), pas un numéro
  d'image : le tirage des exercices change leur longueur.
- Les progrès de l'espace parent sont inventés pour le film, et jamais enregistrés.
- La vidéo reste hors de git : trente mégaoctets à chaque essai.

# La mise à jour dès l'ouverture, et un bouton pour arrêter

- [x] A. Une version reçue pendant l'accueil s'installe aussitôt, jamais en pleine partie
- [x] B. « Arrêter le jeu » sur l'accueil, dans la fenêtre Windows seulement
- [x] C. Un seul menu, du téléphone à la télévision, qui ne couvre plus le héros
- [x] D. Tests, et répétition avec de vrais exécutables

## Bilan

- C'est la page qui demande la relance : elle seule sait si l'accueil est encore là.
- Une version qui ne s'installe pas ne fait pas tourner la fenêtre en rond : le lanceur
  attend une heure avant de chercher à nouveau.
- Chaque image du menu a son nom, en petit, pour le parent. L'enfant se guide à l'image.
- Tout l'accueil se mesure en `--u`, qui suit l'écran : une seule règle à changer.
- Ni bouton ni relance dans un navigateur : il a sa croix, et le serveur peut servir
  une tablette.

# Le plein écran et la fenêtre sans bordure

- [x] A. Trois choix dans les réglages : fenêtre, sans bordure, plein écran
- [x] B. La page demande, la fenêtre Windows applique (`PUT /api/ecran`)
- [x] C. Le choix se retrouve au prochain lancement
- [x] D. Tests côté serveur et côté page, vérification dans la vraie fenêtre

## Bilan

- La page reste une simple page : elle demande sa place au serveur, comme elle
  demande déjà l'arrêt et la relance. Aucun pont vers Tauri, donc rien à ouvrir
  dans la politique de sécurité, et le jeu tourne toujours entier dans un
  navigateur, où le plein écran reste celui de la page.
- Le serveur ne connaît pas la fenêtre : il tient une fonction que l'application
  lui donne (`ecran.rs`). Le serveur seul refuse la demande, comme pour l'arrêt.
- Le choix est gardé sur l'appareil, et redemandé au chargement : la fenêtre
  s'ouvre quand même avec sa barre, le temps que la page arrive.
- Sans bordure, Windows garde `WS_CAPTION` dans le style de la fenêtre : la
  barre de titre est bien partie, mais elle ne se vérifie qu'à l'image.
- Vérifié dans la vraie fenêtre : les trois places, puis les réglages du jeu
  pilotés contre le serveur de l'application, qui a déshabillé sa fenêtre.

# Un accueil centré, dessiné à la main, et Échap partout

- [x] A. Le menu au milieu de l'écran, le héros rangé sur le bord par la caméra
- [x] B. Des dessins à nous pour le menu, au trait d'encre et à la gouache
- [x] C. Une planchette lisible : jetons d'encre, et le coin du parent plus discret
- [x] D. Un retour sur « Qui joue ? » : on en repart sans rien choisir
- [x] E. Échap revient en arrière, sur tous les écrans

## Bilan

- L'accueil ne se décale plus de 25 % : c'est la caméra qui pousse le héros sur
  le bord gauche (`decale` du cadrage « titre »). Une seule place à régler, et le
  menu reste centré du téléphone à la télévision.
- Les cinq images du menu sont dessinées dans `interface/icones.ts`, comme le
  portrait : du SVG dans la page, rien à télécharger, et les couleurs de
  `docs/identite.md`. Les émojis OpenMoji restaient étrangers au carnet.
- Couleur pour l'enfant, encre pour le parent : le minuteur et la clé sont plus
  petits et plus pâles. Aucune condition dans le code, une règle dans la feuille.
- `casier` n'a pas bougé : il prend un dessin, qu'il vienne d'une image ou d'un
  SVG. Le cadran du minuteur tient la place d'un jeton sans être redessiné.
- Échap presse la croix ou la flèche de retour de l'écran du dessus. Dans le
  monde, B ouvre un livre : c'est la carte qui ramène d'un cran. Dans un
  navigateur en plein écran, le premier appui en sort, et le jeu ne bouge pas.
