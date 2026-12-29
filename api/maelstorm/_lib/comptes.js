const { base, souci } = require('./outils');

const TABLE = 'maelstorm_comptes';
const MARGE = 15 * 60000; // trois passages pour renouveler avant l'expiration
const dans = (ms) => new Date(Date.now() + ms).toISOString();
const compte = (p) => `${TABLE}?plateforme=eq.${p.cle}`;
const changer = (chemin, valeurs) => base(chemin, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(valeurs) });
const colonnes = (j) => ({ acces: j.acces, expire: dans(j.duree * 1000), renouvellement: j.renouvellement });

// sans les jetons : c'est ce que voit l'admin
const lister = () => base(`${TABLE}?select=plateforme,nom,a_reconnecter`);

const enregistrer = (p, jetons, nom) => base(`${TABLE}?on_conflict=plateforme`, {
  method: 'POST',
  headers: { Prefer: 'resolution=merge-duplicates' },
  body: JSON.stringify([{ plateforme: p.cle, nom, ...colonnes(jetons), verrou: null, a_reconnecter: false }]),
});

const perdu = async (p) => {
  await changer(compte(p), { a_reconnecter: true, verrou: null });
  return souci(`Le compte n’est plus relié. Clique sur « Reconnecter ${p.nom} ».`);
};

// rend un jeton valable, ou null si aucun compte n'est connecté.
// refuse : le jeton que l'API vient de rejeter
const jeton = async (p, refuse) => {
  const [c] = await base(compte(p));
  if (!c) return null;
  if (c.a_reconnecter) throw souci(`Le compte n’est plus relié. Clique sur « Reconnecter ${p.nom} ».`);
  const forcer = c.acces === refuse; // sinon un autre passage l'a déjà changé
  const reste = new Date(c.expire) - Date.now();
  if (!forcer && reste > MARGE) return c.acces;

  // l'ancien jeton de renouvellement meurt dès qu'il sert : un seul passage à la fois
  const verrou = dans(0);
  const [pris] = await changer(`${compte(p)}&expire=eq.${encodeURIComponent(c.expire)}&or=(verrou.is.null,verrou.lt."${dans(-60000)}")`, { verrou });
  if (!pris) {
    if (!forcer && reste > 0) return c.acces;
    throw Object.assign(souci(`${p.nom} : renouvellement en cours.`, true), { occupe: true });
  }
  const mien = `${compte(p)}&verrou=eq.${encodeURIComponent(verrou)}`;
  let neuf;
  try {
    neuf = await p.renouveler(pris.renouvellement);
  } catch (e) {
    if (e.refuse) throw await perdu(p);
    await changer(mien, { verrou: null });
    if (!forcer && reste > 0) return c.acces;
    throw e;
  }
  const garder = () => changer(mien, { ...colonnes(neuf), verrou: null });
  await garder().catch(garder); // perdre ce jeton obligerait à reconnecter le compte
  return neuf.acces;
};

const deconnecter = async (p) => {
  const [c] = await base(compte(p));
  if (c) await p.revoquer(c.acces).catch(() => {});
  await base(compte(p), { method: 'DELETE' });
};

module.exports = { lister, enregistrer, perdu, jeton, deconnecter };
