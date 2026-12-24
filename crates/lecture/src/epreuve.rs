//! Le choix des épreuves d'une quête.

use std::collections::{HashMap, HashSet};

use serde::Serialize;

use crate::contenu::{Contenu, Nature, Phrase, Question};
use crate::hasard::{Hasard, empreinte};
use crate::invente::{Formule, formules, prononciation};
use crate::maitrise::{Carnet, competence_cgp};
use crate::mot::Mot;

mod bonus;
pub use bonus::{Dit, ECOUTE, Portrait, competence_ecoute};

/// Nom du fichier audio d'un texte.
pub fn voix(texte: &str) -> String {
    format!("{:016x}", empreinte(texte))
}

#[derive(Debug, Clone, Serialize)]
pub struct GraphemeVu {
    pub graphie: String,
    pub cgp: String,
    pub muet: bool,
    pub son: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct MotVu {
    pub texte: String,
    pub voix: String,
    pub image: Option<String>,
    pub syllabes: Vec<Vec<GraphemeVu>>,
}

/// Une correspondance ratée : ce qu'il fallait lire, ce qui a été lu.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Ecart {
    pub attendu: String,
    pub lu: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Reponse<T> {
    pub valeur: T,
    pub juste: bool,
    /// Ce que ce choix révèle, s'il est faux.
    pub ecarts: Vec<Ecart>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "genre", rename_all = "kebab-case")]
pub enum Epreuve {
    /// Découvrir un graphème : l'entendre, le tracer.
    Pierre { cgp: String, graphie: String, son: String, mot: MotVu },
    /// Entendre un son, trouver la lettre.
    Chasse { cgp: String, son: String, reponses: Vec<Reponse<String>> },
    /// Trouver la lettre qui ne fait pas de bruit.
    Muette { cgp: String, mot: MotVu },
    /// Lire une formule inventée, puis reconnaître la voix qui la dit.
    Sort { mot: MotVu, reponses: Vec<Reponse<String>> },
    /// Entendre un mot, le construire.
    Forge { mot: MotVu, tuiles: Vec<Tuile> },
    /// Lire un mot, choisir son image.
    Image { mot: MotVu, reponses: Vec<Reponse<String>> },
    /// Lire une phrase, choisir la scène.
    Phrase(Scenes),
    /// Lire des indices, trouver de qui ou de quoi ils parlent.
    Devinette(Scenes),
    /// Entendre une phrase, remettre ses mots dans l'ordre.
    Train { texte: String, mots: Vec<MotVu>, voix: String, tuiles: Vec<MotVu> },
    /// Placer sa bouche et répéter un son : seul, en syllabes, dans un mot.
    Bouche { son: String, graphie: String, syllabes: Vec<Dit>, mot: MotVu },
    /// Entendre deux syllabes, dire si elles sont pareilles.
    Oreille { son: String, syllabes: [Dit; 2], reponses: Vec<Reponse<bool>> },
    /// Entendre un mot, trouver lequel des sons proches s'y cache.
    Tri { son: String, mot: Portrait, reponses: Vec<Reponse<String>> },
    /// Entendre un mot, le distinguer de celui qui lui ressemble.
    Paire { son: String, voix: String, reponses: Vec<Reponse<Portrait>> },
    /// Lire une phrase, y toucher toutes les lettres d'un son.
    Surligne { son: String, cibles: Vec<String>, texte: String, mots: Vec<MotVu>, voix: String },
    /// Répéter une phrase difficile à dire.
    Virelangue { son: String, phrase: Dit },
}

/// Un texte à lire, et des suites d'images dont une seule convient.
#[derive(Debug, Clone, Serialize)]
pub struct Scenes {
    pub texte: String,
    pub mots: Vec<MotVu>,
    pub voix: String,
    pub reponses: Vec<Reponse<Vec<String>>>,
}

/// Les compétences qui ne sont pas des correspondances.
pub const COMPREHENSION_PHRASE: &str = "comprehension:phrase";
pub const COMPREHENSION_RECIT: &str = "comprehension:recit";
pub const ECRITURE_PHRASE: &str = "ecriture:phrase";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Tuile {
    pub graphie: String,
    pub cgp: String,
}

