//! Le contenu d'une classe : progression, lexique, phrases, livres et récits.
//!
//! Le chargement vérifie tout. Un contenu qui se charge est un contenu où
//! l'enfant ne rencontre jamais une lettre qu'on ne lui a pas apprise.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use serde::{Deserialize, Serialize};

use crate::mot::{Mot, mots_de};

mod bonus;
pub use bonus::{Bonus, MotEntendu, SOUFFLES, Seance};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
pub enum Nature {
    #[serde(rename = "v")]
    Voyelle,
    #[serde(rename = "c")]
    Consonne,
    #[serde(rename = "m")]
    Muette,
    /// Régulière pour lire, mais jamais tirée dans un mot inventé.
    #[serde(rename = "x")]
    Contextuelle,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Place {
    Debut,
    Milieu,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Suite {
    /// am, om, em, im : seulement devant p ou b.
    Pb,
    /// an, on, en, in : jamais devant p, b, m, n.
    Hors,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Cgp {
    pub id: String,
    pub son: Option<String>,
    #[serde(rename = "t")]
    pub nature: Nature,
    pub mot: String,
    pub place: Option<Place>,
    #[serde(default)]
    pub devant: Vec<String>,
    pub suite: Option<Suite>,
}

impl Cgp {
    /// Les lettres, sans la précision de prononciation ni les parenthèses.
    pub fn graphie(&self) -> &str {
        let base = self.id.split('=').next().unwrap_or(&self.id);
        base.trim_matches(['(', ')'])
    }
}

/// Forme d'une syllabe à maîtriser avant de lire certains mots.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Structure {
    /// Consonne-voyelle-consonne : jour.
    Cvc,
    /// Deux consonnes qui se suivent : fleur.
    Ccv,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Etape {
    pub id: String,
    pub region: String,
    pub cgp: Vec<Cgp>,
    #[serde(default)]
    pub structures: Vec<Structure>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Region {
    pub id: String,
    pub nom: String,
    pub periode: u8,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Son {
    pub id: String,
    pub api: String,
    pub conseil: String,
}

#[derive(Debug, Clone, Deserialize)]
struct FichierProgression {
    niveau: String,
    nom: String,
    region: Vec<Region>,
    etape: Vec<Etape>,
    son: Vec<Son>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Phrase {
    pub texte: String,
    /// Rang de l'étape à laquelle la phrase appartient.
    pub etape: usize,
    /// Première option : la bonne. Chaque option est une suite d'images.
    pub options: Vec<Vec<String>>,
}

/// Ce que l'enfant lit, et le dessin qui apparaît une fois la page lue.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Page {
    pub texte: String,
    pub images: Vec<String>,
}

/// Une question dite à voix haute. Première réponse : la bonne.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Question {
    pub texte: String,
    pub reponses: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Histoire {
    pub pages: Vec<Page>,
    pub questions: Vec<Question>,
}

/// Un petit livre, offert à la fin d'une quête.
#[derive(Debug, Clone)]
pub struct Livre {
    pub etape: usize,
    /// Déchiffrable, lui aussi : le jeu ne le dit jamais.
    pub titre: String,
    pub couverture: String,
    pub histoire: Histoire,
}

/// Le grand récit qui termine une région.
#[derive(Debug, Clone)]
pub struct Recit {
    pub region: String,
    pub intro: String,
    pub fin: String,
    pub histoire: Histoire,
}

#[derive(Debug, Deserialize)]
struct RecitBrut {
    region: String,
    intro: String,
    fin: String,
    pages: Vec<String>,
    questions: Vec<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Fluence {
    pub etape: String,
    pub titre: String,
    pub texte: String,
}

#[derive(Debug, Deserialize)]
struct FichierRecits {
    recit: Vec<RecitBrut>,
    #[serde(default)]
    fluence: Vec<Fluence>,
}

/// Les textes bruts d'un dossier de contenu.
pub struct Sources<'a> {
    pub progression: &'a str,
    pub lexique: &'a str,
    pub phrases: &'a str,
    pub devinettes: &'a str,
    pub livres: &'a str,
    pub recits: &'a str,
    pub images: &'a str,
    pub bonus: &'a str,
}

#[derive(Debug)]
pub struct Contenu {
    pub niveau: String,
    pub nom: String,
    pub regions: Vec<Region>,
    pub etapes: Vec<Etape>,
    pub sons: Vec<Son>,
    pub lexique: Vec<Mot>,
    /// Étape de chaque mot du lexique, dans le même ordre.
    pub etape_des_mots: Vec<usize>,
    pub phrases: Vec<Phrase>,
    /// Même forme qu'une phrase, mais la réponse n'est pas écrite.
    pub devinettes: Vec<Phrase>,
    pub livres: Vec<Livre>,
    pub recits: Vec<Recit>,
    pub fluences: Vec<Fluence>,
    /// Le monde à part, pour les sons qui se ressemblent. Son récit est avec les autres.
    pub bonus: Bonus,
    rang_cgp: HashMap<String, (usize, usize)>,
    index_mots: HashMap<String, usize>,
    /// Pour chaque image, celles qui conviendraient aussi bien qu'elle.
    confusions: HashMap<String, HashSet<String>>,
}

impl Contenu {
    /// Charge et vérifie le contenu. Renvoie toutes les erreurs d'un coup,
    /// pour corriger un épisode en une passe.
    pub fn charger(sources: &Sources) -> Result<Self, Vec<String>> {
        let mut erreurs = Vec::new();
        let progression: FichierProgression =
            toml::from_str(sources.progression).map_err(|e| vec![format!("progression : {e}")])?;
        let recits: FichierRecits =
            toml::from_str(sources.recits).map_err(|e| vec![format!("récits : {e}")])?;
        let bonus: bonus::FichierBonus =
            toml::from_str(sources.bonus).map_err(|e| vec![format!("bonus : {e}")])?;

        let mut contenu = Self {
            niveau: progression.niveau,
            nom: progression.nom,
            regions: progression.region,
            etapes: progression.etape,
            sons: progression.son,
            lexique: Vec::new(),
            etape_des_mots: Vec::new(),
            phrases: Vec::new(),
            devinettes: Vec::new(),
            livres: Vec::new(),
            recits: Vec::new(),
            fluences: recits.fluence,
            bonus: Bonus { region: bonus.region.clone(), seances: vec![], paires: vec![], phrases: vec![] },
            rang_cgp: HashMap::new(),
            index_mots: HashMap::new(),
            confusions: HashMap::new(),
        };
        contenu.indexer_progression(&mut erreurs);
        contenu.lire_lexique(sources.lexique, &mut erreurs);
        contenu.verifier_reperes(&mut erreurs);
        contenu.lire_images(sources.images, &mut erreurs);
        contenu.phrases = contenu.lire_phrases(sources.phrases, &mut erreurs);
        contenu.devinettes = contenu.lire_phrases(sources.devinettes, &mut erreurs);
        contenu.lire_livres(sources.livres, &mut erreurs);
        contenu.lire_recits(recits.recit, &mut erreurs);
        let (bonus, recit) = bonus::charger(&contenu, bonus, &mut erreurs);
        contenu.bonus = bonus;
        contenu.recits.push(recit);
        contenu.verifier_images(&mut erreurs);
        if erreurs.is_empty() { Ok(contenu) } else { Err(erreurs) }
    }

    fn indexer_progression(&mut self, erreurs: &mut Vec<String>) {
        let sons: HashSet<_> = self.sons.iter().map(|s| s.id.as_str()).collect();
        let regions: Vec<_> = self.regions.iter().map(|r| r.id.as_str()).collect();
        let mut region_precedente = 0;
        for (rang, etape) in self.etapes.iter().enumerate() {
            match regions.iter().position(|r| *r == etape.region) {
                None => erreurs.push(format!("étape {} : région inconnue « {} »", etape.id, etape.region)),
                Some(r) if r < region_precedente => {
                    erreurs.push(format!("étape {} : les régions ne sont plus dans l'ordre", etape.id));
                }
                Some(r) => region_precedente = r,
            }
            for (i, cgp) in etape.cgp.iter().enumerate() {
                if self.rang_cgp.insert(cgp.id.clone(), (rang, i)).is_some() {
                    erreurs.push(format!("« {} » est enseigné deux fois", cgp.id));
                }
                match &cgp.son {
                    Some(son) if !sons.contains(son.as_str()) => {
                        erreurs.push(format!("« {} » : son inconnu « {son} »", cgp.id));
                    }
                    None if cgp.nature != Nature::Muette => {
                        erreurs.push(format!("« {} » n'a pas de son", cgp.id));
                    }
                    _ => {}
                }
            }
        }
    }

    fn lire_lexique(&mut self, source: &str, erreurs: &mut Vec<String>) {
        for ligne in lignes(source) {
            let mut morceaux = ligne.split_whitespace();
            let Some(decoupage) = morceaux.next() else { continue };
            let mut mot = match Mot::lire(decoupage) {
                Ok(mot) => mot,
                Err(e) => {
                    erreurs.push(format!("lexique : {e}"));
                    continue;
                }
            };
            mot.image = morceaux.next().map(code_image);
            match self.etape_du_mot(&mot) {
                Ok(etape) => {
                    let cle = mot.cle();
                    // Le même mot peut revenir dans la section des récits.
                    if self.index_mots.contains_key(&cle) {
                        continue;
                    }
                    self.index_mots.insert(cle, self.lexique.len());
                    self.lexique.push(mot);
                    self.etape_des_mots.push(etape);
                }
                Err(e) => erreurs.push(format!("lexique : {e}")),
            }
        }
    }

    fn verifier_reperes(&self, erreurs: &mut Vec<String>) {
        for cgp in self.etapes.iter().flat_map(|e| &e.cgp) {
            match self.mot(&cgp.mot) {
                None => erreurs.push(format!("mot repère absent du lexique : « {} »", cgp.mot)),
                Some(mot) if !mot.graphemes().any(|g| g.cgp == cgp.id) => {
                    erreurs.push(format!("le mot repère « {} » ne contient pas « {} »", cgp.mot, cgp.id));
                }
                Some(_) => {}
            }
        }
    }

    fn lire_images(&mut self, source: &str, erreurs: &mut Vec<String>) {
        for ligne in lignes(source) {
            let Some((image, autres)) = ligne.split_once('|') else {
                erreurs.push(format!("images : il manque « | » dans « {ligne} »"));
                continue;
            };
            let image = code_image(image.trim());
            for autre in autres.split_whitespace().map(code_image) {
                if self.confondues(&image, &autre) {
                    erreurs.push(format!("images : paire inutile dans « {ligne} » ({autre})"));
                }
                self.confusions.entry(autre.clone()).or_default().insert(image.clone());
                self.confusions.entry(image.clone()).or_default().insert(autre);
            }
        }
    }

    /// Une image de la liste qui ne sert plus cache souvent une faute de frappe.
    fn verifier_images(&self, erreurs: &mut Vec<String>) {
        let utilisees: HashSet<_> = self.images().into_iter().collect();
        let inconnues: BTreeSet<_> = self.confusions.keys().filter(|i| !utilisees.contains(*i)).collect();
        erreurs.extend(inconnues.iter().map(|i| format!("images : {i} n'est utilisée nulle part")));
    }

    /// Vrai si les deux images pourraient convenir au même mot.
    pub fn confondues(&self, a: &str, b: &str) -> bool {
        a == b || self.confusions.get(a).is_some_and(|images| images.contains(b))
    }

    fn lire_phrases(&self, source: &str, erreurs: &mut Vec<String>) -> Vec<Phrase> {
        let mut phrases = Vec::new();
        for ligne in lignes(source) {
            let champs: Vec<_> = ligne.split('|').map(str::trim).collect();
            let [etape, texte, options @ ..] = champs.as_slice() else {
                erreurs.push(format!("phrase incomplète : {ligne}"));
                continue;
            };
            let Some(rang) = self.rang_etape(etape) else {
                erreurs.push(format!("étape inconnue « {etape} » : {texte}"));
                continue;
            };
            let options: Vec<Vec<String>> = options
                .iter()
                .map(|o| o.split_whitespace().map(code_image).collect())
                .collect();
            if options.len() != 3 || options.iter().any(Vec::is_empty) {
                erreurs.push(format!("il faut trois images : {texte}"));
            }
            if options.iter().collect::<HashSet<_>>().len() != options.len() {
                erreurs.push(format!("deux réponses identiques : {texte}"));
            }
            for (i, a) in options.iter().enumerate() {
                for b in &options[i + 1..] {
                    if a.len() == b.len() && a != b && a.iter().zip(b).all(|(x, y)| self.confondues(x, y)) {
                        erreurs.push(format!("deux réponses trop proches ({} et {}) : {texte}", a.join(" "), b.join(" ")));
                    }
                }
            }
            self.verifier_texte(texte, rang, erreurs);
            phrases.push(Phrase { texte: (*texte).to_owned(), etape: rang, options });
        }
        phrases
    }

    /// Un livre : `== étape | titre | couverture`, puis ses pages et ses questions.
    fn lire_livres(&mut self, source: &str, erreurs: &mut Vec<String>) {
        let mut livres: Vec<Livre> = Vec::new();
        for ligne in lignes(source) {
            let Some(entete) = ligne.strip_prefix("==") else {
                match livres.last_mut() {
                    Some(livre) => lire_ligne(ligne, &mut livre.histoire, erreurs),
                    None => erreurs.push(format!("livres : « {ligne} » n'est dans aucun livre")),
                }
                continue;
            };
            let champs: Vec<_> = entete.split('|').map(str::trim).collect();
            let [etape, titre, couverture] = champs.as_slice() else {
                erreurs.push(format!("livres : « {ligne} » n'est pas « == étape | titre | image »"));
                continue;
            };
            let Some(etape) = self.rang_etape(etape) else {
                erreurs.push(format!("livre « {titre} » : étape inconnue « {etape} »"));
                continue;
            };
            if livres.iter().any(|l| l.etape == etape) {
                erreurs.push(format!("livre « {titre} » : l'étape {} a déjà le sien", self.etapes[etape].id));
            }
            livres.push(Livre {
                etape,
                titre: (*titre).to_owned(),
                couverture: code_image(couverture),
                histoire: Histoire::default(),
            });
        }
        for livre in &livres {
            self.verifier_texte(&livre.titre, livre.etape, erreurs);
            self.verifier_histoire(&livre.histoire, &livre.titre, livre.etape, erreurs);
        }
        self.livres = livres;
    }

    fn lire_recits(&mut self, bruts: Vec<RecitBrut>, erreurs: &mut Vec<String>) {
        for brut in bruts {
            let derniere = self.etapes.iter().rposition(|e| e.region == brut.region).unwrap_or(0);
            let recit = self.lire_recit(brut, derniere, erreurs);
            self.recits.push(recit);
        }
        for region in &self.regions {
            if !self.recits.iter().any(|r| r.region == region.id) {
                erreurs.push(format!("pas de récit pour la région {}", region.id));
            }
        }
        for fluence in &self.fluences {
            match self.rang_etape(&fluence.etape) {
                Some(rang) => self.verifier_texte(&fluence.texte, rang, erreurs),
                None => erreurs.push(format!("fluence « {} » : étape inconnue", fluence.titre)),
            }
        }
    }

    fn lire_recit(&self, brut: RecitBrut, etape: usize, erreurs: &mut Vec<String>) -> Recit {
        let mut histoire = Histoire::default();
        for page in &brut.pages {
            lire_ligne(page, &mut histoire, erreurs);
        }
        for question in &brut.questions {
            lire_ligne(&format!("? {question}"), &mut histoire, erreurs);
        }
        self.verifier_histoire(&histoire, &brut.region, etape, erreurs);
        Recit { region: brut.region, intro: brut.intro, fin: brut.fin, histoire }
    }

    fn verifier_histoire(&self, histoire: &Histoire, titre: &str, etape: usize, erreurs: &mut Vec<String>) {
        if histoire.pages.len() < 3 || histoire.questions.is_empty() {
            erreurs.push(format!("« {titre} » : il faut au moins trois pages et une question"));
        }
        for page in &histoire.pages {
            self.verifier_texte(&page.texte, etape, erreurs);
            // Une phrase d'épreuve est dite à voix haute une fois lue : la retrouver
            // dans l'histoire ne demanderait plus de la lire.
            let dite = self.toutes_les_phrases().find(|p| p.etape <= etape && memes_mots(&p.texte, &page.texte));
            if let Some(phrase) = dite {
                erreurs.push(format!("« {titre} » : « {} » est déjà une épreuve", phrase.texte));
            }
        }
        for question in &histoire.questions {
            let [bonne, mauvaises @ ..] = question.reponses.as_slice() else { continue };
            if mauvaises.len() != 2 || mauvaises[0] == mauvaises[1] {
                erreurs.push(format!("« {} » : il faut trois réponses différentes", question.texte));
            }
            for mauvaise in mauvaises.iter().filter(|m| self.confondues(bonne, m)) {
                erreurs.push(format!("« {} » : {mauvaise} conviendrait aussi", question.texte));
            }
        }
    }

    /// Refuse un texte qui contient un mot inconnu ou pas encore déchiffrable.
    fn verifier_texte(&self, texte: &str, etape: usize, erreurs: &mut Vec<String>) {
        for mot in mots_de(texte) {
            match self.index_mots.get(&mot.to_lowercase()) {
                None => erreurs.push(format!("mot absent du lexique : « {mot} » dans « {texte} »")),
                Some(&i) if self.etape_des_mots[i] > etape => erreurs.push(format!(
                    "« {mot} » se lit à l'étape {}, pas à l'étape {} : « {texte} »",
                    self.etapes[self.etape_des_mots[i]].id, self.etapes[etape].id,
                )),
                Some(_) => {}
            }
        }
    }

    pub fn rang_etape(&self, id: &str) -> Option<usize> {
        self.etapes.iter().position(|e| e.id == id)
    }

    pub fn cgp(&self, id: &str) -> Option<&Cgp> {
        self.rang_cgp.get(id).map(|&(e, i)| &self.etapes[e].cgp[i])
    }

    pub fn etape_du_cgp(&self, id: &str) -> Option<usize> {
        self.rang_cgp.get(id).map(|&(e, _)| e)
    }

    pub fn son(&self, id: &str) -> Option<&Son> {
        self.sons.iter().find(|s| s.id == id)
    }

    pub fn mot(&self, texte: &str) -> Option<&Mot> {
        self.index_mots.get(&texte.to_lowercase()).map(|&i| &self.lexique[i])
    }

    /// Première étape où tous les graphèmes et toutes les formes de syllabe
    /// du mot ont été enseignés.
    pub fn etape_du_mot(&self, mot: &Mot) -> Result<usize, String> {
        let mut etape = 0;
        for g in mot.graphemes() {
            let rang = self
                .etape_du_cgp(&g.cgp)
                .ok_or_else(|| format!("« {} » : graphème jamais enseigné « {} »", mot.texte, g.cgp))?;
            etape = etape.max(rang);
        }
        for structure in self.structures_du_mot(mot) {
            let rang = self
                .etapes
                .iter()
                .position(|e| e.structures.contains(&structure))
                .ok_or_else(|| format!("structure {structure:?} jamais enseignée"))?;
            etape = etape.max(rang);
        }
        Ok(etape)
    }

    fn structures_du_mot(&self, mot: &Mot) -> HashSet<Structure> {
        let mut structures = HashSet::new();
        for syllabe in &mot.syllabes {
            let sonne: Vec<bool> = syllabe
                .iter()
                .filter(|g| !g.muet)
                .map(|g| self.est_voyelle(&g.cgp))
                .collect();
            let attaque = sonne.iter().take_while(|v| !**v).count();
            let coda = sonne.iter().rev().take_while(|v| !**v).count();
            if attaque >= 2 || (coda >= 2 && attaque < sonne.len()) {
                structures.insert(Structure::Ccv);
            }
            if attaque >= 1 && coda >= 1 && attaque < sonne.len() {
                structures.insert(Structure::Cvc);
            }
        }
        structures
    }

    /// Une correspondance est vocalique si son écriture API commence ou finit
    /// par une voyelle ; les contextuelles sont donc classées par leur son.
    fn est_voyelle(&self, cgp: &str) -> bool {
        let Some(c) = self.cgp(cgp) else { return false };
        match c.nature {
            Nature::Voyelle => true,
            Nature::Consonne | Nature::Muette => false,
            Nature::Contextuelle => c
                .son
                .as_deref()
                .and_then(|s| self.son(s))
                .is_some_and(|s| s.api.contains(|l| "aeiouyɛɔəøœɑ".contains(l))),
        }
    }

    /// Les graphèmes que l'enfant connaît une fois l'étape terminée.
    pub fn cgp_connus(&self, etape: usize) -> HashSet<&str> {
        self.etapes[..=etape].iter().flat_map(|e| &e.cgp).map(|c| c.id.as_str()).collect()
    }

    /// Part d'un texte déchiffrable avec ces graphèmes, et le texte avec les
    /// lettres inconnues remplacées par des points, comme dans le guide du
    /// ministère (p. 27). Un mot hors lexique compte comme entièrement inconnu.
    pub fn dechiffrabilite(&self, texte: &str, connus: &HashSet<&str>) -> (f32, String) {
        let (mut total, mut lisibles) = (0u32, 0u32);
        let mut rendu = texte.replace('’', "'");
        let mut depuis = 0;
        for mot in mots_de(texte) {
            let Some(position) = rendu[depuis..].find(&mot).map(|p| p + depuis) else { continue };
            let masque = match self.mot(&mot) {
                Some(connu) => {
                    let mut masque = String::new();
                    for g in connu.graphemes() {
                        total += 1;
                        if connus.contains(g.cgp.as_str()) {
                            lisibles += 1;
                            masque.push_str(&g.graphie);
                        } else {
                            masque.extend(g.graphie.chars().map(|_| '•'));
                        }
                    }
                    masque
                }
                None => {
                    total += mot.chars().count() as u32;
                    mot.chars().map(|_| '•').collect()
                }
            };
            rendu.replace_range(position..position + mot.len(), &masque);
            depuis = position + masque.len();
        }
        let part = if total == 0 { 1.0 } else { lisibles as f32 / total as f32 };
        (part, rendu)
    }

    /// Phrases et devinettes de l'aventure, et phrases du monde bonus.
    pub fn toutes_les_phrases(&self) -> impl Iterator<Item = &Phrase> {
        self.phrases.iter().chain(&self.devinettes).chain(&self.bonus.phrases)
    }

    /// Les petits livres et les grands récits.
    pub fn histoires(&self) -> impl Iterator<Item = &Histoire> {
        self.livres.iter().map(|l| &l.histoire).chain(self.recits.iter().map(|r| &r.histoire))
    }

    /// Toutes les images utilisées, pour vérifier qu'elles existent.
    pub fn images(&self) -> Vec<String> {
        let mut images: Vec<String> = self
            .lexique
            .iter()
            .filter_map(|m| m.image.clone())
            .chain(self.toutes_les_phrases().flat_map(|p| p.options.iter().flatten().cloned()))
            .chain(self.bonus.paires.iter().flatten().map(|m| m.image.clone()))
            .chain(self.livres.iter().map(|l| l.couverture.clone()))
            .chain(self.histoires().flat_map(|h| {
                h.pages.iter().flat_map(|p| &p.images).chain(h.questions.iter().flat_map(|q| &q.reponses)).cloned()
            }))
            .collect();
        images.sort();
        images.dedup();
        images
    }

    /// Nombre de mots jouables par étape, pour repérer les étapes trop maigres.
    pub fn mots_par_etape(&self) -> BTreeMap<usize, usize> {
        let mut compte = BTreeMap::new();
        for &e in &self.etape_des_mots {
            *compte.entry(e).or_insert(0) += 1;
        }
        compte
    }
}

fn memes_mots(a: &str, b: &str) -> bool {
    mots_de(a).iter().map(|m| m.to_lowercase()).eq(mots_de(b).iter().map(|m| m.to_lowercase()))
}

fn lignes(source: &str) -> impl Iterator<Item = &str> {
    source.lines().map(str::trim).filter(|l| !l.is_empty() && !l.starts_with('#'))
}

/// Une page (`texte | images`) ou une question (`? texte | bonne | autre | autre`).
fn lire_ligne(ligne: &str, histoire: &mut Histoire, erreurs: &mut Vec<String>) {
    let (question, ligne) = match ligne.strip_prefix('?') {
        Some(reste) => (true, reste.trim()),
        None => (false, ligne),
    };
    let mut champs = ligne.split('|').map(str::trim);
    let texte = champs.next().unwrap_or_default().to_owned();
    let images: Vec<String> = champs.flat_map(str::split_whitespace).map(code_image).collect();
    if texte.is_empty() || images.is_empty() {
        erreurs.push(format!("« {ligne} » : il faut un texte et des images"));
    } else if question {
        histoire.questions.push(Question { texte, reponses: images });
    } else {
        histoire.pages.push(Page { texte, images });
    }
}

/// Nom de fichier OpenMoji d'un emoji : « ☀️ » donne « 2600 », alors que les
/// séquences composées gardent leur sélecteur (« 1F3F4-200D-2620-FE0F »).
pub fn code_image(emoji: &str) -> String {
    let compose = emoji.contains('\u{200D}') || emoji.contains('\u{20E3}');
    emoji
        .chars()
        .filter(|c| compose || *c != '\u{FE0F}')
        .map(|c| format!("{:04X}", c as u32))
        .collect::<Vec<_>>()
        .join("-")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nomme_les_images_comme_openmoji() {
        assert_eq!(code_image("🐱"), "1F431");
        assert_eq!(code_image("☀️"), "2600");
        assert_eq!(code_image("4️⃣"), "0034-FE0F-20E3");
    }
}
