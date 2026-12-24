//! Le monde bonus : des séances pour des sons qui se ressemblent.
//!
//! Il reste à part de la progression : une séance n'est pas une étape du CP, et
//! rien dans l'aventure ne l'attend.

use serde::Deserialize;

use super::{Contenu, Phrase, Recit, RecitBrut, Region, code_image};
use crate::invente::prononciation;

/// Les quatre sons qui soufflent, les seuls que ce monde oppose.
pub const SOUFFLES: [&str; 4] = ["ch", "j", "s", "z"];

#[derive(Debug, Clone, Deserialize)]
pub struct Seance {
    pub id: String,
    pub son: String,
    pub contre: Vec<String>,
    /// Les graphies à lire, la principale d'abord.
    pub cgp: Vec<String>,
    /// Le mot répété après la voix.
    pub mot: String,
    apres: Option<String>,
    /// Rang de l'étape qu'il faut savoir lire pour l'ouvrir.
    #[serde(skip)]
    pub etape: Option<usize>,
    /// Dit par la voix, jamais à déchiffrer.
    pub virelangue: String,
}

impl Seance {
    /// Le son travaillé, puis ceux avec lesquels on le confond.
    pub fn sons(&self) -> impl Iterator<Item = &str> {
        std::iter::once(self.son.as_str()).chain(self.contre.iter().map(String::as_str))
    }
}

/// Un mot qu'on écoute, avec l'image qui le montre.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MotEntendu {
    pub texte: String,
    pub api: String,
    pub image: String,
    /// Le son qui le distingue de l'autre mot de la paire.
    pub son: String,
}

#[derive(Debug, Clone)]
pub struct Bonus {
    pub region: Region,
    pub seances: Vec<Seance>,
    /// Deux mots qui ne diffèrent que d'un son.
    pub paires: Vec<[MotEntendu; 2]>,
    pub phrases: Vec<Phrase>,
}

impl Bonus {
    pub fn seance(&self, id: &str) -> Option<&Seance> {
        self.seances.iter().find(|s| s.id == id)
    }
}

#[derive(Debug, Deserialize)]
pub(super) struct FichierBonus {
    pub region: Region,
    seance: Vec<Seance>,
    contenu: Listes,
    recit: RecitDuVent,
}

#[derive(Debug, Deserialize)]
struct Listes {
    paires: Vec<String>,
    phrases: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct RecitDuVent {
    intro: String,
    fin: String,
    pages: Vec<String>,
    questions: Vec<String>,
}

pub(super) fn charger(contenu: &Contenu, fichier: FichierBonus, erreurs: &mut Vec<String>) -> (Bonus, Recit) {
    let FichierBonus { region, seance: mut seances, contenu: listes, recit } = fichier;
    for s in &mut seances {
        s.etape = s.apres.as_deref().and_then(|a| contenu.rang_etape(a));
        verifier_seance(contenu, s, erreurs);
    }
    let paires: Vec<_> = listes
        .paires
        .iter()
        .filter_map(|p| lire_paire(contenu, p).map_err(|e| erreurs.push(format!("bonus, « {p} » : {e}"))).ok())
        .collect();
    let phrases = contenu.lire_phrases(&listes.phrases.join("\n"), erreurs);
    let derniere = seances.iter().filter_map(|s| s.etape).max().unwrap_or(0);
    let brut = RecitBrut {
        region: region.id.clone(),
        intro: recit.intro,
        fin: recit.fin,
        pages: recit.pages,
        questions: recit.questions,
    };
    let recit = contenu.lire_recit(brut, derniere, erreurs);
    (Bonus { region, seances, paires, phrases }, recit)
}

fn verifier_seance(contenu: &Contenu, s: &Seance, erreurs: &mut Vec<String>) {
    let mut refuser = |raison: String| erreurs.push(format!("séance {} : {raison}", s.id));
    if contenu.rang_etape(&s.id).is_some() {
        refuser("une étape porte déjà ce nom".into());
    }
    if s.apres.is_some() && s.etape.is_none() {
        refuser("étape inconnue".into());
    }
    for son in s.sons().filter(|x| !SOUFFLES.contains(x)) {
        refuser(format!("« {son} » n'est pas un son qui souffle"));
    }
    if s.contre.is_empty() || s.contre.contains(&s.son) {
        refuser("il faut un autre son à comparer".into());
    }
    if s.cgp.is_empty() || s.cgp.iter().any(|c| contenu.cgp(c).and_then(|c| c.son.as_ref()) != Some(&s.son)) {
        refuser(format!("ses graphies doivent faire « {} »", s.son));
    }
    match contenu.mot(&s.mot) {
        Some(mot) if mot.image.is_some() && mot.graphemes().any(|g| s.cgp.contains(&g.cgp)) => {}
        _ => refuser(format!("« {} » doit être un mot illustré avec sa graphie", s.mot)),
    }
}

/// `mouche 🪰 | sou [su] 🪙` : le mot, sa prononciation s'il n'est pas au lexique, son image.
fn lire_paire(contenu: &Contenu, ligne: &str) -> Result<[MotEntendu; 2], String> {
    let (a, b) = ligne.split_once('|').ok_or("il faut deux mots")?;
    let (mut a, mut b) = (lire_mot(contenu, a)?, lire_mot(contenu, b)?);
    let (sons_a, sons_b): (Vec<char>, Vec<char>) = (a.api.chars().collect(), b.api.chars().collect());
    let differents: Vec<_> = sons_a.iter().zip(&sons_b).filter(|(x, y)| x != y).collect();
    let [(x, y)] = differents.as_slice() else { return Err("les mots doivent différer d'un seul son".into()) };
    if sons_a.len() != sons_b.len() {
        return Err("les mots doivent différer d'un seul son".into());
    }
    let souffle = |c: &char| {
        let son = SOUFFLES.iter().find(|s| contenu.son(s).is_some_and(|s| s.api == c.to_string()));
        son.map(|s| (*s).to_owned()).ok_or_else(|| format!("« {c} » n'est pas un son qui souffle"))
    };
    (a.son, b.son) = (souffle(x)?, souffle(y)?);
    if contenu.confondues(&a.image, &b.image) {
        return Err("les deux images se confondent".into());
    }
    Ok([a, b])
}

fn lire_mot(contenu: &Contenu, brut: &str) -> Result<MotEntendu, String> {
    let morceaux: Vec<_> = brut.split_whitespace().collect();
    let connu = contenu.mot(morceaux.first().copied().unwrap_or_default());
    let (texte, api, image) = match (morceaux.as_slice(), connu) {
        // Le lexique sait déjà le dire : deux prononciations finiraient par se contredire.
        ([texte, _, _], Some(_)) => return Err(format!("« {texte} » est au lexique, sa prononciation est de trop")),
        ([texte, image], Some(mot)) => (texte, prononciation(contenu, mot), image),
        ([texte, api, image], None) => {
            let api = api.strip_prefix('[').and_then(|a| a.strip_suffix(']'));
            (texte, api.ok_or("la prononciation s'écrit entre crochets")?.to_owned(), image)
        }
        _ => return Err("il faut un mot, sa prononciation s'il n'est pas au lexique, et une image".into()),
    };
    Ok(MotEntendu { texte: (*texte).to_owned(), api, image: code_image(image), son: String::new() })
}
