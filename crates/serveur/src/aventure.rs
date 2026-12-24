//! Où en est l'enfant : régions, quêtes et livres ouverts.

use std::collections::HashSet;

use filou_lecture::Contenu;
use filou_lecture::contenu::{Cgp, Etape};
use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct Quete {
    pub etape: String,
    /// Les lettres de la quête, telles qu'elles s'affichent sur la pierre.
    pub graphies: Vec<String>,
    pub faite: bool,
    pub ouverte: bool,
    /// Les lettres qu'elle suppose sont connues. Finir la quête d'avant n'y
    /// suffit pas toujours, dans la vallée du vent.
    pub prete: bool,
}

#[derive(Debug, Serialize)]
pub struct RegionVue {
    pub id: String,
    pub nom: String,
    pub periode: u8,
    pub ouverte: bool,
    /// Le grand récit peut être lu.
    pub recit_ouvert: bool,
    pub finie: bool,
    pub quetes: Vec<Quete>,
}

/// Un petit livre, sur l'étagère de la bibliothèque.
#[derive(Debug, Serialize)]
pub struct LivreVu {
    pub etape: String,
    pub region: String,
    pub titre: String,
    pub couverture: String,
    pub ouvert: bool,
    pub lu: bool,
}

/// Un livre s'ouvre quand sa quête est finie, ou quand l'enfant connaît, par
/// l'école ou par le jeu, toutes les lettres jusqu'à la sienne : dans les deux
/// cas, il peut le lire seul.
pub fn livres(
    contenu: &Contenu,
    faites: &HashSet<String>,
    lus: &HashSet<String>,
    vus: &HashSet<String>,
) -> Vec<LivreVu> {
    let inconnue = etapes_lues(contenu, faites, vus);
    contenu
        .livres
        .iter()
        .map(|livre| {
            let etape = &contenu.etapes[livre.etape];
            LivreVu {
                etape: etape.id.clone(),
                region: etape.region.clone(),
                titre: livre.titre.clone(),
                couverture: livre.couverture.clone(),
                ouvert: faites.contains(&etape.id) || livre.etape < inconnue,
                lu: lus.contains(&etape.id),
            }
        })
        .collect()
}

/// Combien d'étapes, depuis la première, l'enfant sait lire sans trou.
pub fn etapes_lues(contenu: &Contenu, faites: &HashSet<String>, vus: &HashSet<String>) -> usize {
    contenu
        .etapes
        .iter()
        .zip(etapes_vues(contenu, vus))
        .position(|(e, vue)| !vue && !faites.contains(&e.id))
        .unwrap_or(contenu.etapes.len())
}

/// Le monde bonus : ouvert dès le premier jour, car écouter ne demande aucune
/// lettre. Les séances se suivent, et les dernières attendent leurs graphies.
pub fn bonus(
    contenu: &Contenu,
    faites: &HashSet<String>,
    lus: &HashSet<String>,
    vus: &HashSet<String>,
) -> RegionVue {
    let lues = etapes_lues(contenu, faites, vus);
    let mut chemin = true;
    let quetes = contenu
        .bonus
        .seances
        .iter()
        .map(|s| {
            let faite = faites.contains(&s.id);
            let prete = s.etape.is_none_or(|e| e < lues);
            let ouverte = faite || (chemin && prete);
            chemin = faite;
            Quete { etape: s.id.clone(), graphies: graphies(s.cgp.iter().filter_map(|c| contenu.cgp(c))), faite, ouverte, prete }
        })
        .collect();
    let region = &contenu.bonus.region;
    RegionVue {
        id: region.id.clone(),
        nom: region.nom.clone(),
        periode: region.periode,
        ouverte: true,
        recit_ouvert: chemin,
        finie: lus.contains(&region.id),
        quetes,
    }
}

