//! La voix du jeu : la même empreinte que le client, et aucun texte muet.

use std::path::Path;

use filou_lecture::epreuve::{Compositeur, voix};

#[test]
fn la_meme_empreinte_que_le_client() {
    // Les mêmes valeurs sont vérifiées dans client/src/son/voix.test.ts.
    assert_eq!(voix(""), "cbf29ce484222325");
    assert_eq!(voix("a"), "af63dc4c8601ec8c");
}

#[test]
fn chaque_texte_a_sa_voix() {
    let contenu = filou_lecture::contenu_cp().unwrap();
    let dossier = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../client/public/voix");
    let mut muets: Vec<String> = Compositeur::new(&contenu)
        .textes_a_dire()
        .into_iter()
        .map(|(texte, _)| texte)
        .filter(|t| !dossier.join(format!("{}.mp3", voix(t))).exists())
        .collect();
    muets.extend(
        contenu.sons.iter().map(|s| s.id.clone()).filter(|id| !dossier.join(format!("sons/{id}.mp3")).exists()),
    );
    assert!(muets.is_empty(), "textes sans voix (lancer outils/voix.py) : {muets:?}");
}

#[test]
fn les_exemples_du_livre_des_sons_ont_une_voix() {
    let contenu = filou_lecture::contenu_cp().unwrap();
    let dits: std::collections::HashSet<String> =
        Compositeur::new(&contenu).textes_a_dire().into_iter().map(|(t, _)| t).collect();
    for cgp in contenu.etapes.iter().flat_map(|e| &e.cgp) {
        assert!(dits.contains(&cgp.mot), "« {} » n'est jamais dit", cgp.mot);
    }
}
