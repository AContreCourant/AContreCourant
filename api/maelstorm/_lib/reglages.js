const { base } = require('./outils');

// une plateforme de plus = un fichier de plus dans cette liste, l'admin s'adapte
const PLATEFORMES = [require('./youtube'), require('./twitch')];

const lire = async () => {
  const lignes = await base('maelstorm_reglages?select=cle,valeur');
  const r = Object.fromEntries(lignes.map((l) => [l.cle, l.valeur]));
  for (const p of PLATEFORMES) {
    r[`${p.cle}_texte`] ||= p.texte;
    if (p.delai) r[`${p.cle}_delai`] ??= p.delai;
  }
  r.attente ??= 5; // minutes
  r.fenetre ??= 3; // jours
  return r;
};

const ecrire = (valeurs) => {
  const date = new Date().toISOString();
  return base('maelstorm_reglages?on_conflict=cle', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify(Object.entries(valeurs).map(([cle, valeur]) => ({ cle, valeur, date }))),
  });
};

module.exports = { PLATEFORMES, lire, ecrire };
