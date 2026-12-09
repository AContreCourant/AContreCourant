(() => {
  'use strict';
  const root = document.documentElement;
  // réglage Tous / Doux / Aucun du pied de page : c'est aussi la pause du fond animé
  const choix = [...document.querySelectorAll('[data-effets]')];
  const libelle = () => choix.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.effets === root.dataset.motion)));
  choix.forEach((b) => b.addEventListener('click', () => accEffets(b.dataset.effets)));
  addEventListener('acc:effets', libelle);
  libelle();


  let avis = null;
  addEventListener('acc:effets', () => avis?.remove());
  const prevenir = (texte) => {
    if (avis) return;
    avis = document.createElement('aside');
    avis.className = 'avis-effets'; avis.setAttribute('aria-label', 'Effets du site');
    const p = document.createElement('p'); p.textContent = texte;
    const bouton = (t, m, classe) => { const b = document.createElement('button'); b.type = 'button'; b.className = classe; b.textContent = t; b.addEventListener('click', () => accEffets(m)); return b; };
    const actions = document.createElement('div');
    actions.append(bouton('Garder ainsi', 'doux', 'btn fin'), bouton('Tout remettre', 'full', 'btn fin creux'), bouton('Tout arrêter', 'reduced', 'btn fin creux'));
    avis.append(p, actions);
    setTimeout(() => { document.body.append(avis); requestAnimationFrame(() => avis?.classList.add('on')); }, 1200);
  };
  if (root.dataset.motionAuto === 'systeme') prevenir('Ton navigateur demande moins d’animations : le site a calmé ses effets.');


  // appareil qui rame : on mesure 4 s d'images, et on passe en doux si trop sont lentes
  let choisi = null;
  try { choisi = localStorage.getItem('acc-effets'); } catch (e) {}
  if (choisi || root.dataset.motion !== 'full') return;
  const mesurer = () => {
    if (root.dataset.motion !== 'full') return;
    let n = 0, lentes = 0, debut = 0, prec = 0, coupe = false;
    document.addEventListener('visibilitychange', () => { coupe = true; }, { once: true });
    const image = (t) => {
      if (coupe) return;
      if (!debut) { debut = prec = t; requestAnimationFrame(image); return; }
      const d = t - prec; prec = t; n++; if (d > 34) lentes++;
      if (t - debut < 4000) { requestAnimationFrame(image); return; }
      if (n >= 30 && lentes / n > .25 && root.dataset.motion === 'full') {
        root.dataset.motion = 'doux'; root.dataset.motionAuto = 'perf';
        libelle();
        prevenir('Ton appareil avait du mal à suivre : le site a calmé ses effets.');
      }
    };
    requestAnimationFrame(image);
  };
  const lancer = () => setTimeout(() => (document.hidden ? addEventListener('visibilitychange', lancer, { once: true }) : mesurer()), 3500);
  if (document.readyState === 'complete') lancer(); else addEventListener('load', lancer, { once: true });
})();
