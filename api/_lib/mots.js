// cherche des mots entiers, sans tenir compte des majuscules, des accents ni de la ponctuation
const simplifier = (t) => ` ${String(t).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

const contientInterdit = (textes, mots) => {
  const cherches = mots.map(simplifier).filter((m) => m.trim());
  return textes.map(simplifier).some((t) => cherches.some((m) => t.includes(m)));
};

module.exports = { contientInterdit };
