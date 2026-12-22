//! Liste tout ce que la voix du jeu doit savoir dire, une ligne par fichier :
//! `genre <tab> identifiant <tab> prononciation, pour un mot <tab> texte`.
//!
//! Utilisé par `outils/voix.py`.

use std::collections::{BTreeMap, HashSet};

use filou_lecture::epreuve::{Compositeur, voix};

fn main() {
    let contenu = filou_lecture::contenu_cp().expect("contenu valide");
    let consignes: BTreeMap<String, String> =
        serde_json::from_str(include_str!("../../../client/src/consignes.json")).expect("consignes lisibles");

    let mut vus = HashSet::new();
    let textes = consignes.into_values().map(|t| (t, None)).chain(Compositeur::new(&contenu).textes_a_dire());
    for (texte, api) in textes {
        let id = voix(&texte);
        if vus.insert(id.clone()) {
            println!("texte\t{id}\t{}\t{texte}", api.unwrap_or_default());
        }
    }
    for son in &contenu.sons {
        println!("son\t{}\t{}\t{}", son.id, son.api, son.conseil);
    }
}