/// Les étapes dont toutes les lettres ont été vues en classe.
fn etapes_vues(contenu: &Contenu, vus: &HashSet<String>) -> Vec<bool> {
    let mut vues: Vec<bool> = contenu
        .etapes
        .iter()
        .map(|e| !e.cgp.is_empty() && e.cgp.iter().all(|c| vus.contains(&c.id)))
        .collect();
    // Une étape sans nouvelle lettre (les syllabes à trois sons) suit la suivante.
    for i in (0..vues.len().saturating_sub(1)).rev() {
        if contenu.etapes[i].cgp.is_empty() {
            vues[i] = vues[i + 1];
        }
    }
    vues
}

/// Les quêtes se suivent, sauf celles que l'école a déjà couvertes : un enfant
/// qui commence en décembre part de là où en est sa classe.
pub fn regions(
    contenu: &Contenu,
    faites: &HashSet<String>,
    lus: &HashSet<String>,
    vus: &HashSet<String>,
) -> Vec<RegionVue> {
    let vues = etapes_vues(contenu, vus);
    let mut passage = true;
    contenu
        .regions
        .iter()
        .map(|region| {
            let ouverte = passage;
            let mut chemin = ouverte;
            let mut toutes_vues = true;
            let mut quetes = Vec::new();
            for (etape, vue) in contenu.etapes.iter().zip(&vues).filter(|(e, _)| e.region == region.id) {
                let faite = faites.contains(&etape.id);
                quetes.push(Quete {
                    etape: etape.id.clone(),
                    graphies: graphies_de(etape),
                    faite,
                    ouverte: chemin,
                    prete: true,
                });
                chemin = chemin && (faite || *vue);
                toutes_vues &= *vue;
            }
            let finie = lus.contains(&region.id);
            passage = chemin && (finie || toutes_vues);
            RegionVue {
                id: region.id.clone(),
                nom: region.nom.clone(),
                periode: region.periode,
                ouverte,
                recit_ouvert: chemin,
                finie,
                quetes,
            }
        })
        .collect()
}

fn graphies_de(etape: &Etape) -> Vec<String> {
    if etape.cgp.is_empty() {
        // Étape de structure : la pierre montre des groupes de lettres connus.
        return ["fl", "our"].map(String::from).to_vec();
    }
    graphies(etape.cgp.iter())
}

fn graphies<'a>(cgp: impl Iterator<Item = &'a Cgp>) -> Vec<String> {
    let mut vues = HashSet::new();
    cgp.map(|c| c.graphie().to_owned())
        .filter(|g| vues.insert(g.clone()))
        .take(3)
        .collect()
}

