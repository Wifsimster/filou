//! Où en est l'enfant : quelles régions et quelles quêtes sont ouvertes.

use std::collections::HashSet;

use filou_lecture::Contenu;
use filou_lecture::contenu::Etape;
use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct Quete {
    pub etape: String,
    /// Les lettres de la quête, telles qu'elles s'affichent sur la pierre.
    pub graphies: Vec<String>,
    pub faite: bool,
    pub ouverte: bool,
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

/// Les quêtes se suivent, sauf celles que l'école a déjà couvertes : un enfant
/// qui commence en décembre part de là où en est sa classe.
pub fn regions(
    contenu: &Contenu,
    faites: &HashSet<String>,
    lus: &HashSet<String>,
    vus: &HashSet<String>,
) -> Vec<RegionVue> {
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
                    graphies: graphies(etape),
                    faite,
                    ouverte: chemin,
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

fn graphies(etape: &Etape) -> Vec<String> {
    if etape.cgp.is_empty() {
        // Étape de structure : la pierre montre des groupes de lettres connus.
        return ["fl", "our"].map(String::from).to_vec();
    }
    let mut vues = HashSet::new();
    etape
        .cgp
        .iter()
        .map(|c| c.graphie().to_owned())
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
