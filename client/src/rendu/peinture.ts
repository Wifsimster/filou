/**
 * La peinture finale : une seule passe transforme l'image 3D en page de carnet.
 *
 * Hors des taches de couleur, il ne reste que le papier, un contour au crayon
 * et des hachures. À l'intérieur, la même image devient une gouache : aplats
 * adoucis, grain du pigment, liseré plus sombre là où l'eau s'est arrêtée.
 *
 * Tout se passe ici, et non dans les matériaux : n'importe quel objet posé
 * dans la scène est dessiné puis colorié sans rien savoir de la règle.
 */

import * as THREE from 'three/webgpu';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import {
  Fn,
  abs,
  dot,
  exp2,
  floor,
  fract,
  getViewPosition,
  length,
  log2,
  luminance,
  max,
  min,
  mix,
  mrt,
  normalView,
  normalize,
  output,
  packNormalToRGB,
  pass,
  pow,
  renderOutput,
  saturate,
  screenSize,
  screenUV,
  smoothstep,
  step,
  texture,
  time,
  uniform,
  vec2,
  vec3,
  vec4,
  type ShaderNodeObject,
} from './tsl';
import { bordCouleur, bruit, cielPeint } from './coloriage';

const couleur = (hex: string) => uniform(new THREE.Color(hex));

/** Les teintes d'ambiance, changées à l'entrée de chaque région. */
export const ambiance = {
  horizon: couleur('#f7e3bd'),
  zenith: couleur('#7db7d8'),
  nuage: couleur('#fff6e6'),
  soleil: couleur('#ffd98a'),
  directionSoleil: uniform(new THREE.Vector3(0.4, 0.5, -0.6).normalize()),
  brumeDebut: uniform(30),
  brumeFin: uniform(92),
};

const PAPIER = couleur('#f6efdf');
const MINE = couleur('#4a4650');

// La quatrième composante des normales porte une consigne pour la peinture :
// 0 pour un objet ordinaire, 0,25 pour un trait léger, de 0,5 à 1 pour un objet
// qui garde sa couleur même hors des taches.
const consigne = (valeur: ShaderNodeObject) => mrt({ normale: vec4(packNormalToRGB(normalView), valeur) });

/** Pour un personnage : `force` va de 0 (dessin) à 1 (toujours en couleur). */
export const enCouleur = (force: ShaderNodeObject): ShaderNodeObject => consigne(force.mul(0.5).add(0.5));

/** Pour l'herbe : des milliers de contours noirs étoufferaient la couleur. */
export const traitLeger = (): ShaderNodeObject => consigne(0.25);

export class Peinture {
  private readonly passe: ShaderNodeObject;
  private readonly tuyau: THREE.RenderPipeline;
  private readonly inverseProjection = uniform(new THREE.Matrix4());
  private readonly monde = uniform(new THREE.Matrix4());
  private readonly proche = uniform(0.5);
  private readonly loin = uniform(300);

  constructor(
    moteur: THREE.WebGPURenderer,
    scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    echantillons: number,
  ) {
    this.passe = pass(scene, camera, { samples: echantillons });
    this.passe.setMRT(mrt({ output, normale: vec4(packNormalToRGB(normalView), 0) }));
    this.passe.getTexture('normale').type = THREE.UnsignedByteType;

    this.tuyau = new THREE.RenderPipeline(moteur);
    this.tuyau.outputColorTransform = false;
    this.tuyau.outputNode = fxaa(renderOutput(this.composer()));
  }

  /** Part de la définition de l'écran réellement calculée. */
  set echelle(valeur: number) {
    this.passe.setResolutionScale(valeur);
  }

  preparer(moteur: THREE.WebGPURenderer): Promise<void> {
    return this.passe.compileAsync(moteur);
  }

  rendre(): void {
    this.inverseProjection.value.copy(this.camera.projectionMatrixInverse);
    this.monde.value.copy(this.camera.matrixWorld);
    this.proche.value = this.camera.near;
    this.loin.value = this.camera.far;
    this.tuyau.render();
  }

