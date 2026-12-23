/** Le visage d'un personnage, dessiné avec les mêmes couleurs que son modèle. */

import { HEROS } from '../monde/personnages';

const COIFFURES: Record<1 | 2 | 3, { derriere: string; devant: string }> = {
  1: {
    derriere: '<ellipse cx="50" cy="42" rx="31" ry="29"/>',
    devant: '<path d="M20 45c0-22 13-33 31-33s30 11 30 32c-5-8-9-11-13-15-4 5-9 6-13 3-5 5-12 6-17 3-4 4-11 5-18 10z"/><circle cx="52" cy="12" r="7"/>',
  },
  2: {
    derriere: '<path d="M18 48c-2-26 13-38 32-38s34 12 32 38c1 16 3 24-4 30-6 4-13 0-14-6H36c-1 6-8 10-14 6-7-6-5-14-4-30z"/>',
    devant: '<path d="M21 46c1-21 12-31 29-31s28 10 29 31c-6-5-9-10-11-15-10 6-32 6-37 1-2 6-5 10-10 14z"/>',
  },
  3: {
    derriere:
      '<circle cx="50" cy="26" r="18"/><circle cx="32" cy="32" r="16"/><circle cx="68" cy="32" r="16"/><circle cx="23" cy="47" r="12"/><circle cx="77" cy="47" r="12"/><circle cx="26" cy="60" r="9"/><circle cx="74" cy="60" r="9"/>',
    devant:
      '<circle cx="33" cy="34" r="9"/><circle cx="45" cy="29" r="9"/><circle cx="57" cy="29" r="9"/><circle cx="68" cy="34" r="9"/>',
  },
};

export function portrait(avatar: string): HTMLElement {
  const { coiffure, teintes: t } = HEROS[avatar] ?? HEROS.menthe!;
  const c = COIFFURES[coiffure];
  const span = document.createElement('span');
  span.className = 'portrait';
  // Aucune donnée de l'enfant n'entre ici : tout vient de la liste des héros.
  span.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true">
    <g fill="${t.cheveux}" stroke="#3b3547" stroke-width="2.2">${c.derriere}</g>
    <path d="M22 100c0-17 11-24 28-24s28 7 28 24z" fill="${t.tunique}" stroke="#3b3547" stroke-width="2.2"/>
    <ellipse cx="50" cy="52" rx="26" ry="25" fill="${t.peau}" stroke="#3b3547" stroke-width="2.2"/>
    <path d="M31 77c9 7 29 7 38 0l2 8c-11 7-31 7-42 0z" fill="${t.echarpe}" stroke="#3b3547" stroke-width="2.2"/>
    <ellipse cx="40" cy="54" rx="3.6" ry="5" fill="#2b2530"/><ellipse cx="60" cy="54" rx="3.6" ry="5" fill="#2b2530"/>
    <circle cx="38.800" cy="52" r="1.300" fill="#fff"/><circle cx="58.800" cy="52" r="1.300" fill="#fff"/>
    <ellipse cx="32.500" cy="62" rx="4.200" ry="2.700" fill="#f59b8a" opacity=".8"/><ellipse cx="67.500" cy="62" rx="4.200" ry="2.700" fill="#f59b8a" opacity=".8"/>
    <path d="M36.500 45.500q3.500-2.200 7 0M56.500 45.500q3.500-2.200 7 0" fill="none" stroke="${t.cheveux}" stroke-width="2.200" stroke-linecap="round" opacity=".75"/>
    <path d="M44 64c3 4 9 4 12 0" fill="none" stroke="#a8483f" stroke-width="2.400" stroke-linecap="round"/>
    <g fill="${t.cheveux}" stroke="none">${c.devant}</g>
  </svg>`;
  return span;
}
