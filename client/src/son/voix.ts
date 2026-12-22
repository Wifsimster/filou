/** Le nom du fichier audio d'un texte : la même empreinte que le serveur. */

const PREMIER = 0x100000001b3n;
const BASE = 0xcbf29ce484222325n;

export function idVoix(texte: string): string {
  let h = BASE;
  for (const octet of new TextEncoder().encode(texte)) {
    h = BigInt.asUintN(64, (h ^ BigInt(octet)) * PREMIER);
  }
  return h.toString(16).padStart(16, '0');
}
