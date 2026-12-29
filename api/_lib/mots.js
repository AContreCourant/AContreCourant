// l'espace de chaque côté force les mots entiers : « con » ne bloque pas « concert »
const simplifier = (t) => ` ${String(t).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

const contientInterdit = (textes, mots) => {
  const cherches = mots.map(simplifier).filter((m) => m.trim());
  return textes.map(simplifier).some((t) => cherches.some((m) => t.includes(m)));
};

module.exports = { contientInterdit };
