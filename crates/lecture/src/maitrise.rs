//! Ce que l'enfant sait, compétence par compétence.
//!
//! Une compétence est un simple identifiant (« cgp:ch », « comprehension »).
//! Le moteur ignore ce qu'il y a derrière : CE1 et CE2 en ajouteront d'autres
//! sans rien changer ici.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};

const MINUTE: i64 = 60;
const JOUR: i64 = 86_400;

/// Délai avant de revoir une compétence, selon son niveau.
const DELAIS: [i64; 7] = [0, MINUTE, 10 * MINUTE, JOUR, 3 * JOUR, 7 * JOUR, 21 * JOUR];

/// À partir de ce niveau, la compétence a été retrouvée au moins un jour après
/// l'avoir apprise : on peut dire qu'elle est acquise.
pub const ACQUIS: u8 = 4;

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Suivi {
    pub niveau: u8,
    pub reussites: u32,
    pub erreurs: u32,
    /// Date à partir de laquelle une révision est utile (secondes Unix).
    pub echeance: i64,
}

impl Suivi {
    pub fn repondre(&mut self, juste: bool, maintenant: i64) {
        if juste {
            self.reussites += 1;
            // Répéter dix fois de suite n'ancre rien : on ne monte que si le
            // délai est écoulé.
            if maintenant >= self.echeance && usize::from(self.niveau) < DELAIS.len() - 1 {
                self.niveau += 1;
            }
        } else {
            self.erreurs += 1;
            self.niveau = self.niveau.saturating_sub(2);
        }
        self.echeance = maintenant + DELAIS[usize::from(self.niveau)];
    }

    pub fn acquis(&self) -> bool {
        self.niveau >= ACQUIS
    }
}

#[derive(Debug, Clone, Default)]
pub struct Carnet(pub HashMap<String, Suivi>);

impl Carnet {
    pub fn niveau(&self, competence: &str) -> u8 {
        self.0.get(competence).map_or(0, |s| s.niveau)
    }

    /// Les compétences déjà rencontrées à revoir, les plus fragiles d'abord.
    pub fn a_revoir(&self, maintenant: i64) -> Vec<&str> {
        let mut dues: Vec<_> = self
            .0
            .iter()
            .filter(|(_, s)| s.echeance <= maintenant)
            .map(|(id, s)| (s.niveau, s.echeance, id.as_str()))
            .collect();
        dues.sort_unstable();
        dues.into_iter().map(|(_, _, id)| id).collect()
    }
}

pub fn competence_cgp(cgp: &str) -> String {
    format!("cgp:{cgp}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn repeter_sans_attendre_ne_fait_pas_monter() {
        let mut s = Suivi::default();
        for _ in 0..10 {
            s.repondre(true, 1000);
        }
        assert_eq!(s.niveau, 1);
        assert!(!s.acquis());
    }

    #[test]
    fn acquis_apres_un_rappel_le_lendemain() {
        let mut s = Suivi::default();
        s.repondre(true, 0);
        s.repondre(true, 2 * MINUTE);
        s.repondre(true, 20 * MINUTE);
        assert!(!s.acquis());
        s.repondre(true, 2 * JOUR);
        assert!(s.acquis());
    }

    #[test]
    fn une_erreur_fait_revenir_vite() {
        let mut s = Suivi { niveau: 4, ..Suivi::default() };
        s.repondre(false, 0);
        assert_eq!(s.niveau, 2);
        assert_eq!(s.echeance, 10 * MINUTE);
        s.repondre(false, 0);
        s.repondre(false, 0);
        assert_eq!(s.niveau, 0);
    }

    #[test]
    fn revoit_le_plus_fragile_d_abord() {
        let mut c = Carnet::default();
        c.0.insert("cgp:a".into(), Suivi { niveau: 3, echeance: 5, ..Suivi::default() });
        c.0.insert("cgp:b".into(), Suivi { niveau: 1, echeance: 9, ..Suivi::default() });
        c.0.insert("cgp:c".into(), Suivi { niveau: 0, echeance: 99, ..Suivi::default() });
        assert_eq!(c.a_revoir(10), ["cgp:b", "cgp:a"]);
    }
}