impl Epreuve {
    /// Les compétences travaillées, créditées si la réponse est juste.
    pub fn competences(&self) -> Vec<String> {
        match self {
            Self::Pierre { cgp, .. } | Self::Chasse { cgp, .. } | Self::Muette { cgp, .. } => {
                vec![competence_cgp(cgp)]
            }
            Self::Sort { mot, .. } | Self::Forge { mot, .. } | Self::Image { mot, .. } => {
                let mut vues: Vec<String> = mot
                    .syllabes
                    .iter()
                    .flatten()
                    .filter(|g| !g.muet)
                    .map(|g| competence_cgp(&g.cgp))
                    .collect();
                vues.sort();
                vues.dedup();
                vues
            }
            Self::Phrase(_) | Self::Devinette(_) => vec![COMPREHENSION_PHRASE.to_owned()],
            Self::Train { .. } => vec![ECRITURE_PHRASE.to_owned()],
            Self::Oreille { son, .. } | Self::Tri { son, .. } | Self::Paire { son, .. } => vec![competence_ecoute(son)],
            Self::Surligne { cibles, .. } => cibles.iter().map(|c| competence_cgp(c)).collect(),
            // Le jeu n'entend pas l'enfant : répéter ne se note pas.
            Self::Bouche { .. } | Self::Virelangue { .. } => vec![],
        }
    }
}

pub struct Compositeur<'a> {
    contenu: &'a Contenu,
    formules: Vec<Vec<Formule>>,
    /// Ce qu'on entend quand le mot est dit, sans les nuances que beaucoup de
    /// familles ne font pas (« et » et « est », « les » et « lait »).
    a_l_oreille: HashMap<&'a str, String>,
}

impl<'a> Compositeur<'a> {
    pub fn new(contenu: &'a Contenu) -> Self {
        let formules = (0..contenu.etapes.len()).map(|e| formules(contenu, e)).collect();
        let entendu = |m| prononciation(contenu, m).replace('ɛ', "e").replace('ɔ', "o").replace('œ', "ø");
        let a_l_oreille = contenu.lexique.iter().map(|m| (m.texte.as_str(), entendu(m))).collect();
        Self { contenu, formules, a_l_oreille }
    }

    pub fn formules(&self) -> impl Iterator<Item = &Formule> {
        self.formules.iter().flatten()
    }

    /// Une quête : les nouveautés de l'étape, puis des lectures de plus en plus
    /// longues, avec des révisions glissées au milieu.
    pub fn quete(&self, etape: usize, carnet: &Carnet, maintenant: i64, hasard: &mut Hasard) -> Vec<Epreuve> {
        let nouveaux = &self.contenu.etapes[etape].cgp;
        let mut epreuves = Vec::new();

        let sonores: Vec<&str> = nouveaux
            .iter()
            .filter(|c| c.nature != Nature::Muette)
            .take(4)
            .map(|c| c.id.as_str())
            .collect();
        for cgp in &sonores {
            epreuves.extend(self.pierre(cgp));
        }
        for cgp in nouveaux.iter().filter(|c| c.nature == Nature::Muette).take(3) {
            epreuves.extend(self.muette(&cgp.id, etape, hasard));
        }
        for cgp in sonores.iter().take(3) {
            epreuves.extend(self.chasse(cgp, etape, hasard));
        }

        let mots = self.mots_a_lire(etape, hasard);
        let mut images = mots.iter().filter(|m| m.image.is_some());
        // Un mot que le jeu vient de dire ne prouve plus rien : on ne le redemande pas.
        let mut deja: HashSet<String> = epreuves
            .iter()
            .filter_map(|e| match e {
                Epreuve::Pierre { mot, .. } | Epreuve::Muette { mot, .. } => Some(mot.texte.to_lowercase()),
                _ => None,
            })
            .collect();
        let phrases = au_plus_pres(&self.contenu.phrases, etape, hasard);
        let devinettes = au_plus_pres(&self.contenu.devinettes, etape, hasard);
        let mut sorts = self.formules_a_lire(etape, hasard).into_iter();

        epreuves.extend(sorts.next().map(|f| self.sort(f, hasard)));
        if let Some(mot) = images.find(|m| !deja.contains(&m.cle())) {
            deja.insert(mot.cle());
            epreuves.push(self.image(mot, hasard));
        }
        epreuves.extend(self.forge_parmi(&mots, &mut deja, etape, hasard));
        epreuves.extend(self.revision(etape, carnet, maintenant, &sonores, &mut deja, hasard));
        epreuves.extend(sorts.next().map(|f| self.sort(f, hasard)));
        let mut phrases = phrases.into_iter();
        if let Some(p) = phrases.next() {
            epreuves.push(Epreuve::Phrase(self.scenes(p, hasard)));
            deja.extend(crate::mot::mots_de(&p.texte).iter().map(|m| m.to_lowercase()));
        }
        // Écrire une phrase entière ; au tout début de l'année, un mot de plus.
        match phrases.find_map(|p| self.train(p, etape, hasard)) {
            Some(train) => {
                if let Epreuve::Train { mots, .. } = &train {
                    deja.extend(mots.iter().map(|m| m.texte.to_lowercase()));
                }
                epreuves.push(train);
            }
            None => epreuves.extend(self.forge_parmi(&mots, &mut deja, etape, hasard)),
        }
        if let Some(mot) = images.find(|m| !deja.contains(&m.cle())) {
            epreuves.push(self.image(mot, hasard));
        }
        epreuves.extend(match devinettes.first() {
            Some(d) => Some(Epreuve::Devinette(self.scenes(d, hasard))),
            None => phrases.next().map(|p| Epreuve::Phrase(self.scenes(p, hasard))),
        });
        epreuves
    }

