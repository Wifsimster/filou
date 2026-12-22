import { expect, test } from 'vitest';
import { rogner, wav } from './enregistrement';

const F = 24_000;
/** Du silence, un son de 0,3 s, du silence. */
const prise = Float32Array.from({ length: F * 2 }, (_, i) => (i > F && i < F * 1.3 ? 0.4 * Math.sin(i / 8) : 0.0005 * Math.sin(i)));

test('le blanc autour du son est coupé', () => {
  const s = rogner(prise)!;
  expect(s.length / F).toBeGreaterThan(0.3);
  expect(s.length / F).toBeLessThan(0.42);
});

test('un enregistrement vide est refusé', () => {
  expect(rogner(new Float32Array(F))).toBeNull();
});

test('le fichier WAV annonce sa vraie taille', async () => {
  const octets = new DataView(await wav(prise).arrayBuffer());
  expect(octets.byteLength).toBe(44 + prise.length * 2);
  expect(octets.getUint32(24, true)).toBe(F);
  expect(octets.getUint32(40, true)).toBe(prise.length * 2);
});
