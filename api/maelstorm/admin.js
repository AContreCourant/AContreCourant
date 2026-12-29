const { valide } = require('../_lib/session');
const { pret } = require('../_lib/supabase');
const { base, souci } = require('./_lib/outils');
const { PLATEFORMES, lire, ecrire } = require('./_lib/reglages');
const { WEBHOOK, composer, envoyer, verifier } = require('./_lib/discord');
const { TABLE, cible, modifier, poster } = require('./_lib/envois');

const corps = (req) => (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {});
const minutesDepuis = (date) => (Date.now() - new Date(date)) / 60000;
const PREVENIR = 'Préviens la personne qui s’occupe du site.';

// ce qui bloque, dit simplement, avec quoi faire
const problemes = (r) => {
  const liste = [];
  const actives = PLATEFORMES.filter((p) => r[`${p.cle}_actif`]);
  if (!r.webhook) liste.push('Le bot ne sait pas où poster. Colle l’adresse du webhook dans Réglages.');
  for (const p of actives) {
    const erreur = r[`${p.cle}_erreur`];
    if (!r[`${p.cle}_compte`]) liste.push(`${p.nom} : il manque « ${p.compte.label} ». Remplis ce champ dans Réglages.`);
    else if (r.webhook && erreur && (!erreur.passager || minutesDepuis(erreur.depuis) > 30)) liste.push(`${p.nom} : ${erreur.message}`);
  }
  if (!r.passage) liste.push(`Le bot n’est encore jamais passé. S’il vient d’être installé, attends 5 minutes. Sinon : ${PREVENIR.toLowerCase()}`);
  else if (minutesDepuis(r.passage) > 20) liste.push(`Le bot s’est arrêté : il devrait passer toutes les 5 minutes. ${PREVENIR}`);
  return liste;
};

// l'adresse du webhook ne repart jamais vers le navigateur
const etat = async (req, res) => {
  const [r, envois, ...derniers] = await Promise.all([
    lire(),
    base(`${TABLE}?select=id,plateforme,titre,lien,etat,date&etat=neq.enregistre&order=date.desc&limit=10`),
    ...PLATEFORMES.map((p) => base(`${TABLE}?select=titre,lien&plateforme=eq.${p.cle}&order=date.desc,id.desc&limit=1`)),
  ]);
  res.json({
    problemes: problemes(r),
    passage: r.passage || null,
    webhook: !!r.webhook,
    envois: envois.map((e) => ({ ...e, aVerifier: e.etat === 'reserve' && minutesDepuis(e.date) > 1 })),
    plateformes: PLATEFORMES.map((p, i) => ({
      cle: p.cle, nom: p.nom, variables: p.variables, compte: p.compte, aideRole: p.aideRole,
      exemple: { ...p.exemple(r[`${p.cle}_compte`]), ...derniers[i][0] },
      valeurs: { actif: !!r[`${p.cle}_actif`], texte: r[`${p.cle}_texte`], compte: r[`${p.cle}_compte`] || '', role: r[`${p.cle}_role`] || '', delai: r[`${p.cle}_delai`] ?? null },
    })),
  });
};

// l'ordre des id suit celui des parutions ; la date, elle, change à l'envoi
const shorts = async (req, res) => res.json(await base(`${TABLE}?select=id,titre,lien,liens,etat,date&plateforme=eq.youtube&order=id.desc`));

const enregistrer = async (req, res) => {
  const c = corps(req), r = await lire(), v = {};
  const webhook = String(c.webhook || '').trim();
  if (webhook) {
    if (!WEBHOOK.test(webhook)) throw souci('Cette adresse n’est pas celle d’un webhook Discord. Elle commence par https://discord.com/api/webhooks/.');
    v.webhook = webhook;
  }
  for (const p of PLATEFORMES) {
    const lu = (champ) => { const x = c[`${p.cle}_${champ}`]; return x === undefined ? undefined : String(x ?? '').trim(); };
    if (typeof c[`${p.cle}_actif`] === 'boolean') v[`${p.cle}_actif`] = c[`${p.cle}_actif`];

    const texte = lu('texte');
    if (texte !== undefined) {
      if (texte.length > 1500) throw souci('Le message est trop long : 1 500 caractères au plus.');
      if (texte && !texte.includes('{lien}')) throw souci('Il manque {lien} dans le message : sans lui, personne ne peut cliquer.');
      v[`${p.cle}_texte`] = texte;
    }
    const role = lu('role');
    if (role !== undefined) {
      const id = /^(?:<@&)?(\d{15,25})>?$/.exec(role)?.[1] || '';
      if (role && !id) throw souci('L’identifiant d’un rôle est une longue suite de chiffres. Copie-le depuis Discord.');
      v[`${p.cle}_role`] = id;
    }
    const delai = lu('delai');
    if (p.delai && delai !== undefined) {
      const heures = Number(delai.replace(',', '.'));
      if (!delai || !(heures >= 0 && heures <= 72)) throw souci('Le délai entre deux lives va de 0 à 72 heures.');
      v[`${p.cle}_delai`] = heures;
    }
    const compte = lu('compte');
    if (compte !== undefined) {
      const propre = p.nettoyer(compte);
      if (compte && !propre) throw souci(p.compte.refus);
      if (propre !== (r[`${p.cle}_compte`] || '')) {
        // plateforme injoignable : on accepte, le passage dira ce qui ne va pas
        if (propre && !(await p.existe(propre).catch(() => true))) throw souci(p.compte.inconnu);
        v[`${p.cle}_compte`] = propre;
        v[`${p.cle}_depart`] = null;
      }
    }
    // un réglage a changé : l’ancienne erreur ne vaut plus
    if (v.webhook || [`${p.cle}_compte`, `${p.cle}_texte`].some((k) => k in v)) v[`${p.cle}_erreur`] = null;
  }
  await ecrire(v);
  res.json({ ok: true });
};

