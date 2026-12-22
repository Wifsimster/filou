# Filou

Une aventure 3D dans le navigateur pour apprendre à lire au CP.

Les Chuts ont volé les sons, et le monde n'est plus qu'un dessin au crayon.
Quand l'enfant lit, la couleur revient.

## Lancer

Il faut Rust (stable), Node 24 et pnpm.

```sh
cd client && pnpm install && pnpm build && cd ..
cargo run --release -p filou-serveur
```

Puis ouvrir <http://localhost:3717>.

| Variable | Rôle | Défaut |
|---|---|---|
| `FILOU_ADRESSE` | adresse d'écoute ; `0.0.0.0:3717` pour jouer depuis une tablette de la maison | `127.0.0.1:3717` |
| `FILOU_DONNEES` | dossier des sauvegardes et des sons enregistrés | `./donnees` |
