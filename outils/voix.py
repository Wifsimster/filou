"""Fabrique toutes les voix du jeu, et vérifie chacune en la réécoutant.

La voix de synthèse (Piper, modèle SIWIS) dit le texte, puis un second modèle
(wav2vec 2, entraîné à transcrire le français en alphabet phonétique) dit ce
qu'il a entendu. Si les deux ne concordent pas, on recommence avec d'autres
réglages et on garde le meilleur essai.

    python -m venv outils/.venv
    outils/.venv/Scripts/python -m pip install -r outils/exigences.txt
    outils/.venv/Scripts/python outils/voix.py            # ce qui manque
    outils/.venv/Scripts/python outils/voix.py --tout     # tout refaire

Les fichiers vont dans client/public/voix. Le texte à dire vient du contenu
lui-même : `cargo run -p filou-lecture --example a_dire`.
"""

import argparse
import re
import subprocess
import sys
import unicodedata
import urllib.request
from pathlib import Path

import numpy as np
import torch
from piper_tts import PiperVoice, SynthesisConfig
from scipy.signal import resample_poly
from transformers import AutoFeatureExtractor, AutoModelForCTC, AutoTokenizer

RACINE = Path(__file__).resolve().parent.parent
MODELES = RACINE / "outils/modeles"
SORTIE = RACINE / "client/public/voix"
VOIX = "fr_FR-siwis-medium"
ADRESSE = f"https://huggingface.co/rhasspy/piper-voices/resolve/main/fr/fr_FR/siwis/medium/{VOIX}"
OREILLE = "Cnam-LMSSC/wav2vec2-french-phonemizer"
VOYELLES = "aeiouyøœəɛɔɑ"
NASALE = "\u0303"


# ───────────────────────── Phonèmes ─────────────────────────


def phonemes(texte: str) -> list[str]:
    """Découpe une transcription en sons, sans accents toniques ni pauses."""
    sons: list[str] = []
    for c in unicodedata.normalize("NFD", texte):
        if c == NASALE and sons:
            sons[-1] += c
        elif c.isalpha() and unicodedata.category(c) != "Lm":
            sons.append({"g": "ɡ", "r": "ʁ", "ɹ": "ʁ", "ʀ": "ʁ"}.get(c, c))
    return sons


PROCHES = [set("eɛ"), set("oɔ"), set("øœə"), set("aɑ"), {"ɛ" + NASALE, "œ" + NASALE}, set("yɥ"), set("uw"), set("ij")]


def cout(a: str, b: str) -> float:
    if a == b:
        return 0
    return 0.2 if any(a in p and b in p for p in PROCHES) else 1


def ecart(voulu: list[str], entendu: list[str]) -> float:
    """Distance d'édition ; un e muet en plus ou en moins ne compte presque pas."""
    muet = lambda s: 0.2 if s in "əø" else 1  # noqa: E731
    d = np.zeros((len(voulu) + 1, len(entendu) + 1))
    for i, s in enumerate(voulu):
        d[i + 1, 0] = d[i, 0] + muet(s)
    for j, s in enumerate(entendu):
        d[0, j + 1] = d[0, j] + muet(s)
    for i, a in enumerate(voulu):
        for j, b in enumerate(entendu):
            d[i + 1, j + 1] = min(d[i, j] + cout(a, b), d[i, j + 1] + muet(a), d[i + 1, j] + muet(b))
    return float(d[-1, -1])


def accentuer(api: str) -> str:
    """Place l'accent sur la dernière voyelle, comme en français."""
    api = unicodedata.normalize("NFD", api)
    for i in range(len(api) - 1, -1, -1):
        if api[i] in VOYELLES:
            return f"{api[:i]}ˈ{api[i:]}"
    return api


# Mal lus au milieu d'une phrase (« dosse », « chu », « lait-t-et », « bé-err-err ») :
# on les écrit comme ils se disent.
REDITES = [(r"\bdos\b", "dau"), (r"\b([Cc]hut)s?\b", r"\1e"), (r"\blait et\b", "laie et"), (r"\bBrrr\b", "Breu")]


