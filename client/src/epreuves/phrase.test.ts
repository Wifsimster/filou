import { expect, test } from 'vitest';
import { couper } from './phrase';

const morceaux = (texte: string, mots: string[]) => couper(texte, mots).map((m) => m.avant + m.mot + m.colle);

test('la ponctuation reste avec son mot', () => {
  expect(morceaux('Lili a lu.', ['Lili', 'a', 'lu'])).toEqual(['Lili', ' a', ' lu.']);
  expect(morceaux('La souris rit !', ['La', 'souris', 'rit'])).toEqual(['La', ' souris', ' rit\u00a0!']);
});

test("une apostrophe n'avale pas le mot suivant", () => {
  expect(morceaux("Un âne dans l'école.", ['Un', 'âne', 'dans', "l'", 'école'])).toEqual(['Un', ' âne', ' dans', " l'", 'école.']);
});

test('dialogues, virgules et traits d’union', () => {
  expect(morceaux('« Viens là-bas, Léo ! »', ['Viens', 'là', 'bas', 'Léo'])).toEqual(['« Viens', ' là-', 'bas,', ' Léo\u00a0!\u00a0»']);
});
