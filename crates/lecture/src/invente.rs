//! Les mots inventés : les formules magiques du jeu.
//!
//! On ne peut pas les deviner ni les reconnaître de mémoire, il faut les
//! déchiffrer. Les règles ci-dessous garantissent une seule lecture possible
//! (pas de « s » entre deux voyelles, « c » jamais devant i, etc.).

use crate::contenu::{Cgp, Contenu, Nature, Place, Suite, Structure};
use crate::hasard::Hasard;
use crate::mot::{Grapheme, Mot};

/// Une formule et deux formules qui lui ressemblent, à un son près.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Formule {
    pub cible: Mot,
    pub leurres: [Leurre; 2],
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Leurre {
    pub mot: Mot,
    /// La correspondance à lire, et celle que le leurre met à la place.
    pub attendu: String,
    pub lu: String,
}

const PAR_ETAPE: usize = 6;

/// Consonnes qui se combinent avec l et r en début de syllabe.
const ATTAQUES: [(&str, &str); 13] = [
    ("f", "l"), ("f", "r"), ("p", "l"), ("p", "r"), ("b", "l"), ("b", "r"), ("t", "r"),
    ("d", "r"), ("v", "r"), ("c", "l"), ("c", "r"), ("g", "l"), ("g", "r"),
];
const FINALES: [&str; 3] = ["l", "r", "f"];
const AVANT_FINALE: [&str; 6] = ["a", "i", "o", "u", "ou", "oi"];

/// Suites de sons à ne jamais faire dire à un enfant de six ans.
const INTERDITS: &[&str] = &[
    "zizi", "pipi", "kaka", "ky", "kɔ̃", "byt", "pyt", "nik", "bit", "pɛd", "ped", "zob", "zɛb",
    "nɛn", "fut", "tet", "salop", "ʃat", "kuj", "bɛz", "bez", "pis", "pet", "ʒui", "sɛks", "seks",
    "viol", "ɡod", "nazi", "pin", "nɛɡʁ", "neɡʁ", "ʃje", "tøb", "təb", "niʃ", "sys", "keke",
    "buɲu", "biko", "bɑ̃bu", "ʃɛ̃to", "ɡwi", "taʁlu", "tapɛ", "sida", "kufaʁ", "fɛs", "fes",
];

/// Les formules d'une étape, toujours les mêmes pour un contenu donné.
pub fn formules(contenu: &Contenu, etape: usize) -> Vec<Formule> {
    let connus: Vec<&Cgp> = contenu.etapes[..=etape]
        .iter()
        .flat_map(|e| &e.cgp)
        .filter(|c| matches!(c.nature, Nature::Voyelle | Nature::Consonne))
        .collect();
    let voyelles: Vec<&Cgp> = connus.iter().copied().filter(|c| c.nature == Nature::Voyelle).collect();
    let consonnes: Vec<&Cgp> = connus.iter().copied().filter(|c| c.nature == Nature::Consonne).collect();
    if voyelles.len() < 3 || consonnes.is_empty() {
        return Vec::new();
    }
    let nouveaux: Vec<&Cgp> = connus
        .iter()
        .copied()
        .filter(|c| contenu.etape_du_cgp(&c.id) == Some(etape))
        .collect();
    let structures = contenu.etapes[..=etape].iter().any(|e| !e.structures.is_empty());
    let etape_de_structure = contenu.etapes[etape].structures.contains(&Structure::Ccv);

    let mut hasard = Hasard::depuis_texte(&format!("{}/{}", contenu.niveau, contenu.etapes[etape].id));
    let mut formules: Vec<Formule> = Vec::new();
    for essai in 0..4000 {
        if formules.len() == PAR_ETAPE {
            break;
        }
        let forme = if etape_de_structure || (structures && essai % 3 == 0) {
            1 + hasard.indice(2)
        } else {
            0
        };
        let Some(suite) = tirer(&voyelles, &consonnes, forme, &mut hasard) else { continue };
        if !nouveaux.is_empty() {
            let voulu = &nouveaux[formules.len() % nouveaux.len()].id;
            // Une correspondance trop contrainte ne doit pas bloquer l'étape.
            if essai < 3000 && !suite.iter().any(|c| c.id == *voulu) {
                continue;
            }
        }
        let cible = assembler(&suite);
        if !acceptable(contenu, &suite, &cible) || formules.iter().any(|f| f.cible.texte == cible.texte) {
            continue;
        }
        if let Some(leurres) = tirer_leurres(contenu, &suite, &voyelles, &consonnes, &mut hasard) {
            formules.push(Formule { cible, leurres });
        }
    }
    formules
}

/// La prononciation exacte, pour la voix de synthèse.
pub fn prononciation(contenu: &Contenu, mot: &Mot) -> String {
    mot.graphemes()
        .filter_map(|g| contenu.cgp(&g.cgp)?.son.as_deref())
        .filter_map(|s| contenu.son(s))
        .map(|s| s.api.as_str())
        .collect()
}

