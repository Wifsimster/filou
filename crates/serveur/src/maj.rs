//! La mise à jour automatique.
//!
//! L'exécutable publié joue deux rôles : un lanceur, qui ne fait presque rien,
//! et le serveur, qu'il démarre. Le serveur cherche de temps en temps une
//! version plus récente, la vérifie et la range à côté de lui. Quand personne ne
//! joue, il s'arrête avec [`CODE_RELANCE`]. Le lanceur met alors la nouvelle à la
//! place de l'ancienne. Elle est à l'essai : si elle tombe, l'ancienne revient.
//!
//! L'exécutable garde son nom et sa place : le pare-feu, qui autorise la
//! tablette, et les raccourcis le reconnaissent toujours.
//!
//! Compilé sans `FILOU_VERSION`, le serveur ne se met jamais à jour.

use std::collections::HashMap;
use std::error::Error;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex, OnceLock, PoisonError};
use std::time::{Duration, Instant};
use std::{env, fs, thread};

use serde::Deserialize;
use sha2::{Digest, Sha256};

use crate::api::Jeu;

const VERSION: Option<&str> = option_env!("FILOU_VERSION");
const PUBLICATIONS: &str = "https://github.com/Wifsimster/filou/releases";

// Un lanceur déjà installé démarre les versions suivantes, et un serveur déjà
// installé les télécharge. Ne plus changer : ces quatre valeurs, l'entrée tenue
// ouverte, la réponse à `--version`, les noms donnés par `voisin` et
// `temoin_d_essai`, le format de `filou.json` et le nom des fichiers publiés.
const LANCEUR: &str = "FILOU_LANCEUR";
/// L'installation vient d'échouer : attendre avant de chercher à nouveau.
const PATIENTER: &str = "FILOU_PATIENTER";
/// « Une nouvelle version est prête à côté de moi. »
const CODE_RELANCE: i32 = 75;
/// « L'adresse d'écoute est prise ou absente » : la version n'y est pour rien.
pub const CODE_ADRESSE: i32 = 76;

const PERIODE: Duration = Duration::from_hours(6);
/// Après un échec : la connexion est souvent absente au démarrage de l'ordinateur.
const PERIODE_APRES_ECHEC: Duration = Duration::from_hours(1);
/// Sans aucune demande depuis ce temps, l'enfant a posé la tablette.
const CALME: Duration = Duration::from_mins(15);
/// Une version qui tourne aussi longtemps a fait ses preuves.
const ESSAI: Duration = Duration::from_mins(10);
/// Un antivirus retient parfois un fichier quelques secondes, le réseau plus longtemps.
const REPRISE: Duration = if cfg!(test) { Duration::ZERO } else { Duration::from_millis(500) };
const TAILLE_MAXIMALE: u64 = 300 << 20;
const COPIES_GARDEES: usize = 3;

pub fn version() -> &'static str {
    VERSION.unwrap_or("dev")
}

/// D'où viennent les nouvelles versions. Nulle part si `FILOU_MAJ` vaut autre
/// chose que l'adresse d'une copie des publications.
fn source() -> Option<String> {
    VERSION?;
    match env::var("FILOU_MAJ") {
        Err(_) => Some(PUBLICATIONS.into()),
        Ok(adresse) if adresse.starts_with("http") => Some(adresse),
        Ok(_) => None,
    }
}

fn sous_lanceur() -> bool {
    env::var_os(LANCEUR).is_some()
}

/// Ce processus doit-il lancer le serveur, plutôt que l'être ?
pub fn est_lanceur() -> bool {
    source().is_some() && !sous_lanceur()
}

// ───────────────────────── Dans le serveur ─────────────────────────

/// Ce que le serveur sait de ses joueurs et de sa prochaine version.
#[derive(Default)]
pub struct Veille {
    visite: Mutex<Option<Instant>>,
    prete: OnceLock<String>,
}

