//! L'API du jeu.

use std::path::{Path as Chemin, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{SystemTime, UNIX_EPOCH};

use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post, put};
use axum::{Json, Router};
use filou_lecture::contenu::{Fluence, Histoire, Livre, Page, SOUFFLES};
use filou_lecture::epreuve::{
    COMPREHENSION_PHRASE, COMPREHENSION_RECIT, Compositeur, ECOUTE, ECRITURE_PHRASE, MotVu, Reponse, competence_ecoute,
    reponses_a, voix,
};
use filou_lecture::maitrise::competence_cgp;
use filou_lecture::{Contenu, Epreuve, Hasard};
use serde::{Deserialize, Serialize};

use crate::aventure::{self, LivreVu, RegionVue};
use crate::base::{Base, Confusion, Enfant, Journee, MesureFluence, Rate, Resultat as ResultatEpreuve};
use crate::ecran::{Afficheur, Ecran};
use crate::maj::{self, Edition, Veille};

pub struct Jeu {
    pub contenu: &'static Contenu,
    pub compositeur: Compositeur<'static>,
    pub base: Mutex<Base>,
    pub dossier_sons: PathBuf,
    pub veille: Veille,
    pub edition: Edition,
    pub afficheur: Afficheur,
}

impl Jeu {
    /// Une panique pendant une écriture laisse SQLite cohérent (transactions) :
    /// un verrou empoisonné reste utilisable.
    pub fn base(&self) -> MutexGuard<'_, Base> {
        self.base.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

type Partage = State<Arc<Jeu>>;

pub enum Erreur {
    Introuvable,
    Refusee(&'static str),
    Interne(String),
}

impl From<rusqlite::Error> for Erreur {
    fn from(e: rusqlite::Error) -> Self {
        // Écrire pour un enfant supprimé viole la clé étrangère.
        match e.sqlite_error_code() {
            Some(rusqlite::ErrorCode::ConstraintViolation) => Self::Introuvable,
            _ => Self::Interne(e.to_string()),
        }
    }
}

impl From<std::io::Error> for Erreur {
    fn from(e: std::io::Error) -> Self {
        Self::Interne(e.to_string())
    }
}

impl IntoResponse for Erreur {
    fn into_response(self) -> Response {
        match self {
            Self::Introuvable => (StatusCode::NOT_FOUND, "introuvable").into_response(),
            Self::Refusee(raison) => (StatusCode::BAD_REQUEST, raison).into_response(),
            Self::Interne(detail) => {
                tracing::error!("{detail}");
                (StatusCode::INTERNAL_SERVER_ERROR, "erreur du serveur").into_response()
            }
        }
    }
}

type Resultat<T> = Result<Json<T>, Erreur>;
type Fait = Result<StatusCode, Erreur>;

pub fn routes(jeu: Arc<Jeu>) -> Router {
    Router::new()
        .route("/enfants", get(enfants).post(creer_enfant))
        .route("/enfants/{id}", delete(supprimer_enfant))
        .route("/enfants/{id}/avatar", put(habiller))
        .route("/enfants/{id}/aventure", get(aventure))
        .route("/enfants/{id}/quetes/{etape}", get(quete).post(finir_quete))
        .route("/enfants/{id}/promenade", get(promenade))
        .route("/enfants/{id}/reponses", post(repondre))
        .route("/enfants/{id}/recits/{region}", post(finir_recit))
        .route("/enfants/{id}/livres/{etape}", post(finir_livre))
        .route("/enfants/{id}/progres", get(progres))
        .route("/enfants/{id}/vus", put(noter_vus))
        .route("/enfants/{id}/fluences", post(mesurer_fluence))
        .route("/recits/{region}", get(recit))
        .route("/livres/{etape}", get(livre))
        .route("/fluences", get(fluences))
        .route("/sons", get(sons))
        .route("/sons/{id}", get(ecouter_son).put(enregistrer_son).delete(effacer_son))
        .route("/version", get(version))
        .route("/relance", post(relancer))
        .route("/arret", post(arreter))
        .route("/ecran", put(occuper_l_ecran))
        .fallback(|| async { Erreur::Introuvable })
        .with_state(jeu)
}

#[derive(Serialize)]
struct Version {
    version: &'static str,
    /// Celle qui s'installera entre deux parties.
    prete: Option<String>,
}

async fn version(State(jeu): Partage) -> Json<Version> {
    Json(Version { version: maj::version(), prete: jeu.veille.prete() })
}

/// Seule la fenêtre se ferme ou se relance : un serveur sert peut-être une tablette.
fn dans_la_fenetre(jeu: &Jeu) -> Result<(), Erreur> {
    if jeu.edition == Edition::Application { Ok(()) } else { Err(Erreur::Refusee("ce serveur n'a pas de fenêtre")) }
}

async fn relancer(State(jeu): Partage) -> Fait {
    dans_la_fenetre(&jeu)?;
    if jeu.veille.demander_la_relance() { Ok(StatusCode::ACCEPTED) } else { Err(Erreur::Refusee("aucune version prête")) }
}

async fn arreter(State(jeu): Partage) -> Fait {
    dans_la_fenetre(&jeu)?;
    maj::arreter(jeu);
    Ok(StatusCode::ACCEPTED)
}

#[derive(Deserialize)]
struct Place {
    ecran: Ecran,
}

/// Le parent choisit la place du jeu dans les réglages. Un navigateur a son propre
/// plein écran : cette demande n'est que pour la fenêtre.
async fn occuper_l_ecran(State(jeu): Partage, Json(place): Json<Place>) -> Fait {
    dans_la_fenetre(&jeu)?;
    jeu.afficheur.regler(place.ecran).map_err(Erreur::Interne)?;
    Ok(StatusCode::NO_CONTENT)
}

fn maintenant() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64)
}

