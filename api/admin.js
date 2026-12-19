const { valide } = require('./_lib/session');
const { rest, stockage, relayer, URL_SUPABASE, pret } = require('./_lib/supabase');

const corps = (req) => (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {});
const maintenant = () => new Date().toISOString();


const questions = async (req, res, { id }) => {
  if (req.method === 'GET') return relayer(res, await rest('questions?select=*&order=position.asc'));
  if (req.method === 'POST') return relayer(res, await rest('questions', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(corps(req)) }));
  if (req.method === 'DELETE') {
    if (!id) return res.status(400).json({ error: 'id manquant' });
    return relayer(res, await rest(`questions?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' }));
  }
  if (req.method === 'PUT') {
    const c = corps(req);
    // une liste [{ id, position }] : nouvel ordre des questions
    if (Array.isArray(c)) {
      await Promise.all(c.map((q) => rest(`questions?id=eq.${encodeURIComponent(q.id)}`, { method: 'PATCH', body: JSON.stringify({ position: q.position }) })));
      return res.json({ ok: true });
    }
    if (!id) return res.status(400).json({ error: 'id manquant' });
    return relayer(res, await rest(`questions?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(c) }));
  }
  res.status(405).end();
};

const contenu = async (req, res, { key }) => {
  if (req.method === 'GET') return relayer(res, await rest('site_content?select=*'));
  if (req.method !== 'PUT') return res.status(405).end();
  if (!key) return res.status(400).json({ error: 'key manquante' });
  relayer(res, await rest(`site_content?key=eq.${encodeURIComponent(key)}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ value: corps(req).value, updated_at: maintenant() }) }));
};

const legales = async (req, res, { slug }) => {
  if (req.method === 'GET') return relayer(res, await rest('legal_pages?select=*'));
  if (req.method !== 'PUT') return res.status(405).end();
  if (!slug) return res.status(400).json({ error: 'slug manquant' });
  const { title, content } = corps(req);
  relayer(res, await rest(`legal_pages?slug=eq.${encodeURIComponent(slug)}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ title, content, updated_at: maintenant() }) }));
};

const avis = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).end();
  relayer(res, await rest('submissions?select=*&order=created_at.desc'));
};

