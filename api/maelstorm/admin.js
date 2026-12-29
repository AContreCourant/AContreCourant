const crypto = require('crypto');
const { signer, valide } = require('../_lib/session');
const { pret } = require('../_lib/supabase');
const { base, souci } = require('./_lib/outils');
const { PLATEFORMES, lire, ecrire } = require('./_lib/reglages');
const { WEBHOOK, NOMS, composer, boutons, envoyer, verifier } = require('./_lib/discord');
const { TABLE, cible, modifier, poster } = require('./_lib/envois');
const { RESEAUX, nettoyerLien, ecrireLiens, completer } = require('./_lib/liens');
const comptes = require('./_lib/comptes');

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
  for (const p of RESEAUX.filter((x) => r[`${x.cle}_actif`])) {
    const erreur = r[`${p.cle}_erreur`];
    if (erreur && (!erreur.passager || minutesDepuis(erreur.depuis) > 30)) liste.push(`${p.nom} : ${erreur.message}`);
  }
  if (!r.passage) liste.push(`Le bot n’est encore jamais passé. S’il vient d’être installé, attends 5 minutes. Sinon : ${PREVENIR.toLowerCase()}`);
  else if (minutesDepuis(r.passage) > 20) liste.push(`Le bot s’est arrêté : il devrait passer toutes les 5 minutes. ${PREVENIR}`);
  return liste;
};

// l'adresse du webhook ne repart jamais vers le navigateur
const etat = async (req, res) => {
  const [r, relies, envois, ...derniers] = await Promise.all([
    lire(),
    comptes.lister(),
    base(`${TABLE}?select=id,plateforme,titre,lien,etat,date&etat=in.(reserve,envoye)&order=date.desc&limit=10`),
    ...PLATEFORMES.map((p) => base(`${TABLE}?select=titre,lien&plateforme=eq.${p.cle}&order=date.desc,id.desc&limit=1`)),
  ]);
  res.json({
    problemes: problemes(r),
    passage: r.passage || null,
    webhook: !!r.webhook,
    envois: envois.map((e) => ({ ...e, aVerifier: e.etat === 'reserve' && minutesDepuis(e.date) > 1 })),
    attente: r.attente,
    fenetre: r.fenetre,
    comptes: RESEAUX.map((p) => {
      const c = relies.find((x) => x.plateforme === p.cle);
      return { cle: p.cle, nom: p.nom, actif: !!r[`${p.cle}_actif`], connecte: !!c, compte: c?.nom || '', aReconnecter: !!c?.a_reconnecter };
    }),
    plateformes: PLATEFORMES.map((p, i) => ({
      cle: p.cle, nom: p.nom, variables: p.variables, compte: p.compte, aideRole: p.aideRole, boutons: p.attend ? Object.values(NOMS) : [],
      exemple: { ...p.exemple(r[`${p.cle}_compte`]), ...derniers[i][0] },
      valeurs: { actif: !!r[`${p.cle}_actif`], texte: r[`${p.cle}_texte`], compte: r[`${p.cle}_compte`] || '', role: r[`${p.cle}_role`] || '', delai: r[`${p.cle}_delai`] ?? null },
    })),
  });
};

// l'ordre des id suit celui des parutions ; la date, elle, change à l'envoi
const shorts = async (req, res) => res.json(await base(`${TABLE}?select=id,titre,lien,liens,recherche,etat,date&plateforme=eq.youtube&order=id.desc`));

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
  for (const p of RESEAUX) if (typeof c[`${p.cle}_actif`] === 'boolean') Object.assign(v, { [`${p.cle}_actif`]: c[`${p.cle}_actif`], [`${p.cle}_erreur`]: null });
  const nombre = (cle, min, max, refus) => {
    if (c[cle] === undefined) return;
    const n = Number(String(c[cle]).trim().replace(',', '.') || NaN);
    if (!(n >= min && n <= max)) throw souci(refus);
    v[cle] = n;
  };
  nombre('attente', 0, 60, 'Le temps d’attente va de 0 à 60 minutes.');
  nombre('fenetre', 1, 7, 'La recherche des liens dure de 1 à 7 jours.');
  await ecrire(v);
  res.json({ ok: true });
};

const reseau = (cle) => { const p = RESEAUX.find((x) => x.cle === cle); if (!p) throw souci('Plateforme inconnue.'); return p; };
// clé à part : un state passe par TikTok, il ne doit jamais valoir une session
const cleState = () => `connexion:${process.env.SESSION_SECRET}`;
const retour = (req) => `https://${req.headers.host}/admin/maelstorm/connexion`;

const plateforme = (cle) => { const p = PLATEFORMES.find((x) => x.cle === cle); if (!p) throw souci('Plateforme inconnue.'); return p; };
const reglagesPrets = async () => { const r = await lire(); if (!r.webhook) throw souci('Colle d’abord l’adresse du webhook dans Réglages.'); return r; };