    /// Une promenade avec Filou : uniquement ce qui mérite d'être revu.
    pub fn promenade(&self, etape: usize, carnet: &Carnet, maintenant: i64, hasard: &mut Hasard) -> Vec<Epreuve> {
        let mut dues: Vec<&str> = carnet
            .a_revoir(maintenant)
            .into_iter()
            .filter_map(|c| c.strip_prefix("cgp:"))
            .filter(|c| self.contenu.etape_du_cgp(c).is_some_and(|e| e <= etape))
            .collect();
        if dues.is_empty() {
            dues = self.contenu.cgp_connus(etape).into_iter().collect();
            dues.sort_unstable();
            hasard.melanger(&mut dues);
        }
        let mut deja = HashSet::new();
        let mut epreuves: Vec<Epreuve> =
            dues.iter().take(5).filter_map(|c| self.revoir(c, etape, &mut deja, hasard)).collect();
        let mut phrases = toutes(&self.contenu.phrases, etape, hasard).into_iter();
        epreuves.extend(phrases.next().map(|p| Epreuve::Phrase(self.scenes(p, hasard))));
        epreuves.extend(phrases.find_map(|p| self.train(p, etape, hasard)));
        let devinettes = toutes(&self.contenu.devinettes, etape, hasard);
        epreuves.extend(devinettes.first().map(|d| Epreuve::Devinette(self.scenes(d, hasard))));
        epreuves
    }

    fn pierre(&self, id: &str) -> Option<Epreuve> {
        let cgp = self.contenu.cgp(id)?;
        Some(Epreuve::Pierre {
            cgp: cgp.id.clone(),
            graphie: cgp.graphie().to_owned(),
            son: cgp.son.clone()?,
            mot: self.vue(self.contenu.mot(&cgp.mot)?),
        })
    }

    fn chasse(&self, id: &str, etape: usize, hasard: &mut Hasard) -> Option<Epreuve> {
        let cgp = self.contenu.cgp(id)?;
        let son = cgp.son.clone()?;
        // Les leurres : d'autres sons, d'autres lettres, les plus trompeuses d'abord.
        let mut autres: Vec<_> = self.contenu.etapes[..=etape]
            .iter()
            .flat_map(|e| &e.cgp)
            .filter(|c| c.nature != Nature::Muette && c.son.as_ref() != Some(&son) && c.graphie() != cgp.graphie())
            .collect();
        hasard.melanger(&mut autres);
        autres.sort_by_key(|c| !sosies(cgp.graphie()).contains(&c.graphie()));
        let mut vues = HashSet::from([cgp.graphie()]);
        autres.retain(|c| vues.insert(c.graphie()));
        let mut reponses = vec![Reponse { valeur: cgp.graphie().to_owned(), juste: true, ecarts: vec![] }];
        reponses.extend(autres.iter().take(3).map(|c| Reponse {
            valeur: c.graphie().to_owned(),
            juste: false,
            ecarts: vec![Ecart { attendu: cgp.id.clone(), lu: Some(c.id.clone()) }],
        }));
        if reponses.len() < 2 {
            return None;
        }
        hasard.melanger(&mut reponses);
        Some(Epreuve::Chasse { cgp: cgp.id.clone(), son, reponses })
    }