/// Tire une suite : deux syllabes simples, ou une forme plus riche.
fn tirer<'a>(voyelles: &[&'a Cgp], consonnes: &[&'a Cgp], forme: usize, hasard: &mut Hasard) -> Option<Vec<&'a Cgp>> {
    let trouver = |id: &str| consonnes.iter().copied().find(|c| c.id == id);
    let suite = match forme {
        // fl-ou.r-i
        1 => {
            let possibles: Vec<_> = ATTAQUES
                .iter()
                .filter_map(|(a, b)| Some((trouver(a)?, trouver(b)?)))
                .collect();
            let (a, b) = *hasard.choisir(&possibles)?;
            vec![a, b, hasard.choisir(voyelles)?, hasard.choisir(consonnes)?, hasard.choisir(voyelles)?]
        }
        // r-i.l-ou-r
        2 => {
            let fin = trouver(hasard.choisir(&FINALES)?)?;
            vec![
                *hasard.choisir(consonnes)?,
                *hasard.choisir(voyelles)?,
                *hasard.choisir(consonnes)?,
                *hasard.choisir(voyelles)?,
                fin,
            ]
        }
        _ => vec![
            *hasard.choisir(consonnes)?,
            *hasard.choisir(voyelles)?,
            *hasard.choisir(consonnes)?,
            *hasard.choisir(voyelles)?,
        ],
    };
    lisible(&suite).then_some(suite)
}

/// Vrai si la suite n'a qu'une seule lecture possible.
fn lisible(suite: &[&Cgp]) -> bool {
    let dernier = suite.len() - 1;
    suite.iter().enumerate().all(|(i, c)| {
        let avant = i.checked_sub(1).map(|j| suite[j]);
        let apres = suite.get(i + 1).copied();
        let place = match c.place {
            Some(Place::Debut) => i == 0,
            // ss, gn et s=z vivent entre deux voyelles franches.
            Some(Place::Milieu) if c.nature == Nature::Consonne => {
                avant.is_some_and(|a| a.nature == Nature::Voyelle && a.suite.is_none())
                    && apres.is_some_and(|a| a.nature == Nature::Voyelle)
            }
            Some(Place::Milieu) => i != dernier,
            None => true,
        };
        let devant = c.devant.is_empty()
            || apres.is_some_and(|a| c.devant.contains(&a.id) || (i == 0 && (a.id == "l" || a.id == "r")));
        let nasale = match c.suite {
            Some(Suite::Pb) => apres.is_some_and(|a| a.id == "p" || a.id == "b"),
            Some(Suite::Hors) => apres.is_none_or(|a| !["p", "b", "m", "n", "gn"].contains(&a.id.as_str())),
            None => true,
        };
        let cas = match c.id.as_str() {
            // « e » devant deux consonnes ou une double se lirait « è ».
            "e" => {
                apres.is_some_and(|a| a.id != "ss")
                    && suite.get(i + 2).is_some_and(|b| b.nature == Nature::Voyelle)
            }
            // « en » final se lit de trop de façons (examen, bien, abdomen).
            "en" => i != dernier,
            _ => true,
        };
        // Consonne finale : seulement après une voyelle qui ne change pas de son.
        let finale = i != dernier
            || c.nature == Nature::Voyelle
            || avant.is_some_and(|a| AVANT_FINALE.contains(&a.id.as_str()));
        place && devant && nasale && cas && finale
    })
}

fn acceptable(contenu: &Contenu, suite: &[&Cgp], mot: &Mot) -> bool {
    let son = prononciation(contenu, mot);
    // « lolo » ou « riri » n'apprennent rien de plus que la première syllabe.
    let repetition = suite.len() == 4 && suite[0].son == suite[2].son && suite[1].son == suite[3].son;
    !repetition && contenu.mot(&mot.texte).is_none() && !INTERDITS.iter().any(|i| son.contains(i))
}

/// Deux variantes, chacune à une correspondance près, de sons tous différents.
fn tirer_leurres(
    contenu: &Contenu,
    cible: &[&Cgp],
    voyelles: &[&Cgp],
    consonnes: &[&Cgp],
    hasard: &mut Hasard,
) -> Option<[Leurre; 2]> {
    let mut sons = vec![prononciation(contenu, &assembler(cible))];
    let mut leurres: Vec<Leurre> = Vec::new();
    for _ in 0..60 {
        let i = hasard.indice(cible.len());
        let famille = if cible[i].nature == Nature::Voyelle { voyelles } else { consonnes };
        let autre = *hasard.choisir(famille)?;
        if autre.son == cible[i].son {
            continue;
        }
        let mut suite = cible.to_vec();
        suite[i] = autre;
        let attaque_possible = suite[1].nature == Nature::Voyelle
            || ATTAQUES.contains(&(suite[0].id.as_str(), suite[1].id.as_str()));
        let finale_possible = suite[suite.len() - 1].nature == Nature::Voyelle
            || FINALES.contains(&suite[suite.len() - 1].id.as_str());
        if !attaque_possible || !finale_possible || !lisible(&suite) {
            continue;
        }
        let mot = assembler(&suite);
        let son = prononciation(contenu, &mot);
        if sons.contains(&son) || !acceptable(contenu, &suite, &mot) {
            continue;
        }
        sons.push(son);
        leurres.push(Leurre { mot, attendu: cible[i].id.clone(), lu: autre.id.clone() });
        if leurres.len() == 2 {
            break;
        }
    }
    leurres.try_into().ok()
}

fn assembler(suite: &[&Cgp]) -> Mot {
    let mut syllabes: Vec<Vec<Grapheme>> = vec![Vec::new()];
    for (i, c) in suite.iter().enumerate() {
        let nouvelle = c.nature == Nature::Consonne
            && i > 0
            && suite[i - 1].nature == Nature::Voyelle
            && i + 1 < suite.len();
        if nouvelle {
            syllabes.push(Vec::new());
        }
        let grapheme = Grapheme { graphie: c.graphie().to_owned(), cgp: c.id.clone(), muet: false };
        syllabes.last_mut().expect("il y a toujours une syllabe").push(grapheme);
    }
    let texte = syllabes.iter().flatten().map(|g| g.graphie.as_str()).collect();
    Mot { texte, syllabes, image: None }
}
