const { base } = require('./outils');
const { composer, boutons, envoyer } = require('./discord');

const TABLE = 'maelstorm_envois';
const maintenant = () => new Date().toISOString();
const cible = (plateforme, v) => `${TABLE}?plateforme=eq.${plateforme}&identifiant=eq.${encodeURIComponent(v.identifiant)}`;
const modifier = (chemin, valeurs) => base(chemin, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ...valeurs, date: maintenant() }) });

// rend les lignes vraiment ajoutées : celles qui existaient déjà sont ignorées
const ajouter = (plateforme, videos, etat) => base(`${TABLE}?on_conflict=plateforme,identifiant`, {
  method: 'POST',
  headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
  body: JSON.stringify(videos.map(({ identifiant, titre, lien, publie }) => ({ plateforme, identifiant, titre, lien, publie, etat }))),
});

// de la plus ancienne à la plus récente, pour garder l'ordre dans la table
const enregistrer = async (plateforme, videos) => { if (videos.length) await ajouter(plateforme, videos.toReversed(), 'enregistre'); };

const mettreEnAttente = (plateforme, videos) => ajouter(plateforme, videos, 'attente');

const dejaVus = async (plateforme, videos) => {
  if (!videos.length) return new Set();
  const ids = videos.map((v) => `"${v.identifiant}"`).join(',');
  const lignes = await base(`${TABLE}?select=id,identifiant,publie&plateforme=eq.${plateforme}&identifiant=in.(${encodeURIComponent(ids)})`);
  // les lignes d'avant la migration 16 n'ont pas de date de parution
  const dates = new Map(videos.map((v) => [v.identifiant, v.publie]));
  await Promise.all(lignes.filter((l) => !l.publie && dates.get(l.identifiant))
    .map((l) => base(`${TABLE}?id=eq.${l.id}`, { method: 'PATCH', body: JSON.stringify({ publie: dates.get(l.identifiant) }) })));
  return new Set(lignes.map((l) => l.identifiant));
};

const annonceRecente = async (plateforme, heures) => {
  const depuis = new Date(Date.now() - heures * 3600 * 1000).toISOString();
  return (await base(`${TABLE}?select=id&plateforme=eq.${plateforme}&etat=neq.enregistre&date=gt.${depuis}&limit=1`)).length > 0;
};

// réserve la ligne avant d'envoyer : si deux passages se croisent, un seul l'obtient.
// avant : l'état de la ligne si elle existe déjà
const poster = async (p, video, r, avant) => {
  const ligne = cible(p.cle, video);
  const [reservee] = avant
    ? await modifier(`${ligne}&etat=eq.${avant}`, { etat: 'reserve', a_modifier: false })
    : await ajouter(p.cle, [video], 'reserve');
  if (!reservee) return false;
  const role = r[`${p.cle}_role`];
  let message;
  try {
    message = await envoyer(r.webhook, composer(r[`${p.cle}_texte`], video, role), { role, ...(p.attend && { components: boutons(reservee) }) });
  } catch (e) {
    // sans réponse à temps, le message est peut-être parti : la ligne reste réservée, à vérifier dans l'admin
    if (!e.expire) await (avant ? modifier(ligne, { etat: avant }) : base(ligne, { method: 'DELETE' }));
    throw e;
  }
  await modifier(ligne, { etat: 'envoye', message_id: message });
  return true;
};

module.exports = { TABLE, cible, modifier, enregistrer, mettreEnAttente, dejaVus, annonceRecente, poster };
