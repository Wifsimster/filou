import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ErreurServeur } from './api';
import { Envois } from './envois';

/** Un appareil et un serveur dont on coupe la ligne. */
function banc() {
  const rangement = new Map<string, string>();
  const stockage = { getItem: (c: string) => rangement.get(c) ?? null, setItem: (c: string, v: string) => void rangement.set(c, v) };
  const etat = { coupe: false, recus: [] as string[] };
  const envoyer = async (chemin: string) => {
    if (etat.coupe) throw new TypeError('coupure');
    if (chemin.includes('/9/')) throw new ErreurServeur('inconnu', true);
    etat.recus.push(chemin);
  };
  return { etat, demarrer: () => new Envois(envoyer, stockage) };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.useRealTimers());

test('une quête finie pendant une coupure part toute seule au retour du serveur', async () => {
  const { etat, demarrer } = banc();
  const envois = demarrer();
  etat.coupe = true;
  envois.reponse(1, ['cgp:a'], []);
  envois.quete(1, '1-1');
  await vi.advanceTimersByTimeAsync(10_000);
  expect(etat.recus).toEqual([]);
  etat.coupe = false;
  await vi.advanceTimersByTimeAsync(5000);
  expect(etat.recus).toEqual(['/enfants/1/reponses', '/enfants/1/quetes/1-1']);
});

test('une tablette refermée ne perd rien, et rien ne part deux fois', async () => {
  const { etat, demarrer } = banc();
  etat.coupe = true;
  demarrer().quete(1, '1-1');
  await vi.advanceTimersByTimeAsync(0);
  vi.clearAllTimers();
  etat.coupe = false;
  await demarrer().solder();
  await demarrer().solder();
  expect(etat.recus).toEqual(['/enfants/1/quetes/1-1']);
});

test('un profil supprimé ne bloque pas les autres', async () => {
  const { etat, demarrer } = banc();
  const envois = demarrer();
  envois.quete(9, '1-1');
  envois.recit(1, 'prairie');
  await envois.solder();
  expect(etat.recus).toEqual(['/enfants/1/recits/prairie']);
});