/// La dernière étape accessible, qui borne les révisions.
pub fn derniere_etape_ouverte(contenu: &Contenu, regions: &[RegionVue]) -> usize {
    regions
        .iter()
        .flat_map(|r| &r.quetes)
        .filter(|q| q.ouverte)
        .filter_map(|q| contenu.rang_etape(&q.etape))
        .max()
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ensemble(ids: &[&str]) -> HashSet<String> {
        ids.iter().map(|s| (*s).to_owned()).collect()
    }

    #[test]
    fn une_partie_neuve_n_ouvre_que_la_premiere_quete() {
        let c = filou_lecture::contenu_cp().unwrap();
        let vide = HashSet::new();
        let r = regions(&c, &vide, &vide, &vide);
        let ouvertes: Vec<_> =
            r.iter().flat_map(|r| &r.quetes).filter(|q| q.ouverte).map(|q| q.etape.as_str()).collect();
        assert_eq!(ouvertes, ["1-1"]);
        assert!(!r[1].ouverte && !r[0].recit_ouvert);
    }

    #[test]
    fn la_region_suivante_s_ouvre_apres_le_recit() {
        let c = filou_lecture::contenu_cp().unwrap();
        let vide = HashSet::new();
        let faites = ensemble(&["1-1", "1-2", "1-3", "1-4", "1-5", "1-6", "1-7", "1-8"]);
        let avant = regions(&c, &faites, &vide, &vide);
        assert!(avant[0].recit_ouvert && !avant[1].ouverte);
        let apres = regions(&c, &faites, &ensemble(&["prairie"]), &vide);
        assert!(apres[0].finie && apres[1].ouverte);
        assert!(apres[1].quetes[0].ouverte && !apres[1].quetes[1].ouverte);
    }

    #[test]
    fn un_livre_s_ouvre_avec_sa_quete_ou_avec_l_ecole() {
        let c = filou_lecture::contenu_cp().unwrap();
        let vide = HashSet::new();
        let ouverts = |faites: &HashSet<String>, vus: &HashSet<String>| -> Vec<String> {
            livres(&c, faites, &vide, vus).into_iter().filter(|l| l.ouvert).map(|l| l.etape).collect()
        };
        assert!(ouverts(&vide, &vide).is_empty());
        assert_eq!(ouverts(&ensemble(&["1-1", "1-4"]), &vide), ["1-4"]);
        let vus = c.cgp_connus(c.rang_etape("2-2").unwrap()).into_iter().map(String::from).collect();
        assert_eq!(ouverts(&vide, &vus), ["1-3", "1-4", "1-5", "1-6", "1-7", "1-8", "2-1", "2-2"]);
        // Des lettres vues en classe sans celles d'avant ne suffisent pas à lire.
        let isolees = c.etapes[c.rang_etape("3-6").unwrap()].cgp.iter().map(|x| x.id.clone()).collect();
        assert!(ouverts(&vide, &isolees).is_empty());
        let lus = ensemble(&["1-4"]);
        assert!(livres(&c, &lus, &lus, &vide).iter().all(|l| l.lu == (l.etape == "1-4")));
    }

    #[test]
    fn la_vallee_du_vent_attend_les_lettres_pas_l_aventure() {
        let c = filou_lecture::contenu_cp().unwrap();
        let vide = HashSet::new();
        let ouvertes = |faites: &HashSet<String>, vus: &HashSet<String>| -> Vec<String> {
            bonus(&c, faites, &vide, vus).quetes.into_iter().filter(|q| q.ouverte).map(|q| q.etape).collect()
        };
        // Écouter ne demande aucune lettre.
        assert!(bonus(&c, &vide, &vide, &vide).ouverte);
        assert_eq!(ouvertes(&vide, &vide), ["v-1"]);
        // « c » qui fait « s » attend d'avoir été appris, à l'école ou dans le jeu.
        let trois = ensemble(&["v-1", "v-2", "v-3"]);
        assert_eq!(ouvertes(&trois, &vide), ["v-1", "v-2", "v-3"]);
        assert!(!bonus(&c, &trois, &vide, &vide).quetes[3].prete);
        let vus = c.cgp_connus(c.rang_etape("4-9").unwrap()).into_iter().map(String::from).collect();
        assert_eq!(ouvertes(&trois, &vus), ["v-1", "v-2", "v-3", "v-4"]);
        let toutes = c.bonus.seances.iter().map(|s| s.id.clone()).collect();
        assert!(bonus(&c, &toutes, &vide, &vide).recit_ouvert);
        // Et l'aventure ne s'en aperçoit pas.
        let r = regions(&c, &toutes, &ensemble(&["vent"]), &vide);
        assert!(r.len() == 5 && !r[0].quetes[1].ouverte && !r[1].ouverte);
        assert_eq!(derniere_etape_ouverte(&c, &r), 0);
    }

    #[test]
    fn les_sons_vus_en_classe_ouvrent_le_chemin() {
        let c = filou_lecture::contenu_cp().unwrap();
        let vide = HashSet::new();
        // Tout jusqu'à l'étape 2-4 a été vu à l'école.
        let rang = c.rang_etape("2-4").unwrap();
        let vus = c.cgp_connus(rang).into_iter().map(String::from).collect();
        let r = regions(&c, &vide, &vide, &vus);
        assert!(r[1].ouverte && r[1].quetes[0].ouverte);
        assert!(r[1].quetes[4].ouverte && !r[1].quetes[5].ouverte);
        assert_eq!(derniere_etape_ouverte(&c, &r), rang + 1);
    }
}