fn hasard() -> Hasard {
    Hasard::new(SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos() as u64))
}

// ───────────────────────── Enfants ─────────────────────────

async fn enfants(State(jeu): Partage) -> Resultat<Vec<Enfant>> {
    Ok(Json(jeu.base().enfants()?))
}

#[derive(Deserialize)]
struct NouvelEnfant {
    prenom: String,
    avatar: String,
}

async fn creer_enfant(State(jeu): Partage, Json(nouveau): Json<NouvelEnfant>) -> Resultat<Enfant> {
    let prenom = nouveau.prenom.trim();
    if prenom.is_empty() || prenom.chars().count() > 20 {
        return Err(Erreur::Refusee("le prénom doit faire entre 1 et 20 lettres"));
    }
    avatar_valide(&nouveau.avatar)?;
    Ok(Json(jeu.base().creer_enfant(prenom, &nouveau.avatar)?))
}

/// Le client seul sait dessiner un héros : le serveur vérifie la forme du code.
fn avatar_valide(avatar: &str) -> Result<(), Erreur> {
    let code_valide = |c: char| c.is_ascii_alphanumeric() || c == '-';
    if avatar.is_empty() || avatar.len() > 30 || !avatar.chars().all(code_valide) {
        return Err(Erreur::Refusee("avatar inconnu"));
    }
    Ok(())
}

#[derive(Deserialize)]
struct Allure {
    avatar: String,
}

async fn habiller(State(jeu): Partage, Path(id): Path<i64>, Json(allure): Json<Allure>) -> Fait {
    avatar_valide(&allure.avatar)?;
    if jeu.base().habiller(id, &allure.avatar)? { Ok(StatusCode::NO_CONTENT) } else { Err(Erreur::Introuvable) }
}

async fn supprimer_enfant(State(jeu): Partage, Path(id): Path<i64>) -> Fait {
    if jeu.base().supprimer_enfant(id)? { Ok(StatusCode::NO_CONTENT) } else { Err(Erreur::Introuvable) }
}

// ───────────────────────── Aventure ─────────────────────────

#[derive(Serialize)]
struct Aventure {
    enfant: Enfant,
    niveau: String,
    regions: Vec<RegionVue>,
    /// La vallée du vent, à côté de l'aventure : elle ne la bloque jamais.
    bonus: RegionVue,
    livres: Vec<LivreVu>,
    /// Combien de sons méritent une promenade de révision.
    a_revoir: usize,
}

fn regions_de(jeu: &Jeu, base: &Base, id: i64) -> Result<Vec<RegionVue>, Erreur> {
    let c = jeu.contenu;
    Ok(aventure::regions(
        c,
        &base.quetes_faites(id, &c.niveau)?,
        &base.recits_lus(id, &c.niveau)?,
        &base.vus_en_classe(id)?,
    ))
}