// les paramètres de suivi (?igsh=…) sont retirés
const RESEAUX = { instagram: 'Instagram', tiktok: 'TikTok' };
const nettoyerLien = (reseau, v) => {
  const t = String(v || '').trim();
  if (!t) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    if (new RegExp(`(^|\\.)${reseau}\\.com$`).test(u.hostname) && u.pathname.length > 1) return `https://${u.hostname}${u.pathname}`;
  } catch (e) {}
  throw souci(`Le lien ${RESEAUX[reseau]} n’est pas bon. Ouvre la vidéo sur ${RESEAUX[reseau]}, puis Partager › Copier le lien.`);
};

const plateforme = (cle) => { const p = PLATEFORMES.find((x) => x.cle === cle); if (!p) throw souci('Plateforme inconnue.'); return p; };
const reglagesPrets = async () => { const r = await lire(); if (!r.webhook) throw souci('Colle d’abord l’adresse du webhook dans Réglages.'); return r; };

const ACTIONS = {
  verifier: async () => ({ nom: await verifier((await reglagesPrets()).webhook) }),

  // le texte vient du champ, même pas encore enregistré
  test: async (c) => {
    const p = plateforme(c.plateforme), r = await reglagesPrets();
    let [video] = await base(`${TABLE}?select=titre,lien&plateforme=eq.${p.cle}&order=date.desc,id.desc&limit=1`);
    // rien d'enregistré encore : on demande à la plateforme, sinon un exemple
    const compte = r[`${p.cle}_compte`];
    if (!video && compte) [video] = await p.chercher(r).catch(() => []);
    const texte = String(c.texte || '').trim().slice(0, 1500) || r[`${p.cle}_texte`];
    await envoyer(r.webhook, composer(texte, { ...p.exemple(compte), ...video }, r[`${p.cle}_role`]), { test: true });
  },

  publier: async (c) => {
    const lien = String(c.lien || '').trim();
    for (const p of PLATEFORMES.filter((x) => x.depuisLien)) {
      const video = await p.depuisLien(lien);
      if (!video) continue;
      const r = await reglagesPrets();
      const [ligne] = await base(`${cible(p.cle, video)}&select=etat,date`);
      if (ligne?.etat === 'envoye') throw souci(`Déjà posté le ${new Date(ligne.date).toLocaleDateString('fr-FR', { dateStyle: 'long', timeZone: 'Europe/Paris' })}.`);
      if (ligne?.etat === 'reserve' || !(await poster(p, video, r, !!ligne))) throw souci('Ce Short est déjà en cours d’envoi. Regarde dans les derniers envois.');
      return { titre: video.titre };
    }
    throw souci('Ce lien n’est pas celui d’un Short YouTube. Il ressemble à youtube.com/shorts/…');
  },

  liens: async (c) => {
    const liens = Object.fromEntries(Object.keys(RESEAUX).map((x) => [x, nettoyerLien(x, c[x])]).filter(([, v]) => v));
    const [short] = await base(`${TABLE}?id=eq.${Number(c.id)}&plateforme=eq.youtube`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ liens }) });
    if (!short) throw souci('Ce Short n’est plus dans la liste. Recharge la page.');
    return { liens };
  },

  // un envoi resté sans réponse : il est arrivé, ou il repart au passage suivant
  trancher: async (c) => {
    const ligne = `${TABLE}?id=eq.${Number(c.id)}&etat=eq.reserve`;
    if (c.arrive) await modifier(ligne, { etat: 'envoye' });
    else await base(ligne, { method: 'DELETE' });
  },
};

module.exports = async (req, res) => {
  if (!pret() || !process.env.SESSION_SECRET) return res.status(500).json({ error: 'Le site n’est pas bien configuré. ' + PREVENIR });
  const jeton = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!valide(jeton, process.env.SESSION_SECRET)) return res.status(401).json({ error: 'Session expirée' });
  try {
    if (req.method === 'GET') return await (req.query.liste === 'shorts' ? shorts : etat)(req, res);
    if (req.method === 'PUT') return await enregistrer(req, res);
    const action = req.method === 'POST' && Object.hasOwn(ACTIONS, req.query.action) && ACTIONS[req.query.action];
    if (!action) return res.status(405).end();
    res.json({ ok: true, ...(await action(corps(req))) });
  } catch (e) {
    if (!e.clair) console.error('Admin maëlstorm :', e.message);
    // un envoi demandé à la main ne sera pas retenté tout seul
    const message = e.expire ? 'Pas de réponse à temps. Regarde dans les derniers envois avant de recommencer.' : e.clair ? e.message.replace('Rien à faire, le bot réessaie tout seul.', 'Réessaie dans quelques minutes.') : 'Ça n’a pas marché. Réessaie dans un instant.';
    res.status(e.clair ? 400 : 500).json({ error: message });
  }
};
