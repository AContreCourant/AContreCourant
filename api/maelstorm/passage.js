// appelée toutes les 5 minutes par cron-job.org : cherche les nouveautés et les poste sur Discord
const { pret } = require('../_lib/supabase');
const { PLATEFORMES, lire, ecrire } = require('./_lib/reglages');
const { TABLE, modifier, enregistrer, mettreEnAttente, dejaVus, annonceRecente, poster } = require('./_lib/envois');
const { suivre } = require('./_lib/liens');

const compter = (n) => `${n} posté${n > 1 ? 's' : ''}`;

const passer = async (p, r, limite) => {
  const compte = r[`${p.cle}_compte`];
  if (!r.webhook || !compte) return 'pas réglé';
  const liste = await p.chercher(r);
  const vus = await dejaVus(p.cle, liste);
  const inconnus = liste.filter((v) => !vus.has(v.identifiant));

  // premier passage sur ce compte, ou plateforme en pause : on retient sans poster
  const premier = r[`${p.cle}_depart`] !== compte;
  if (premier || !r[`${p.cle}_actif`]) {
    await enregistrer(p.cle, inconnus);
    if (p.attend) await modifier(`${TABLE}?plateforme=eq.${p.cle}&etat=eq.attente`, { etat: 'enregistre' });
    if (premier) await ecrire({ [`${p.cle}_depart`]: compte });
    return 'enregistré sans poster';
  }

  // une vidéo supprimée en fait remonter une ancienne en bas de liste : elle n'est pas nouvelle
  const dernier = liste.findLastIndex((v) => vus.has(v.identifiant));
  const anciens = dernier === -1 ? [] : liste.slice(dernier + 1);
  await enregistrer(p.cle, anciens);
  const nouveaux = inconnus.filter((v) => !anciens.includes(v)).reverse();
  if (!nouveaux.length) return 'rien de neuf';

  if (p.attend) { await mettreEnAttente(p.cle, nouveaux); return 'rien de neuf'; }

  // un live qui coupe puis reprend change d'identifiant
  const delai = Number(r[`${p.cle}_delai`]);
  if (delai && await annonceRecente(p.cle, delai)) {
    await enregistrer(p.cle, nouveaux);
    return 'annonce trop proche de la précédente';
  }

  let postes = 0;
  for (const video of nouveaux) {
    if (Date.now() > limite) break; // le reste part au passage suivant
    if (await poster(p, video, r)) postes++;
  }
  return compter(postes);
};

module.exports = async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).end();
  if (!pret()) return res.status(500).json({ error: 'Variables Supabase manquantes' });
  const limite = Date.now() + 10000;
  try {
    const r = await lire();
    const bilan = {}, notes = { passage: new Date().toISOString() };
    const noter = async (p, faire) => {
      const cle = `${p.cle}_erreur`;
      try {
        bilan[p.cle] = await faire();
        notes[cle] = null;
      } catch (e) {
        console.error(p.nom, ':', e.message);
        bilan[p.cle] = 'erreur';
        notes[cle] = {
          message: e.clair ? e.message : `Le bot n’arrive pas à traiter « ${p.nom} ». Si ça dure, préviens la personne qui s’occupe du site.`,
          passager: !e.clair || e.passager,
          depuis: r[cle]?.depuis || notes.passage,
        };
      }
    };
    await Promise.all(PLATEFORMES.map(async (p) => {
      await noter(p, () => passer(p, r, limite));
      if (!p.attend || !r.webhook) return;
      // même si YouTube est en panne, les Shorts en attente partent
      const panne = notes[`${p.cle}_erreur`], avant = bilan[p.cle];
      await noter(p, async () => {
        const { postes, attente } = await suivre(p, r, limite, noter);
        return postes ? compter(postes) : attente ? `${attente} en attente` : avant;
      });
      if (panne) { notes[`${p.cle}_erreur`] = panne; bilan[p.cle] = 'erreur'; }
    }));
    await ecrire(notes);
    res.json({ ok: !Object.values(bilan).includes('erreur'), ...bilan });
  } catch (e) {
    console.error('Passage :', e.message);
    res.status(503).json({ ok: false, error: 'Base injoignable' });
  }
};
