/** Les épreuves sur les lettres : découvrir, reconnaître, trouver la muette. */

import type { Chasse, Muette, Pierre } from '../api';
import { attendre, h, image } from '../interface/dom';
import type { Parole } from '../son/audio';
import { choix, type Feuille, type Resultat } from './feuille';
import { afficherMot } from './mots';

/** Découvrir un graphème : l'entendre, voir son mot, le tracer. */
export async function pierre(e: Pierre, f: Feuille): Promise<Resultat> {
  const { audio } = f;
  const grande = h('div.geante', {}, e.graphie);
  const mot = afficherMot(e.mot, audio, '.repere');
  for (const g of mot.graphemes) g.element.classList.toggle('brille', g.info.cgp === e.cgp);
  const exemple = h('div.exemple', {}, e.mot.image ? image(e.mot.image) : null, mot.element);
  const formes = h('div.formes', {}, h('span', {}, e.graphie.toLocaleUpperCase('fr')), h('span.cursive', {}, e.graphie));
  f.poser('pierre', h('div.presente', {}, grande, formes), exemple);

  const plusieurs = [...e.graphie].length > 1;
  const debut: Parole[] = plusieurs ? ['nouvelles_lettres'] : ['nouvelle_lettre', 'elle_fait'];
  await f.direEnEntier(...debut, { silence: 200 }, { son: e.son }, { silence: 500 }, { son: e.son }, { silence: 350 }, 'comme_dans', { voix: e.mot.voix });
  await attendre(500);

  const trace = new Trace(e.graphie, () => audio.lettre(Math.floor(Math.random() * 6)));
  f.poser('trace', trace.element);
  void f.dire('trace');
  await trace.fini;
  await f.feliciter({ son: e.son });
  return { juste: true, ecarts: [], note: false };
}

/** Repasser une lettre au doigt : la couleur remplit la forme. */
export class Trace {
  readonly element = h<HTMLCanvasElement>('canvas.ardoise', { 'aria-label': 'Repasse la lettre avec ton doigt' });
  readonly fini: Promise<void>;
  private static readonly L = 720;
  private static readonly H = 460;
  private static readonly VITESSE = 430;
  private readonly forme = document.createElement('canvas');
  private readonly peinture = document.createElement('canvas');
  private reste: { x: number; y: number }[] = [];
  private total = 0;
  private terminer: () => void = () => {};
  private dernier: { x: number; y: number } | null = null;
  /** Le bout du pinceau, quand c'est la manette qui le tient. */
  private pinceau: { x: number; y: number } | null = null;

  /** Un stick est moins précis qu'un doigt : le pinceau est plus gros. */
  private get largeur(): number {
    return this.pinceau ? 98 : 74;
  }

  constructor(
    graphie: string,
    private readonly note: () => void,
  ) {
    for (const c of [this.element, this.forme, this.peinture]) {
      c.width = Trace.L;
      c.height = Trace.H;
    }
    this.fini = new Promise((r) => (this.terminer = r));
    this.dessinerForme(graphie);
    this.rendre();
    this.element.addEventListener('pointerdown', (e) => {
      this.element.setPointerCapture(e.pointerId);
      this.dernier = null;
      this.pinceau = null;
      this.passer(this.sous(e));
    });
    this.element.addEventListener('pointermove', (e) => {
      if (this.element.hasPointerCapture(e.pointerId)) this.passer(this.sous(e));
    });
    this.element.addEventListener('pinceau', (e) => this.pousser((e as CustomEvent<{ x: number; y: number }>).detail));
  }

  private dessinerForme(graphie: string): void {
    const c = this.forme.getContext('2d')!;
    let taille = 430;
    do {
      c.font = `700 ${taille}px Andika, sans-serif`;
      taille -= 12;
    } while (c.measureText(graphie).width > Trace.L * 0.86 && taille > 60);
    const m = c.measureText(graphie);
    const haut = m.actualBoundingBoxAscent;
    const bas = m.actualBoundingBoxDescent;
    c.textAlign = 'center';
    c.fillText(graphie, Trace.L / 2, Trace.H / 2 + (haut - bas) / 2);
    const { data } = c.getImageData(0, 0, Trace.L, Trace.H);
    for (let y = 0; y < Trace.H; y += 14) {
      for (let x = 0; x < Trace.L; x += 14) {
        if (data[(y * Trace.L + x) * 4 + 3]! > 128) this.reste.push({ x, y });
      }
    }
    this.total = this.reste.length;
  }

