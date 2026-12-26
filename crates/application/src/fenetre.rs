use std::error::Error;
use std::fs::{self, File, TryLockError};
use std::io;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::path::{Path, PathBuf};
use std::time::Duration;
use std::{env, panic, process, ptr, thread};

use filou_serveur::ecran::{Afficheur, Ecran};
use filou_serveur::maj::{self, Edition};
use tauri::webview::{Color, PermissionKind, PermissionResponse};
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tokio::net::TcpListener;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    FindWindowW, IsIconic, MB_ICONERROR, MessageBoxW, SW_RESTORE, SetForegroundWindow, ShowWindow,
};

/// Le nom que Windows donne à cette sorte de fenêtre, et à aucune autre.
const FENETRE: &str = "fr.wifsimster.filou";
/// La seule fenêtre du jeu, telle que Tauri la retrouve.
const JEU: &str = "jeu";
/// Le papier du jeu, avant que la page ne s'affiche.
const PAPIER: Color = Color(251, 245, 230, 255);

pub fn main() {
    if env::args().nth(1).as_deref() == Some("--version") {
        println!("{}", maj::version());
        return;
    }
    let premier = !maj::sous_lanceur();
    let dossier = dossier();
    let fin = demarrer(&dossier, premier).unwrap_or_else(|e| {
        tracing::error!("{e}");
        1
    });
    if premier && fin != 0 {
        prevenir(&format!("Filou s'est arrêté à cause d'une erreur.\n\nLe détail est dans {}", journal(&dossier).display()));
    }
    process::exit(fin);
}

fn demarrer(dossier: &Path, premier: bool) -> Result<i32, Box<dyn Error>> {
    fs::create_dir_all(dossier)?;
    let _verrou = if premier {
        let Some(verrou) = seul(dossier)? else { return Ok(0) };
        let _ = fs::remove_file(journal(dossier));
        Some(verrou)
    } else {
        None
    };
    noter_dans(&journal(dossier))?;
    let donnees = filou_serveur::donnees(dossier.join("donnees"));
    if maj::est_lanceur() {
        return Ok(maj::lancer(Edition::Application, &donnees)?);
    }
    jouer(dossier, donnees)?;
    Ok(0)
}

/// Un seul Filou à la fois : deux lanceurs installeraient ensemble la même version.
/// Cliquer encore sur l'icône ramène la fenêtre ouverte, dès qu'elle existe.
/// Ne plus changer le nom du verrou : l'ancien lanceur le tient encore quand l'icône
/// ouvre déjà la version suivante.
fn seul(dossier: &Path) -> io::Result<Option<File>> {
    let verrou = File::options().create(true).write(true).truncate(false).open(dossier.join("verrou"))?;
    for _ in 0..50 {
        match verrou.try_lock() {
            Ok(()) => return Ok(Some(verrou)),
            Err(TryLockError::Error(e)) => return Err(e),
            Err(TryLockError::WouldBlock) if ramener_la_fenetre() => break,
            Err(TryLockError::WouldBlock) => {}
        }
        thread::sleep(Duration::from_millis(200));
    }
    Ok(None)
}

fn ramener_la_fenetre() -> bool {
    // SAFETY: un texte terminé par zéro, vivant pendant l'appel ; Windows accepte
    // sans dommage une fenêtre qui vient de se fermer.
    unsafe {
        let fenetre = FindWindowW(texte(FENETRE).as_ptr(), ptr::null());
        if fenetre.is_null() {
            return false;
        }
        if IsIconic(fenetre) != 0 {
            ShowWindow(fenetre, SW_RESTORE);
        }
        SetForegroundWindow(fenetre);
    }
    true
}

/// Où tout ranger. Compilé à la main, le jeu reste dans le dossier courant : il ne
/// doit pas toucher aux vraies sauvegardes de la maison.
fn dossier() -> PathBuf {
    let maison = env::var_os("LOCALAPPDATA").filter(|_| maj::version() != "dev");
    maison.map_or_else(|| "donnees/application".into(), |d| Path::new(&d).join("Filou"))
}

/// Une application sans console n'a nulle part où écrire : elle tient un journal.
fn journal(dossier: &Path) -> PathBuf {
    dossier.join("journal.txt")
}

fn noter_dans(journal: &Path) -> io::Result<()> {
    let fichier = File::options().create(true).append(true).open(journal)?;
    tracing_subscriber::fmt().with_target(false).with_ansi(false).with_writer(std::sync::Mutex::new(fichier)).init();
    panic::set_hook(Box::new(|panne| tracing::error!("{panne}")));
    Ok(())
}

