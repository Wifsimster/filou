//! Les images utilisées par le contenu, une par ligne (lu par outils/images.mjs).
fn main() {
    let contenu = filou_lecture::contenu_cp().expect("contenu valide");
    println!("{}", contenu.images().join("\n"));
}
