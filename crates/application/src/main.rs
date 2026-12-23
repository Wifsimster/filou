//! Filou dans sa fenêtre : le serveur habituel, et une page Tauri qui l'affiche.
//!
//! Tout est rangé dans `%LOCALAPPDATA%\Filou` : les sauvegardes, la mémoire de la
//! page et `journal.txt`. `filou.msi` pose l'exécutable ailleurs, dans `Programs`,
//! pour que désinstaller le jeu n'efface jamais les progrès des enfants.
#![cfg_attr(windows, windows_subsystem = "windows")]

#[cfg(windows)]
mod fenetre;

#[cfg(windows)]
fn main() {
    fenetre::main();
}

#[cfg(not(windows))]
fn main() {
    eprintln!("L'application n'existe que pour Windows. Ailleurs : filou-serveur, et un navigateur.");
    std::process::exit(1);
}