/// Un texte comme Windows les attend : en UTF-16, terminé par zéro.
fn texte(t: &str) -> Vec<u16> {
    t.encode_utf16().chain([0]).collect()
}

fn prevenir(message: &str) {
    // SAFETY: deux textes terminés par zéro, vivants pendant l'appel.
    unsafe { MessageBoxW(ptr::null_mut(), texte(message).as_ptr(), texte("Filou").as_ptr(), MB_ICONERROR) };
}

fn jouer(dossier: &Path, donnees: PathBuf) -> tauri::Result<()> {
    let navigateur = dossier.join("navigateur");
    tauri::Builder::default()
        .setup(move |app| {
            let page = page(demarrer_le_serveur(donnees, afficheur(app.handle().clone()))?)?;
            let origine = page.origin();
            WebviewWindowBuilder::new(app, JEU, WebviewUrl::External(page))
                .window_classname(FENETRE)
                .title("Filou")
                .inner_size(1280.0, 800.0)
                .min_inner_size(640.0, 480.0)
                .maximized(true)
                .background_color(PAPIER)
                .data_directory(navigateur)
                // La fenêtre du jeu n'est pas un navigateur : elle ne va nulle part ailleurs.
                .on_navigation(move |adresse| adresse.origin() == origine)
                // Le parent vient de demander à enregistrer sa voix : inutile de le redemander.
                .on_permission_request(|_, demande| match demande {
                    PermissionKind::Microphone => PermissionResponse::Allow,
                    _ => PermissionResponse::Default,
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
}

/// La page garde des réponses en attente et des réglages, liés à son adresse :
/// elle doit être la même à chaque fois. Une autre ne sert qu'en dernier recours.
async fn ecouter() -> io::Result<TcpListener> {
    let habituelle = filou_serveur::adresse();
    match TcpListener::bind(&habituelle).await {
        Ok(ecoute) => Ok(ecoute),
        Err(e) => {
            tracing::warn!("impossible d'écouter sur {habituelle} : {e}. Le jeu prend une autre adresse.");
            TcpListener::bind("127.0.0.1:0").await
        }
    }
}

/// La page demande sa place dans les réglages ; la fenêtre n'est pas encore là quand
/// le serveur démarre, alors elle se retrouve à chaque demande. Les méthodes de Tauri
/// s'appellent depuis n'importe quel fil : il repasse tout seul par celui de la fenêtre.
fn afficheur(poignee: AppHandle) -> Afficheur {
    Afficheur::nouveau(move |ecran| {
        let fenetre = poignee.get_webview_window(JEU).ok_or_else(|| "la fenêtre n'est pas ouverte".to_owned())?;
        occuper(&fenetre, ecran).map_err(|e| e.to_string())
    })
}

/// Sans bordure, le jeu reste une fenêtre, posée sur tout l'écran : la barre des
/// tâches reste à portée et changer de fenêtre est immédiat. En plein écran, il ne
/// laisse rien dépasser. Dans les deux cas, la porte de l'accueil arrête le jeu :
/// la croix de Windows n'est plus là.
fn occuper(fenetre: &WebviewWindow, ecran: Ecran) -> tauri::Result<()> {
    fenetre.set_fullscreen(ecran == Ecran::PleinEcran)?;
    fenetre.set_decorations(ecran == Ecran::Fenetre)?;
    if ecran == Ecran::SansBordure {
        fenetre.maximize()?;
    }
    Ok(())
}

fn demarrer_le_serveur(donnees: PathBuf, afficheur: Afficheur) -> Result<SocketAddr, Box<dyn Error>> {
    let ecoute = tauri::async_runtime::block_on(ecouter())?;
    let adresse = ecoute.local_addr()?;
    tauri::async_runtime::spawn(async move {
        if let Err(e) = filou_serveur::servir(ecoute, &donnees, Edition::Application, afficheur).await {
            tracing::error!("{e}");
            process::exit(1);
        }
    });
    Ok(adresse)
}

/// Toujours l'adresse de cet ordinateur, même quand le jeu écoute aussi la tablette :
/// ailleurs, le navigateur refuse le micro, la manette et WebGPU.
fn page(mut adresse: SocketAddr) -> Result<Url, Box<dyn Error>> {
    if adresse.ip().is_unspecified() {
        adresse.set_ip(if adresse.is_ipv4() { IpAddr::from(Ipv4Addr::LOCALHOST) } else { Ipv6Addr::LOCALHOST.into() });
    }
    Ok(format!("http://{adresse}/").parse()?)
}