def oral(texte: str) -> str:
    for ecrit, dit in REDITES:
        texte = re.sub(ecrit, dit, texte)
    return texte


# ───────────────────────── Parler, écouter ─────────────────────────


class Bouche:
    def __init__(self) -> None:
        MODELES.mkdir(exist_ok=True)
        for fin in (".onnx", ".onnx.json"):
            fichier = MODELES / (VOIX + fin)
            if not fichier.exists():
                print("Téléchargement de", fichier.name)
                urllib.request.urlretrieve(ADRESSE + fin, fichier)
        self.voix = PiperVoice.load(MODELES / f"{VOIX}.onnx", include_alignments=True)
        self.frequence = self.voix.config.sample_rate

    def phonemes(self, texte: str) -> list[str]:
        return phonemes("".join("".join(p) for p in self.voix.phonemize(oral(texte))))

    def dire(self, texte: str, lenteur: float, vie: float) -> np.ndarray:
        reglage = SynthesisConfig(length_scale=lenteur, noise_scale=vie, noise_w_scale=vie)
        silence = np.zeros(int(self.frequence * 0.22), np.float32)
        morceaux: list[np.ndarray] = []
        for phrase in self.voix.synthesize(oral(texte), reglage):
            morceaux += [rogner(phrase.audio_float_array, self.frequence), silence]
        return np.concatenate(morceaux[:-1])

    def dire_mot(self, api: str, amorce: str, lenteur: float, vie: float) -> np.ndarray:
        signal, bornes = self.aligner(f"{amorce}{api}.", lenteur, vie)
        debut = max((fin for son, _, fin in bornes if son == ","), default=0)
        return rogner(signal[debut:], self.frequence)

    def aligner(self, api: str, lenteur: float, vie: float = 0.25) -> tuple[np.ndarray, list[tuple[str, int, int]]]:
        """Le signal, et où commence et finit chaque phonème."""
        reglage = SynthesisConfig(length_scale=lenteur, noise_scale=vie, noise_w_scale=vie)
        (c,) = self.voix.synthesize(f"[[{api}]]", reglage, include_alignments=True)
        bornes, t = [], 0
        for a in c.phoneme_alignments:
            bornes.append((a.phoneme, t, t + int(a.num_samples)))
            t += int(a.num_samples)
        return c.audio_float_array, bornes


