/** Tout ce qui s'entend : la voix, les sons isolés, les bruitages, la musique. */

import consignes from '../consignes.json';
import { Musique } from './musique';
import { idVoix } from './voix';

export type Consigne = keyof typeof consignes;

/** Un morceau de parole : une consigne, un texte, un fichier, un son, un silence. */
export type Parole = Consigne | { texte: string } | { voix: string } | { son: string } | { silence: number };

/** Au-delà, mieux vaut un silence qu'un jeu arrêté. */
const PATIENCE = 5000;
const NOTES = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];

export const VOIX_MINIMALE = 0.2;
const BRUITS_AU_PLUS = 0.5;

const lire = (nom: string, defaut: number) => Number(localStorage.getItem(`filou.${nom}`) ?? defaut);

export class Audio {
  readonly musique: Musique;
  private readonly contexte = new AudioContext();
  private readonly sortie: GainNode;
  private readonly bruits: GainNode;
  private readonly cache = new Map<string, Promise<AudioBuffer | null>>();
  private tour = 0;
  private enCours: AudioBufferSourceNode | null = null;
  private derniers: Parole[] = [];

  constructor() {
    this.sortie = this.contexte.createGain();
    this.sortie.connect(this.contexte.destination);
    this.bruits = this.contexte.createGain();
    this.bruits.connect(this.contexte.destination);
    this.musique = new Musique(this.contexte);
    this.musique.volume = lire('musique', 0.6);
    this.volumeVoix = lire('voix', 1);
    this.volumeBruits = lire('bruits', 1);
    document.addEventListener('visibilitychange', () => {
      // Sans se taire d'abord, toutes les voix en retard partiraient ensemble au réveil.
      if (document.hidden) this.taire();
      void (document.hidden ? this.contexte.suspend() : this.contexte.resume());
    });
    // Un appel, un réveil ou Siri coupent le son d'une tablette : le premier toucher le rend.
    addEventListener('pointerdown', () => {
      if (this.contexte.state !== 'running' && this.musique.active) void this.contexte.resume();
    }, { capture: true });
  }

  /** Les navigateurs exigent un premier toucher avant tout son. */
  async reveiller(): Promise<void> {
    await this.contexte.resume();
    this.musique.demarrer();
  }

  /** Une manette ne suffit pas toujours : il faut un vrai clic avant le premier son. */
  get bloque(): boolean {
    return this.contexte.state !== 'running' && navigator.userActivation?.hasBeenActive === false;
  }

  set volumeMusique(v: number) {
    this.musique.volume = v;
    localStorage.setItem('filou.musique', String(v));
  }

  get volumeMusique(): number {
    return this.musique.volume;
  }

  /** Jamais nul : sans la voix, un enfant qui ne lit pas encore est perdu. */
  set volumeVoix(v: number) {
    this.sortie.gain.value = Math.max(VOIX_MINIMALE, v);
    localStorage.setItem('filou.voix', String(this.sortie.gain.value));
  }

  get volumeVoix(): number {
    return this.sortie.gain.value;
  }

  set volumeBruits(v: number) {
    this.bruits.gain.value = v * BRUITS_AU_PLUS;
    localStorage.setItem('filou.bruits', String(v));
  }

  get volumeBruits(): number {
    return this.bruits.gain.value / BRUITS_AU_PLUS;
  }

  // ───────────────────────── Parole ─────────────────────────

  /**
   * Dit une suite de paroles. Une nouvelle demande interrompt la précédente ;
   * la promesse vaut `false` si la parole a été coupée.
   */
  async dire(...paroles: Parole[]): Promise<boolean> {
    this.taire();
    const tour = this.tour;
    this.derniers = paroles;
    // Tout charger d'abord évite les trous entre les morceaux.
    const chargements = paroles.map((p) => (typeof p === 'object' && 'silence' in p ? null : this.tampon(p)));
    this.musique.baisser(true);
    for (const [i, p] of paroles.entries()) {
      if (typeof p === 'object' && 'silence' in p) {
        await new Promise((r) => setTimeout(r, p.silence));
      } else {
        const tampon = await chargements[i];
        if (tour !== this.tour) return false;
        if (tampon) await this.jouer(tampon);
        else await this.secours(p);
      }
      if (tour !== this.tour) return false;
    }
    this.musique.baisser(false);
    return true;
  }

  repeter(): Promise<boolean> {
    return this.dire(...this.derniers);
  }

  taire(): void {
    this.tour++;
    this.enCours?.stop();
    this.enCours = null;
    window.speechSynthesis?.cancel();
    this.musique.baisser(false);
  }

  /** Charge à l'avance ce qui va servir. */
  prevoir(...paroles: Parole[]): void {
    for (const p of paroles) if (!(typeof p === 'object' && 'silence' in p)) void this.tampon(p);
  }

  /** Un son vient d'être réenregistré par le parent. */
  oublierSon(id: string): void {
    this.cache.delete(`son:${id}`);
  }

