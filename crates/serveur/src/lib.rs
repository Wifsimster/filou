//! Le jeu entier derrière une adresse : l'API, les sauvegardes et le client
//! embarqué. Deux exécutables s'en servent : `filou-serveur`, seul, et
//! l'application Windows, dans sa fenêtre.
//!
//!   FILOU_ADRESSE   adresse d'écoute (défaut 127.0.0.1:3717 ; 0.0.0.0:3717
//!                   pour jouer depuis une tablette du réseau de la maison)
//!   FILOU_DONNEES   dossier des sauvegardes
//!   FILOU_MAJ       « non » pour ne jamais se mettre à jour, ou l'adresse d'une
//!                   copie des publications GitHub (pour les essais)

mod api;
mod aventure;
mod base;
pub mod ecran;
pub mod maj;

use std::error::Error;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use axum::Router;
use axum::extract::{Request, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, Uri, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use filou_lecture::Contenu;
use filou_lecture::epreuve::Compositeur;
use rust_embed::RustEmbed;
use tokio::net::TcpListener;
use tower_http::compression::CompressionLayer;
use tower_http::compression::predicate::{DefaultPredicate, NotForContentType, Predicate};

use crate::api::Jeu;
use crate::base::Base;
use crate::ecran::Afficheur;
use crate::maj::Edition;

#[derive(RustEmbed)]
#[folder = "../../client/dist"]
#[allow_missing = true]
struct Client;

/// Rien ne sort de la maison : le navigateur refuse toute adresse extérieure.
const CSP: &str = "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob: data:; \
    style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' blob: data:; \
    worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

fn application(jeu: Arc<Jeu>) -> Router {
    let compressible = DefaultPredicate::new().and(NotForContentType::const_new("audio/"));
    Router::new()
        .nest("/api", api::routes(jeu.clone()).layer(middleware::from_fn(refuser_les_autres_sites)))
        .fallback(fichier)
        .layer(middleware::from_fn_with_state(jeu, noter_visite))
        .layer(middleware::from_fn(entetes))
        .layer(CompressionLayer::new().compress_when(compressible))
}

/// Un site ouvert dans un autre onglet n'a pas à toucher aux progrès. Le navigateur dit
/// d'où vient chaque demande, sauf en `http://` depuis une tablette.
async fn refuser_les_autres_sites(requete: Request, suite: Next) -> Response {
    let origine = requete.headers().get("sec-fetch-site");
    if origine.is_some_and(|o| o != "same-origin" && o != "none") {
        return StatusCode::FORBIDDEN.into_response();
    }
    suite.run(requete).await
}

/// Toute demande dit que quelqu'un est là, sauf celle de la version : une page
/// oubliée sur l'écran titre la répète toute seule.
async fn noter_visite(State(jeu): State<Arc<Jeu>>, requete: Request, suite: Next) -> Response {
    if requete.uri().path() != "/api/version" {
        jeu.veille.noter_visite();
    }
    suite.run(requete).await
}

async fn entetes(requete: Request, suite: Next) -> Response {
    let mut reponse = suite.run(requete).await;
    let h = reponse.headers_mut();
    h.insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static(CSP));
    h.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    h.insert(header::REFERRER_POLICY, HeaderValue::from_static("no-referrer"));
    reponse
}

async fn fichier(uri: Uri, demande: HeaderMap) -> Response {
    let chemin = uri.path().trim_start_matches('/');
    let chemin = if chemin.is_empty() { "index.html" } else { chemin };
    let Some(contenu) = Client::get(chemin) else {
        return (StatusCode::NOT_FOUND, "introuvable").into_response();
    };
    // Les fichiers de /assets portent une empreinte dans leur nom.
    let cache = match chemin.split('/').next() {
        Some("assets") => "public, max-age=31536000, immutable",
        Some("voix") => "public, max-age=86400",
        // Un dessin ou un modèle corrigé garde son nom : la tablette demande
        // s'il a changé, et ne le recharge que dans ce cas.
        _ => "no-cache",
    };
    let marque: String = contenu.metadata.sha256_hash()[..8].iter().map(|o| format!("{o:02x}")).collect();
    let marque = format!("W/\"{marque}\"");
    let connue = demande.get(header::IF_NONE_MATCH).is_some_and(|m| m.as_bytes() == marque.as_bytes());
    let mime = mime_guess::from_path(chemin).first_or_octet_stream();
    let entetes = [(header::CONTENT_TYPE, mime.as_ref()), (header::CACHE_CONTROL, cache), (header::ETAG, &marque)];
    if connue { (StatusCode::NOT_MODIFIED, entetes).into_response() } else { (entetes, contenu.data).into_response() }
}

