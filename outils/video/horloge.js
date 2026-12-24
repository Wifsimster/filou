// Injecté dans le jeu avant tout le reste : une horloge qui n'avance que sur
// demande. Le jeu se filme alors image par image, sans saccade, quelle que soit
// la vitesse de la machine.
(() => {
  const depart = Date.now();
  let maintenant = 1000;
  let numero = 1;
  const minuteurs = new Map();
  let images = new Map();
  const canal = new MessageChannel();
  const attentes = [];
  canal.port1.onmessage = () => attentes.shift()();
  /** Laisse passer les promesses en cours, sans dépendre d'un minuteur. */
  const souffler = () => new Promise((ok) => (attentes.push(ok), canal.port2.postMessage(0)));

  const programmer = (repete) => (f, delai = 0, ...suite) => {
    const duree = Math.max(repete ? 1 : 0, Number(delai) || 0);
    minuteurs.set(numero, { quand: maintenant + duree, f, suite, periode: repete ? duree : 0 });
    return numero++;
  };
  performance.now = () => maintenant;
  Date.now = () => depart + maintenant;
  window.setTimeout = programmer(false);
  window.setInterval = programmer(true);
  window.clearTimeout = window.clearInterval = (n) => void minuteurs.delete(n);
  window.requestAnimationFrame = (f) => (images.set(numero, f), numero++);
  window.cancelAnimationFrame = (n) => void images.delete(n);

  const suivies = new WeakSet();
  /** Les animations CSS ont leur propre horloge : on les tient à la main. */
  function animer(dt) {
    for (const a of document.getAnimations()) {
      if (!suivies.has(a)) {
        suivies.add(a);
        a.pause();
        a.currentTime = 0;
        continue;
      }
      const { endTime } = a.effect.getComputedTiming();
      const t = Number(a.currentTime ?? 0) + dt;
      if (Number.isFinite(endTime) && t >= endTime) a.finish();
      else a.currentTime = t;
    }
  }

  window.avancerHorloge = async (dt) => {
    maintenant += dt;
    for (;;) {
      const [n, m] = [...minuteurs].filter(([, x]) => x.quand <= maintenant).sort((a, b) => a[1].quand - b[1].quand)[0] ?? [];
      if (!m) break;
      if (m.periode) m.quand += m.periode;
      else minuteurs.delete(n);
      m.f(...m.suite);
      await souffler();
    }
    const lot = images;
    images = new Map();
    for (const f of lot.values()) f(maintenant);
    animer(dt);
    await souffler();
  };
})();