    fn muette(&self, id: &str, etape: usize, hasard: &mut Hasard) -> Option<Epreuve> {
        // Un mot où cette lettre est la seule à se taire, sinon le mot repère.
        let candidats: Vec<&Mot> = self
            .mots_jusqu_a(etape)
            .filter(|m| {
                let mut muettes = m.graphemes().filter(|g| g.muet);
                muettes.next().is_some_and(|g| g.cgp == id) && muettes.next().is_none()
            })
            .collect();
        let mot = match hasard.choisir(&candidats) {
            Some(mot) => mot,
            None => self.contenu.mot(&self.contenu.cgp(id)?.mot)?,
        };
        Some(Epreuve::Muette { cgp: id.to_owned(), mot: self.vue(mot) })
    }

    fn sort(&self, formule: &Formule, hasard: &mut Hasard) -> Epreuve {
        let mut reponses = vec![Reponse { valeur: voix(&formule.cible.texte), juste: true, ecarts: vec![] }];
        reponses.extend(formule.leurres.iter().map(|l| Reponse {
            valeur: voix(&l.mot.texte),
            juste: false,
            ecarts: vec![Ecart { attendu: l.attendu.clone(), lu: Some(l.lu.clone()) }],
        }));
        hasard.melanger(&mut reponses);
        Epreuve::Sort { mot: self.vue(&formule.cible), reponses }
    }

    fn forge_parmi(&self, mots: &[&Mot], deja: &mut HashSet<String>, etape: usize, hasard: &mut Hasard) -> Option<Epreuve> {
        let mot = mots.iter().find(|m| {
            let sonores = m.graphemes().filter(|g| !g.muet).count();
            (2..=6).contains(&sonores) && !m.texte.contains('\'') && !deja.contains(&m.cle())
        })?;
        deja.insert(mot.cle());
        Some(self.forge(mot, etape, hasard))
    }

    fn forge(&self, mot: &Mot, etape: usize, hasard: &mut Hasard) -> Epreuve {
        let mut tuiles: Vec<Tuile> = mot
            .graphemes()
            .filter(|g| !g.muet)
            .map(|g| Tuile { graphie: g.graphie.to_lowercase(), cgp: g.cgp.clone() })
            .collect();
        // Deux intrus, qui ne peuvent pas donner une autre bonne orthographe.
        let sons: HashSet<_> = tuiles.iter().filter_map(|t| self.contenu.cgp(&t.cgp)?.son.clone()).collect();
        let mut intrus: Vec<_> = self.contenu.etapes[..=etape]
            .iter()
            .flat_map(|e| &e.cgp)
            .filter(|c| matches!(c.nature, Nature::Voyelle | Nature::Consonne))
            .filter(|c| c.son.as_ref().is_some_and(|s| !sons.contains(s)))
            .collect();
        hasard.melanger(&mut intrus);
        intrus.sort_by_key(|c| !tuiles.iter().any(|t| sosies(&t.graphie).contains(&c.graphie())));
        let ajouts: Vec<_> = intrus
            .iter()
            .take(2)
            .map(|c| Tuile { graphie: c.graphie().to_owned(), cgp: c.id.clone() })
            .collect();
        tuiles.extend(ajouts);
        hasard.melanger(&mut tuiles);
        Epreuve::Forge { mot: self.vue(mot), tuiles }
    }

