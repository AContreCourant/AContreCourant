(() => {
  'use strict';
  const root = document.documentElement;
  const fond = document.createElement('div');
  fond.className = 'fond'; fond.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 4; i++) fond.append(Object.assign(document.createElement('i'), { className: 'rayon' }));
  for (let i = 0; i < 16; i++) {
    const b = document.createElement('span'), t = 4 + Math.random() * 12;
    b.className = 'bulle';
    b.style.cssText = `left:${(Math.random() * 100).toFixed(1)}%;width:${t.toFixed(1)}px;height:${t.toFixed(1)}px;--derive:${((Math.random() - .5) * 60).toFixed(0)}px;animation-duration:${(9 + Math.random() * 10).toFixed(1)}s;animation-delay:-${(Math.random() * 18).toFixed(1)}s`;
    fond.append(b);
  }
  document.body.prepend(fond);


  // gerbe de bulles à un point de l'écran (bouton d'envoi, secret…)
  let couche = null, vivantes = 0;
  window.accBulles = (x, y, { n = 18, force = 1 } = {}) => {
    if (root.dataset.motion === 'reduced') return;
    if (!couche) { couche = document.createElement('div'); couche.className = 'eclats'; couche.setAttribute('aria-hidden', 'true'); document.body.append(couche); }
    const doux = root.dataset.motion === 'doux';
    for (let k = 0; k < (doux ? Math.ceil(n / 3) : n); k++) {
      if (vivantes > 60) return;
      const s = document.createElement('span'), t = (5 + Math.random() * 14) * (.8 + force * .2);
      s.className = 'eclat';
      s.style.cssText = `left:${(x + (Math.random() - .5) * 40).toFixed(0)}px;top:${(y + (Math.random() - .5) * 20).toFixed(0)}px;width:${t.toFixed(1)}px;height:${t.toFixed(1)}px`;
      couche.append(s); vivantes++;
      const dx = (Math.random() - .5) * 140 * force, dy = -(90 + Math.random() * 200) * force, d = 900 + Math.random() * 900;
      const fin = () => { s.remove(); vivantes--; };
      s.animate([
        { transform: 'translate(-50%, -50%) scale(.3)', opacity: 0 },
        { transform: `translate(calc(-50% + ${(dx * .3).toFixed(0)}px), calc(-50% + ${(dy * .35).toFixed(0)}px)) scale(1)`, opacity: .9, offset: .25 },
        { transform: `translate(calc(-50% + ${(dx * .7).toFixed(0)}px), calc(-50% + ${(dy * .75).toFixed(0)}px)) scale(.95)`, opacity: .7, offset: .7 },
        { transform: `translate(calc(-50% + ${dx.toFixed(0)}px), calc(-50% + ${dy.toFixed(0)}px)) scale(1.2)`, opacity: 0 },
      ], { duration: d, delay: k * 18, easing: 'cubic-bezier(.2, .6, .35, 1)', fill: 'backwards' }).finished.then(fin, fin);
    }
  };
})();