const ACTIONS = {
  verifier: async () => ({ nom: await verifier((await reglagesPrets()).webhook) }),

  // le texte vient du champ, même pas encore enregistré
  test: async (c) => {
    const p = plateforme(c.plateforme), r = await reglagesPrets();
    let [video] = await base(`${TABLE}?select=titre,lien,liens&plateforme=eq.${p.cle}&order=date.desc,id.desc&limit=1`);
    // rien d'enregistré encore : on demande à la plateforme, sinon un exemple
    const compte = r[`${p.cle}_compte`];
    if (!video && compte) [video] = await p.chercher(r).catch(() => []);
    const texte = String(c.texte || '').trim().slice(0, 1500) || r[`${p.cle}_texte`];
    await envoyer(r.webhook, composer(texte, { ...p.exemple(compte), ...video }, r[`${p.cle}_role`]), { test: true, ...(p.attend && video && { components: boutons(video) }) });
  },

  publier: async (c) => {
    const lien = String(c.lien || '').trim();
    for (const p of PLATEFORMES.filter((x) => x.depuisLien)) {
      const video = await p.depuisLien(lien);
      if (!video) continue;
      const r = await reglagesPrets();
      const [ligne] = await base(`${cible(p.cle, video)}&select=etat,date`);
      if (ligne?.etat === 'envoye') throw souci(`Déjà posté le ${new Date(ligne.date).toLocaleDateString('fr-FR', { dateStyle: 'long', timeZone: 'Europe/Paris' })}.`);
      if (ligne?.etat === 'reserve' || !(await poster(p, video, r, ligne?.etat))) throw souci('Ce Short est déjà en cours d’envoi. Regarde dans les derniers envois.');
      return { titre: video.titre };
    }
    throw souci('Ce lien n’est pas celui d’un Short YouTube. Il ressemble à youtube.com/shorts/…');
  },

  maintenant: async (c) => {
    const [ligne] = await base(`${TABLE}?id=eq.${Number(c.id)}&etat=eq.attente`);
    if (!ligne || !(await poster(plateforme(ligne.plateforme), ligne, await reglagesPrets(), 'attente'))) throw souci('Ce Short n’est plus en attente. Recharge la page.');
  },

  // seuls les champs modifiés arrivent ici : un lien trouvé entre-temps n'est pas effacé
  liens: async (c) => {
    const [short] = await base(`${TABLE}?id=eq.${Number(c.id)}&plateforme=eq.youtube`);
    if (!short) throw souci('Ce Short n’est plus dans la liste. Recharge la page.');
    const liens = { ...short.liens }, recherche = { ...short.recherche };
    for (const x of ['tiktok', 'instagram'].filter((k) => k in c)) {
      liens[x] = nettoyerLien(x, c[x]) || undefined;
      recherche[x] = 'main';
    }
    const ecrit = await ecrireLiens(short, { liens, recherche, a_modifier: short.etat !== 'enregistre' }).catch((e) => { throw e.doublon ? souci('Ce lien est déjà sur un autre Short.') : e; });
    if (!ecrit) throw souci('Le bot vient de changer ces liens. Recharge la page.');
    // le lien est gardé : si Discord ne répond pas, le prochain passage s'en charge
    const r = await lire();
    const message = short.etat === 'envoye' && r.webhook ? await completer(r, short).catch(() => 'plus tard') : '';
    return { liens: short.liens, recherche: short.recherche, message };
  },

  connexion: async (c, req) => {
    const p = reseau(c.plateforme);
    const state = signer({ plateforme: p.cle, exp: Date.now() + 10 * 60000, n: crypto.randomUUID() }, cleState());
    return { state, adresse: p.adresse(state, retour(req)) };
  },

  connecter: async (c, req) => {
    if (!valide(c.state, cleState())) throw souci('Cette connexion a expiré. Relance-la depuis Réglages.');
    const p = reseau(JSON.parse(Buffer.from(c.state.split('.')[0], 'base64url')).plateforme);
    const jetons = await p.echanger(String(c.code || ''), retour(req));
    const compte = await p.compte(jetons.acces).catch(() => '');
    await comptes.enregistrer(p, jetons, compte);
    await ecrire({ [`${p.cle}_actif`]: true, [`${p.cle}_erreur`]: null });
    return { nom: p.nom, compte };
  },

  deconnecter: async (c) => {
    const p = reseau(c.plateforme);
    await comptes.deconnecter(p);
    await ecrire({ [`${p.cle}_actif`]: false, [`${p.cle}_erreur`]: null });
  },

  // un envoi resté sans réponse : il est arrivé, ou il repart au passage suivant
  trancher: async (c) => {
    const ligne = `${TABLE}?id=eq.${Number(c.id)}&etat=eq.reserve`;
    if (c.arrive) await modifier(ligne, { etat: 'envoye' });
    else if (!(await base(`${ligne}&plateforme=eq.youtube`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ etat: 'attente' }) })).length) await base(ligne, { method: 'DELETE' });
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
    res.json({ ok: true, ...(await action(corps(req), req)) });
  } catch (e) {
    if (!e.clair) console.error('Admin maëlstorm :', e.message);
    // un envoi demandé à la main ne sera pas retenté tout seul
    const message = e.expire ? 'Pas de réponse à temps. Regarde dans les derniers envois avant de recommencer.' : e.clair ? e.message.replace('Rien à faire, le bot réessaie tout seul.', 'Réessaie dans quelques minutes.') : 'Ça n’a pas marché. Réessaie dans un instant.';
    res.status(e.clair ? 400 : 500).json({ error: message });
  }
};