  private sous(e: PointerEvent): { x: number; y: number } {
    const r = this.element.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * Trace.L, y: ((e.clientY - r.top) / r.height) * Trace.H };
  }

  /** Avance le pinceau au stick, dans la direction donnée. */
  private pousser(vers: { x: number; y: number }): void {
    if (this.pinceau && !vers.x && !vers.y) return;
    const { x, y } = this.pinceau ?? { x: Trace.L / 2, y: Trace.H / 2 };
    const borner = (v: number, max: number) => Math.min(max, Math.max(0, v));
    this.pinceau = { x: borner(x + vers.x * Trace.VITESSE, Trace.L), y: borner(y + vers.y * Trace.VITESSE, Trace.H) };
    if (vers.x || vers.y) this.passer(this.pinceau);
    else this.rendre();
  }

  private passer(p: { x: number; y: number }): void {
    const de = this.dernier ?? p;
    const c = this.peinture.getContext('2d')!;
    c.strokeStyle = '#f0693f';
    c.lineWidth = this.largeur;
    c.lineCap = c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(de.x, de.y);
    c.lineTo(p.x, p.y + 0.01);
    c.stroke();
    const avant = this.reste.length;
    this.reste = this.reste.filter((q) => distance(q, de, p) > this.largeur / 2);
    if (Math.floor(avant / 12) !== Math.floor(this.reste.length / 12)) this.note();
    this.dernier = p;
    this.rendre();
    if (this.reste.length <= this.total * 0.06) {
      this.reste = [];
      c.fillStyle = '#f0693f';
      c.fillRect(0, 0, Trace.L, Trace.H);
      this.rendre();
      this.terminer();
    }
  }

  private rendre(): void {
    const c = this.element.getContext('2d')!;
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, Trace.L, Trace.H);
    c.drawImage(this.peinture, 0, 0);
    // La peinture ne tient que dans la lettre.
    c.globalCompositeOperation = 'destination-in';
    c.drawImage(this.forme, 0, 0);
    c.globalCompositeOperation = 'destination-over';
    c.globalAlpha = 0.17;
    c.drawImage(this.forme, 0, 0);
    c.globalAlpha = 1;
    if (!this.pinceau) return;
    c.globalCompositeOperation = 'source-over';
    c.lineWidth = 6;
    c.strokeStyle = '#3b3547';
    c.beginPath();
    c.arc(this.pinceau.x, this.pinceau.y, this.largeur / 2, 0, Math.PI * 2);
    c.stroke();
  }
}

/** Distance d'un point à un segment. */
function distance(q: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.min(1, Math.max(0, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy);
}

/** Entendre un son, trouver comment il s'écrit. */
export async function chasse(e: Chasse, f: Feuille): Promise<Resultat> {
  const boutons = e.reponses.map((r) => h<HTMLButtonElement>('button.carte.lettre', { type: 'button' }, r.valeur));
  f.poser('chasse', h('div.cartes', {}, ...boutons));
  void f.dire('chasse', { silence: 150 }, { son: e.son }, { silence: 600 }, { son: e.son });
  const r: Resultat = { juste: true, ecarts: [], note: true };
  for (let essai = 0; ; essai++) {
    const i = await choix(boutons);
    const reponse = e.reponses[i]!;
    const bouton = boutons[i]!;
    if (reponse.juste) {
      bouton.classList.add('juste');
      await f.feliciter({ son: e.son });
      return r;
    }
    if (essai === 0) Object.assign(r, { juste: false, ecarts: reponse.ecarts });
    f.hesiter(bouton);
    bouton.disabled = true;
    if (essai >= 1) boutons[e.reponses.findIndex((x) => x.juste)]!.classList.add('brille');
    void f.dire('chasse_encore', { silence: 100 }, { son: e.son }, { silence: 500 }, { son: e.son });
  }
}

/** Trouver la lettre qui ne fait pas de bruit. */
export async function muette(e: Muette, f: Feuille): Promise<Resultat> {
  const { audio } = f;
  const mot = afficherMot(e.mot, audio, '.grand.a-toucher');
  f.poser('muette', e.mot.image ? image(e.mot.image) : h('div'), mot.element);
  void f.dire({ voix: e.mot.voix }, { silence: 300 }, 'muette', { silence: 200 }, { voix: e.mot.voix });
  const r: Resultat = { juste: true, ecarts: [], note: true };
  return new Promise((resoudre) => {
    let essai = 0;
    let trouvee = false;
    for (const { element, info } of mot.graphemes) {
      element.addEventListener('click', () => {
        if (trouvee) return;
        if (info.muet) {
          trouvee = true;
          element.classList.add('endormie');
          void f.feliciter('muette_bravo', { voix: e.mot.voix }).then(() => resoudre(r));
          return;
        }
        if (essai++ === 0) Object.assign(r, { juste: false, ecarts: [{ attendu: e.cgp, lu: null }] });
        f.hesiter(element);
        if (essai >= 2) for (const g of mot.graphemes) g.element.classList.toggle('brille', g.info.muet);
        void f.dire('muette_erreur', ...(info.son ? [{ silence: 100 }, { son: info.son }] : []));
      });
    }
  });
}