impl Veille {
    pub fn noter_visite(&self) {
        *self.visite.lock().unwrap_or_else(PoisonError::into_inner) = Some(Instant::now());
    }

    /// Personne ne joue. Au démarrage, personne n'est encore venu : c'est le
    /// meilleur moment pour installer une version déjà téléchargée.
    pub fn calme(&self) -> bool {
        self.visite.lock().unwrap_or_else(PoisonError::into_inner).is_none_or(|v| v.elapsed() > CALME)
    }

    /// La version qui attend que plus personne ne joue.
    pub fn prete(&self) -> Option<&str> {
        self.prete.get().map(String::as_str)
    }
}

/// À appeler une fois l'adresse ouverte. `copies` recevra les progrès des
/// enfants avant chaque installation.
pub fn accompagner(jeu: &Arc<Jeu>, copies: PathBuf) {
    if sous_lanceur() {
        let jeu = jeu.clone();
        thread::spawn(move || {
            // Le lanceur garde cette entrée ouverte. Quand elle se ferme, il n'est
            // plus là : s'arrêter aussi, au lieu de garder l'adresse occupée.
            let _ = io::copy(&mut io::stdin(), &mut io::sink());
            let _base = jeu.base();
            std::process::exit(0);
        });
        thread::spawn(|| {
            thread::sleep(ESSAI);
            if let Ok(exe) = env::current_exe() {
                let _ = fs::remove_file(temoin_d_essai(&exe));
            }
        });
    }
    if let Some(source) = source() {
        let jeu = jeu.clone();
        thread::spawn(move || surveiller(&source, &jeu, &copies));
    }
}

/// Cherche une nouvelle version au démarrage, puis toutes les six heures.
fn surveiller(source: &str, jeu: &Jeu, copies: &Path) {
    if env::var_os(PATIENTER).is_some() {
        thread::sleep(PERIODE_APRES_ECHEC);
    }
    loop {
        let trouvee = env::current_exe().map_err(Into::into).and_then(|exe| preparer(source, &exe, version()));
        let fait = trouvee.and_then(|nouvelle| {
            let Some(nouvelle) = nouvelle else { return Ok(()) };
            tracing::info!("la version {nouvelle} s'installera quand personne ne jouera");
            let _ = jeu.veille.prete.set(nouvelle);
            ceder_la_place(jeu, copies)
        });
        thread::sleep(match fait {
            Ok(()) => PERIODE,
            Err(e) => {
                tracing::warn!("mise à jour remise à plus tard : {e}");
                PERIODE_APRES_ECHEC
            }
        });
    }
}

/// Attend le calme, met les progrès à l'abri et s'arrête. Ne revient que si la
/// copie des progrès a échoué.
fn ceder_la_place(jeu: &Jeu, copies: &Path) -> Result<(), Box<dyn Error>> {
    while !jeu.veille.calme() {
        thread::sleep(Duration::from_secs(30));
    }
    // Tenue jusqu'à l'arrêt : aucune écriture ne peut être coupée en deux.
    let base = jeu.base();
    fs::create_dir_all(copies)?;
    base.copier(&copies.join(format!("filou-{}.db", version())))?;
    oublier_les_vieilles_copies(copies)?;
    std::process::exit(CODE_RELANCE);
}

/// Plusieurs copies : un défaut peut abîmer les progrès sans se voir tout de suite.
fn oublier_les_vieilles_copies(copies: &Path) -> io::Result<()> {
    let mut toutes = Vec::new();
    for fichier in fs::read_dir(copies)? {
        let fichier = fichier?;
        toutes.push((fichier.metadata()?.modified()?, fichier.path()));
    }
    toutes.sort();
    let trop = toutes.len().saturating_sub(COPIES_GARDEES);
    toutes[..trop].iter().try_for_each(|(_, chemin)| fs::remove_file(chemin))
}

/// La liste jointe à chaque publication.
#[derive(Deserialize)]
struct Livraison {
    version: String,
    sha256: HashMap<String, String>,
}

