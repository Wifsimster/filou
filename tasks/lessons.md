# Leçons

- Un contenu pédagogique écrit à la main contient toujours des mots trop
  difficiles pour son étape (33 erreurs au premier jet). Lancer
  `cargo test -p filou-lecture` après chaque phrase ajoutée.
- Relire les mots inventés après tout changement de progression :
  `cargo run -p filou-lecture --example formules`. Le hasard finit toujours par
  former un gros mot ; l'ajouter à `INTERDITS` dans `invente.rs`.
- Sous Windows, écrire les gros fichiers avec un éditeur, pas avec un heredoc.