fn bonus_de(jeu: &Jeu, base: &Base, id: i64) -> Result<RegionVue, Erreur> {
    let c = jeu.contenu;
    Ok(aventure::bonus(
        c,
        &base.quetes_faites(id, &c.niveau)?,
        &base.recits_lus(id, &c.niveau)?,
        &base.vus_en_classe(id)?,
    ))
}

fn livres_de(jeu: &Jeu, base: &Base, id: i64) -> Result<Vec<LivreVu>, Erreur> {
    let c = jeu.contenu;
    Ok(aventure::livres(
        c,
        &base.quetes_faites(id, &c.niveau)?,
        &base.livres_lus(id, &c.niveau)?,
        &base.vus_en_classe(id)?,
    ))
}

async fn aventure(State(jeu): Partage, Path(id): Path<i64>) -> Resultat<Aventure> {
    let base = jeu.base();
    let enfant = base.enfant(id)?.ok_or(Erreur::Introuvable)?;
    let regions = regions_de(&jeu, &base, id)?;
    let bonus = bonus_de(&jeu, &base, id)?;
    let livres = livres_de(&jeu, &base, id)?;
    let carnet = base.carnet(id)?;
    let a_revoir = carnet.a_revoir(maintenant()).iter().filter(|c| c.starts_with("cgp:")).count();
    Ok(Json(Aventure { enfant, niveau: jeu.contenu.nom.clone(), regions, bonus, livres, a_revoir }))
}

#[derive(Serialize)]
struct EpreuveVue {
    #[serde(flatten)]
    epreuve: Epreuve,
    competences: Vec<String>,
}

fn vues(epreuves: Vec<Epreuve>) -> Vec<EpreuveVue> {
    epreuves
        .into_iter()
        .map(|epreuve| EpreuveVue { competences: epreuve.competences(), epreuve })
        .collect()
}

async fn quete(State(jeu): Partage, Path((id, etape)): Path<(i64, String)>) -> Resultat<Vec<EpreuveVue>> {
    let c = jeu.contenu;
    if let Some(seance) = c.bonus.seance(&etape) {
        let lues = {
            let base = jeu.base();
            aventure::etapes_lues(c, &base.quetes_faites(id, &c.niveau)?, &base.vus_en_classe(id)?)
        };
        return Ok(Json(vues(jeu.compositeur.seance(seance, lues, &mut hasard()))));
    }
    let rang = c.rang_etape(&etape).ok_or(Erreur::Introuvable)?;
    let carnet = jeu.base().carnet(id)?;
    Ok(Json(vues(jeu.compositeur.quete(rang, &carnet, maintenant(), &mut hasard()))))
}

