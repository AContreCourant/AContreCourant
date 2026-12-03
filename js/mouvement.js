const root = document.documentElement;
const OUT = 'cubic-bezier(.16, 1, .3, 1)';
export const reduced = () => root.dataset.motion === 'reduced';
export const doux = () => root.dataset.motion === 'doux';


let io = null;
export const reveal = (scope, selecteur, { force = false } = {}) => {
  io?.disconnect();
  scope.querySelectorAll('.pre').forEach((el) => el.classList.remove('pre'));
  if (reduced() || !('IntersectionObserver' in window)) return;
  const els = [...scope.querySelectorAll(selecteur)].filter((el) => force || el.getBoundingClientRect().top > innerHeight * .92);
  els.forEach((el) => el.classList.add('pre'));
  let lot = [], minuteur = 0;
  io = new IntersectionObserver((entrees) => {
    entrees.forEach((e) => { if (e.isIntersecting) { lot.push(e.target); io.unobserve(e.target); } });
    clearTimeout(minuteur);
    minuteur = setTimeout(() => {
      lot.forEach((el, k) => {
        el.classList.remove('pre');
        const kf = doux() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, translate: '0 22px', scale: '.985' }, { opacity: 1, translate: '0 0', scale: '1' }];
        el.animate(kf, { duration: 700, delay: k * 40, easing: OUT, fill: 'backwards' });
      });
      lot = [];
    }, 16);
  }, { rootMargin: '0px 0px -8% 0px' });
  els.forEach((el) => io.observe(el));
};
addEventListener('beforeprint', () => document.querySelectorAll('.pre').forEach((el) => el.classList.remove('pre')));


// titre qui passe du flou au net, filet qui se trace, le reste suit en cascade
export const entree = (scope, delai = 0) => {
  if (reduced()) return;
  const a = (el, kf, o) => el?.animate(kf, { fill: 'backwards', easing: OUT, ...o });
  if (doux()) { a(scope, [{ opacity: 0 }, { opacity: 1 }], { duration: 600, delay: delai }); return; }
  a(scope.querySelector('.logo'), [{ opacity: 0, scale: .9 }, { opacity: 1, scale: 1 }], { duration: 900, delay: delai });
  a(scope.querySelector('h1, h2'), [{ opacity: 0, filter: 'blur(10px)', translate: '0 6px' }, { opacity: 1, filter: 'blur(0)', translate: '0 0' }], { duration: 1000, delay: delai + 150 });
  a(scope.querySelector('.filet'), [{ opacity: 0, transform: 'scaleX(0)' }, { opacity: 1, transform: 'scaleX(1)' }], { duration: 800, delay: delai + 400, easing: 'cubic-bezier(.65, 0, .35, 1)' });
  [...scope.querySelectorAll(':scope > p, :scope > div:not(.env)')].forEach((el, k) =>
    a(el, [{ opacity: 0, translate: '0 8px' }, { opacity: 1, translate: '0 0' }], { duration: 700, delay: delai + 550 + k * 110 }));
};
