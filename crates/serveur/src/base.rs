//! Les sauvegardes, dans un seul fichier SQLite.

use std::collections::{HashMap, HashSet};
use std::path::Path;

use filou_lecture::{Carnet, Suivi};
use rusqlite::{Connection, OptionalExtension, Result, params};
use serde::Serialize;

/// Son nom, dans le dossier des sauvegardes.
pub const FICHIER: &str = "filou.db";

/// Un seul foyer aujourd'hui. La colonne existe pour pouvoir en accueillir
/// d'autres plus tard sans migrer les données des enfants.
const FOYER: i64 = 1;

const SCHEMA: &str = "
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS foyer (id INTEGER PRIMARY KEY, nom TEXT NOT NULL);
    INSERT OR IGNORE INTO foyer (id, nom) VALUES (1, 'Maison');
    CREATE TABLE IF NOT EXISTS enfant (
        id INTEGER PRIMARY KEY,
        foyer INTEGER NOT NULL REFERENCES foyer(id),
        prenom TEXT NOT NULL,
        avatar TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS quete_faite (
        enfant INTEGER NOT NULL REFERENCES enfant(id) ON DELETE CASCADE,
        niveau TEXT NOT NULL,
        etape TEXT NOT NULL,
        fois INTEGER NOT NULL DEFAULT 1,
        PRIMARY KEY (enfant, niveau, etape)
    );
    CREATE TABLE IF NOT EXISTS recit_lu (
        enfant INTEGER NOT NULL REFERENCES enfant(id) ON DELETE CASCADE,
        niveau TEXT NOT NULL,
        region TEXT NOT NULL,
        PRIMARY KEY (enfant, niveau, region)
    );
    CREATE TABLE IF NOT EXISTS livre_lu (
        enfant INTEGER NOT NULL REFERENCES enfant(id) ON DELETE CASCADE,
        niveau TEXT NOT NULL,
        etape TEXT NOT NULL,
        PRIMARY KEY (enfant, niveau, etape)
    );
    CREATE TABLE IF NOT EXISTS suivi (
        enfant INTEGER NOT NULL REFERENCES enfant(id) ON DELETE CASCADE,
        competence TEXT NOT NULL,
        niveau INTEGER NOT NULL,
        reussites INTEGER NOT NULL,
        erreurs INTEGER NOT NULL,
        echeance INTEGER NOT NULL,
        PRIMARY KEY (enfant, competence)
    );
    CREATE TABLE IF NOT EXISTS confusion (
        enfant INTEGER NOT NULL REFERENCES enfant(id) ON DELETE CASCADE,
        attendu TEXT NOT NULL,
        lu TEXT NOT NULL,
        fois INTEGER NOT NULL,
        PRIMARY KEY (enfant, attendu, lu)
    );
    CREATE TABLE IF NOT EXISTS vu_en_classe (
        enfant INTEGER NOT NULL REFERENCES enfant(id) ON DELETE CASCADE,
        cgp TEXT NOT NULL,
        PRIMARY KEY (enfant, cgp)
    );
    CREATE TABLE IF NOT EXISTS journee (
        enfant INTEGER NOT NULL REFERENCES enfant(id) ON DELETE CASCADE,
        jour TEXT NOT NULL,
        epreuves INTEGER NOT NULL,
        justes INTEGER NOT NULL,
        PRIMARY KEY (enfant, jour)
    );
    CREATE TABLE IF NOT EXISTS envoi_recu (
        enfant INTEGER NOT NULL REFERENCES enfant(id) ON DELETE CASCADE,
        envoi TEXT NOT NULL,
        PRIMARY KEY (enfant, envoi)
    );
    CREATE TABLE IF NOT EXISTS fluence (
        id INTEGER PRIMARY KEY,
        enfant INTEGER NOT NULL REFERENCES enfant(id) ON DELETE CASCADE,
        titre TEXT NOT NULL,
        mots_par_minute INTEGER NOT NULL,
        prepare INTEGER NOT NULL,
        jour TEXT NOT NULL
    );
";

#[derive(Debug, Clone, Serialize)]
pub struct Enfant {
    pub id: i64,
    pub prenom: String,
    pub avatar: String,
}

#[derive(Debug, Serialize)]
pub struct Confusion {
    pub attendu: String,
    pub lu: String,
    pub fois: u32,
}

#[derive(Debug, Serialize)]
pub struct Journee {
    pub jour: String,
    pub epreuves: u32,
    pub justes: u32,
}

#[derive(Debug, Serialize)]
pub struct MesureFluence {
    pub titre: String,
    pub mots_par_minute: u32,
    pub prepare: bool,
    pub jour: String,
}

/// Une correspondance ratée : la compétence, et ce qui a été lu à la place.
pub type Rate = (String, Option<String>);

/// Le résultat d'une épreuve.
pub struct Resultat {
    /// Choisi par l'appareil : le même résultat peut arriver deux fois quand
    /// l'accusé de réception s'est perdu.
    pub envoi: String,
    pub acquis: Vec<String>,
    pub rates: Vec<Rate>,
    /// Quand l'enfant a répondu (secondes Unix), pas quand le serveur l'a su.
    pub quand: i64,
}

pub struct Base(Connection);

impl Base {
    pub fn ouvrir(chemin: &Path) -> Result<Self> {
        Self::preparer(Connection::open(chemin)?)
    }

    /// Une copie complète et cohérente, arrivée jusqu'au disque.
    pub fn copier(&self, chemin: &Path) -> std::result::Result<(), Box<dyn std::error::Error>> {
        let provisoire = chemin.with_extension("tmp");
        // SQLite refuse d'écrire sur un fichier qui existe ; s'il reste là, il le dira.
        let _ = std::fs::remove_file(&provisoire);
        self.0.execute("VACUUM INTO ?1", [provisoire.to_string_lossy()])?;
        std::fs::File::options().write(true).open(&provisoire)?.sync_all()?;
        std::fs::rename(provisoire, chemin)?;
        Ok(())
    }

    #[cfg(test)]
    pub fn en_memoire() -> Result<Self> {
        Self::preparer(Connection::open_in_memory()?)
    }

    fn preparer(connexion: Connection) -> Result<Self> {
        connexion.execute_batch(SCHEMA)?;
        Ok(Self(connexion))
    }

    pub fn enfants(&self) -> Result<Vec<Enfant>> {
        self.0
            .prepare("SELECT id, prenom, avatar FROM enfant WHERE foyer = ?1 ORDER BY id")?
            .query_map([FOYER], lire_enfant)?
            .collect()
    }

    pub fn enfant(&self, id: i64) -> Result<Option<Enfant>> {
        self.0
            .query_row("SELECT id, prenom, avatar FROM enfant WHERE id = ?1", [id], lire_enfant)
            .optional()
    }

    pub fn creer_enfant(&self, prenom: &str, avatar: &str) -> Result<Enfant> {
        self.0.execute(
            "INSERT INTO enfant (foyer, prenom, avatar) VALUES (?1, ?2, ?3)",
            params![FOYER, prenom, avatar],
        )?;
        Ok(Enfant { id: self.0.last_insert_rowid(), prenom: prenom.into(), avatar: avatar.into() })
    }

    pub fn habiller(&self, id: i64, avatar: &str) -> Result<bool> {
        Ok(self.0.execute("UPDATE enfant SET avatar = ?2 WHERE id = ?1", params![id, avatar])? > 0)
    }

    pub fn supprimer_enfant(&self, id: i64) -> Result<bool> {
        Ok(self.0.execute("DELETE FROM enfant WHERE id = ?1", [id])? > 0)
    }

    pub fn quetes_faites(&self, enfant: i64, niveau: &str) -> Result<HashSet<String>> {
        self.colonne("SELECT etape FROM quete_faite WHERE enfant = ?1 AND niveau = ?2", enfant, niveau)
    }

    pub fn recits_lus(&self, enfant: i64, niveau: &str) -> Result<HashSet<String>> {
        self.colonne("SELECT region FROM recit_lu WHERE enfant = ?1 AND niveau = ?2", enfant, niveau)
    }

    pub fn livres_lus(&self, enfant: i64, niveau: &str) -> Result<HashSet<String>> {
        self.colonne("SELECT etape FROM livre_lu WHERE enfant = ?1 AND niveau = ?2", enfant, niveau)
    }

    fn colonne(&self, sql: &str, enfant: i64, niveau: &str) -> Result<HashSet<String>> {
        self.0.prepare(sql)?.query_map(params![enfant, niveau], |l| l.get(0))?.collect()
    }

    pub fn finir_quete(&self, enfant: i64, niveau: &str, etape: &str) -> Result<()> {
        self.0.execute(
            "INSERT INTO quete_faite (enfant, niveau, etape) VALUES (?1, ?2, ?3)
             ON CONFLICT DO UPDATE SET fois = fois + 1",
            params![enfant, niveau, etape],
        )?;
        Ok(())
    }

    pub fn finir_recit(&self, enfant: i64, niveau: &str, region: &str) -> Result<()> {
        self.0.execute(
            "INSERT INTO recit_lu (enfant, niveau, region) VALUES (?1, ?2, ?3) ON CONFLICT DO NOTHING",
            params![enfant, niveau, region],
        )?;
        Ok(())
    }

    pub fn finir_livre(&self, enfant: i64, niveau: &str, etape: &str) -> Result<()> {
        self.0.execute(
            "INSERT INTO livre_lu (enfant, niveau, etape) VALUES (?1, ?2, ?3) ON CONFLICT DO NOTHING",
            params![enfant, niveau, etape],
        )?;
        Ok(())
    }

    pub fn carnet(&self, enfant: i64) -> Result<Carnet> {
        let suivis: Result<HashMap<String, Suivi>> = self
            .0
            .prepare("SELECT competence, niveau, reussites, erreurs, echeance FROM suivi WHERE enfant = ?1")?
            .query_map([enfant], |l| {
                let suivi = Suivi {
                    niveau: l.get(1)?,
                    reussites: l.get(2)?,
                    erreurs: l.get(3)?,
                    echeance: l.get(4)?,
                };
                Ok((l.get(0)?, suivi))
            })?
            .collect();
        Ok(Carnet(suivis?))
    }

    /// Enregistre une réponse : les compétences qui progressent, celles qui
    /// ont manqué, et les confusions observées. Tout ou rien, et une seule fois.
    pub fn repondre(&mut self, enfant: i64, r: &Resultat) -> Result<()> {
        let Resultat { envoi, acquis, rates, quand } = r;
        let mut carnet = self.carnet(enfant)?;
        let transaction = self.0.transaction()?;
        let nouveau = transaction.execute(
            "INSERT INTO envoi_recu (enfant, envoi) VALUES (?1, ?2) ON CONFLICT DO NOTHING",
            params![enfant, envoi],
        )?;
        if nouveau == 0 {
            return Ok(());
        }
        {
            let mut ecrire = transaction.prepare(
                "INSERT INTO suivi (enfant, competence, niveau, reussites, erreurs, echeance)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                 ON CONFLICT DO UPDATE SET niveau = ?3, reussites = ?4, erreurs = ?5, echeance = ?6",
            )?;
            let resultats = acquis.iter().map(|c| (c, true)).chain(rates.iter().map(|(c, _)| (c, false)));
            for (competence, juste) in resultats {
                let s = carnet.0.entry(competence.clone()).or_default();
                s.repondre(juste, *quand);
                ecrire.execute(params![enfant, competence, s.niveau, s.reussites, s.erreurs, s.echeance])?;
            }
        }
        for (attendu, lu) in rates {
            if let Some(lu) = lu {
                transaction.execute(
                    "INSERT INTO confusion (enfant, attendu, lu, fois) VALUES (?1, ?2, ?3, 1)
                     ON CONFLICT DO UPDATE SET fois = fois + 1",
                    params![enfant, attendu, lu],
                )?;
            }
        }
        transaction.execute(
            "INSERT INTO journee (enfant, jour, epreuves, justes) VALUES (?1, date(?3, 'unixepoch', 'localtime'), 1, ?2)
             ON CONFLICT DO UPDATE SET epreuves = epreuves + 1, justes = justes + ?2",
            params![enfant, u32::from(rates.is_empty() && !acquis.is_empty()), quand],
        )?;
        transaction.commit()
    }

    pub fn vus_en_classe(&self, enfant: i64) -> Result<HashSet<String>> {
        self.0
            .prepare("SELECT cgp FROM vu_en_classe WHERE enfant = ?1")?
            .query_map([enfant], |l| l.get(0))?
            .collect()
    }

    pub fn noter_vus(&mut self, enfant: i64, cgp: &[String]) -> Result<()> {
        let transaction = self.0.transaction()?;
        transaction.execute("DELETE FROM vu_en_classe WHERE enfant = ?1", [enfant])?;
        for c in cgp {
            transaction.execute(
                "INSERT INTO vu_en_classe (enfant, cgp) VALUES (?1, ?2) ON CONFLICT DO NOTHING",
                params![enfant, c],
            )?;
        }
        transaction.commit()
    }

    /// Les confusions qui se répètent : une seule fois, c'est une étourderie.
    pub fn confusions(&self, enfant: i64) -> Result<Vec<Confusion>> {
        self.0
            .prepare(
                "SELECT attendu, lu, fois FROM confusion
                 WHERE enfant = ?1 AND fois >= 2 ORDER BY fois DESC LIMIT 8",
            )?
            .query_map([enfant], |l| Ok(Confusion { attendu: l.get(0)?, lu: l.get(1)?, fois: l.get(2)? }))?
            .collect()
    }

    pub fn journees(&self, enfant: i64) -> Result<Vec<Journee>> {
        self.0
            .prepare(
                "SELECT jour, epreuves, justes FROM journee
                 WHERE enfant = ?1 AND jour > date('now', 'localtime', '-14 days') ORDER BY jour",
            )?
            .query_map([enfant], |l| Ok(Journee { jour: l.get(0)?, epreuves: l.get(1)?, justes: l.get(2)? }))?
            .collect()
    }

    pub fn mesurer_fluence(&self, enfant: i64, titre: &str, mots_par_minute: u32, prepare: bool) -> Result<()> {
        self.0.execute(
            "INSERT INTO fluence (enfant, titre, mots_par_minute, prepare, jour)
             VALUES (?1, ?2, ?3, ?4, date('now', 'localtime'))",
            params![enfant, titre, mots_par_minute, prepare],
        )?;
        Ok(())
    }

    pub fn fluences(&self, enfant: i64) -> Result<Vec<MesureFluence>> {
        self.0
            .prepare("SELECT titre, mots_par_minute, prepare, jour FROM fluence WHERE enfant = ?1 ORDER BY id")?
            .query_map([enfant], |l| {
                Ok(MesureFluence {
                    titre: l.get(0)?,
                    mots_par_minute: l.get(1)?,
                    prepare: l.get(2)?,
                    jour: l.get(3)?,
                })
            })?
            .collect()
    }
}

fn lire_enfant(ligne: &rusqlite::Row) -> Result<Enfant> {
    Ok(Enfant { id: ligne.get(0)?, prenom: ligne.get(1)?, avatar: ligne.get(2)? })
}