    fn image(&self, mot: &Mot, hasard: &mut Hasard) -> Epreuve {
        let bonne = mot.image.clone().unwrap_or_default();
        let mut autres: Vec<&Mot> = self
            .contenu
            .lexique
            .iter()
            .filter(|m| m.image.as_ref().is_some_and(|i| !self.contenu.confondues(&bonne, i)))
            .collect();
        hasard.melanger(&mut autres);
        // Les mots qui se ressemblent d'abord : impossible de répondre en ne
        // regardant que la première lettre.
        autres.sort_by_cached_key(|m| std::cmp::Reverse(ressemblance(mot, m)));
        let mut vues = HashSet::from([bonne.clone()]);
        autres.retain(|m| vues.insert(m.image.clone().unwrap_or_default()));
        let mut reponses = vec![Reponse { valeur: bonne, juste: true, ecarts: vec![] }];
        reponses.extend(autres.iter().take(2).map(|m| Reponse {
            valeur: m.image.clone().unwrap_or_default(),
            juste: false,
            ecarts: mot
                .graphemes()
                .filter(|g| !g.muet && !m.graphemes().any(|h| h.cgp == g.cgp))
                .map(|g| Ecart { attendu: g.cgp.clone(), lu: None })
                .collect(),
        }));
        hasard.melanger(&mut reponses);
        Epreuve::Image { mot: self.vue(mot), reponses }
    }

    fn scenes(&self, phrase: &Phrase, hasard: &mut Hasard) -> Scenes {
        let mut reponses: Vec<_> = phrase
            .options
            .iter()
            .enumerate()
            .map(|(i, images)| Reponse { valeur: images.clone(), juste: i == 0, ecarts: vec![] })
            .collect();
        hasard.melanger(&mut reponses);
        Scenes {
            texte: phrase.texte.clone(),
            mots: self.vues_du_texte(&phrase.texte),
            voix: voix(&phrase.texte),
            reponses,
        }
    }

    /// Une phrase courte et sans piège d'ordre : aucun mot en double, aucune
    /// élision, et un intrus qui ne sonne comme aucun des mots entendus.
    fn train(&self, phrase: &Phrase, etape: usize, hasard: &mut Hasard) -> Option<Epreuve> {
        let nue = phrase.texte.trim_end_matches(['.', '!', '?', ' ']);
        if !nue.chars().all(|c| c.is_alphabetic() || c == ' ') {
            return None;
        }
        let mots: Vec<&Mot> = nue.split(' ').map(|m| self.contenu.mot(m)).collect::<Option<_>>()?;
        let sons: HashSet<&String> = mots.iter().map(|m| &self.a_l_oreille[m.texte.as_str()]).collect();
        if !(3..=7).contains(&mots.len()) || sons.len() < mots.len() {
            return None;
        }
        let mut intrus: Vec<&Mot> = self
            .mots_jusqu_a(etape)
            .filter(|m| !m.texte.contains('\'') && m.graphemes().filter(|g| !g.muet).count() > 1)
            .filter(|m| !sons.contains(&self.a_l_oreille[m.texte.as_str()]))
            .collect();
        hasard.melanger(&mut intrus);
        intrus.truncate(60);
        intrus.sort_by_cached_key(|i| std::cmp::Reverse(mots.iter().map(|m| ressemblance(m, i)).max()));
        intrus.truncate(4);

        let ecrits = self.vues_du_texte(&phrase.texte);
        let mut tuiles = ecrits.clone();
        tuiles.extend(hasard.choisir(&intrus).map(|m| self.vue(m)));
        hasard.melanger(&mut tuiles);
        Some(Epreuve::Train { texte: phrase.texte.clone(), mots: ecrits, voix: voix(&phrase.texte), tuiles })
    }

    fn revision(
        &self,
        etape: usize,
        carnet: &Carnet,
        maintenant: i64,
        exclus: &[&str],
        deja: &mut HashSet<String>,
        hasard: &mut Hasard,
    ) -> Option<Epreuve> {
        let due = carnet
            .a_revoir(maintenant)
            .into_iter()
            .filter_map(|c| c.strip_prefix("cgp:"))
            .find(|c| !exclus.contains(c) && self.contenu.etape_du_cgp(c).is_some_and(|e| e < etape))?;
        self.revoir(due, etape, deja, hasard)
    }