// le logo arrive en data URL, part dans le bucket site-assets, et son adresse dans site_content
const logo = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  const { filename, dataUrl } = corps(req);
  const m = /^data:([^;]+);base64,(.+)$/.exec(dataUrl || '');
  if (!filename || !m) return res.status(400).json({ error: 'filename et dataUrl requis' });
  const nom = `logo-${Date.now()}-${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const envoi = await stockage(`object/site-assets/${nom}`, { method: 'POST', headers: { 'Content-Type': m[1], 'x-upsert': 'true' }, body: Buffer.from(m[2], 'base64') });
  if (!envoi.ok) return res.status(envoi.status).json({ error: await envoi.text() });
  relayer(res, await rest('site_content?key=eq.logo_url', { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ value: `${URL_SUPABASE}/storage/v1/object/public/site-assets/${nom}`, updated_at: maintenant() }) }));
};

// publie un avis dans le forum avis-contre-courant par le webhook, une seule fois
const texte = (v) => (Array.isArray(v) ? v.join(', ') : typeof v === 'string' ? v.trim() : '');
const coupe = (t, n) => (t.length > n ? t.slice(0, n - 1) + '…' : t);

// même mise en page que les messages du serveur, sans la police : parchemin, ↠ pour la question, ➥ pour la réponse
const PARCHEMIN = '●▬▬▬▬▬▬▬▬▬▬▬▬▬๑۩۩๑▬▬▬▬▬▬▬▬▬▬▬▬▬●';
const ETOILES = '⚘    ✧  　 ⋆ · 　 *           ˚ ˚ 　　 ✦           ·             .             °        ⋆          ·        ✵    · ';
const LARGEUR = 72;
// coupe aux espaces pour ne pas dépasser le parchemin ; la suite repart au bord, comme dans le code du navire
const aLaLigne = (debut, t) => t.split('\n').map((ligne, i) => {
  let cur = i ? '' : debut;
  const out = [];
  for (const mot of ligne.split(' ')) {
    if (cur.trim() && (cur + ' ' + mot).length > LARGEUR) { out.push(cur); cur = mot; }
    else cur = cur && cur !== debut ? `${cur} ${mot}` : cur + mot;
  }
  out.push(cur);
  return out.join('\n');
}).join('\n');
const sansNumero = (l) => l.replace(/^\s*\d+\s*(bis)?\s*[.)]\s*/i, '').trim();

const publier = async (req, res, { id }) => {
  if (req.method !== 'POST') return res.status(405).end();
  if (!id) return res.status(400).json({ error: 'id manquant' });
  const { DISCORD_WEBHOOK_FORUM, FORUM_TAGS } = process.env;
  if (!DISCORD_WEBHOOK_FORUM) return res.status(500).json({ error: 'DISCORD_WEBHOOK_FORUM manquant' });

  const [rs, rq] = await Promise.all([
    rest(`submissions?id=eq.${encodeURIComponent(id)}&select=*`),
    rest('questions?select=id,label,type,position,is_email_title,is_email_category&order=position.asc'),
  ]);
  const [s] = rs.ok ? await rs.json() : [];
  const qs = rq.ok ? await rq.json() : [];
  if (!s) return res.status(404).json({ error: 'Avis introuvable' });
  if (s.published_at) return res.status(409).json({ error: 'Avis déjà publié' });
  const a = s.answers || {};
  // une case d'accord décochée (repris dans À Contre-Courant…) : on ne publie pas
  if (qs.some((q) => q.type === 'consent' && a[q.id] === false)) return res.status(403).json({ error: 'La personne n’a pas donné son accord' });

  const titreQ = qs.find((q) => q.is_email_title), licenceQ = qs.find((q) => q.is_email_category);
  const licence = texte(a[licenceQ?.id]);
  const titre = [texte(a[titreQ?.id]) || 'Avis à contre-courant', licence].filter(Boolean).join(' - ');
  // seulement les réponses écrites : ni l'e-mail, ni les fichiers, ni les cases
  const blocs = qs.filter((q) => q !== titreQ && q !== licenceQ && ['short_text', 'long_text'].includes(q.type) && texte(a[q.id]))
    .map((q) => `↠ **${sansNumero(q.label)}**\n${aLaLigne('       ➥ ', texte(a[q.id]))}`);
  const fin = `\n\n${aLaLigne('━ ', 'Toi aussi, envoie ton avis : https://lanfey.fr/acontrecourant')}\n${PARCHEMIN}`;
  // les étoiles entre les questions sautent si le post dépasse les 2 000 caractères de Discord
  const corpsAvec = (sep) => blocs.join(sep);
  const place = 2000 - PARCHEMIN.length - 1 - fin.length;
  const milieu = corpsAvec(`\n\n${ETOILES}\n\n`).length <= place ? corpsAvec(`\n\n${ETOILES}\n\n`) : coupe(corpsAvec('\n\n'), place);
  const post = `${PARCHEMIN}\n${milieu}${fin}`;

  let tags = {};
  try { tags = JSON.parse(FORUM_TAGS || '{}'); } catch (e) {}
  const cle = (t) => t.trim().toLowerCase();
  const parLicence = Object.fromEntries(Object.entries(tags).map(([k, v]) => [cle(k), v]));
  // flags 4 plus bas : pas d'aperçu du lien lanfey.fr sous le post
  const licences = [].concat(a[licenceQ?.id] || []).map(String);
  const tag = licences.map((l) => parLicence[cle(l)]).find(Boolean) || parLicence.autre;

  const envoi = await fetch(`${DISCORD_WEBHOOK_FORUM}?wait=true`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ thread_name: coupe(titre, 100), content: post, applied_tags: tag ? [tag] : [], allowed_mentions: { parse: [] }, flags: 4 }),
  });
  if (!envoi.ok) return res.status(502).json({ error: `Discord ${envoi.status} : ${await envoi.text()}` });
  const message = await envoi.json();
  // le fil d'un post de forum porte l'identifiant renvoyé dans channel_id
  relayer(res, await rest(`submissions?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ published_at: maintenant(), discord_thread_id: message.channel_id }) }));
};

const ROUTES = { questions, content: contenu, legal: legales, submissions: avis, logo, publish: publier };

module.exports = async (req, res) => {
  if (!pret() || !process.env.SESSION_SECRET) return res.status(500).json({ error: 'Variables Supabase ou SESSION_SECRET manquantes' });
  const jeton = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!valide(jeton, process.env.SESSION_SECRET)) return res.status(401).json({ error: 'Session invalide ou expirée' });
  const route = ROUTES[req.query.resource];
  if (!route) return res.status(400).json({ error: 'Ressource inconnue' });
  try { await route(req, res, req.query); } catch (e) { res.status(500).json({ error: e.message || 'Erreur serveur' }); }
};
