(() => {
  const root = document.documentElement;
  root.classList.add('js');
  const demande = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let choisi = null;
  try { choisi = localStorage.getItem('acc-effets'); } catch (e) {}
  root.dataset.motion = ['full', 'doux', 'reduced'].includes(choisi) ? choisi : demande ? 'doux' : 'full';
  if (!choisi && demande) root.dataset.motionAuto = 'systeme';
  window.accCalme = () => root.dataset.motion !== 'full';
  window.accEffets = (m) => {
    root.dataset.motion = m; delete root.dataset.motionAuto;
    try { localStorage.setItem('acc-effets', m); } catch (e) {}
    dispatchEvent(new Event('acc:effets'));
  };
})();
