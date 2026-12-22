/** Prépare la voix du parent : un WAV court, sans blanc autour, au bon volume. */

const FREQUENCE = 24_000;

/** Garde ce qui s'entend, avec un souffle de marge. `null` si tout est silence. */
export function rogner(s: Float32Array, frequence = FREQUENCE): Float32Array | null {
  const pas = Math.round(frequence / 100);
  const niveaux: number[] = [];
  for (let i = 0; i < s.length; i += pas) {
    let somme = 0;
    const fin = Math.min(s.length, i + pas);
    for (let k = i; k < fin; k++) somme += s[k]! ** 2;
    niveaux.push(Math.sqrt(somme / (fin - i)));
  }
  const max = niveaux.reduce((a, b) => Math.max(a, b), 0);
  if (max < 0.004) return null;
  const premier = niveaux.findIndex((n) => n > max * 0.08);
  const dernier = niveaux.findLastIndex((n) => n > max * 0.08);
  return s.slice(Math.max(0, premier - 3) * pas, (dernier + 6) * pas);
}

/** Même volume que la voix du jeu, bords adoucis. */
function egaliser(s: Float32Array): Float32Array {
  const crete = s.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  const fort = s.filter((x) => Math.abs(x) > crete * 0.05);
  const moyenne = Math.sqrt(fort.reduce((m, x) => m + x * x, 0) / fort.length);
  const gain = Math.min(0.16 / moyenne, 0.89 / crete);
  const bord = Math.min(FREQUENCE / 100, s.length / 2);
  return s.map((x, i) => x * gain * Math.min(1, i / bord, (s.length - 1 - i) / bord));
}

export function wav(s: Float32Array, frequence = FREQUENCE): Blob {
  const octets = new DataView(new ArrayBuffer(44 + s.length * 2));
  const ecrire = (ou: number, texte: string) => [...texte].forEach((c, i) => octets.setUint8(ou + i, c.charCodeAt(0)));
  ecrire(0, 'RIFF');
  octets.setUint32(4, 36 + s.length * 2, true);
  ecrire(8, 'WAVEfmt ');
  octets.setUint32(16, 16, true);
  octets.setUint16(20, 1, true);
  octets.setUint16(22, 1, true);
  octets.setUint32(24, frequence, true);
  octets.setUint32(28, frequence * 2, true);
  octets.setUint16(32, 2, true);
  octets.setUint16(34, 16, true);
  ecrire(36, 'data');
  octets.setUint32(40, s.length * 2, true);
  s.forEach((x, i) => octets.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
  return new Blob([octets.buffer], { type: 'audio/wav' });
}

/**
 * Convertit l'enregistrement du navigateur. Chacun a son format, qu'une autre
 * tablette ne saurait pas toujours relire ; le WAV se lit partout.
 */
export async function preparer(brut: Blob): Promise<Blob | null> {
  const contexte = new OfflineAudioContext(1, 1, FREQUENCE);
  const tampon = await contexte.decodeAudioData(await brut.arrayBuffer());
  const utile = rogner(tampon.getChannelData(0));
  return utile && wav(egaliser(utile));
}
