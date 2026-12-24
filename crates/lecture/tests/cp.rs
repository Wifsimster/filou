//! Vérifie le vrai contenu du CP et les règles pédagogiques du jeu.

use std::collections::HashSet;

use filou_lecture::contenu::{Contenu, Sources};
use filou_lecture::epreuve::{Compositeur, Scenes};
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
    for phrase in c.phrases.iter().chain(&c.devinettes) {
        let (part, rendu) = c.dechiffrabilite(&phrase.texte, &c.cgp_connus(phrase.etape));
        assert_eq!(part, 1.0, "« {rendu} »");
    }
    for livre in &c.livres {
        let connus = c.cgp_connus(livre.etape);
        for texte in livre.histoire.pages.iter().map(|p| &p.texte).chain([&livre.titre]) {
            let (part, rendu) = c.dechiffrabilite(texte, &connus);
            assert_eq!(part, 1.0, "« {rendu} »");
        }
    }
}

/// Dès qu'on sait lire une consonne, chaque quête offre son petit livre, et
/// une quête refaite n'est pas la même.
#[test]
fn chaque_etape_a_son_livre_et_de_la_variete() {
    let c = cp();
    let premiere = c.rang_etape("1-3").unwrap();
    let devinettes = c.rang_etape("2-3").unwrap();
    for (rang, etape) in c.etapes.iter().enumerate().skip(premiere) {
        assert_eq!(c.livres.iter().filter(|l| l.etape == rang).count(), 1, "livre de l'étape {}", etape.id);
        let phrases = c.phrases.iter().filter(|p| p.etape == rang).count();
        assert!(phrases >= 3, "étape {} : {phrases} phrases", etape.id);
        if rang >= devinettes {
            assert!(c.devinettes.iter().any(|d| d.etape == rang), "pas de devinette à l'étape {}", etape.id);
        }
    }
    let ordre: Vec<_> = c.livres.iter().map(|l| l.etape).collect();
    assert!(ordre.is_sorted(), "les livres se rangent dans l'ordre des étapes");
    let textes: Vec<_> = c.phrases.iter().chain(&c.devinettes).map(|p| &p.texte).collect();
    assert_eq!(textes.iter().collect::<HashSet<_>>().len(), textes.len(), "un texte en double");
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
        devinettes: "",
        livres: "",
        recits: include_str!("../../../contenu/cp/recits.toml"),
        images: "",
        bonus: include_str!("../../../contenu/cp/bonus.toml"),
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
                    Epreuve::Phrase(s) | Epreuve::Devinette(s) => s.mots.clone(),
                    Epreuve::Train { tuiles, .. } => tuiles.clone(),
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
                    Epreuve::Phrase(Scenes { reponses, .. }) | Epreuve::Devinette(Scenes { reponses, .. }) => {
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

/// Le train : tous les wagons de la phrase, un seul de trop, et aucun doute
/// possible sur l'ordre ni sur l'intrus.
#[test]
fn le_train_n_a_qu_une_solution() {
    let c = cp();
    let compositeur = Compositeur::new(&c);
    let mut trains = 0;
    for rang in 0..c.etapes.len() {
        for graine in 0..30 {
            for epreuve in compositeur.quete(rang, &Carnet::default(), 0, &mut Hasard::new(graine)) {
                let Epreuve::Train { texte, mots, tuiles, .. } = epreuve else { continue };
                trains += 1;
                let lus: Vec<_> = mots.iter().map(|m| m.texte.as_str()).collect();
                assert_eq!(lus.join(" "), texte.trim_end_matches(['.', '!', '?', ' ']));
                assert!((3..=7).contains(&mots.len()), "{texte}");
                let uniques: HashSet<_> = tuiles.iter().map(|t| t.texte.to_lowercase()).collect();
                assert_eq!(uniques.len(), tuiles.len(), "deux wagons pareils : {texte}");
                let intrus: Vec<_> = tuiles.iter().filter(|t| !lus.contains(&t.texte.as_str())).collect();
                assert_eq!(intrus.len(), 1, "{texte}");
                assert_eq!(tuiles.len(), mots.len() + 1, "{texte}");
            }
        }
    }
    assert!(trains > 600, "{trains} trains seulement");
}

/// Une devinette ne donne jamais sa réponse : aucun de ses mots n'a pour image
/// celle qu'il faut trouver.
#[test]
fn les_devinettes_ne_disent_pas_leur_reponse() {
    let c = cp();
    for d in &c.devinettes {
        for mot in filou_lecture::mot::mots_de(&d.texte) {
            let image = c.mot(&mot).and_then(|m| m.image.clone());
            assert!(!d.options[0].iter().any(|i| Some(i) == image.as_ref()), "« {mot} » : {}", d.texte);
        }
    }
}

fn charger(phrases: &str, livres: &str) -> Result<Contenu, Vec<String>> {
    Contenu::charger(&Sources {
        progression: include_str!("../../../contenu/cp/progression.toml"),
        lexique: include_str!("../../../contenu/cp/lexique.txt"),
        phrases,
        devinettes: "",
        livres,
        recits: include_str!("../../../contenu/cp/recits.toml"),
        images: "🐦 | 🪿",
        bonus: include_str!("../../../contenu/cp/bonus.toml"),
    })
}

/// Une phrase est dite à voix haute une fois lue : la retrouver dans le livre
/// de la quête ne prouverait plus que l'enfant sait la lire.
#[test]
fn refuse_une_page_deja_dite() {
    let livre = "== 1-4 | L'ara | 🦜
Lili a ri ! | 👧
Il a ri. | 👦
L'ara rira. | 🦜
? Qui rira ? | 🦜 | 👧 | 👦";
    let phrase = |etape| format!("{etape} | Lili a ri. | 👧 😂 | 👧 📖 | 👦 😂");
    let erreurs = charger(&phrase("1-4"), livre).unwrap_err();
    assert!(erreurs.len() == 1 && erreurs[0].contains("déjà une épreuve"), "{erreurs:?}");
    // Une phrase d'une étape à venir n'a pas encore été entendue.
    assert!(charger(&phrase("1-5"), livre).is_ok());
}

/// Le chargement refuse une phrase dont deux scènes conviennent.
#[test]
fn refuse_deux_scenes_justes() {
    let charger = |phrases| charger(phrases, "");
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
                        Epreuve::Phrase(Scenes { mots, .. })
                        | Epreuve::Devinette(Scenes { mots, .. })
                        | Epreuve::Train { mots, .. } => {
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

// ───────────────────────── Le monde bonus ─────────────────────────

/// Un enfant qui ne lit rien encore, un qui connaît « s », un qui sait tout lire.
fn seances(essai: impl Fn(&Contenu, &filou_lecture::contenu::Seance, usize, Vec<Epreuve>)) {
    let c = cp();
    let compositeur = Compositeur::new(&c);
    let savoirs = [0, c.rang_etape("2-9").unwrap() + 1, c.etapes.len()];
    for seance in &c.bonus.seances {
        for lues in savoirs.into_iter().filter(|l| seance.etape.is_none_or(|e| e < *l)) {
            for graine in 0..80 {
                essai(&c, seance, lues, compositeur.seance(seance, lues, &mut Hasard::new(graine)));
            }
        }
    }
}

/// L'ordre de la fiche d'orthophonie : la bouche, l'oreille, puis la lecture, et
/// toujours assez à faire, même sans connaître une seule lettre.
#[test]
fn une_seance_ecoute_avant_de_lire() {
    seances(|c, seance, lues, epreuves| {
        let noms: Vec<_> = epreuves
            .iter()
            .map(|e| match e {
                Epreuve::Bouche { .. } => 0,
                Epreuve::Oreille { .. } => 1,
                Epreuve::Tri { .. } => 2,
                Epreuve::Paire { .. } => 3,
                Epreuve::Chasse { .. } => 4,
                Epreuve::Image { .. } => 5,
                Epreuve::Surligne { .. } => 6,
                Epreuve::Phrase(_) => 7,
                Epreuve::Virelangue { .. } => 8,
                autre => panic!("{autre:?}"),
            })
            .collect();
        assert!(noms.is_sorted(), "{} : {noms:?}", seance.id);
        assert!((9..=15).contains(&noms.len()), "{} : {} épreuves", seance.id, noms.len());
        for genre in 0..=8 {
            let lecture = (4..=7).contains(&genre);
            if !lecture || lues == c.etapes.len() {
                assert!(noms.contains(&genre), "{}, {lues} étapes lues : il manque {genre}", seance.id);
            }
            assert!(!lecture || lues > 0 || !noms.contains(&genre), "{} fait lire trop tôt", seance.id);
        }
    });
}

#[test]
fn une_seance_ne_fait_lire_que_du_connu_et_jamais_entendu() {
    seances(|c, seance, lues, epreuves| {
        let connus = if lues == 0 { HashSet::new() } else { c.cgp_connus(lues - 1) };
        let mut entendus: HashSet<String> = HashSet::new();
        let mut lus = Vec::new();
        for e in &epreuves {
            match e {
                Epreuve::Bouche { mot, .. } => _ = entendus.insert(mot.voix.clone()),
                Epreuve::Tri { mot, .. } => _ = entendus.insert(mot.voix.clone()),
                Epreuve::Paire { reponses, .. } => entendus.extend(reponses.iter().map(|r| r.valeur.voix.clone())),
                Epreuve::Image { mot, .. } => lus.push(mot.clone()),
                Epreuve::Phrase(s) => lus.extend(s.mots.clone()),
                Epreuve::Surligne { mots, son, cibles, .. } => {
                    lus.extend(mots.clone());
                    let lettres = mots.iter().flat_map(|m| m.syllabes.iter().flatten());
                    let n = lettres.filter(|g| !g.muet && g.son.as_ref() == Some(son)).count();
                    assert!(n >= 2 && !cibles.is_empty(), "{} : {n} lettres", seance.id);
                }
                _ => {}
            }
            if let Epreuve::Image { mot, .. } = e {
                assert!(!entendus.contains(&mot.voix), "{} : « {} » vient d'être dit", seance.id, mot.texte);
                entendus.insert(mot.voix.clone());
            }
        }
        for g in lus.iter().flat_map(|m| m.syllabes.iter().flatten()) {
            assert!(connus.contains(g.cgp.as_str()), "{} : « {} » inconnu", seance.id, g.cgp);
        }
        let textes: Vec<_> = epreuves
            .iter()
            .filter_map(|e| match e {
                Epreuve::Phrase(s) => Some(&s.texte),
                Epreuve::Surligne { texte, .. } => Some(texte),
                _ => None,
            })
            .collect();
        assert_eq!(textes.iter().collect::<HashSet<_>>().len(), textes.len(), "{textes:?}");
    });
}

/// Une seule bonne réponse, et une erreur dit toujours quels sons sont confondus.
#[test]
fn une_seance_n_a_qu_une_reponse_par_epreuve() {
    seances(|c, seance, _, epreuves| {
        for e in &epreuves {
            let (justes, autres): (usize, usize) = match e {
                Epreuve::Oreille { syllabes, reponses, .. } => {
                    let pareil = syllabes[0].texte == syllabes[1].texte;
                    assert!(reponses.iter().all(|r| r.juste == (r.valeur == pareil)));
                    (1, 1)
                }
                Epreuve::Tri { son, reponses, .. } => {
                    assert!(reponses.iter().all(|r| r.juste == (r.valeur == *son)));
                    (reponses.iter().filter(|r| r.juste).count(), reponses.iter().filter(|r| !r.ecarts.is_empty()).count())
                }
                Epreuve::Paire { voix, reponses, .. } => {
                    assert!(reponses.iter().all(|r| r.juste == (r.valeur.voix == *voix)));
                    (1, reponses.iter().filter(|r| !r.ecarts.is_empty()).count())
                }
                Epreuve::Image { mot, reponses } => {
                    let bonne = &reponses.iter().find(|r| r.juste).unwrap().valeur;
                    for (i, r) in reponses.iter().enumerate() {
                        assert!(r.juste || !c.confondues(bonne, &r.valeur), "{} : {} et {bonne}", mot.texte, r.valeur);
                        assert!(reponses[..i].iter().all(|x| x.valeur != r.valeur), "{} : deux fois {}", mot.texte, r.valeur);
                    }
                    continue;
                }
                _ => continue,
            };
            assert!(justes == 1 && autres >= 1, "{} : {e:?}", seance.id);
        }
    });
}

/// Bien entendre un son ne le compte pas comme lu, et répéter n'est pas noté.
#[test]
fn l_ecoute_est_suivie_a_part() {
    seances(|_, _, _, epreuves| {
        for e in epreuves {
            let c = e.competences();
            match e {
                Epreuve::Bouche { .. } | Epreuve::Virelangue { .. } => assert!(c.is_empty()),
                Epreuve::Oreille { .. } | Epreuve::Tri { .. } | Epreuve::Paire { .. } => {
                    assert!(c.len() == 1 && c[0].starts_with("ecoute:"), "{c:?}");
                }
                _ => assert!(!c.is_empty() && c.iter().all(|c| !c.starts_with("ecoute:"))),
            }
        }
    });
}

#[test]
fn le_bonus_refuse_une_paire_trop_differente() {
    let bonus = include_str!("../../../contenu/cp/bonus.toml");
    let essayer = |paire: &str| {
        Contenu::charger(&Sources {
            progression: include_str!("../../../contenu/cp/progression.toml"),
            lexique: include_str!("../../../contenu/cp/lexique.txt"),
            phrases: "",
            devinettes: "",
            livres: "",
            recits: include_str!("../../../contenu/cp/recits.toml"),
            images: "",
            bonus: &bonus.replace("mouche 🪰 | mousse 🫧", paire),
        })
    };
    assert!(essayer("mouche 🪰 | mousse 🫧").is_ok());
    for paire in ["mouche 🪰 | bus 🚌", "poule 🐔 | boule [bul] ⚽", "mouche [muʃ] 🪰 | mousse 🫧", "mouche 🪰"] {
        let erreurs = essayer(paire).unwrap_err();
        assert!(erreurs.len() == 1 && erreurs[0].starts_with("bonus"), "{paire} : {erreurs:?}");
    }
}