/// « 0.1.12 » vient après « 0.1.9 ». Tout autre texte n'est pas une version.
fn rang(version: &str) -> Option<Vec<u32>> {
    version.split('.').map(|n| n.parse().ok()).collect()
}

fn empreinte(octets: &[u8]) -> String {
    Sha256::digest(octets).iter().map(|o| format!("{o:02x}")).collect()
}

/// Range la dernière version à côté de l'exécutable, prête à prendre sa place.
/// `None` s'il n'y a rien de plus récent.
fn preparer(source: &str, exe: &Path, actuelle: &str) -> Result<Option<String>, Box<dyn Error>> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_mins(20)))
        .https_only(source.starts_with("https:"))
        .build()
        .into();
    let liste = agent.get(format!("{source}/latest/download/filou.json")).call()?.body_mut().read_to_string()?;
    let livraison: Livraison = serde_json::from_str(&liste)?;
    if rang(&livraison.version) <= rang(actuelle) {
        return Ok(None);
    }
    let fichier = format!("filou-{}-{}{}", env::consts::OS, env::consts::ARCH, env::consts::EXE_SUFFIX);
    let attendue = livraison.sha256.get(&fichier).ok_or("aucune version publiée pour cet ordinateur")?;
    let est_la = |chemin: &Path| fs::read(chemin).is_ok_and(|o| empreinte(&o) == *attendue);
    if est_la(&voisin(exe, "refusee")) {
        return Ok(None);
    }

    let nouvelle = voisin(exe, "nouvelle");
    if !est_la(&nouvelle) {
        // Avant de télécharger : le dossier est peut-être protégé.
        let mut ecriture = fs::File::create(&nouvelle)?;
        let adresse = format!("{source}/download/v{}/{fichier}", livraison.version);
        let octets = agent.get(adresse).call()?.body_mut().with_config().limit(TAILLE_MAXIMALE).read_to_vec()?;
        if empreinte(&octets) != *attendue {
            return Err("le fichier reçu n'est pas celui qui a été publié".into());
        }
        ecriture.write_all(&octets)?;
        ecriture.sync_all()?;
    }
    #[cfg(unix)]
    fs::set_permissions(&nouvelle, std::os::unix::fs::PermissionsExt::from_mode(0o755))?;

    let essai = Command::new(&nouvelle).arg("--version").stdin(Stdio::null()).output()?;
    if String::from_utf8_lossy(&essai.stdout).trim() != livraison.version {
        renommer(&nouvelle, &voisin(exe, "refusee"))?;
        return Err(format!("la version {} ne démarre pas sur cet ordinateur", livraison.version).into());
    }
    Ok(Some(livraison.version))
}

// ───────────────────────── Dans le lanceur ─────────────────────────

/// `filou-serveur.exe` et « nouvelle » donnent `filou-serveur-nouvelle.exe`.
fn voisin(exe: &Path, role: &str) -> PathBuf {
    let nom = exe.file_stem().unwrap_or_default().to_string_lossy();
    exe.with_file_name(format!("{nom}-{role}{}", env::consts::EXE_SUFFIX))
}

/// Présent tant que la version en place n'a pas fait ses preuves, même après une
/// coupure de courant. Il contient le nom de l'ancienne.
fn temoin_d_essai(exe: &Path) -> PathBuf {
    voisin(exe, "essai").with_extension("txt")
}

/// L'ancienne version, si celle en place est encore à l'essai.
fn ancienne_a_retablir(exe: &Path) -> Option<PathBuf> {
    let nom = fs::read_to_string(temoin_d_essai(exe)).ok()?;
    Some(exe.with_file_name(nom)).filter(|ancienne| ancienne.is_file())
}

