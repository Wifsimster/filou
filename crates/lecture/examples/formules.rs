//! Relire les mots inventés : `cargo run -p filou-lecture --example formules`
use filou_lecture::{contenu_cp, invente::formules};

fn main() {
    let contenu = contenu_cp().expect("contenu valide");
    let mots = contenu.mots_par_etape();
    for (rang, etape) in contenu.etapes.iter().enumerate() {
        let liste: Vec<String> = formules(&contenu, rang)
            .iter()
            .map(|f| format!("{} ({} {})", f.cible.texte, f.leurres[0].mot.texte, f.leurres[1].mot.texte))
            .collect();
        println!("{:5} {:3} mots  {}", etape.id, mots.get(&rang).unwrap_or(&0), liste.join("  "));
    }
}
