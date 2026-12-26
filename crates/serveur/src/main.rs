//! Le serveur seul : pour Linux, ou pour jouer depuis une tablette. Un unique
//! exécutable contient le jeu entier. Les réglages sont décrits dans `lib.rs`.

use std::error::Error;

use filou_serveur::ecran::Afficheur;
use filou_serveur::maj::{self, Edition};

fn main() -> Result<(), Box<dyn Error + Send + Sync>> {
    if std::env::args().nth(1).as_deref() == Some("--version") {
        println!("{}", maj::version());
        return Ok(());
    }
    tracing_subscriber::fmt().with_target(false).init();
    if maj::est_lanceur() {
        std::process::exit(maj::lancer(Edition::Serveur, &filou_serveur::donnees("donnees"))?);
    }
    servir()
}

#[tokio::main]
async fn servir() -> Result<(), Box<dyn Error + Send + Sync>> {
    let adresse = filou_serveur::adresse();
    let ecoute = match tokio::net::TcpListener::bind(&adresse).await {
        Ok(ecoute) => ecoute,
        Err(e) => {
            tracing::error!("impossible d'écouter sur {adresse} : {e}. Filou est peut-être déjà lancé.");
            std::process::exit(maj::CODE_ADRESSE);
        }
    };
    // Sans fenêtre : le navigateur a son plein écran, et le serveur n'occupe aucun écran.
    filou_serveur::servir(ecoute, &filou_serveur::donnees("donnees"), Edition::Serveur, Afficheur::default()).await
}
