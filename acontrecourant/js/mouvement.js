const root = document.documentElement;
const OUT = 'cubic-bezier(.16, 1, .3, 1)';
export const reduced = () => root.dataset.motion === 'reduced';
export const doux = () => root.dataset.motion === 'doux';


// une seule entrée marquante par page : le titre se dévoile par un masque, le reste arrive en simple fondu.
// L'en-tête du formulaire le fait seul en CSS (@starting-style) ; ceci sert à l'écran « envoyé » et aux pages légales.
export const entree = (scope, delai = 0) => {
  if (reduced()) return;
  const a = (el, kf, o) => el?.animate(kf, { fill: 'backwards', easing: OUT, ...o });
  if (doux()) { a(scope, [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: delai }); return; }
  a(scope.querySelector('h1, h2'), [{ clipPath: 'inset(0 50% 0 50%)' }, { clipPath: 'inset(0)' }], { duration: 700, delay: delai });
  [...scope.querySelectorAll(':scope > :not(h1, h2, .btl)')].forEach((el, k) =>
    a(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: delai + [180, 260, 320][Math.min(k, 2)] }));
};