fn charger_contenu() -> Result<&'static Contenu, String> {
    let contenu = filou_lecture::contenu_cp().map_err(|e| format!("contenu invalide :\n{}", e.join("\n")))?;
    // Un seul contenu, vivant aussi longtemps que le serveur.
    Ok(Box::leak(Box::new(contenu)))
}

pub fn adresse() -> String {
    std::env::var("FILOU_ADRESSE").unwrap_or_else(|_| "127.0.0.1:3717".into())
}

pub fn donnees(habituelles: impl Into<PathBuf>) -> PathBuf {
    std::env::var_os("FILOU_DONNEES").map_or_else(|| habituelles.into(), PathBuf::from)
}

/// Répond aux demandes jusqu'à l'arrêt. `afficheur` est la fenêtre de l'application,
/// quand il y en a une : elle seule sait occuper l'écran.
pub async fn servir(
    ecoute: TcpListener,
    donnees: &Path,
    edition: Edition,
    afficheur: Afficheur,
) -> Result<(), Box<dyn Error + Send + Sync>> {
    let dossier_sons = donnees.join("sons");
    std::fs::create_dir_all(&dossier_sons)?;

    let contenu = charger_contenu()?;
    let jeu = Arc::new(Jeu {
        contenu,
        compositeur: Compositeur::new(contenu),
        base: Mutex::new(Base::ouvrir(&donnees.join(base::FICHIER))?),
        dossier_sons,
        veille: Default::default(),
        edition,
        afficheur,
    });

    tracing::info!("Filou {} est prêt : http://{}", maj::version(), ecoute.local_addr()?);
    maj::accompagner(&jeu, edition, donnees);
    axum::serve(ecoute, application(jeu)).with_graceful_shutdown(arret()).await?;
    Ok(())
}