class Oreille:
    def __init__(self) -> None:
        self.mesures = AutoFeatureExtractor.from_pretrained(OREILLE)
        self.lettres = AutoTokenizer.from_pretrained(OREILLE)
        self.modele = AutoModelForCTC.from_pretrained(OREILLE).eval()

    def entendre(self, signal: np.ndarray, frequence: int) -> list[str]:
        bord = np.zeros(frequence // 2)
        s = resample_poly(np.concatenate([bord, signal, bord]), 320, 441)
        entree = self.mesures(s, sampling_rate=16000, return_tensors="pt").input_values
        with torch.inference_mode():
            ids = self.modele(entree).logits.argmax(-1)[0]
        return phonemes(self.lettres.decode(ids))


# ───────────────────────── Signal ─────────────────────────


def rogner(s: np.ndarray, f: int, seuil: float = 0.012, marge: float = 0.045) -> np.ndarray:
    """Enlève le silence des bords, en gardant un souffle de marge."""
    pas = f // 200
    niveau = np.sqrt(np.convolve(s**2, np.ones(pas) / pas, "same"))
    fort = np.flatnonzero(niveau > seuil * max(1e-6, np.abs(s).max()) * 2)
    if not len(fort):
        return s
    m = int(marge * f)
    return s[max(0, fort[0] - m) : fort[-1] + m]


def adoucir(s: np.ndarray, f: int, entree: float = 0.006, sortie: float = 0.02) -> np.ndarray:
    s = s.copy()
    a, b = int(entree * f), int(sortie * f)
    s[:a] *= np.linspace(0, 1, a)
    s[-b:] *= np.linspace(1, 0, b)
    return s


def egaliser(s: np.ndarray, cible: float = 0.13) -> np.ndarray:
    """Même volume perçu partout, sans jamais saturer."""
    fort = np.abs(s) > 0.05 * np.abs(s).max()
    gain = cible / np.sqrt(np.mean(s[fort] ** 2))
    return s * min(gain, 0.89 / np.abs(s).max())


def ecrire(s: np.ndarray, f: int, fichier: Path, debit: str = "48k") -> None:
    fichier.parent.mkdir(parents=True, exist_ok=True)
    pcm = (np.clip(s, -1, 1) * 32767).astype("<i2").tobytes()
    commande = f"ffmpeg -y -loglevel error -f s16le -ar {f} -ac 1 -i - -c:a libmp3lame -b:a {debit} -map_metadata -1".split()
    # Un arrêt en pleine écriture ne doit pas laisser un fichier tronqué.
    essai = fichier.with_suffix(".tmp.mp3")
    subprocess.run([*commande, str(essai)], input=pcm, check=True)
    essai.replace(fichier)


# ───────────────────────── Fabrication ─────────────────────────

# Un mot sort plus net au bout d'une courte phrase, coupée ensuite à la virgule.
VOICI, BIEN, SEUL = "vwasˈi, ", "ekˈut bjˈɛ" + NASALE + ", ", ""
ESSAIS_MOT = [(VOICI, 1.15, 0.35), (BIEN, 1.08, 0.5), (VOICI, 1.2, 0.2), (SEUL, 1.15, 0.35), (VOICI, 1.05, 0.6), (BIEN, 1.2, 0.3), (SEUL, 1.05, 0.5)]
ESSAIS_PHRASE = [(1.08, 0.5), (1.15, 0.35), (1.0, 0.667), (1.25, 0.2), (1.18, 0.667)]
FAMILLES = str.maketrans({"ɔ": "o", "ɒ": "o", "œ": "ø", "ə": "ø", "ɛ": "e", "ɥ": "y", "j": "i", "w": "u", "ɑ": "a"})


def meme_mot(a: list[str], b: list[str]) -> bool:
    """La même prononciation, à l'ouverture des voyelles et aux e muets près."""
    a, b = (
        "".join(s for s in "".join(l).translate(FAMILLES).replace("ø" + NASALE, "e" + NASALE) if s != "ø") for l in (a, b)
    )
    return a == b


def fabriquer(texte: str, api: str, bouche: Bouche, oreille: Oreille) -> tuple[np.ndarray, float, str, str]:
    """Le meilleur essai, son écart moyen par son, ce qu'il fallait dire et ce que l'oreille a entendu."""
    if texte == "et":
        return isoler("e", bouche), 0, "e", "e"
    if api:
        # La voix connaît les nuances (« porte », « moto ») ; le contenu, lui, ne se trompe jamais de mot.
        dicte = "".join("".join(p) for p in bouche.voix.phonemize(f"{texte}.")).replace(".", "").replace("-", "").strip()
        if not meme_mot(phonemes(dicte), phonemes(api)):
            dicte = accentuer(api)
        if [s for s in phonemes(dicte) if s[0] in VOYELLES] == ["ə"]:
            dicte = dicte.replace("ə", "ø")
        voulu = phonemes(dicte)
        essais = (lambda e=e: bouche.dire_mot(dicte, *e) for e in ESSAIS_MOT)
    else:
        voulu = bouche.phonemes(texte)
        essais = (lambda e=e: bouche.dire(texte, *e) for e in ESSAIS_PHRASE)
    mieux = None
    for essai in essais:
        signal = essai()
        entendu = oreille.entendre(signal, bouche.frequence)
        e = ecart(voulu, entendu) / max(1, len(voulu))
        if mieux is None or e < mieux[1] - 0.01:
            mieux = (signal, e, "".join(voulu), "".join(entendu))
        if e < 0.02:
            break
    return mieux


ELISIONS = {"c'": "s", "d'": "d", "j'": "ʒ", "l'": "l", "m'": "m", "n'": "n", "qu'": "k", "s'": "s", "t'": "t"}


def croiser(lignes: list[list[str]], bouche: Bouche) -> list[str]:
    """Les phrases où un mot n'est pas dit comme le lexique le découpe.

    L'oreille compare la voix à ce que la synthèse voulait dire : si la synthèse
    se trompe de mot, elle n'y voit rien. Le contenu, lui, connaît la réponse.
    """

    def simple(sons: list[str]) -> str:
        s = "".join(sons).translate(FAMILLES).replace("ø" + NASALE, "e" + NASALE)
        return s.replace("ø", "").replace("ɲ", "ni").replace("tʃ", "ʃ")

    # Une lettre double s'écrit deux fois au lexique, mais ne s'entend souvent qu'une.
    lexique = {t.lower(): re.sub(r"(.)\1", r"\1\1?", simple(phonemes(api))) for _, _, api, t in lignes if api}
    lexique |= ELISIONS | {"six": "si", "dix": "di"}  # « six carottes »
    fautes = []
    for texte in (t for _, _, api, t in lignes if not api):
        mots = re.findall(r"\w+'?", texte.lower())
        if any(m not in lexique for m in mots):
            continue
        dit = simple(bouche.phonemes(texte))
        for mot in mots:
            trouve = re.match(f"[ztn]?{lexique[mot]}", dit)  # avec ou sans liaison
            if not trouve:
                break
            dit = dit[trouve.end() :]
        if dit:
            fautes.append(f"{texte}  (vers « {mot} », dit {dit})")
    return fautes


CONTINUES = "lʁfʒvʃmnzsɲ"
BREVES = "ptkbdɡ"
GLISSEES = "jw"
# Dits tout seuls, ces sons dérapent (« é » devient « è ») : on les prend au bout
# d'un vrai mot. Choix faits en mesurant les formants de chaque essai.
APPUIS = {"e": "beb[ˈe].", "ɑ" + NASALE: "d[ˈɑ" + NASALE + "].", "ɲ": "mɔ" + NASALE + "ta[ɲ]."}


def isoler(api: str, bouche: Bouche) -> np.ndarray:
    """Un son seul, comme le ferait un enseignant : tenu s'il peut l'être, bref sinon.

    Le modèle ne sait dire que des mots. On lui fait donc dire une syllabe, puis
    on découpe le son voulu grâce à la durée qu'il donne à chaque phonème.
    """
    api = unicodedata.normalize("NFD", api)
    f = bouche.frequence

    def couper(cadre: str, lenteur: float, avant: float = 0, apres: float = 0) -> np.ndarray:
        """Le passage entre crochets du cadre, à quelques millisecondes près."""
        nu = cadre.replace("[", "").replace("]", "")
        signal, bornes = bouche.aligner(nu, lenteur)
        sons = [b for b in bornes if b[0] not in "^$_"]
        debut = sons[cadre.index("[")][1]
        fin = sons[cadre.index("]") - 2][2]
        return signal[max(0, int(debut + avant * f)) : int(fin + apres * f)]

    if api in APPUIS:
        return adoucir(tenir(couper(APPUIS[api], 2.2, 0.02), f, 0.42), f, 0.02, 0.1)
    if api in CONTINUES:
        return adoucir(tenir(couper(f"a[{api}]ˈa.", 2.6, 0.02, -0.03), f, 0.5), f, 0.05, 0.12)
    if api in BREVES or api in GLISSEES:
        vif = rogner(couper(f"[{api}]ˈə.", 1.0, 0, 0.075), f, marge=0.008)
        return adoucir(vif, f, 0.002, 0.06)
    if api in ("ks", "ɡz"):
        return adoucir(couper(f"a[{api}]ˈa.", 1.6, 0.01, -0.01), f, 0.004, 0.08)
    pleine = len(phonemes(api)) == 1
    signal, _ = bouche.aligner(f"{accentuer(api)}.", 2.1 if pleine else 1.6)
    return adoucir(rogner(signal, f, marge=0.01), f, 0.015, 0.09)


def tenir(s: np.ndarray, f: int, duree: float) -> np.ndarray:
    """Prolonge un son tenu : on reprend son milieu, fondu dans lui-même."""
    n = int(duree * f)
    if len(s) >= n:
        return s[:n]
    a, b = int(len(s) * 0.3), int(len(s) * 0.75)
    milieu, fondu = s[a:b], int((b - a) * 0.4)
    monte = np.sqrt(np.linspace(0, 1, fondu))
    sortie = s[:b].copy()
    while len(sortie) < n:
        sortie[-fondu:] = sortie[-fondu:] * monte[::-1] + milieu[:fondu] * monte
        sortie = np.concatenate([sortie, milieu[fondu:]])
    return sortie[:n]


def lister() -> list[list[str]]:
    commande = "cargo run -q -p filou-lecture --example a_dire".split()
    sortie = subprocess.run(commande, cwd=RACINE, capture_output=True, check=True).stdout
    return [ligne.split("\t") for ligne in sortie.decode("utf-8").splitlines()]


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--tout", action="store_true", help="refaire aussi ce qui existe déjà")
    p.add_argument("--seulement", nargs="*", help="textes à refaire")
    p.add_argument("--sons", action="store_true", help="refaire les sons isolés")
    p.add_argument("--croiser", action="store_true", help="chercher les mots mal prononcés dans les phrases")
    options = p.parse_args()

    tout = lister()
    sons = [x for x in tout if x[0] == "son"]
    if options.sons or options.tout or any(not (SORTIE / f"sons/{id}.mp3").exists() for _, id, _, _ in sons):
        bouche = Bouche()
        for _, id, api, _ in sons:
            signal = egaliser(isoler(api, bouche), 0.16)
            silence = np.zeros(int(0.03 * bouche.frequence))
            ecrire(np.concatenate([silence, signal, silence]), bouche.frequence, SORTIE / f"sons/{id}.mp3", "64k")
        print(len(sons), "sons isolés")
    if options.sons:
        return

    lignes = [x for x in tout if x[0] == "texte"]
    if options.croiser:
        print("\n".join(croiser(lignes, Bouche())))
        return
    attendus = {f"{id}.mp3" for _, id, _, _ in lignes}
    for vieux in SORTIE.glob("*.mp3"):
        if vieux.name not in attendus:
            vieux.unlink()

    def a_faire(id: str, texte: str) -> bool:
        if options.seulement is not None:
            return texte in options.seulement
        return options.tout or not (SORTIE / f"{id}.mp3").exists()

    lignes = [x for x in lignes if a_faire(x[1], x[3])]
    print(len(lignes), "textes à dire")
    if not lignes:
        return
    bouche, oreille = Bouche(), Oreille()
    douteux = []
    for n, (_, id, api, texte) in enumerate(lignes, 1):
        signal, e, voulu, entendu = fabriquer(texte, api, bouche, oreille)
        ecrire(egaliser(adoucir(signal, bouche.frequence)), bouche.frequence, SORTIE / f"{id}.mp3")
        # Un seul mot raté suffit, même noyé dans une longue phrase.
        if e > 0.1 or e * len(voulu) >= 1.5:
            douteux.append((e, texte, voulu, entendu))
        if n % 100 == 0:
            print(n, "faits,", len(douteux), "douteux", flush=True)
    print(f"\n{len(douteux)} textes à réécouter (écart moyen par son) :")
    for e, texte, voulu, entendu in sorted(douteux, reverse=True):
        print(f"  {e:.2f}  {texte}  voulu {voulu}  entendu {entendu}")


if __name__ == "__main__":
    main()
