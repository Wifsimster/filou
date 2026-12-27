# Leçons

- Un contenu pédagogique écrit à la main contient toujours des mots trop
  difficiles pour son étape (33 erreurs au premier jet). Lancer
  `cargo test -p filou-lecture` après chaque phrase ajoutée.
- Relire les mots inventés après tout changement de progression :
  `cargo run -p filou-lecture --example formules`. Le hasard finit toujours par
  former un gros mot ; l'ajouter à `INTERDITS` dans `invente.rs`.
- Sous Windows, écrire les gros fichiers avec un éditeur, pas avec un heredoc.
- Croiser la prononciation de la synthèse avec le découpage du contenu :
  « dos » devenait « dosse », « y » devenait « i grec ». Le contenu a raison.
- Un mot dit tout seul sort mal. Le dire au bout d'une phrase (« voici, … »),
  puis couper à la virgule.
- L'oreille automatique confond « o » ouvert et « a », « u » et « i ». Avant de
  refaire un son, mesurer ses formants : ce sont souvent de fausses alertes.
- Une épreuve refermée peut encore parler ou enregistrer si ses promesses
  continuent. Les bloquer à la source, pas à chaque appel.
- `querySelector('.carte')` attrape aussi l'écran « carte ». Viser
  `button.carte`.
- La CI dessine à 2 images par seconde. Un robot compte en images, jamais en
  millisecondes. Pour l'imiter : `FILOU_LENTEUR=22 pnpm e2e`.
- Playwright donne à chaque `evaluate` la valeur d'un clic : un test sur le son
  bloqué ne doit rien évaluer dans la page.
- « Déjà entendu » vaut pour tout ce que le jeu dit, phrases comprises, pas
  seulement pour les mots présentés seuls.
- Renvoyer jusqu'à l'accusé de réception envoie parfois deux fois : chaque envoi
  porte un numéro, et le serveur ignore ceux qu'il connaît.
- glTF découpe un objet de plusieurs couleurs en groupe de morceaux : ses enfants
  sont à côté des morceaux, pas dessous. Se fier à `parser.associations`.
- Regarder les images des mots par trois, comme dans l'épreuve, pas une par une :
  c'est ensemble qu'elles deviennent ambiguës.
- Une plaque grise dressée avec une inscription ressemble à une tombe. Montrer
  chaque nouvel objet sans contexte avant de le garder.
- Après un changement de végétation, photographier toutes les épreuves : la
  caméra recule bien plus loin qu'en promenade.
- Blender lancé en arrière-plan résout les chemins relatifs depuis la racine du
  disque. Toujours `Path(...).resolve()`.
- Un texte écrit avec peu de mots retombe sur les mêmes phrases. Comparer toute
  nouvelle histoire à ce que le jeu dit déjà à voix haute : le chargement s'en
  charge.
- « L'enfant connaît ces lettres » se vérifie sur toutes les étapes d'avant, pas
  sur la dernière seule.
- Photographier aussi en 1024 × 768 : c'est le format le plus serré, et celui de
  beaucoup de tablettes.
- Noter le premier essai au moment où il a lieu. À la fin, l'enfant a pu fermer.
- `Child::wait` ferme l'entrée du processus avant d'attendre. Pour la garder
  ouverte, la sortir d'abord avec `stdin.take()`.
- Une répétition avec de vrais exécutables dit ce qu'un test simulé ne dit pas :
  fichiers occupés sous Windows, processus orphelins, durée de la coupure.
- Un nouveau test de bout en bout partage le serveur des autres : prénom inédit, et
  suite entière avant de pousser, pas seulement le nouveau test.
- `Math.sin(temps * vitesse)` ne vaut que si la vitesse est fixe. Sinon l'angle saute
  à chaque changement, et de plus en plus fort quand la partie dure : la queue de
  Filou s'affolait. Ajouter `dt * vitesse` d'image en image, et regarder les
  animations après dix minutes de jeu, pas seulement au démarrage.
- Un seuil unique entre « avancer » et « s'arrêter » fait trembler quand on le
  frôle. En prévoir deux.
- Une fenêtre Windows sans décoration garde `WS_CAPTION` dans son style : tao
  enlève la barre de titre en répondant à `WM_NCCALCSIZE`, pas en changeant le
  style. Le vérifier sur une image de l'écran, jamais sur `GetWindowLong`.
- PowerShell passe `$null` à une fonction Win32 comme une chaîne vide :
  `FindWindowW(classe, $null)` ne trouve rien. Passer `[NullString]::Value`.
- Un toucher sur l'accueil ne change pas l'écran tout de suite : `ouvrir()` attend
  le son et le serveur. Dans un test, attendre l'écran voulu avant la touche
  suivante, sinon elle tombe sur celui d'avant et le test passe pour rien.