/// Démarre le serveur, et le redémarre à chaque nouvelle version. Rend son code
/// de sortie quand il s'arrête pour de bon.
pub fn lancer() -> io::Result<i32> {
    let exe = env::current_exe()?;
    if ancienne_a_retablir(&exe).is_none() {
        for n in 1..=2 {
            let _ = fs::remove_file(voisin(&exe, &format!("ancienne-{n}")));
        }
    }
    veiller(&exe, |patienter| {
        let mut commande = Command::new(&exe);
        if patienter {
            commande.env(PATIENTER, "1");
        }
        let mut serveur = commande.env(LANCEUR, "1").stdin(Stdio::piped()).spawn()?;
        // Tenue ouverte tant que le lanceur vit ; `wait` seul la fermerait.
        let _entree = serveur.stdin.take();
        Ok(serveur.wait()?.code().unwrap_or(1))
    })
}

/// `demarrer` reçoit `true` quand la dernière installation a échoué.
fn veiller(exe: &Path, mut demarrer: impl FnMut(bool) -> io::Result<i32>) -> io::Result<i32> {
    let mut echec = false;
    let mut a_deja_servi = false;
    loop {
        let fin = demarrer(echec);
        match fin {
            Ok(CODE_RELANCE) => {
                a_deja_servi = true;
                let installee = installer(exe);
                echec = installee.is_err();
                if let Err(e) = installee {
                    tracing::warn!("la nouvelle version ne peut pas être installée : {e}");
                }
            }
            // Cette adresse marchait avant l'installation : elle reviendra.
            Ok(CODE_ADRESSE) if a_deja_servi => thread::sleep(REPRISE * 10),
            Ok(0 | CODE_ADRESSE) => return fin,
            _ => {
                let Some(ancienne) = ancienne_a_retablir(exe) else { return fin };
                tracing::warn!("la nouvelle version ne tient pas : retour à la précédente");
                echanger(exe, &voisin(exe, "refusee"), &ancienne)?;
                fs::remove_file(temoin_d_essai(exe))?;
            }
        }
    }
}

/// Met la nouvelle version, à l'essai, à la place de l'exécutable.
fn installer(exe: &Path) -> io::Result<()> {
    // Windows garde occupé le fichier du lanceur lui-même : à la deuxième mise à
    // jour, son nom n'est pas libre, le suivant l'est.
    let ancienne = (1..)
        .map(|n| voisin(exe, &format!("ancienne-{n}")))
        .find(|p| fs::remove_file(p).is_ok() || !p.exists())
        .expect("un nom est toujours libre");
    let temoin = temoin_d_essai(exe);
    fs::write(&temoin, ancienne.file_name().unwrap_or_default().as_encoded_bytes())?;
    echanger(exe, &ancienne, &voisin(exe, "nouvelle")).inspect_err(|_| {
        let _ = fs::remove_file(&temoin);
    })
}

/// Range l'exécutable sous le nom `sortante`, et met `entrante` à sa place.
fn echanger(exe: &Path, sortante: &Path, entrante: &Path) -> io::Result<()> {
    if cfg!(unix) {
        // Un seul renommage : même une coupure de courant laisse un exécutable en place.
        let _ = fs::remove_file(sortante);
        fs::hard_link(exe, sortante).or_else(|_| fs::copy(exe, sortante).map(drop))?;
        return renommer(entrante, exe);
    }
    // Windows refuse d'écraser un programme en marche, mais accepte de le renommer.
    renommer(exe, sortante)?;
    renommer(entrante, exe).or_else(|e| renommer(sortante, exe).and(Err(e)))
}

