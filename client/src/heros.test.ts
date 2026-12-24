import { expect, test } from 'vitest';
import { HEROS, PALETTES, PIECES, allure, auHasard, choix, ecrire } from './heros';

test('un héros habillé se relit tel qu’il a été enregistré', () => {
  for (let i = 0; i < 50; i++) {
    const c = auHasard();
    expect(choix(ecrire(c))).toEqual(c);
    // Le serveur refuse plus de trente caractères, ou autre chose que lettres, chiffres et tirets.
    expect(ecrire(c)).toMatch(/^[a-z0-9-]{1,30}$/);
  }
});

test('rhabiller un héros tout fait garde sa coiffure et sa tenue', () => {
  for (const [nom, h] of Object.entries(HEROS)) {
    const c = choix(nom);
    expect(c.coiffure).toBe(h.coiffure);
    expect(PALETTES.tunique[c.tunique]).toBe(h.teintes.tunique);
  }
});

test('un avatar inconnu ou abîmé donne un héros quand même', () => {
  expect(allure('1F98A')).toBe(HEROS.menthe);
  expect(allure('perso-9-00000')).toBe(HEROS.menthe);
  expect(allure('perso-1-99999').teintes.peau).toBe(PALETTES.peau[0]);
});

test('une place de couleur tient en un chiffre, et aucune couleur n’est en double', () => {
  for (const p of PIECES) {
    expect(PALETTES[p].length).toBeLessThanOrEqual(10);
    expect(new Set(PALETTES[p]).size).toBe(PALETTES[p].length);
  }
});
