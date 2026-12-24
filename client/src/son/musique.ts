/**
 * Une musique douce, composée au fil de l'eau.
 *
 * Quand le monde est blanc, quelques notes seulement. Plus il se colorie,
 * plus il y a d'instruments : la musique aussi retrouve ses couleurs.
 */

/** Gamme pentatonique et tempo de chaque région. */
const REGIONS: Record<string, { tonique: number; gamme: number[]; noire: number }> = {
  prairie: { tonique: 261.63, gamme: [0, 2, 4, 7, 9], noire: 0.52 },
  foret: { tonique: 220, gamme: [0, 3, 5, 7, 10], noire: 0.6 },
  montagne: { tonique: 293.66, gamme: [0, 2, 5, 7, 9], noire: 0.66 },
  rivage: { tonique: 246.94, gamme: [0, 2, 4, 7, 9], noire: 0.56 },
  nuages: { tonique: 277.18, gamme: [0, 2, 4, 7, 11], noire: 0.62 },
  vent: { tonique: 233.08, gamme: [0, 2, 5, 7, 10], noire: 0.5 },
};

const ACCORDS = [
  [0, 4, 7],
  [-3, 0, 4],
  [-7, -3, 0],
  [-5, -1, 2],
];

export class Musique {
  private readonly sortie: GainNode;
  private readonly echo: DelayNode;
  private niveau = 0.6;
  private baisse = false;
  private lieu = REGIONS.prairie!;
  private couleur = 0;
  private temps = 0;
  private prochaine = 0;
  private degre = 2;
  private minuteur: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly contexte: AudioContext) {
    this.sortie = contexte.createGain();
    this.sortie.gain.value = 0;
    this.echo = contexte.createDelay(1);
    this.echo.delayTime.value = 0.38;
    const retour = contexte.createGain();
    retour.gain.value = 0.32;
    const voile = contexte.createBiquadFilter();
    voile.type = 'lowpass';
    voile.frequency.value = 1800;
    this.echo.connect(voile).connect(retour).connect(this.echo);
    retour.connect(this.sortie);
    this.sortie.connect(contexte.destination);
  }

  get active(): boolean {
    return this.minuteur !== null;
  }

  get volume(): number {
    return this.niveau;
  }

  set volume(v: number) {
    this.niveau = v;
    this.regler();
  }

  /** La musique s'efface pendant qu'on parle : l'enfant doit bien entendre. */
  baisser(oui: boolean): void {
    this.baisse = oui;
    this.regler();
  }

  aller(region: string, couleur: number): void {
    this.lieu = REGIONS[region] ?? REGIONS.prairie!;
    this.couleur = couleur;
  }

  demarrer(): void {
    if (this.minuteur) return;
    this.prochaine = this.contexte.currentTime + 0.3;
    this.regler();
    // Programmer un peu en avance : la musique ignore les ralentissements.
    this.minuteur = setInterval(() => {
      while (this.prochaine < this.contexte.currentTime + 0.5) this.croche();
    }, 120);
  }

  private regler(): void {
    const cible = this.niveau * (this.baisse ? 0.05 : 0.2);
    this.sortie.gain.setTargetAtTime(cible, this.contexte.currentTime, this.baisse ? 0.08 : 0.6);
  }

  private frequence(demiTons: number): number {
    return this.lieu.tonique * 2 ** (demiTons / 12);
  }

  private croche(): void {
    const t = this.prochaine;
    const duree = this.lieu.noire / 2;
    const n = this.temps++;
    this.prochaine += duree;
    const accord = ACCORDS[Math.floor(n / 16) % ACCORDS.length]!;
    const { gamme } = this.lieu;

    // Une mélodie qui se promène d'un degré à l'autre.
    if (Math.random() < 0.2 + this.couleur * 0.28 && n % 2 === 0) {
      this.degre = Math.max(0, Math.min(9, this.degre + Math.round((Math.random() - 0.5) * 3.4)));
      const note = gamme[this.degre % gamme.length]! + 12 * Math.floor(this.degre / gamme.length);
      this.note(this.frequence(note), t, 1.5, 0.3, 'sine', true);
      this.note(this.frequence(note) * 3, t, 0.4, 0.03, 'sine', false);
    }
    // Nappe : une quinte, puis l'accord entier quand la couleur gagne.
    if (n % 16 === 0) {
      const voix = this.couleur > 0.25 ? accord : [accord[0]!];
      for (const v of voix) this.nappe(this.frequence(v - 12), t, duree * 17);
    }
    if (this.couleur > 0.45 && n % 8 === 0) this.note(this.frequence(accord[0]! - 24), t, 0.9, 0.42, 'triangle', false);
    if (this.couleur > 0.7 && n % 2 === 1) this.note(this.frequence(accord[(n >> 1) % 3]! + 12), t, 0.5, 0.07, 'triangle', true);
  }

  private note(f: number, t: number, duree: number, force: number, forme: OscillatorType, echo: boolean): void {
    const o = this.contexte.createOscillator();
    const g = this.contexte.createGain();
    o.type = forme;
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(force, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duree);
    o.connect(g);
    g.connect(this.sortie);
    if (echo) g.connect(this.echo);
    o.start(t);
    o.stop(t + duree);
  }

  private nappe(f: number, t: number, duree: number): void {
    const g = this.contexte.createGain();
    const filtre = this.contexte.createBiquadFilter();
    filtre.type = 'lowpass';
    filtre.frequency.value = 520 + this.couleur * 500;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.075, t + duree * 0.35);
    g.gain.linearRampToValueAtTime(0, t + duree);
    for (const ecart of [-4, 4]) {
      const o = this.contexte.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      o.detune.value = ecart;
      o.connect(filtre);
      o.start(t);
      o.stop(t + duree);
    }
    filtre.connect(g).connect(this.sortie);
  }
}
