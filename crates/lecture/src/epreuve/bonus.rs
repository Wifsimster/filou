//! Les séances du monde bonus, dans l'ordre d'une séance d'orthophonie :
//! écouter, dire, reconnaître dans un mot, lire, repérer dans une phrase, répéter.

use std::collections::HashSet;

use serde::Serialize;

use super::{Compositeur, Ecart, Epreuve, MotVu, Reponse, voix};
use crate::contenu::{MotEntendu, Phrase, SOUFFLES, Seance};
use crate::hasard::Hasard;
use crate::invente::prononciation;
use crate::mot::Mot;

/// Ce que l'oreille distingue est suivi à part : bien entendre « ch » n'est pas
/// encore savoir le lire.
pub fn competence_ecoute(son: &str) -> String {
    format!("{ECOUTE}{son}")
}
pub const ECOUTE: &str = "ecoute:";

/// Celles qui se disent bien après les quatre sons, et ne changent pas leur lettre.
const VOYELLES: [&str; 5] = ["a", "o", "i", "ou", "é"];

/// Une syllabe ou un mot que le jeu dit et montre : jamais à déchiffrer.
#[derive(Debug, Clone, Serialize)]
pub struct Dit {
    pub texte: String,
    pub voix: String,
}

impl Dit {
    fn new(texte: String) -> Self {
        Self { voix: voix(&texte), texte }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct Portrait {
    pub image: String,
    pub voix: String,
}

fn confusion(attendu: &str, lu: &str) -> Vec<Ecart> {
    vec![Ecart { attendu: competence_ecoute(attendu), lu: Some(lu.to_owned()) }]
}

impl Compositeur<'_> {
    /// Une séance. `lues` : le nombre d'étapes que l'enfant sait lire, dans l'ordre.
    /// À zéro, il n'y a que de l'écoute et de la parole.
    pub fn seance(&self, seance: &Seance, lues: usize, hasard: &mut Hasard) -> Vec<Epreuve> {
        let mut epreuves = Vec::new();
        // Tout ce que la voix aura dit avant qu'on le donne à lire.
        let mut deja = HashSet::from([seance.mot.to_lowercase()]);
        epreuves.extend(self.bouche(seance));

        let lecture = self.lectures_du_son(seance, lues, hasard);
        // Sans rien à lire, l'oreille travaille davantage.
        for _ in 0..if lecture.is_empty() { 3 } else { 2 } {
            epreuves.push(self.oreille(seance, hasard));
        }
        epreuves.extend(self.tris(seance, &mut deja, hasard));

        let mut paires: Vec<&[MotEntendu; 2]> = self
            .contenu
            .bonus
            .paires
            .iter()
            .filter(|p| p.iter().any(|m| m.son == seance.son) && p.iter().all(|m| seance.sons().any(|s| s == m.son)))
            .filter(|p| p.iter().all(|m| !deja.contains(&m.texte)))
            .collect();
        hasard.melanger(&mut paires);
        let mut entendues = 0;
        paires.retain(|paire| {
            if entendues == 2 || paire.iter().any(|m| deja.contains(&m.texte)) {
                return true;
            }
            entendues += 1;
            deja.extend(paire.iter().map(|m| m.texte.clone()));
            epreuves.push(paire_a_entendre(paire, hasard));
            false
        });

        if !lecture.is_empty() {
            if let Some(cgp) = seance.cgp.iter().find(|c| self.contenu.etape_du_cgp(c).is_some_and(|e| e < lues)) {
                epreuves.extend(self.chasse(cgp, lues - 1, hasard));
            }
            let a_lire = paires.iter().find_map(|p| self.paire_a_lire(p, seance, lues, &deja, hasard));
            let reste = 2 - a_lire.iter().len();
            if let Some(Epreuve::Image { mot, .. }) = &a_lire {
                deja.insert(mot.texte.to_lowercase());
            }
            epreuves.extend(a_lire);
            epreuves.extend(lecture.iter().filter(|m| !deja.contains(&m.cle())).take(reste).map(|m| self.image(m, hasard)));
            epreuves.extend(self.phrases_du_son(seance, lues, hasard));
        }
        epreuves.push(Epreuve::Virelangue { son: seance.son.clone(), phrase: Dit::new(seance.virelangue.clone()) });
        epreuves
    }

    fn syllabe(son: &str, voyelle: &str) -> Dit {
        Dit::new(format!("{son}{voyelle}"))
    }

    fn bouche(&self, seance: &Seance) -> Option<Epreuve> {
        let mot = self.vue(self.contenu.mot(&seance.mot)?);
        let syllabes = VOYELLES[..3].iter().map(|v| Self::syllabe(&seance.son, v)).collect();
        Some(Epreuve::Bouche { son: seance.son.clone(), graphie: self.contenu.cgp(&seance.cgp[0])?.graphie().to_owned(), syllabes, mot })
    }

    /// Deux syllabes, pareilles ou à un son près. Une syllabe n'a pas de sens :
    /// il n'y a que l'oreille pour répondre.
    fn oreille(&self, seance: &Seance, hasard: &mut Hasard) -> Epreuve {
        let voyelle = VOYELLES[hasard.indice(VOYELLES.len())];
        let autre = &seance.contre[hasard.indice(seance.contre.len())];
        let pareil = hasard.indice(2) == 0;
        let mut sons = if pareil { [&seance.son; 2] } else { [&seance.son, autre] };
        if hasard.indice(2) == 0 {
            sons.reverse();
        }
        let rate = match pareil {
            true => vec![Ecart { attendu: competence_ecoute(&seance.son), lu: None }],
            false => confusion(&seance.son, autre),
        };
        Epreuve::Oreille {
            son: seance.son.clone(),
            syllabes: sons.map(|s| Self::syllabe(s, voyelle)),
            reponses: [true, false]
                .map(|valeur| Reponse { valeur, juste: valeur == pareil, ecarts: if valeur == pareil { vec![] } else { rate.clone() } })
                .to_vec(),
        }
    }

    /// Trois mots à ranger selon le son qu'on y entend : au début, à la fin, au milieu.
    fn tris(&self, seance: &Seance, deja: &mut HashSet<String>, hasard: &mut Hasard) -> Vec<Epreuve> {
        let sons: Vec<&str> = seance.sons().collect();
        let mut attendus = [sons[0], sons[1], sons[hasard.indice(sons.len())]];
        hasard.melanger(&mut attendus);
        (0..3)
            .filter_map(|place| {
                let attendu = attendus[place];
                let convient = |m: &&Mot| {
                    m.image.is_some() && !deja.contains(&m.cle()) && self.souffles(m, &sons).is_some_and(|(s, _)| s == attendu)
                };
                let candidats: Vec<&Mot> = self.contenu.lexique.iter().filter(convient).collect();
                let bien_places: Vec<&Mot> =
                    candidats.iter().copied().filter(|m| self.souffles(m, &sons).is_some_and(|(_, p)| p == place)).collect();
                let mot = *hasard.choisir(if bien_places.is_empty() { &candidats } else { &bien_places })?;
                deja.insert(mot.cle());
                Some(Epreuve::Tri {
                    son: attendu.to_owned(),
                    mot: Portrait { image: mot.image.clone()?, voix: voix(&mot.texte) },
                    reponses: sons
                        .iter()
                        .map(|s| Reponse {
                            valeur: (*s).to_owned(),
                            juste: *s == attendu,
                            ecarts: if *s == attendu { vec![] } else { confusion(attendu, s) },
                        })
                        .collect(),
                })
            })
            .collect()
    }

    /// Le seul son de la liste qu'on entend dans le mot, et sa place : 0 au début,
    /// 1 à la fin, 2 au milieu. Rien si deux d'entre eux s'y entendent.
    fn souffles<'s>(&self, mot: &Mot, sons: &[&'s str]) -> Option<(&'s str, usize)> {
        let api: Vec<char> = prononciation(self.contenu, mot).chars().collect();
        let signe = |son: &str| self.contenu.son(son).and_then(|s| s.api.chars().next());
        let mut entendus = SOUFFLES.iter().filter_map(|s| {
            let c = signe(s)?;
            Some((*s, api.iter().position(|x| *x == c)?))
        });
        // Même un son absent des réponses troublerait : « chaise » finit par [z].
        let (son, rang) = entendus.next()?;
        if entendus.next().is_some() {
            return None;
        }
        let place = if rang == 0 { 0 } else if rang == api.len() - 1 { 1 } else { 2 };
        sons.iter().find(|s| **s == son).map(|s| (*s, place))
    }

    /// Les mots illustrés de l'enfant où ce son s'écrit comme dans la séance.
    fn lectures_du_son(&self, seance: &Seance, lues: usize, hasard: &mut Hasard) -> Vec<&Mot> {
        if lues == 0 {
            return Vec::new();
        }
        let mut mots: Vec<&Mot> = self
            .mots_jusqu_a(lues - 1)
            .filter(|m| m.image.is_some() && m.graphemes().any(|g| seance.cgp.contains(&g.cgp)))
            .collect();
        hasard.melanger(&mut mots);
        mots
    }

    /// Un mot à lire, avec pour leurre celui qui lui ressemble à un son près.
    fn paire_a_lire(
        &self,
        paire: &[MotEntendu; 2],
        seance: &Seance,
        lues: usize,
        deja: &HashSet<String>,
        hasard: &mut Hasard,
    ) -> Option<Epreuve> {
        let cible = paire.iter().find(|m| m.son == seance.son && !deja.contains(&m.texte))?;
        let autre = paire.iter().find(|m| m.son != seance.son)?;
        let mut mot = self.contenu.mot(&cible.texte)?.clone();
        if self.contenu.etape_du_mot(&mot).ok()? >= lues {
            return None;
        }
        let rate = mot.graphemes().find(|g| seance.cgp.contains(&g.cgp))?.cgp.clone();
        mot.image = Some(cible.image.clone());
        let Epreuve::Image { mot, mut reponses } = self.image(&mot, hasard) else { return None };
        let leurre = reponses.iter_mut().rfind(|r| !r.juste)?;
        *leurre = Reponse {
            valeur: autre.image.clone(),
            juste: false,
            ecarts: vec![Ecart { attendu: rate, lu: self.contenu.cgp(&autre.son).map(|c| c.id.clone()) }],
        };
        let images: HashSet<&String> = reponses.iter().map(|r| &r.valeur).collect();
        (images.len() == reponses.len()).then_some(Epreuve::Image { mot, reponses })
    }

    /// Une phrase où surligner les lettres du son, puis une autre à comprendre.
    fn phrases_du_son(&self, seance: &Seance, lues: usize, hasard: &mut Hasard) -> Vec<Epreuve> {
        let compte = |p: &Phrase| {
            let mots = self.vues_du_texte(&p.texte);
            let lettres: Vec<_> = mots.iter().flat_map(|m| m.syllabes.iter().flatten()).collect();
            let du_son = lettres.iter().filter(|g| !g.muet && g.son.as_ref() == Some(&seance.son)).count();
            let voulues = lettres.iter().filter(|g| seance.cgp.contains(&g.cgp)).count();
            (du_son, voulues, mots.len())
        };
        let mut possibles: Vec<(&Phrase, usize)> = self
            .contenu
            .bonus
            .phrases
            .iter()
            .chain(&self.contenu.phrases)
            .filter(|p| p.etape < lues)
            .map(|p| (p, compte(p)))
            .filter(|(_, (_, voulues, longueur))| *voulues > 0 && *longueur <= 9)
            .map(|(p, (du_son, _, _))| (p, du_son))
            .collect();
        hasard.melanger(&mut possibles);
        let mut epreuves = Vec::new();
        if let Some(i) = possibles.iter().position(|(_, n)| *n >= 2) {
            let (phrase, _) = possibles.remove(i);
            epreuves.push(self.surligne(phrase, seance));
        }
        epreuves.extend(possibles.first().map(|(p, _)| Epreuve::Phrase(self.scenes(p, hasard))));
        epreuves
    }

    fn surligne(&self, phrase: &Phrase, seance: &Seance) -> Epreuve {
        let mots: Vec<MotVu> = self.vues_du_texte(&phrase.texte);
        let mut cibles: Vec<String> = mots
            .iter()
            .flat_map(|m| m.syllabes.iter().flatten())
            .filter(|g| !g.muet && g.son.as_ref() == Some(&seance.son))
            .map(|g| g.cgp.clone())
            .collect();
        cibles.sort();
        cibles.dedup();
        Epreuve::Surligne { son: seance.son.clone(), cibles, texte: phrase.texte.clone(), mots, voix: voix(&phrase.texte) }
    }

    /// Ce que la voix doit savoir dire pour ce monde, avec sa prononciation.
    pub(super) fn textes_du_bonus(&self) -> Vec<(String, Option<String>)> {
        let c = self.contenu;
        let api = |cgp: &str| c.cgp(cgp).and_then(|x| c.son(x.son.as_deref()?)).map(|s| s.api.clone());
        let syllabes = SOUFFLES.iter().flat_map(|s| VOYELLES.iter().map(move |v| (*s, *v)));
        let mut textes: Vec<_> = syllabes
            .map(|(s, v)| (Self::syllabe(s, v).texte, Some(format!("{}{}", api(s).unwrap_or_default(), api(v).unwrap_or_default()))))
            .collect();
        textes.extend(c.bonus.paires.iter().flatten().map(|m| (m.texte.clone(), Some(m.api.clone()))));
        textes.extend(c.bonus.phrases.iter().map(|p| (p.texte.clone(), None)));
        textes.extend(c.bonus.seances.iter().map(|s| (s.virelangue.clone(), None)));
        textes
    }
}

/// Les deux mots sont nommés, puis l'un des deux est demandé.
fn paire_a_entendre(paire: &[MotEntendu; 2], hasard: &mut Hasard) -> Epreuve {
    let bon = hasard.indice(2);
    let mut reponses: Vec<_> = paire
        .iter()
        .enumerate()
        .map(|(i, m)| Reponse {
            valeur: Portrait { image: m.image.clone(), voix: voix(&m.texte) },
            juste: i == bon,
            ecarts: if i == bon { vec![] } else { confusion(&paire[bon].son, &m.son) },
        })
        .collect();
    hasard.melanger(&mut reponses);
    Epreuve::Paire { son: paire[bon].son.clone(), voix: voix(&paire[bon].texte), reponses }
}
