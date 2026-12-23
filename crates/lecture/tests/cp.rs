//! Vérifie le vrai contenu du CP et les règles pédagogiques du jeu.

use std::collections::HashSet;

use filou_lecture::contenu::{Contenu, Sources};
use filou_lecture::epreuve::Compositeur;
use filou_lecture::maitrise::{Suivi, competence_cgp};
use filou_lecture::{Carnet, Epreuve, Hasard, contenu_cp};

fn cp() -> Contenu {
    contenu_cp().unwrap_or_else(|e| panic!("{} erreurs de contenu :\n  {}", e.len(), e.join("\n  ")))
}

/// Tout mot, toute phrase et tout récit se lit avec les seuls graphèmes déjà
/// enseignés : c'est le chargement qui le garantit.
#[test]
fn contenu_dechiffrable() {
    let c = cp();
    for phrase in &c.phrases {
        let (part, rendu) = c.dechiffrabilite(&phrase.texte, &c.cgp_connus(phrase.etape));
        assert_eq!(part, 1.0, "« {rendu} »");
    }
}

/// Repères du programme : 12 à 15 correspondances en fin de période 1, et 25 à
/// 30 au milieu de l'année (ici, fin de période 2, lettres muettes à part).
#[test]
fn rythme_du_programme() {
    let c = cp();
    let sonores = |region: &str| {
        let fin = c.etapes.iter().rposition(|e| e.region == region).unwrap();
        c.cgp_connus(fin).iter().filter(|g| !g.starts_with('(')).count()
    };
    assert!((12..=15).contains(&sonores("prairie")), "{}", sonores("prairie"));
    assert!((25..=30).contains(&sonores("foret")), "{}", sonores("foret"));
}

/// L'exemple du guide « Pour enseigner la lecture et l'écriture au CP », p. 27 :
/// avec les graphèmes d'octobre, le moteur cache les mêmes lettres. Le guide
/// traite « je » et « es » comme des mots appris par cœur, d'où leur absence.
#[test]
fn exemple_du_ministere() {
    let lexique = "m-ai-(s)\nt-u\nf-ou\ns-i\nt-e\np-r-en-(d)-(s)\ns-u-r\nm-on\nd-o-(s)\n\
                   v-a-(s)\nm-e\np-i.qu-er=é\nv-ai-(s)\nm-ou.r-i-r\net=é";
    let c = Contenu::charger(&Sources {
        progression: include_str!("../../../contenu/cp/progression.toml"),
        lexique: &format!("{lexique}\n{}", include_str!("../../../contenu/cp/lexique.txt")),
        phrases: "",
        recits: include_str!("../../../contenu/cp/recits.toml"),
        images: "",
    })
    .unwrap();
    let octobre = HashSet::from(["a", "i", "r", "l", "u", "p", "o", "ou", "t", "é", "er=é", "et=é"]);
    let (_, rendu) = c.dechiffrabilite(
        "Mais tu fou. Si te prends sur mon dos, tu vas me piquer, et vais mourir.",
        &octobre,
    );
    assert_eq!(rendu, "•••• tu •ou. •i t• pr•••• •ur ••• •o•, tu •a• •• pi••er, et •••• •ourir.");
}

#[test]
fn chaque_etape_a_de_quoi_jouer() {
    let c = cp();
    let compositeur = Compositeur::new(&c);
    for (rang, etape) in c.etapes.iter().enumerate() {
        let quete = compositeur.quete(rang, &Carnet::default(), 0, &mut Hasard::new(1));
        let minimum = if rang < 2 { 4 } else { 7 };
        assert!(quete.len() >= minimum, "étape {} : {} épreuves", etape.id, quete.len());
        assert!(quete.len() <= 17, "étape {} trop longue : {}", etape.id, quete.len());
    }
}

/// Une quête ne fait jamais lire une lettre inconnue, quel que soit le tirage.
#[test]
fn aucune_lettre_inconnue_a_lire() {
    let c = cp();
    let compositeur = Compositeur::new(&c);
    for rang in 0..c.etapes.len() {
        let connus = c.cgp_connus(rang);
        for graine in 0..20 {
            for epreuve in compositeur.quete(rang, &Carnet::default(), 0, &mut Hasard::new(graine)) {
                let a_lire = match &epreuve {
                    Epreuve::Sort { mot, .. } | Epreuve::Image { mot, .. } | Epreuve::Forge { mot, .. } => {
                        vec![mot.clone()]
                    }
                    Epreuve::Phrase { mots, .. } => mots.clone(),
                    _ => vec![],
                };
                for g in a_lire.iter().flat_map(|m| m.syllabes.iter().flatten()) {
                    assert!(connus.contains(g.cgp.as_str()), "« {} » à l'étape {}", g.cgp, c.etapes[rang].id);
                }
            }
        }
    }
}

