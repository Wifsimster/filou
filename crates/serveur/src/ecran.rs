//! Comment le jeu occupe l'écran, pour la fenêtre Windows seulement.
//!
//! Dans un navigateur, la page s'en charge toute seule. Dans la fenêtre, c'est
//! Windows qui décide : la page demande, et `crates/application` applique.

use serde::{Deserialize, Serialize};

/// La place que prend la fenêtre. « Sans bordure » garde une fenêtre, sans sa
/// barre de titre : la barre des tâches reste à portée, et changer de fenêtre
/// est immédiat. « Plein écran » ne laisse rien d'autre.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Ecran {
    #[default]
    Fenetre,
    SansBordure,
    PleinEcran,
}

/// La fenêtre, vue du serveur : de quoi la régler, sans rien savoir de Tauri.
/// Le serveur seul n'en a pas, et refuse la demande.
#[derive(Default)]
pub struct Afficheur(Option<Box<Reglage>>);

type Reglage = dyn Fn(Ecran) -> Result<(), String> + Send + Sync;

impl Afficheur {
    pub fn nouveau(regler: impl Fn(Ecran) -> Result<(), String> + Send + Sync + 'static) -> Self {
        Self(Some(Box::new(regler)))
    }

    pub(crate) fn regler(&self, ecran: Ecran) -> Result<(), String> {
        let Some(regler) = &self.0 else { return Err("cette édition n'a pas de fenêtre".into()) };
        regler(ecran)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;
    use std::sync::atomic::{AtomicUsize, Ordering};

    #[test]
    fn la_demande_arrive_telle_quelle_a_la_fenetre() {
        static RECUS: Mutex<Vec<Ecran>> = Mutex::new(Vec::new());
        let afficheur = Afficheur::nouveau(|ecran| {
            RECUS.lock().unwrap().push(ecran);
            Ok(())
        });
        for ecran in [Ecran::PleinEcran, Ecran::SansBordure, Ecran::Fenetre] {
            afficheur.regler(ecran).unwrap();
        }
        assert_eq!(*RECUS.lock().unwrap(), [Ecran::PleinEcran, Ecran::SansBordure, Ecran::Fenetre]);
    }

    #[test]
    fn sans_fenetre_la_demande_est_refusee() {
        static ESSAIS: AtomicUsize = AtomicUsize::new(0);
        assert!(Afficheur::default().regler(Ecran::PleinEcran).is_err());
        let fachee = Afficheur::nouveau(|_| {
            ESSAIS.fetch_add(1, Ordering::Relaxed);
            Err("la fenêtre n'est pas encore là".into())
        });
        assert!(fachee.regler(Ecran::Fenetre).is_err());
        assert_eq!(ESSAIS.load(Ordering::Relaxed), 1);
    }

    /// Les noms voyagent entre la page et le serveur : ils ne changent pas.
    #[test]
    fn les_noms_sont_ceux_de_la_page() {
        let nom = |e: Ecran| serde_json::to_string(&e).unwrap();
        assert_eq!(nom(Ecran::Fenetre), "\"fenetre\"");
        assert_eq!(nom(Ecran::SansBordure), "\"sans-bordure\"");
        assert_eq!(nom(Ecran::PleinEcran), "\"plein-ecran\"");
        assert!(serde_json::from_str::<Ecran>("\"grand\"").is_err());
    }
}