  private composer(): ShaderNodeObject {
    const image = this.passe.getTextureNode('output');
    const normales = this.passe.getTextureNode('normale');
    const profondeurs = this.passe.getTextureNode('depth');
    const { proche, loin } = this;

    const eloignement = (d: ShaderNodeObject) => proche.mul(loin).div(loin.sub(d.mul(loin.sub(proche))));

    return Fn(() => {
      const ici = screenUV;
      const pixel = vec2(1).div(screenSize);
      const forme = vec2(screenSize.x.div(screenSize.y), 1);
      const papier = texture(bruit, ici.mul(forme).mul(3.1));
      const fibres = papier.b.sub(0.5).mul(0.045).add(papier.a.sub(0.5).mul(0.035));

      // La main tremble un peu, et le trait est repris trois fois par seconde.
      const reprise = floor(time.mul(3)).mul(0.391);
      const tremble = texture(bruit, ici.mul(forme).mul(1.7).add(reprise)).rg.sub(0.5).mul(pixel).mul(3.2);
      const trait = ici.add(tremble);

      const d = profondeurs.sample(ici).r.toVar();
      const estCiel = step(0.99999, d);
      const vue = getViewPosition(ici, min(d, 0.99999), this.inverseProjection);
      const point = this.monde.mul(vec4(vue, 1)).xyz.toVar();
      const oeil = this.monde.mul(vec4(0, 0, 0, 1)).xyz;
      const regard = normalize(point.sub(oeil));
      const z = eloignement(d).toVar();

      // ── Contours ──────────────────────────────────────────────
      const pas = pixel.mul(1.35);
      const g = trait.sub(vec2(pas.x, 0));
      const dr = trait.add(vec2(pas.x, 0));
      const h = trait.sub(vec2(0, pas.y));
      const b = trait.add(vec2(0, pas.y));
      const centre = eloignement(profondeurs.sample(trait).r);
      const zg = eloignement(profondeurs.sample(g).r);
      const zd = eloignement(profondeurs.sample(dr).r);
      const zh = eloignement(profondeurs.sample(h).r);
      const zb = eloignement(profondeurs.sample(b).r);
      // La dérivée seconde ignore les plans vus de biais, comme le sol.
      const relief = max(abs(zg.add(zd).sub(centre.mul(2))), abs(zh.add(zb).sub(centre.mul(2)))).div(min(centre, 60));
      const pli = length(normales.sample(g).rgb.sub(normales.sample(dr).rgb)).add(
        length(normales.sample(h).rgb.sub(normales.sample(b).rgb)),
      );
      const contour = saturate(smoothstep(0.012, 0.05, relief).add(smoothstep(0.35, 0.9, pli).mul(0.75))).toVar();

      const brume = smoothstep(ambiance.brumeDebut, ambiance.brumeFin, z).toVar();
      const infoIci = normales.sample(ici);
      const force = saturate(infoIci.a.sub(0.5).mul(2)).toVar();
      const leger = smoothstep(0.1, 0.2, infoIci.a).mul(smoothstep(0.42, 0.32, infoIci.a));

      // ── Gouache ───────────────────────────────────────────────
      const eclairee = image.sample(ici).rgb.toVar();
      const lum = max(luminance(eclairee), 0.0001).toVar();
      const clarte = pow(lum, 0.4545).toVar();
      const paliers = clarte.mul(7);
      const palier = floor(paliers).add(smoothstep(0.3, 0.7, fract(paliers))).div(7);
      const lavis = texture(bruit, point.xz.add(point.y.mul(0.6)).mul(0.052)).g.sub(0.5);
      const pigment = eclairee
        .mul(pow(palier.div(clarte), 1.1))
        .mul(lavis.mul(0.26).add(1))
        .mul(fibres.mul(1.6).add(1))
        .toVar();
      // Le contour d'une gouache est une version sombre et bleutée de sa couleur.
      const cerne = pigment.mul(vec3(0.34, 0.32, 0.44));
      pigment.assign(mix(pigment, cerne, contour.mul(leger.mul(-0.5).add(0.62)).mul(brume.oneMinus())));

      // ── Crayon ────────────────────────────────────────────────
      // La densité des hachures suit la distance, par paliers fondus.
      const niveau = log2(max(z, 2).div(7));
      const bas = exp2(floor(niveau).negate());
      const fondu = smoothstep(0.35, 0.65, fract(niveau));
      const irregulier = texture(bruit, point.xz.add(point.yy).mul(0.11)).g.sub(0.5);
      const rayures = (axe: ShaderNodeObject, seuil: ShaderNodeObject) => {
        const ligne = (f: ShaderNodeObject) => {
          const onde = abs(fract(dot(point, axe).mul(f).mul(5.2).add(irregulier.mul(1.4))).sub(0.5)).mul(2);
          return smoothstep(seuil, seuil.sub(0.34), onde);
        };
        return mix(ligne(bas), ligne(bas.mul(0.5)), fondu);
      };
      const ombre1 = smoothstep(0.66, 0.36, clarte.add(irregulier.mul(0.12)));
      const ombre2 = smoothstep(0.42, 0.18, clarte.add(irregulier.mul(0.1)));
      const hachure = rayures(vec3(0.72, 0.95, 0.44), ombre1.mul(0.62))
        .mul(ombre1)
        .mul(0.42)
        .add(rayures(vec3(-0.66, 0.9, 0.5), ombre2.mul(0.7)).mul(ombre2).mul(0.38));
      const grainMine = smoothstep(0.2, 0.75, papier.b.add(0.18));
      const mine = saturate(contour.mul(0.88).add(hachure)).mul(grainMine.mul(0.35).add(0.65)).mul(brume.oneMinus());
      const page = PAPIER.mul(fibres.add(1)).toVar();
      const dessin = mix(page, MINE, mine).toVar();

      // ── Ciel ──────────────────────────────────────────────────
      const hauteur = saturate(regard.y.mul(2.3));
      const defile = regard.xz.div(regard.y.add(0.22)).mul(0.11).add(vec2(time.mul(0.0011), 0));
      const epais = (ou: ShaderNodeObject) => texture(bruit, ou).r.add(texture(bruit, ou.mul(2.7)).g.mul(0.34));
      const nuees = epais(defile);
      const visible = smoothstep(0.02, 0.16, regard.y);
      const nuage = smoothstep(0.79, 0.87, nuees).mul(visible);
      // Un nuage est plus clair du côté du soleil, et mauve dessous.
      const gonfle = saturate(nuees.sub(epais(defile.add(vec2(0.012, -0.03)))).mul(3.4).add(0.62));
      const coton = mix(mix(ambiance.nuage, ambiance.zenith, 0.38), ambiance.nuage.mul(1.04), gonfle);
      const soleil = max(dot(regard, ambiance.directionSoleil), 0);
      const fond = mix(ambiance.horizon, ambiance.zenith, pow(hauteur, 0.62))
        .add(ambiance.soleil.mul(pow(soleil, 9).mul(0.28)))
        .toVar();
      const disque = smoothstep(0.9965, 0.9972, soleil);
      const traine = texture(bruit, vec2(regard.x.mul(0.6), regard.y.mul(3.2)).add(0.3)).g.sub(0.5);
      const cielGouache = mix(mix(fond, mix(ambiance.soleil, vec3(1), 0.35), disque), coton, nuage.mul(0.94)).mul(traine.mul(0.14).add(1)).mul(fibres.mul(1.4).add(1));
      const bordNuage = smoothstep(0.012, 0.0, abs(nuees.sub(0.82))).mul(smoothstep(0.04, 0.2, regard.y));
      const cielCrayon = mix(page, MINE, bordNuage.mul(0.3));
      const prise = smoothstep(-0.08, 0.08, cielPeint.mul(1.5).sub(texture(bruit, regard.xz.mul(0.5).add(0.5)).r.mul(0.6).add(hauteur.mul(0.5)).add(0.12)));

      // ── Bord de l'aquarelle ───────────────────────────────────
      const bord = bordCouleur(point.xz);
      const peint = max(smoothstep(0.12, -0.22, bord), force).toVar();
      const depot = smoothstep(-1.5, -0.1, bord).mul(force.oneMinus());
      const aplat = mix(pigment, pigment.mul(pigment.mul(0.5).add(0.32)), depot.mul(0.55));
      // Un voile d'eau teintée déborde sur le papier, sans pigment.
      const voile = smoothstep(1.5, 0.0, bord).mul(peint.oneMinus());
      const humide = mix(dessin, dessin.mul(mix(vec3(1), pow(eclairee.div(max(max(eclairee.r, eclairee.g), eclairee.b).add(0.02)), 0.6), 0.45)), voile);

      const lointain = mix(PAPIER.mul(fibres.add(1)), ambiance.horizon.mul(fibres.add(1)), prise);
      const sol = mix(humide, mix(aplat, lointain, brume.mul(0.94)), peint);
      const solLoin = mix(sol, lointain, brume.mul(brume));
      // Sous l'horizon, le ciel a exactement la couleur de la brume.
      const ciel = mix(lointain, mix(cielCrayon, cielGouache, prise), smoothstep(0, 0.07, regard.y));
      const final = mix(solLoin, ciel, estCiel);

      // Les coins de la page restent un peu plus clairs, comme un carnet.
      const coin = length(ici.sub(0.5).mul(vec2(1.05, 1)));
      return vec4(mix(final, page, smoothstep(0.62, 0.86, coin.add(papier.r.sub(0.5).mul(0.12))).mul(0.55)), 1);
    })();
  }
}
