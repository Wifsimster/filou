//! Un petit générateur pseudo-aléatoire (splitmix64), sans dépendance :
//! la même graine donne toujours la même suite, ce qui rend les tests exacts
//! et les fichiers audio stables d'une génération à l'autre.

#[derive(Debug, Clone)]
pub struct Hasard(u64);

impl Hasard {
    pub fn new(graine: u64) -> Self {
        Self(graine)
    }

    pub fn depuis_texte(texte: &str) -> Self {
        Self(empreinte(texte))
    }

    fn suivant(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    /// Un entier dans `0..n`. `n` doit être positif.
    pub fn indice(&mut self, n: usize) -> usize {
        (self.suivant() % n as u64) as usize
    }

    pub fn choisir<'a, T>(&mut self, liste: &'a [T]) -> Option<&'a T> {
        if liste.is_empty() { None } else { Some(&liste[self.indice(liste.len())]) }
    }

    pub fn melanger<T>(&mut self, liste: &mut [T]) {
        for i in (1..liste.len()).rev() {
            liste.swap(i, self.indice(i + 1));
        }
    }
}

/// Empreinte FNV-1a sur 64 bits : nomme les fichiers audio.
pub fn empreinte(texte: &str) -> u64 {
    texte.bytes().fold(0xcbf2_9ce4_8422_2325, |h, o| {
        (h ^ u64::from(o)).wrapping_mul(0x0000_0100_0000_01b3)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn meme_graine_meme_suite() {
        let (mut a, mut b) = (Hasard::new(7), Hasard::new(7));
        assert!((0..50).all(|_| a.indice(1000) == b.indice(1000)));
    }

    #[test]
    fn melanger_ne_perd_rien() {
        let mut liste: Vec<_> = (0..20).collect();
        Hasard::new(3).melanger(&mut liste);
        assert_ne!(liste, (0..20).collect::<Vec<_>>());
        liste.sort();
        assert_eq!(liste, (0..20).collect::<Vec<_>>());
    }
}