  private tampon(p: Exclude<Parole, { silence: number }>): Promise<AudioBuffer | null> {
    const estSon = typeof p === 'object' && 'son' in p;
    const cle = estSon ? `son:${p.son}` : typeof p === 'object' && 'voix' in p ? p.voix : idVoix(this.texte(p)!);
    let charge = this.cache.get(cle);
    if (!charge) {
      let coupure = false;
      const charger = (url: string) => this.charger(url).catch(() => ((coupure = true), null));
      charge = estSon
        ? // La voix du parent d'abord, la voix de synthèse sinon.
          charger(`/api/sons/${p.son}`).then((t) => t ?? charger(`/voix/sons/${p.son}.mp3`))
        : charger(`/voix/${cle}.mp3`);
      this.cache.set(cle, charge);
      // Une coupure ne rend pas un son muet, ni la voix du parent absente, pour toute la partie.
      void charge.then((t) => (!t || coupure) && this.cache.delete(cle));
      // Une centaine de voix courtes suffit largement ; les plus vieilles partent.
      if (this.cache.size > 120) this.cache.delete(this.cache.keys().next().value!);
    }
    return charge;
  }

  private texte(p: Parole): string | null {
    if (typeof p === 'string') return consignes[p];
    return 'texte' in p ? p.texte : null;
  }

  /** `null` si le fichier n'existe pas ; échoue si le serveur ne répond pas. */
  private async charger(url: string): Promise<AudioBuffer | null> {
    const r = await fetch(url, { signal: AbortSignal.timeout(PATIENCE) });
    if (r.status >= 500) throw new Error(`${url} : ${r.status}`);
    if (!r.ok || !(r.headers.get('content-type') ?? '').startsWith('audio')) return null;
    return this.contexte.decodeAudioData(await r.arrayBuffer());
  }

  private jouer(tampon: AudioBuffer): Promise<void> {
    return new Promise((fin) => {
      const source = this.contexte.createBufferSource();
      source.buffer = tampon;
      source.connect(this.sortie);
      source.onended = () => fin();
      source.start();
      this.enCours = source;
      // Sans carte son, `onended` ne vient jamais : ne pas bloquer le jeu.
      setTimeout(fin, tampon.duration * 1000 + 400);
    });
  }

  /** La voix du navigateur, si un fichier manque. */
  private secours(p: Parole): Promise<void> {
    const texte = this.texte(p);
    const synthese = window.speechSynthesis;
    if (!texte || !synthese?.getVoices().some((v) => v.lang.startsWith('fr'))) return Promise.resolve();
    return new Promise((fin) => {
      const u = new SpeechSynthesisUtterance(texte);
      u.lang = 'fr-FR';
      u.rate = 0.9;
      u.volume = this.volumeVoix;
      u.onend = u.onerror = () => fin();
      synthese.speak(u);
      setTimeout(fin, 1500 + texte.length * 110);
    });
  }

  // ───────────────────────── Bruitages ─────────────────────────

  /** Une lame de kalimba. */
  private lame(frequence: number, quand = 0, force = 0.3, duree = 0.7): void {
    const t = this.contexte.currentTime + quand;
    for (const [rapport, part] of [[1, 1], [2.99, 0.16], [5.8, 0.05]] as const) {
      const o = this.contexte.createOscillator();
      const g = this.contexte.createGain();
      o.type = 'sine';
      o.frequency.value = frequence * rapport;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(force * part, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + duree / rapport ** 0.4);
      o.connect(g).connect(this.bruits);
      o.start(t);
      o.stop(t + duree);
    }
  }

  private souffle(quand: number, duree: number, de: number, a: number, force: number): void {
    const t = this.contexte.currentTime + quand;
    const n = Math.floor(this.contexte.sampleRate * duree);
    const tampon = this.contexte.createBuffer(1, n, this.contexte.sampleRate);
    const d = tampon.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const s = this.contexte.createBufferSource();
    s.buffer = tampon;
    const f = this.contexte.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.1;
    f.frequency.setValueAtTime(de, t);
    f.frequency.exponentialRampToValueAtTime(a, t + duree);
    const g = this.contexte.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(force, t + duree * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duree);
    s.connect(f).connect(g).connect(this.bruits);
    s.start(t);
  }

  toucher(): void {
    this.lame(659.25, 0, 0.16, 0.3);
  }

  /** Une lettre survolée : chacune monte d'une note. */
  lettre(rang: number): void {
    this.lame(NOTES[rang % NOTES.length]! / 2, 0, 0.14, 0.35);
  }

  reussite(): void {
    [0, 2, 4, 5].forEach((n, i) => this.lame(NOTES[n]!, i * 0.075, 0.26, 0.9));
    this.souffle(0.05, 0.6, 700, 3200, 0.09);
  }

  /** Ni buzzer ni descente triste : deux notes de bois, neutres. */
  presque(): void {
    this.lame(293.66, 0, 0.2, 0.35);
    this.lame(293.66, 0.14, 0.16, 0.35);
  }

  victoire(): void {
    [0, 2, 3, 4, 3, 4, 5].forEach((n, i) => this.lame(NOTES[n]!, i * 0.13, 0.3, 1.3));
    [0, 2, 4].forEach((n) => this.lame(NOTES[n]! / 2, 0.95, 0.2, 2));
    this.souffle(0.2, 1.8, 300, 4200, 0.12);
  }

  pas(): void {
    this.souffle(0, 0.07, 620 + Math.random() * 260, 300, 0.05);
  }

  page(): void {
    this.souffle(0, 0.28, 2600, 900, 0.14);
  }

  /** Le Chut libéré fredonne deux notes. */
  chut(): void {
    this.lame(1046.5, 0.05, 0.16, 0.5);
    this.lame(1318.5, 0.2, 0.18, 0.8);
  }
}