    /// `deja` : les mots que le jeu a dits, ou dira avant cette épreuve.
    fn revoir(&self, cgp: &str, etape: usize, deja: &mut HashSet<String>, hasard: &mut Hasard) -> Option<Epreuve> {
        if self.contenu.cgp(cgp)?.nature == Nature::Muette {
            let epreuve = self.muette(cgp, etape, hasard);
            if let Some(Epreuve::Muette { mot, .. }) = &epreuve {
                deja.insert(mot.texte.to_lowercase());
            }
            return epreuve;
        }
        let mots: Vec<&Mot> = self
            .mots_jusqu_a(etape)
            .filter(|m| m.image.is_some() && !deja.contains(&m.cle()) && m.graphemes().any(|g| g.cgp == cgp))
            .collect();
        match hasard.choisir(&mots) {
            Some(mot) if hasard.indice(3) > 0 => {
                deja.insert(mot.cle());
                Some(self.image(mot, hasard))
            }
            _ => self.chasse(cgp, etape, hasard),
        }
    }

    fn mots_jusqu_a(&self, etape: usize) -> impl Iterator<Item = &'a Mot> {
        let contenu = self.contenu;
        contenu
            .lexique
            .iter()
            .zip(&contenu.etape_des_mots)
            .filter(move |(_, e)| **e <= etape)
            .map(|(m, _)| m)
    }

    /// Les mots de l'étape d'abord, puis ceux des étapes précédentes.
    fn mots_a_lire(&self, etape: usize, hasard: &mut Hasard) -> Vec<&'a Mot> {
        let contenu = self.contenu;
        let mut mots: Vec<(usize, &'a Mot)> = contenu
            .lexique
            .iter()
            .zip(&contenu.etape_des_mots)
            .filter(|(m, e)| **e <= etape && m.graphemes().count() > 1)
            .map(|(m, e)| (*e, m))
            .collect();
        hasard.melanger(&mut mots);
        mots.sort_by_key(|(e, m)| (std::cmp::Reverse(*e), m.image.is_none()));
        mots.into_iter().map(|(_, m)| m).collect()
    }

    fn formules_a_lire(&self, etape: usize, hasard: &mut Hasard) -> Vec<&Formule> {
        let mut liste: Vec<&Formule> = self.formules[etape].iter().collect();
        if liste.is_empty()
            && let Some(precedentes) = self.formules[..etape].iter().rev().find(|f| !f.is_empty())
        {
            liste = precedentes.iter().collect();
        }
        hasard.melanger(&mut liste);
        liste
    }

    pub fn vue(&self, mot: &Mot) -> MotVu {
        MotVu {
            texte: mot.texte.clone(),
            voix: voix(&mot.texte),
            image: mot.image.clone(),
            syllabes: mot
                .syllabes
                .iter()
                .map(|s| {
                    s.iter()
                        .map(|g| GraphemeVu {
                            graphie: g.graphie.clone(),
                            cgp: g.cgp.clone(),
                            muet: g.muet,
                            son: self.contenu.cgp(&g.cgp).and_then(|c| c.son.clone()),
                        })
                        .collect()
                })
                .collect(),
        }
    }

    /// Les mots d'une phrase, avec la casse et la ponctuation du texte.
    pub fn vues_du_texte(&self, texte: &str) -> Vec<MotVu> {
        crate::mot::mots_de(texte)
            .iter()
            .filter_map(|m| {
                let mut vue = self.vue(self.contenu.mot(m)?);
                // « La » en début de phrase : on garde la majuscule du texte.
                if m.chars().next().is_some_and(char::is_uppercase)
                    && let Some(g) = vue.syllabes.iter_mut().flatten().next()
                {
                    let mut lettres = g.graphie.chars();
                    if let Some(l) = lettres.next() {
                        g.graphie = l.to_uppercase().chain(lettres).collect();
                    }
                }
                vue.texte.clone_from(m);
                Some(vue)
            })
            .collect()
    }

    /// Tout ce que la voix du jeu doit savoir dire. Les mots viennent avec leur
    /// prononciation, tirée du découpage : une voix de synthèse se trompe sur
    /// « dos », « y » ou « ils roulent », et ignore tout des mots inventés.
    pub fn textes_a_dire(&self) -> Vec<(String, Option<String>)> {
        let c = self.contenu;
        let mut textes: Vec<(String, Option<String>)> = Vec::new();
        textes.extend(c.lexique.iter().filter(|m| !m.texte.contains('\'')).map(|m| {
            (m.texte.clone(), Some(prononciation(c, m)))
        }));
        textes.extend(c.phrases.iter().chain(&c.devinettes).map(|p| (p.texte.clone(), None)));
        textes.extend(c.recits.iter().flat_map(|r| [&r.intro, &r.fin]).map(|t| (t.clone(), None)));
        for h in c.histoires() {
            textes.extend(h.pages.iter().map(|p| (p.texte.clone(), None)));
            textes.extend(h.questions.iter().map(|q| (q.texte.clone(), None)));
        }
        textes.extend(self.textes_du_bonus());
        for f in self.formules() {
            for mot in std::iter::once(&f.cible).chain(f.leurres.iter().map(|l| &l.mot)) {
                let api = prononciation(c, mot);
                textes.push((mot.texte.clone(), Some(api)));
            }
        }
        let mut vus = HashSet::new();
        textes.retain(|(t, _)| vus.insert(t.clone()));
        textes
    }
}

