import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';
import consignes from '../consignes.json';
import { idVoix } from './voix';

test('la même empreinte que le serveur (FNV-1a sur 64 bits)', () => {
  // Valeurs de référence de l'algorithme, vérifiées aussi côté Rust.
  expect(idVoix('')).toBe('cbf29ce484222325');
  expect(idVoix('a')).toBe('af63dc4c8601ec8c');
  expect(idVoix('été')).toHaveLength(16);
});

test('chaque consigne a sa voix', () => {
  const muettes = Object.values(consignes).filter((t) => !existsSync(`public/voix/${idVoix(t)}.mp3`));
  expect(muettes).toEqual([]);
});
