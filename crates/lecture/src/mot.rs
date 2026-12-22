//! Un mot découpé en syllabes et en graphèmes.

use serde::Serialize;

/// Un graphème dans un mot : ce qui est écrit, et la correspondance apprise.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Grapheme {
    /// Les lettres telles qu'elles s'affichent (« Ch », « l' », « t »).
    pub graphie: String,
    /// La correspondance graphème-son (« ch », « l », « (t) », « s=z »).
    pub cgp: String,
    pub muet: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Mot {
    pub texte: String,
    pub syllabes: Vec<Vec<Grapheme>>,
    /// Image OpenMoji, sous forme de code (« 1F431 »).
    pub image: Option<String>,
}

impl Mot {
    /// Lit un découpage : `ch-a-(t)`, `r-o.s=z-(e)`, `l'=l`.
    pub fn lire(decoupage: &str) -> Result<Self, String> {
        let mut syllabes = Vec::new();
        let mut texte = String::new();
        for syllabe in decoupage.split('.') {
            let mut graphemes = Vec::new();
            for brut in syllabe.split('-') {
                let g = lire_grapheme(brut)
                    .ok_or_else(|| format!("graphème vide dans « {decoupage} »"))?;
                texte.push_str(&g.graphie);
                graphemes.push(g);
            }
            syllabes.push(graphemes);
        }
        Ok(Self { texte, syllabes, image: None })
    }

    pub fn graphemes(&self) -> impl Iterator<Item = &Grapheme> {
        self.syllabes.iter().flatten()
    }

    /// Forme de recherche : « Léo » et « léo » sont le même mot.
    pub fn cle(&self) -> String {
        self.texte.to_lowercase()
    }
}

fn lire_grapheme(brut: &str) -> Option<Grapheme> {
    if let Some(lettres) = brut.strip_prefix('(').and_then(|r| r.strip_suffix(')')) {
        return (!lettres.is_empty()).then(|| Grapheme {
            graphie: lettres.to_owned(),
            cgp: brut.to_owned(),
            muet: true,
        });
    }
    let (graphie, cgp) = match brut.split_once('=') {
        // Élision : l'apostrophe s'affiche, la correspondance est celle de la lettre.
        Some((g, c)) if g.ends_with('\'') => (g, c.to_owned()),
        Some((g, _)) => (g, brut.to_lowercase()),
        None => (brut, brut.to_lowercase()),
    };
    (!graphie.is_empty()).then(|| Grapheme { graphie: graphie.to_owned(), cgp, muet: false })
}

/// Coupe une phrase en mots du lexique. Les apostrophes restent collées à
/// l'élision (« l' »), la ponctuation et les traits d'union séparent.
pub fn mots_de(phrase: &str) -> Vec<String> {
    let mut mots = Vec::new();
    let mut courant = String::new();
    for c in phrase.chars() {
        match c {
            '\'' | '’' => {
                courant.push('\'');
                mots.push(std::mem::take(&mut courant));
            }
            c if c.is_alphabetic() => courant.push(c),
            _ if !courant.is_empty() => mots.push(std::mem::take(&mut courant)),
            _ => {}
        }
    }
    if !courant.is_empty() {
        mots.push(courant);
    }
    mots
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decoupe_un_mot_avec_lettre_muette() {
        let mot = Mot::lire("ch-a-(t)").unwrap();
        assert_eq!(mot.texte, "chat");
        let cgp: Vec<_> = mot.graphemes().map(|g| g.cgp.as_str()).collect();
        assert_eq!(cgp, ["ch", "a", "(t)"]);
        assert!(mot.graphemes().last().unwrap().muet);
    }

    #[test]
    fn garde_la_majuscule_a_l_affichage_seulement() {
        let mot = Mot::lire("L-é.o").unwrap();
        assert_eq!(mot.texte, "Léo");
        assert_eq!(mot.syllabes.len(), 2);
        assert_eq!(mot.syllabes[0][0].cgp, "l");
    }

    #[test]
    fn distingue_deux_sons_de_la_meme_lettre() {
        let rose = Mot::lire("r-o.s=z-(e)").unwrap();
        assert_eq!(rose.texte, "rose");
        assert_eq!(rose.syllabes[1][0].cgp, "s=z");
    }

    #[test]
    fn lit_les_elisions() {
        assert_eq!(Mot::lire("l'=l").unwrap().graphemes().next().unwrap().cgp, "l");
        assert_eq!(Mot::lire("c'=c=s").unwrap().graphemes().next().unwrap().cgp, "c=s");
        assert_eq!(mots_de("L'ours est là-bas !"), ["L'", "ours", "est", "là", "bas"]);
    }

    #[test]
    fn refuse_un_decoupage_mal_ecrit() {
        assert!(Mot::lire("ch--a").is_err());
        assert!(Mot::lire("").is_err());
    }
}