async fn finir_quete(State(jeu): Partage, Path((id, etape)): Path<(i64, String)>) -> Fait {
    if jeu.contenu.bonus.seance(&etape).is_none() {
        jeu.contenu.rang_etape(&etape).ok_or(Erreur::Introuvable)?;
    }
    jeu.base().finir_quete(id, &jeu.contenu.niveau, &etape)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn promenade(State(jeu): Partage, Path(id): Path<i64>) -> Resultat<Vec<EpreuveVue>> {
    let (carnet, derniere) = {
        let base = jeu.base();
        let regions = regions_de(&jeu, &base, id)?;
        (base.carnet(id)?, aventure::derniere_etape_ouverte(jeu.contenu, &regions))
    };
    Ok(Json(vues(jeu.compositeur.promenade(derniere, &carnet, maintenant(), &mut hasard()))))
}

/// Au-delà, c'est l'horloge de l'appareil qui a sauté.
const RETARD_MAXIMAL: i64 = 30 * 86_400;

#[derive(Deserialize)]
struct Resultats {
    envoi: String,
    acquis: Vec<String>,
    rates: Vec<EcartRecu>,
    /// Secondes écoulées depuis la réponse, mesurées par l'appareil : une
    /// tablette hors ligne peut l'envoyer le lendemain.
    retard: i64,
}

#[derive(Deserialize)]
struct EcartRecu {
    /// Une correspondance (« s=z ») ou une compétence entière (« comprehension:phrase »).
    attendu: String,
    lu: Option<String>,
}

async fn repondre(State(jeu): Partage, Path(id): Path<i64>, Json(r): Json<Resultats>) -> Fait {
    let son = |c: &str| SOUFFLES.contains(&c);
    let connue = |c: &str| match (c.strip_prefix("cgp:"), c.strip_prefix(ECOUTE)) {
        (Some(cgp), _) => jeu.contenu.cgp(cgp).is_some(),
        (_, Some(s)) => son(s),
        _ => [COMPREHENSION_PHRASE, COMPREHENSION_RECIT, ECRITURE_PHRASE].contains(&c),
    };
    let acquis: Vec<String> = r.acquis.into_iter().filter(|c| connue(c)).collect();
    let rates: Vec<Rate> = r
        .rates
        .into_iter()
        .map(|x| match jeu.contenu.cgp(&x.attendu) {
            Some(_) => (competence_cgp(&x.attendu), x.lu.filter(|l| jeu.contenu.cgp(l).is_some())),
            // À l'oreille, on confond des sons, pas des graphies.
            None if x.attendu.starts_with(ECOUTE) => (x.attendu, x.lu.filter(|l| son(l))),
            None => (x.attendu, None),
        })
        .filter(|(c, _)| connue(c))
        .collect();
    let retard = if (0..=RETARD_MAXIMAL).contains(&r.retard) { r.retard } else { 0 };
    let quand = maintenant() - retard;
    jeu.base().repondre(id, &ResultatEpreuve { envoi: r.envoi, acquis, rates, quand })?;
    Ok(StatusCode::NO_CONTENT)
}

// ───────────────────────── Récits et livres ─────────────────────────

#[derive(Serialize)]
struct PageVue {
    texte: String,
    voix: String,
    mots: Vec<MotVu>,
    /// Le dessin, à ne montrer qu'une fois la page lue.
    images: Vec<String>,
}

#[derive(Serialize)]
struct QuestionVue {
    texte: String,
    reponses: Vec<Reponse<String>>,
}

#[derive(Serialize)]
struct HistoireVue {
    pages: Vec<PageVue>,
    questions: Vec<QuestionVue>,
}

fn histoire_vue(jeu: &Jeu, histoire: &Histoire) -> HistoireVue {
    let page = |p: &Page| PageVue {
        texte: p.texte.clone(),
        voix: voix(&p.texte),
        mots: jeu.compositeur.vues_du_texte(&p.texte),
        images: p.images.clone(),
    };
    let mut hasard = hasard();
    HistoireVue {
        pages: histoire.pages.iter().map(page).collect(),
        questions: histoire
            .questions
            .iter()
            .map(|q| QuestionVue { texte: q.texte.clone(), reponses: reponses_a(q, &mut hasard) })
            .collect(),
    }
}

#[derive(Serialize)]
struct RecitVu {
    intro: String,
    fin: String,
    #[serde(flatten)]
    histoire: HistoireVue,
}

async fn recit(State(jeu): Partage, Path(region): Path<String>) -> Resultat<RecitVu> {
    let r = jeu.contenu.recits.iter().find(|r| r.region == region).ok_or(Erreur::Introuvable)?;
    let histoire = histoire_vue(&jeu, &r.histoire);
    Ok(Json(RecitVu { intro: r.intro.clone(), fin: r.fin.clone(), histoire }))
}

#[derive(Serialize)]
struct LivreOuvert {
    titre: String,
    couverture: String,
    #[serde(flatten)]
    histoire: HistoireVue,
}

fn livre_de<'a>(jeu: &'a Jeu, etape: &str) -> Result<&'a Livre, Erreur> {
    let rang = jeu.contenu.rang_etape(etape).ok_or(Erreur::Introuvable)?;
    jeu.contenu.livres.iter().find(|l| l.etape == rang).ok_or(Erreur::Introuvable)
}

async fn livre(State(jeu): Partage, Path(etape): Path<String>) -> Resultat<LivreOuvert> {
    let l = livre_de(&jeu, &etape)?;
    let histoire = histoire_vue(&jeu, &l.histoire);
    Ok(Json(LivreOuvert { titre: l.titre.clone(), couverture: l.couverture.clone(), histoire }))
}