/// Les phrases accessibles, dans le désordre.
fn toutes<'a>(phrases: &'a [Phrase], etape: usize, hasard: &mut Hasard) -> Vec<&'a Phrase> {
    let mut phrases: Vec<&Phrase> = phrases.iter().filter(|p| p.etape <= etape).collect();
    hasard.melanger(&mut phrases);
    phrases
}

/// Les phrases accessibles, celles de l'étape d'abord.
fn au_plus_pres<'a>(phrases: &'a [Phrase], etape: usize, hasard: &mut Hasard) -> Vec<&'a Phrase> {
    let mut phrases = toutes(phrases, etape, hasard);
    phrases.sort_by_key(|p| std::cmp::Reverse(p.etape));
    phrases
}

/// Lettres souvent confondues à l'œil ou à l'oreille.
fn sosies(graphie: &str) -> &'static [&'static str] {
    match graphie {
        "b" => &["d", "p"],
        "d" => &["b", "p", "t"],
        "p" => &["b", "d", "qu"],
        "qu" => &["p", "g"],
        "m" => &["n"],
        "n" => &["m", "u"],
        "u" => &["n", "ou", "i"],
        "ou" => &["on", "u", "oi"],
        "on" => &["ou", "an", "in"],
        "an" | "en" | "am" | "em" => &["on", "in", "a"],
        "in" | "im" | "ain" => &["an", "on", "ui"],
        "f" => &["v", "t"],
        "v" => &["f", "u"],
        "ch" => &["j", "c", "g"],
        "j" => &["ch", "i", "g"],
        "t" => &["d", "f"],
        "s" => &["z", "ch"],
        "z" => &["s"],
        "l" => &["i", "t"],
        "i" => &["l", "j", "u"],
        "é" => &["e", "è"],
        "è" => &["é", "e"],
        "e" => &["é", "a", "o"],
        "eu" => &["ou", "e", "u"],
        "oi" => &["io", "ou", "on"],
        "oin" => &["oi", "in", "ion"],
        "ui" => &["oi", "iu", "u"],
        "c" => &["g", "ç", "o"],
        "g" => &["c", "j", "qu"],
        "a" => &["o", "e"],
        "o" => &["a", "e"],
        "ai" => &["ia", "oi", "a"],
        _ => &[],
    }
}

/// Points communs entre deux mots : même début, mêmes lettres, même longueur.
fn ressemblance(a: &Mot, b: &Mot) -> usize {
    let (ga, gb): (Vec<_>, Vec<_>) = (
        a.graphemes().filter(|g| !g.muet).map(|g| &g.cgp).collect(),
        b.graphemes().filter(|g| !g.muet).map(|g| &g.cgp).collect(),
    );
    let communs = ga.iter().filter(|g| gb.contains(g)).count();
    let debut = usize::from(ga.first() == gb.first());
    let fin = usize::from(ga.last() == gb.last());
    let longueur = ga.len().abs_diff(gb.len());
    (2 * communs + 2 * debut + fin + 4).saturating_sub(longueur)
}

/// Les réponses d'une question sur une histoire, dans le désordre.
pub fn reponses_a(question: &Question, hasard: &mut Hasard) -> Vec<Reponse<String>> {
    let mut reponses: Vec<_> = question
        .reponses
        .iter()
        .enumerate()
        .map(|(i, image)| Reponse { valeur: image.clone(), juste: i == 0, ecarts: vec![] })
        .collect();
    hasard.melanger(&mut reponses);
    reponses
}