fn renommer(de: &Path, vers: &Path) -> io::Result<()> {
    for _ in 0..20 {
        if fs::rename(de, vers).is_ok() {
            return Ok(());
        }
        thread::sleep(REPRISE);
    }
    fs::rename(de, vers)
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::Router;
    use axum::routing::get;

    /// Un dossier vide, avec un exécutable « v1 ».
    fn installer_v1(nom: &str) -> PathBuf {
        let dossier = env::temp_dir().join(format!("filou-maj-{}-{nom}", std::process::id()));
        let _ = fs::remove_dir_all(&dossier);
        fs::create_dir_all(&dossier).unwrap();
        let exe = dossier.join(format!("filou-serveur{}", env::consts::EXE_SUFFIX));
        fs::write(&exe, "v1").unwrap();
        exe
    }

    fn lire(chemin: &Path) -> Option<String> {
        fs::read_to_string(chemin).ok()
    }

    /// Une copie des publications, qui annonce `annonce` et livre `octets`.
    fn publier(version: &'static str, annonce: &[u8], octets: &'static [u8]) -> String {
        let fichier = format!("filou-{}-{}{}", env::consts::OS, env::consts::ARCH, env::consts::EXE_SUFFIX);
        let liste = serde_json::json!({"version": version, "sha256": {&fichier: empreinte(annonce)}}).to_string();
        let ecoute = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        ecoute.set_nonblocking(true).unwrap();
        let source = format!("http://{}", ecoute.local_addr().unwrap());
        thread::spawn(move || {
            tokio::runtime::Runtime::new().unwrap().block_on(async move {
                let app = Router::new()
                    .route("/latest/download/filou.json", get(async move || liste.clone()))
                    .route(&format!("/download/v{version}/{fichier}"), get(async move || octets));
                axum::serve(tokio::net::TcpListener::from_std(ecoute).unwrap(), app).await.unwrap();
            });
        });
        source
    }

    #[test]
    fn range_les_versions_comme_des_nombres() {
        assert!(rang("0.1.12") > rang("0.1.9"));
        assert!(rang("0.2") > rang("0.1.99"));
        assert!(rang("../../x") < rang("0.0.1"), "ce texte finirait dans une adresse");
    }

    #[test]
    fn ne_prend_que_plus_recent() {
        let exe = installer_v1("recent");
        for (publiee, actuelle) in [("0.1.9", "0.1.12"), ("0.1.12", "0.1.12"), ("n'importe quoi", "0.1.0")] {
            assert_eq!(preparer(&publier(publiee, b"v2", b"v2"), &exe, actuelle).unwrap(), None);
        }
        assert!(!voisin(&exe, "nouvelle").exists());
    }

    #[test]
    fn refuse_un_fichier_qui_n_est_pas_celui_annonce() {
        let exe = installer_v1("empreinte");
        let erreur = preparer(&publier("0.1.13", b"v2", b"autre chose"), &exe, "0.1.12").unwrap_err();
        assert!(erreur.to_string().contains("celui qui a été publié"), "{erreur}");
        assert_eq!(lire(&exe).unwrap(), "v1");
    }

    #[test]
    fn ne_reprend_pas_une_version_refusee() {
        let exe = installer_v1("refusee");
        fs::write(voisin(&exe, "refusee"), "v2").unwrap();
        assert_eq!(preparer(&publier("0.1.13", b"v2", b"v2"), &exe, "0.1.12").unwrap(), None);
        assert!(preparer("http://127.0.0.1:9", &exe, "0.1.12").is_err(), "sans réseau, on réessaiera");
    }

    #[cfg(unix)]
    #[test]
    fn essaie_la_nouvelle_version_avant_de_la_proposer() {
        const BONNE: &[u8] = b"#!/bin/sh\necho 0.1.13\n";
        let exe = installer_v1("essai");
        assert_eq!(preparer(&publier("0.1.13", BONNE, BONNE), &exe, "0.1.12").unwrap().unwrap(), "0.1.13");
        assert!(voisin(&exe, "nouvelle").exists());

        const MAUVAISE: &[u8] = b"#!/bin/sh\nexit 1\n";
        assert!(preparer(&publier("0.1.14", MAUVAISE, MAUVAISE), &exe, "0.1.12").is_err());
        assert!(voisin(&exe, "refusee").exists());
    }

    /// Joue une suite de démarrages : chacun reçoit l'exécutable en place et rend un code.
    fn jouer(exe: &Path, etapes: &[(&str, i32)]) -> i32 {
        let mut suite = etapes.iter();
        let fin = veiller(exe, |_| {
            let (attendu, code) = suite.next().expect("un démarrage de trop");
            assert_eq!(lire(exe).as_deref(), Some(*attendu));
            if *code == CODE_RELANCE {
                let suivante = format!("v{}", attendu[1..].parse::<u32>().unwrap() + 1);
                fs::write(voisin(exe, "nouvelle"), suivante).unwrap();
            }
            Ok(*code)
        });
        assert!(suite.next().is_none(), "il manque un démarrage");
        fin.unwrap()
    }

    #[test]
    fn installe_les_versions_l_une_apres_l_autre() {
        let exe = installer_v1("suite");
        assert_eq!(jouer(&exe, &[("v1", CODE_RELANCE), ("v2", CODE_RELANCE), ("v3", 0)]), 0);
        assert_eq!(lire(&exe).unwrap(), "v3");
    }

    #[test]
    fn revient_en_arriere_si_la_nouvelle_tombe() {
        let exe = installer_v1("retour");
        assert_eq!(jouer(&exe, &[("v1", CODE_RELANCE), ("v2", 1), ("v1", 0)]), 0);
        assert_eq!((lire(&exe).unwrap(), lire(&voisin(&exe, "refusee")).unwrap()), ("v1".into(), "v2".into()));
        // Une panne sans rapport avec une mise à jour arrête Filou, comme avant.
        assert_eq!(jouer(&exe, &[("v1", 1)]), 1);
    }

    /// La panne n'arrive qu'au lancement suivant : l'ordinateur a été éteint entre-temps.
    #[test]
    fn une_version_reste_a_l_essai_d_un_lancement_a_l_autre() {
        let exe = installer_v1("eteint");
        assert_eq!(jouer(&exe, &[("v1", CODE_RELANCE), ("v2", 0)]), 0);
        assert_eq!(jouer(&exe, &[("v2", 1), ("v1", 0)]), 0);

        assert_eq!(jouer(&exe, &[("v1", CODE_RELANCE), ("v2", 0)]), 0);
        fs::remove_file(temoin_d_essai(&exe)).unwrap();
        assert_eq!(jouer(&exe, &[("v2", 1)]), 1, "elle a fait ses preuves");
    }

    #[test]
    fn une_adresse_absente_n_accuse_pas_la_version() {
        let exe = installer_v1("adresse");
        // Filou est déjà lancé ailleurs : inutile d'insister.
        assert_eq!(jouer(&exe, &[("v1", CODE_ADRESSE)]), CODE_ADRESSE);
        // Le réseau s'est coupé pendant l'installation : il reviendra.
        assert_eq!(jouer(&exe, &[("v1", CODE_RELANCE), ("v2", CODE_ADRESSE), ("v2", CODE_ADRESSE), ("v2", 0)]), 0);
    }

    #[test]
    fn une_installation_impossible_ne_tourne_pas_en_rond() {
        let exe = installer_v1("impossible");
        let mut recherches = Vec::new();
        let fin = veiller(&exe, |patienter| {
            recherches.push(patienter);
            Ok(if patienter { 0 } else { CODE_RELANCE })
        });
        assert_eq!((fin.unwrap(), recherches, lire(&exe).unwrap()), (0, vec![false, true], "v1".into()));
        assert!(!temoin_d_essai(&exe).exists());
    }

    #[test]
    fn garde_les_trois_dernieres_copies() {
        let dossier = installer_v1("copies").parent().unwrap().join("copies");
        fs::create_dir_all(&dossier).unwrap();
        for n in 1..=5 {
            let copie = fs::File::create(dossier.join(format!("{n}.db"))).unwrap();
            copie.set_modified(std::time::UNIX_EPOCH + Duration::from_hours(n)).unwrap();
        }
        oublier_les_vieilles_copies(&dossier).unwrap();
        let mut restantes: Vec<_> = fs::read_dir(&dossier).unwrap().map(|f| f.unwrap().file_name()).collect();
        restantes.sort();
        assert_eq!(restantes, ["3.db", "4.db", "5.db"]);
    }
}