async fn finir_livre(State(jeu): Partage, Path((id, etape)): Path<(i64, String)>) -> Fait {
    livre_de(&jeu, &etape)?;
    jeu.base().finir_livre(id, &jeu.contenu.niveau, &etape)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn finir_recit(State(jeu): Partage, Path((id, region)): Path<(i64, String)>) -> Fait {
    // Une région se termine par son récit, celle du bonus comme les autres.
    if !jeu.contenu.recits.iter().any(|r| r.region == region) {
        return Err(Erreur::Introuvable);
    }
    jeu.base().finir_recit(id, &jeu.contenu.niveau, &region)?;
    Ok(StatusCode::NO_CONTENT)
}

// ───────────────────────── Espace parent ─────────────────────────

#[derive(Serialize)]
struct CgpProgres {
    cgp: String,
    graphie: String,
    son: Option<String>,
    exemple: String,
    region: String,
    niveau: u8,
    reussites: u32,
    erreurs: u32,
    acquis: bool,
    vu: bool,
}

/// Un son distingué à l'oreille, dans la vallée du vent.
#[derive(Serialize)]
struct OreilleProgres {
    son: &'static str,
    reussites: u32,
    erreurs: u32,
    acquis: bool,
}

#[derive(Serialize)]
struct Progres {
    enfant: Enfant,
    cgp: Vec<CgpProgres>,
    oreille: Vec<OreilleProgres>,
    confusions: Vec<Confusion>,
    journees: Vec<Journee>,
    fluences: Vec<MesureFluence>,
    livres: Vec<LivreVu>,
}

async fn progres(State(jeu): Partage, Path(id): Path<i64>) -> Resultat<Progres> {
    let base = jeu.base();
    let enfant = base.enfant(id)?.ok_or(Erreur::Introuvable)?;
    let carnet = base.carnet(id)?;
    let vus = base.vus_en_classe(id)?;
    let cgp = jeu
        .contenu
        .etapes
        .iter()
        .flat_map(|e| e.cgp.iter().map(move |c| (e, c)))
        .map(|(e, c)| {
            let suivi = carnet.0.get(&competence_cgp(&c.id)).cloned().unwrap_or_default();
            CgpProgres {
                cgp: c.id.clone(),
                graphie: c.graphie().to_owned(),
                son: c.son.clone(),
                exemple: c.mot.clone(),
                region: e.region.clone(),
                niveau: suivi.niveau,
                reussites: suivi.reussites,
                erreurs: suivi.erreurs,
                acquis: suivi.acquis(),
                vu: vus.contains(&c.id),
            }
        })
        .collect();
    let oreille = SOUFFLES
        .iter()
        .map(|son| {
            let suivi = carnet.0.get(&competence_ecoute(son)).cloned().unwrap_or_default();
            OreilleProgres { son, reussites: suivi.reussites, erreurs: suivi.erreurs, acquis: suivi.acquis() }
        })
        .collect();
    let mut confusions = base.confusions(id)?;
    for c in &mut confusions {
        c.attendu = c.attendu.trim_start_matches("cgp:").to_owned();
    }
    let livres = livres_de(&jeu, &base, id)?;
    let (journees, fluences) = (base.journees(id)?, base.fluences(id)?);
    Ok(Json(Progres { enfant, cgp, oreille, confusions, journees, fluences, livres }))
}

#[derive(Deserialize)]
struct Vus {
    cgp: Vec<String>,
}

async fn noter_vus(State(jeu): Partage, Path(id): Path<i64>, Json(vus): Json<Vus>) -> Fait {
    if vus.cgp.iter().any(|c| jeu.contenu.cgp(c).is_none()) {
        return Err(Erreur::Refusee("son inconnu"));
    }
    jeu.base().noter_vus(id, &vus.cgp)?;
    Ok(StatusCode::NO_CONTENT)
}

/// Les mots séparés par une espace : « l'ourson » est un seul mot lu, comme
/// dans les évaluations de fluence.
fn compter_mots(texte: &str) -> usize {
    texte.split_whitespace().filter(|m| m.chars().any(char::is_alphabetic)).count()
}

#[derive(Serialize)]
struct FluenceVue {
    #[serde(flatten)]
    texte: &'static Fluence,
    mots: usize,
}

async fn fluences(State(jeu): Partage) -> Json<Vec<FluenceVue>> {
    let contenu = jeu.contenu;
    Json(contenu.fluences.iter().map(|f| FluenceVue { texte: f, mots: compter_mots(&f.texte) }).collect())
}

#[derive(Deserialize)]
struct Mesure {
    titre: String,
    secondes: f32,
    erreurs: usize,
    prepare: bool,
}

#[derive(Serialize)]
struct Score {
    mots_par_minute: u32,
}

async fn mesurer_fluence(State(jeu): Partage, Path(id): Path<i64>, Json(m): Json<Mesure>) -> Resultat<Score> {
    let texte = jeu.contenu.fluences.iter().find(|f| f.titre == m.titre).ok_or(Erreur::Introuvable)?;
    if !(5.0..=1800.0).contains(&m.secondes) {
        return Err(Erreur::Refusee("durée impossible"));
    }
    let justes = compter_mots(&texte.texte).saturating_sub(m.erreurs) as f32;
    let mots_par_minute = (justes * 60.0 / m.secondes).round() as u32;
    jeu.base().mesurer_fluence(id, &texte.titre, mots_par_minute, m.prepare)?;
    Ok(Json(Score { mots_par_minute }))
}

// ───────────────────────── Sons isolés ─────────────────────────

/// Formats produits par l'enregistreur des navigateurs.
const FORMATS: [(&str, &str); 5] = [
    ("audio/webm", "webm"),
    ("audio/mp4", "m4a"),
    ("audio/ogg", "ogg"),
    ("audio/mpeg", "mp3"),
    ("audio/wav", "wav"),
];

fn enregistrement(dossier: &Chemin, id: &str) -> Option<(PathBuf, &'static str)> {
    FORMATS
        .iter()
        .map(|(mime, ext)| (dossier.join(format!("{id}.{ext}")), *mime))
        .find(|(chemin, _)| chemin.is_file())
}

#[derive(Serialize)]
struct SonVu {
    id: &'static str,
    conseil: &'static str,
    enregistre: bool,
}

async fn sons(State(jeu): Partage) -> Json<Vec<SonVu>> {
    let contenu = jeu.contenu;
    Json(
        contenu
            .sons
            .iter()
            .map(|s| SonVu {
                id: &s.id,
                conseil: &s.conseil,
                enregistre: enregistrement(&jeu.dossier_sons, &s.id).is_some(),
            })
            .collect(),
    )
}

/// La voix du parent. Sans enregistrement, le client joue la voix de synthèse.
async fn ecouter_son(State(jeu): Partage, Path(id): Path<String>) -> Result<Response, Erreur> {
    // L'identifiant vient de la liste des sons : aucun chemin ne peut s'y glisser.
    let son = jeu.contenu.son(&id).ok_or(Erreur::Introuvable)?;
    let (chemin, mime) = enregistrement(&jeu.dossier_sons, &son.id).ok_or(Erreur::Introuvable)?;
    let octets = std::fs::read(chemin)?;
    Ok(([(header::CONTENT_TYPE, mime), (header::CACHE_CONTROL, "no-cache")], octets).into_response())
}

async fn enregistrer_son(
    State(jeu): Partage,
    Path(id): Path<String>,
    entetes: HeaderMap,
    octets: Bytes,
) -> Fait {
    let son = jeu.contenu.son(&id).ok_or(Erreur::Introuvable)?;
    let mime = entetes.get(header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).unwrap_or_default();
    let (_, ext) = FORMATS
        .iter()
        .find(|(m, _)| mime.starts_with(m))
        .ok_or(Erreur::Refusee("format audio non pris en charge"))?;
    if octets.is_empty() {
        return Err(Erreur::Refusee("enregistrement vide"));
    }
    while let Some((ancien, _)) = enregistrement(&jeu.dossier_sons, &son.id) {
        std::fs::remove_file(ancien)?;
    }
    std::fs::write(jeu.dossier_sons.join(format!("{}.{ext}", son.id)), octets)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn effacer_son(State(jeu): Partage, Path(id): Path<String>) -> Fait {
    let son = jeu.contenu.son(&id).ok_or(Erreur::Introuvable)?;
    let (chemin, _) = enregistrement(&jeu.dossier_sons, &son.id).ok_or(Erreur::Introuvable)?;
    std::fs::remove_file(chemin)?;
    Ok(StatusCode::NO_CONTENT)
}