async fn arret() {
    if tokio::signal::ctrl_c().await.is_err() {
        // Pas de console (service, conteneur) : le système arrêtera le processus.
        std::future::pending::<()>().await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::Body;
    use http_body_util::BodyExt;
    use serde_json::{Value, json};
    use tower::ServiceExt;

    fn jeu_de_test(nom: &str) -> Router {
        let contenu = charger_contenu().unwrap();
        let dossier_sons = std::env::temp_dir().join(format!("filou-test-{}-{nom}", std::process::id()));
        std::fs::create_dir_all(&dossier_sons).unwrap();
        application(Arc::new(Jeu {
            contenu,
            compositeur: Compositeur::new(contenu),
            base: Mutex::new(Base::en_memoire().unwrap()),
            dossier_sons,
            veille: Default::default(),
            edition: Edition::Serveur,
            afficheur: Afficheur::default(),
        }))
    }

    async fn appeler(app: &Router, methode: &str, chemin: &str, corps: Option<Value>) -> (StatusCode, Value) {
        let requete = Request::builder()
            .method(methode)
            .uri(chemin)
            .header(header::CONTENT_TYPE, "application/json")
            .body(corps.map_or_else(Body::empty, |c| Body::from(c.to_string())))
            .unwrap();
        let reponse = app.clone().oneshot(requete).await.unwrap();
        let statut = reponse.status();
        let octets = reponse.into_body().collect().await.unwrap().to_bytes();
        (statut, serde_json::from_slice(&octets).unwrap_or(Value::Null))
    }

    #[tokio::test]
    async fn un_autre_site_ne_touche_pas_aux_progres() {
        let app = jeu_de_test("sites");
        for (origine, chemin, refuse) in [
            ("cross-site", "/api/enfants", true),
            ("same-site", "/api/enfants", true),
            ("same-origin", "/api/enfants", false),
            // Un lien vers le jeu, depuis n'importe où, l'ouvre.
            ("cross-site", "/", false),
        ] {
            let requete = Request::builder().uri(chemin).header("sec-fetch-site", origine).body(Body::empty()).unwrap();
            let statut = app.clone().oneshot(requete).await.unwrap().status();
            assert_eq!(statut == StatusCode::FORBIDDEN, refuse, "{origine} {chemin}");
        }
    }

    fn zoe() -> Option<Value> {
        Some(json!({"prenom": " Zoé ", "avatar": "1F98A"}))
    }

    #[tokio::test]
    async fn un_enfant_change_l_allure_de_son_heros() {
        let app = jeu_de_test("allure");
        appeler(&app, "POST", "/api/enfants", zoe()).await;
        let allure = |a: &str| Some(json!({"avatar": a}));
        let (statut, _) = appeler(&app, "PUT", "/api/enfants/1/avatar", allure("perso-2-31045")).await;
        assert_eq!(statut, StatusCode::NO_CONTENT);
        let (statut, _) = appeler(&app, "PUT", "/api/enfants/1/avatar", allure("../x")).await;
        assert_eq!(statut, StatusCode::BAD_REQUEST);
        let (statut, _) = appeler(&app, "PUT", "/api/enfants/9/avatar", allure("prune")).await;
        assert_eq!(statut, StatusCode::NOT_FOUND);
        let (_, aventure) = appeler(&app, "GET", "/api/enfants/1/aventure", None).await;
        assert_eq!(aventure["enfant"]["avatar"], "perso-2-31045");
        assert_eq!(aventure["enfant"]["prenom"], "Zoé");
    }

    #[tokio::test]
    async fn une_partie_du_debut_a_la_deuxieme_quete() {
        let app = jeu_de_test("partie");
        let (statut, enfant) = appeler(&app, "POST", "/api/enfants", zoe()).await;
        assert_eq!((statut, enfant["prenom"].as_str()), (StatusCode::OK, Some("Zoé")));

        let (_, epreuves) = appeler(&app, "GET", "/api/enfants/1/quetes/1-1", None).await;
        assert_eq!(epreuves[0]["genre"], "pierre");
        assert_eq!(epreuves[0]["competences"][0], "cgp:a");

        let ecart = json!({"attendu": "o", "lu": "a"});
        let reponse = json!({"envoi": "x1", "retard": 0, "acquis": ["cgp:a"], "rates": [ecart, ecart]});
        // L'appareil n'a pas su que sa réponse était arrivée : il la renvoie.
        for _ in 0..2 {
            let (statut, _) = appeler(&app, "POST", "/api/enfants/1/reponses", Some(reponse.clone())).await;
            assert_eq!(statut, StatusCode::NO_CONTENT);
        }
        let (statut, _) = appeler(&app, "POST", "/api/enfants/1/quetes/1-1", None).await;
        assert_eq!(statut, StatusCode::NO_CONTENT);

        let (_, aventure) = appeler(&app, "GET", "/api/enfants/1/aventure", None).await;
        let quetes = &aventure["regions"][0]["quetes"];
        assert_eq!(quetes[0]["faite"], true);
        assert_eq!(quetes[1]["ouverte"], true);
        assert_eq!(quetes[2]["ouverte"], false);

        let (_, progres) = appeler(&app, "GET", "/api/enfants/1/progres", None).await;
        assert_eq!(progres["cgp"][0]["reussites"], 1);
        assert_eq!(progres["confusions"][0], json!({"attendu": "o", "lu": "a", "fois": 2}));
        assert_eq!(progres["journees"][0]["epreuves"], 1);
    }

    /// Une tablette hors ligne envoie plus tard : c'est le jour de la lecture qui compte.
    #[tokio::test]
    async fn une_reponse_en_retard_compte_pour_son_jour() {
        let app = jeu_de_test("retard");
        appeler(&app, "POST", "/api/enfants", zoe()).await;
        for (envoi, retard) in [("a", 2 * 86_400), ("b", 0), ("c", -500), ("d", 400 * 86_400)] {
            let reponse = json!({"envoi": envoi, "retard": retard, "acquis": ["cgp:a"], "rates": []});
            let (statut, _) = appeler(&app, "POST", "/api/enfants/1/reponses", Some(reponse)).await;
            assert_eq!(statut, StatusCode::NO_CONTENT);
        }
        let (_, progres) = appeler(&app, "GET", "/api/enfants/1/progres", None).await;
        let epreuves: Vec<_> = progres["journees"].as_array().unwrap().iter().map(|j| j["epreuves"].as_u64().unwrap()).collect();
        assert_eq!(epreuves, [1, 3]);
        // Retrouvé deux jours après : deux niveaux, là où deux réponses d'affilée n'en valent qu'un.
        assert_eq!(progres["cgp"][0]["niveau"], 2);
    }

    /// La page demande la version de temps en temps : cela ne veut pas dire qu'un enfant joue.
    #[tokio::test]
    async fn demander_la_version_n_est_pas_jouer() {
        let dossier = std::env::temp_dir().join(format!("filou-test-{}-version", std::process::id()));
        std::fs::create_dir_all(&dossier).unwrap();
        let contenu = charger_contenu().unwrap();
        let base = Mutex::new(Base::ouvrir(&dossier.join("filou.db")).unwrap());
        let jeu = Arc::new(Jeu {
            contenu,
            compositeur: Compositeur::new(contenu),
            base,
            dossier_sons: dossier.clone(),
            veille: Default::default(),
            edition: Edition::Serveur,
            afficheur: Afficheur::default(),
        });
        let app = application(jeu.clone());
        let (_, version) = appeler(&app, "GET", "/api/version", None).await;
        assert_eq!(version, json!({"version": maj::version(), "prete": null}));
        assert!(jeu.veille.calme());
        // Ouvrir la page suffit : elle ne doit pas recevoir la moitié d'une autre version.
        appeler(&app, "GET", "/", None).await;
        assert!(!jeu.veille.calme());
        appeler(&app, "POST", "/api/enfants", zoe()).await;

        // Les progrès mis à l'abri avant une installation se relisent, même la deuxième fois.
        let copie = dossier.join("copie.db");
        for _ in 0..2 {
            jeu.base().copier(&copie).unwrap();
        }
        assert_eq!(Base::ouvrir(&copie).unwrap().enfants().unwrap()[0].prenom, "Zoé");
    }

    /// Une tablette ne doit pas pouvoir éteindre le serveur de la maison.
    #[tokio::test]
    async fn un_serveur_sans_fenetre_ne_s_arrete_pas() {
        let app = jeu_de_test("arret");
        for chemin in ["/api/arret", "/api/relance"] {
            assert_eq!(appeler(&app, "POST", chemin, None).await.0, StatusCode::BAD_REQUEST);
        }
        let plein = Some(json!({"ecran": "plein-ecran"}));
        assert_eq!(appeler(&app, "PUT", "/api/ecran", plein).await.0, StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn refuse_les_requetes_absurdes() {
        let app = jeu_de_test("absurde");
        let sans_nom = Some(json!({"prenom": "  ", "avatar": "1F98A"}));
        let mauvais_avatar = Some(json!({"prenom": "Zoé", "avatar": "../x"}));
        let cas = [
            ("POST", "/api/enfants", sans_nom, StatusCode::BAD_REQUEST),
            ("POST", "/api/enfants", mauvais_avatar, StatusCode::BAD_REQUEST),
            ("GET", "/api/enfants/9/aventure", None, StatusCode::NOT_FOUND),
            ("POST", "/api/enfants/9/quetes/1-1", None, StatusCode::NOT_FOUND),
            ("GET", "/api/enfants/9/quetes/9-9", None, StatusCode::NOT_FOUND),
            ("GET", "/api/sons/..%2Ffilou.db", None, StatusCode::NOT_FOUND),
            ("GET", "/api/livres/1-1", None, StatusCode::NOT_FOUND),
            ("POST", "/api/enfants/9/livres/1-3", None, StatusCode::NOT_FOUND),
            ("GET", "/api/rien", None, StatusCode::NOT_FOUND),
        ];
        for (methode, chemin, corps, attendu) in cas {
            assert_eq!(appeler(&app, methode, chemin, corps).await.0, attendu, "{methode} {chemin}");
        }
    }

    #[tokio::test]
    async fn la_voix_du_parent_remplace_la_synthese() {
        let app = jeu_de_test("voix");
        assert_eq!(appeler(&app, "GET", "/api/sons/ch", None).await.0, StatusCode::NOT_FOUND);
        let envoyer = async |mime: &'static str| {
            let requete = Request::builder()
                .method("PUT")
                .uri("/api/sons/ch")
                .header(header::CONTENT_TYPE, mime)
                .body(Body::from("son"))
                .unwrap();
            app.clone().oneshot(requete).await.unwrap().status()
        };
        assert_eq!(envoyer("text/html").await, StatusCode::BAD_REQUEST);
        assert_eq!(envoyer("audio/webm;codecs=opus").await, StatusCode::NO_CONTENT);
        assert_eq!(envoyer("audio/mp4").await, StatusCode::NO_CONTENT);

        let requete = Request::builder().uri("/api/sons/ch").body(Body::empty()).unwrap();
        let reponse = app.clone().oneshot(requete).await.unwrap();
        assert_eq!(reponse.headers()[header::CONTENT_TYPE], "audio/mp4");
        assert_eq!(appeler(&app, "DELETE", "/api/sons/ch", None).await.0, StatusCode::NO_CONTENT);
        assert_eq!(appeler(&app, "GET", "/api/sons/ch", None).await.0, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn mesure_la_fluence_en_mots_justes_par_minute() {
        let app = jeu_de_test("fluence");
        appeler(&app, "POST", "/api/enfants", zoe()).await;
        let (_, textes) = appeler(&app, "GET", "/api/fluences", None).await;
        let mots = textes[0]["mots"].as_u64().unwrap();
        let mesure = json!({"titre": textes[0]["titre"], "secondes": 60.0, "erreurs": 2, "prepare": false});
        let (_, score) = appeler(&app, "POST", "/api/enfants/1/fluences", Some(mesure)).await;
        assert_eq!(score["mots_par_minute"].as_u64().unwrap(), mots - 2);
    }

    #[tokio::test]
    async fn chaque_region_a_un_recit_avec_une_bonne_reponse() {
        let app = jeu_de_test("recits");
        for region in ["prairie", "foret", "montagne", "rivage", "nuages", "vent"] {
            let (statut, recit) = appeler(&app, "GET", &format!("/api/recits/{region}"), None).await;
            assert_eq!(statut, StatusCode::OK);
            assert_une_histoire(&recit);
        }
    }

    fn assert_une_histoire(histoire: &Value) {
        let pages = histoire["pages"].as_array().unwrap();
        assert!(pages.iter().all(|p| !p["images"].as_array().unwrap().is_empty() && p["mots"][0]["texte"].is_string()));
        for question in histoire["questions"].as_array().unwrap() {
            let reponses = question["reponses"].as_array().unwrap();
            assert_eq!(reponses.iter().filter(|r| r["juste"] == true).count(), 1, "{question}");
        }
    }

    #[tokio::test]
    async fn une_quete_finie_offre_son_livre() {
        let app = jeu_de_test("livres");
        appeler(&app, "POST", "/api/enfants", zoe()).await;
        let etagere = async || {
            let (_, aventure) = appeler(&app, "GET", "/api/enfants/1/aventure", None).await;
            aventure["livres"][0].clone()
        };
        let livre = etagere().await;
        assert_eq!((&livre["etape"], &livre["ouvert"], &livre["lu"]), (&json!("1-3"), &json!(false), &json!(false)));
        appeler(&app, "POST", "/api/enfants/1/quetes/1-3", None).await;
        assert_eq!(etagere().await["ouvert"], true);

        let titre = livre["titre"].clone();
        let (_, livre) = appeler(&app, "GET", "/api/livres/1-3", None).await;
        assert_eq!(livre["titre"], titre);
        assert_une_histoire(&livre);
        // Relire son livre préféré ne pose pas de problème.
        for _ in 0..2 {
            assert_eq!(appeler(&app, "POST", "/api/enfants/1/livres/1-3", None).await.0, StatusCode::NO_CONTENT);
        }
        assert_eq!(etagere().await["lu"], true);
        let (_, progres) = appeler(&app, "GET", "/api/enfants/1/progres", None).await;
        assert_eq!(progres["livres"].as_array().unwrap().iter().filter(|l| l["lu"] == true).count(), 1);
    }

    /// Une séance se joue sans connaître une lettre, et l'oreille a son propre suivi.
    #[tokio::test]
    async fn la_vallee_du_vent_se_joue_et_se_suit() {
        let app = jeu_de_test("vent");
        appeler(&app, "POST", "/api/enfants", zoe()).await;
        let (_, epreuves) = appeler(&app, "GET", "/api/enfants/1/quetes/v-1", None).await;
        assert_eq!((&epreuves[0]["genre"], &epreuves[0]["son"]), (&json!("bouche"), &json!("ch")));
        assert_eq!(epreuves[1]["competences"], json!(["ecoute:ch"]));

        let ecart = json!({"attendu": "ecoute:ch", "lu": "s"});
        let inconnus = [json!({"attendu": "ecoute:ch", "lu": "wagon"}), json!({"attendu": "ecoute:ou", "lu": "s"})];
        let rates = [ecart.clone(), ecart, inconnus[0].clone(), inconnus[1].clone()];
        let reponse = json!({"envoi": "v", "retard": 0, "acquis": ["ecoute:j", "ecoute:ou"], "rates": rates});
        appeler(&app, "POST", "/api/enfants/1/reponses", Some(reponse)).await;
        assert_eq!(appeler(&app, "POST", "/api/enfants/1/quetes/v-1", None).await.0, StatusCode::NO_CONTENT);
        assert_eq!(appeler(&app, "POST", "/api/enfants/1/recits/vent", None).await.0, StatusCode::NO_CONTENT);

        let (_, aventure) = appeler(&app, "GET", "/api/enfants/1/aventure", None).await;
        let vent = &aventure["bonus"];
        assert_eq!((&vent["quetes"][0]["faite"], &vent["quetes"][1]["ouverte"]), (&json!(true), &json!(true)));
        assert_eq!((&vent["finie"], &aventure["a_revoir"]), (&json!(true), &json!(0)));
        assert_eq!(aventure["regions"].as_array().unwrap().len(), 5);

        let (_, progres) = appeler(&app, "GET", "/api/enfants/1/progres", None).await;
        assert_eq!(progres["confusions"], json!([{"attendu": "ecoute:ch", "lu": "s", "fois": 2}]));
        assert_eq!(progres["oreille"][0], json!({"son": "ch", "reussites": 0, "erreurs": 3, "acquis": false}));
        assert_eq!(progres["oreille"][1]["reussites"], 1);
        assert!(progres["cgp"].as_array().unwrap().iter().all(|c| c["reussites"] == 0 && c["erreurs"] == 0));
    }

    /// Écrire une phrase est suivi comme le reste, pas ignoré en silence.
    #[tokio::test]
    async fn les_trains_comptent_dans_le_suivi() {
        let app = jeu_de_test("trains");
        appeler(&app, "POST", "/api/enfants", zoe()).await;
        for (envoi, competence) in [("a", "ecriture:phrase"), ("b", "comprehension:recit"), ("c", "invente:rien")] {
            let reponse = json!({"envoi": envoi, "retard": 0, "acquis": [competence], "rates": []});
            appeler(&app, "POST", "/api/enfants/1/reponses", Some(reponse)).await;
        }
        let (_, progres) = appeler(&app, "GET", "/api/enfants/1/progres", None).await;
        assert_eq!(progres["journees"][0]["justes"], 2);
    }
}
