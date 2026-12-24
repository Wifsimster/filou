//! Moteur de lecture de Filou.
//!
//! Aucune entrée-sortie ici : du contenu, des règles et du hasard fourni de
//! l'extérieur. Le même code peut donc tourner sur le serveur aujourd'hui et
//! dans le navigateur demain.

pub mod contenu;
pub mod epreuve;
pub mod hasard;
pub mod invente;
pub mod maitrise;
pub mod mot;

pub use contenu::{Contenu, Sources};
pub use epreuve::Epreuve;
pub use hasard::Hasard;
pub use maitrise::{Carnet, Suivi};

/// Le contenu du CP, embarqué dans l'exécutable.
pub fn contenu_cp() -> Result<Contenu, Vec<String>> {
    Contenu::charger(&Sources {
        progression: include_str!("../../../contenu/cp/progression.toml"),
        lexique: include_str!("../../../contenu/cp/lexique.txt"),
        phrases: include_str!("../../../contenu/cp/phrases.txt"),
        devinettes: include_str!("../../../contenu/cp/devinettes.txt"),
        livres: include_str!("../../../contenu/cp/livres.txt"),
        recits: include_str!("../../../contenu/cp/recits.toml"),
        images: include_str!("../../../contenu/cp/images.txt"),
        bonus: include_str!("../../../contenu/cp/bonus.toml"),
    })
}