#[test]
fn une_seule_bonne_reponse() {
    let c = cp();
    let compositeur = Compositeur::new(&c);
    for rang in 0..c.etapes.len() {
        for graine in 0..10 {
            for epreuve in compositeur.quete(rang, &Carnet::default(), 0, &mut Hasard::new(graine)) {
                let valeurs = match &epreuve {
                    Epreuve::Chasse { reponses, .. } | Epreuve::Sort { reponses, .. } | Epreuve::Image { reponses, .. } => {
                        assert_eq!(reponses.iter().filter(|r| r.juste).count(), 1);
                        reponses.iter().map(|r| r.valeur.clone()).collect()
                    }
                    Epreuve::Phrase { reponses, .. } => {
                        assert_eq!(reponses.iter().filter(|r| r.juste).count(), 1);
                        reponses.iter().map(|r| r.valeur.join(" ")).collect()
                    }
                    _ => vec![],
                };
                let uniques: HashSet<_> = valeurs.iter().collect();
                assert_eq!(uniques.len(), valeurs.len(), "{epreuve:?}");
                // Une oie est aussi un oiseau : celui qui a bien lu ne doit pas se tromper.
                if let Epreuve::Image { mot, reponses } = &epreuve {
                    let bonne = &reponses.iter().find(|r| r.juste).unwrap().valeur;
                    for autre in reponses.iter().filter(|r| !r.juste) {
                        assert!(!c.confondues(bonne, &autre.valeur), "{} : {}", mot.texte, autre.valeur);
                    }
                }
            }
        }
    }
}

/// Le chargement refuse une phrase dont deux scènes conviennent.
#[test]
fn refuse_deux_scenes_justes() {
    let charger = |phrases: &str| {
        Contenu::charger(&Sources {
            progression: include_str!("../../../contenu/cp/progression.toml"),
            lexique: include_str!("../../../contenu/cp/lexique.txt"),
            phrases,
            recits: include_str!("../../../contenu/cp/recits.toml"),
            images: "🐦 | 🪿",
        })
    };
    let c = charger("").unwrap();
    assert!(c.confondues("1F426", "1FABF") && c.confondues("1FABF", "1F426"));
    assert!(charger("4-2 | L'oiseau est sur le bateau. | 🐦 ⛵ | 🐦 🏰 | 🫏 ⛵").is_ok());
    let erreurs = charger("4-2 | L'oiseau est sur le bateau. | 🐦 ⛵ | 🐦 🏰 | 🪿 ⛵").unwrap_err();
    assert!(erreurs.iter().any(|e| e.contains("trop proches")), "{erreurs:?}");
}

/// Les formules doivent être stables (leurs voix sont enregistrées) et leurs
/// leurres, à une seule correspondance près.
#[test]
fn formules_stables_et_proches() {
    let c = cp();
    let (a, b) = (Compositeur::new(&c), Compositeur::new(&c));
    let formules: Vec<_> = a.formules().collect();
    assert!(formules.len() > 200, "{} formules", formules.len());
    assert!(a.formules().eq(b.formules()));
    for f in formules {
        for l in &f.leurres {
            let differences = f.cible.graphemes().zip(l.mot.graphemes()).filter(|(x, y)| x.cgp != y.cgp).count();
            assert_eq!(differences, 1, "{} / {}", f.cible.texte, l.mot.texte);
        }
    }
}

#[test]
fn les_revisions_reviennent_dans_les_quetes() {
    let c = cp();
    let compositeur = Compositeur::new(&c);
    let mut carnet = Carnet::default();
    carnet.0.insert("cgp:f".into(), Suivi { niveau: 1, echeance: 0, ..Suivi::default() });
    let revu = (0..10).all(|graine| {
        compositeur
            .promenade(20, &carnet, 100, &mut Hasard::new(graine))
            .iter()
            .any(|e| e.competences().contains(&"cgp:f".to_owned()))
    });
    assert!(revu);
}

/// Reconnaître un mot qu'on vient d'entendre, ce n'est pas lire.
#[test]
fn jamais_lire_un_mot_deja_entendu() {
    let c = cp();
    let compositeur = Compositeur::new(&c);
    // Tout est à revoir : le cas où les révisions sont les plus nombreuses.
    let carnet = Carnet(
        c.etapes.iter().flat_map(|e| &e.cgp).map(|g| (competence_cgp(&g.id), Suivi { niveau: 1, ..Suivi::default() })).collect(),
    );
    for rang in 0..c.etapes.len() {
        for graine in 0..60 {
            for epreuves in [
                compositeur.quete(rang, &carnet, 100, &mut Hasard::new(graine)),
                compositeur.promenade(rang, &carnet, 100, &mut Hasard::new(graine)),
            ] {
                let mut entendus = HashSet::new();
                for epreuve in epreuves {
                    let mot = match &epreuve {
                        Epreuve::Image { mot, .. } => {
                            assert!(!entendus.contains(&mot.texte.to_lowercase()), "étape {rang}, graine {graine} : {}", mot.texte);
                            mot
                        }
                        Epreuve::Pierre { mot, .. } | Epreuve::Muette { mot, .. } | Epreuve::Forge { mot, .. } => mot,
                        // La phrase est relue à voix haute une fois comprise.
                        Epreuve::Phrase { mots, .. } => {
                            entendus.extend(mots.iter().map(|m| m.texte.to_lowercase()));
                            continue;
                        }
                        _ => continue,
                    };
                    entendus.insert(mot.texte.to_lowercase());
                }
            }
        }
    }
}
