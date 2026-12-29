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

// supprime un avis et ses fichiers ; les fichiers d'abord, pour pouvoir recommencer si ça échoue
const supprimerAvis = async (req, res, { id }) => {
  if (!id) return res.status(400).json({ error: 'id manquant' });
  const cible = `submissions?id=eq.${encodeURIComponent(id)}`;
  const r = await rest(`${cible}&select=answers`);
  if (!r.ok) return relayer(res, r);
  const [s] = await r.json();
  if (!s) return res.status(404).json({ error: 'Avis introuvable' });
  const base = `${URL_SUPABASE}/storage/v1/object/public/attachments/`;
  const fichiers = Object.values(s.answers || {}).flat().filter((v) => typeof v === 'string' && v.startsWith(base)).map((v) => v.slice(base.length)).filter((n) => /^[\w.-]+$/.test(n));
  if (fichiers.length) {
    const f = await stockage('object/attachments', { method: 'DELETE', body: JSON.stringify({ prefixes: fichiers }) });
    if (!f.ok) return res.status(502).json({ error: 'Fichiers non supprimés' });
  }
  relayer(res, await rest(cible, { method: 'DELETE' }));
};

const avis = async (req, res, params) => {
  if (req.method === 'DELETE') return supprimerAvis(req, res, params);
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

// réglages Discord : enregistrés dans la table privée reglages, les variables Vercel servent de secours
const WEBHOOK = /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;
// ajoute https:// s'il manque ; renvoie '' si ce n'est pas une adresse
const adresse = (v) => {
  const t = String(v || '').trim();
  if (!t || /\s/.test(t) || t.length > 200) return '';
  try { const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`); return u.hostname.includes('.') ? u.href.replace(/\/$/, '') : ''; } catch (e) { return ''; }
};
const lireReglages = async () => {
  const r = await rest('reglages?select=key,value');
  const map = Object.fromEntries((r.ok ? await r.json() : []).map((x) => [x.key, x.value]));
  let tags = map.forum_tags;
  if (!tags || !Object.keys(tags).length) { try { tags = JSON.parse(process.env.FORUM_TAGS || '{}'); } catch (e) { tags = {}; } }
  return { webhook: map.forum_webhook || process.env.DISCORD_WEBHOOK_FORUM || '', tags, site: map.site_url || '' };
};
const ecrire = (key, value) => rest('reglages?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ key, value, updated_at: maintenant() }) });

const discord = async (req, res, { action }) => {
  const { webhook, tags, site } = await lireReglages();
  // l'adresse du webhook ne repart jamais vers le navigateur
  if (req.method === 'GET') return res.json({ webhook: !!webhook, tags, site });
  if (req.method === 'POST' && action === 'verifier') {
    if (!webhook) return res.status(400).json({ error: 'Aucun webhook enregistré' });
    const r = await fetch(webhook);
    if (!r.ok) return res.status(502).json({ error: `Discord ${r.status}` });
    const w = await r.json();
    return res.json({ ok: true, nom: w.name });
  }
  if (req.method !== 'PUT') return res.status(405).end();
  const c = corps(req);
  if (c.site && !adresse(c.site)) return res.status(400).json({ error: 'Adresse du site invalide' });
  if (c.webhook) {
    if (!WEBHOOK.test(c.webhook.trim())) return res.status(400).json({ error: 'Adresse de webhook invalide' });
    const r = await ecrire('forum_webhook', c.webhook.trim());
    if (!r.ok) return relayer(res, r);
  }
  if (c.tags && typeof c.tags === 'object') {
    const propres = Object.fromEntries(Object.entries(c.tags).filter(([, v]) => /^\d+$/.test(String(v).trim())).map(([k, v]) => [k, String(v).trim()]));
    const r = await ecrire('forum_tags', propres);
    if (!r.ok) return relayer(res, r);
  }
  if (typeof c.site === 'string') {
    const r = await ecrire('site_url', adresse(c.site));
    if (!r.ok) return relayer(res, r);
  }
  res.json({ ok: true });
};

// mots interdits dans les avis : gardés dans reglages, jamais dans site_content que tout le monde peut lire
const mots = async (req, res) => {
  if (req.method === 'GET') {
    const r = await rest('reglages?select=value&key=eq.mots_interdits');
    if (!r.ok) return relayer(res, r);
    const [ligne] = await r.json();
    return res.json({ mots: ligne?.value || [] });
  }
  if (req.method !== 'PUT') return res.status(405).end();
  const c = corps(req);
  if (!Array.isArray(c.mots)) return res.status(400).json({ error: 'mots manquant' });
  relayer(res, await ecrire('mots_interdits', [...new Set(c.mots.map((m) => String(m).trim()).filter(Boolean))]));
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
// le texte d'un visiteur s'affiche tel quel : ni lien masqué, ni titre, ni gras ; les adresses restent intactes
const sansMarkdown = (t) => t.split(/(https?:\/\/\S+)/).map((m, i) => (i % 2 ? m : m.replace(/[\\*_~`|<>#[\]]/g, '\\$&').replace(/(^|\s)([-+])(?=\s)/g, '$1\\$2'))).join('');
const sansNumero = (l) => l.replace(/^\s*\d+\s*(bis)?\s*[.)]\s*/i, '').trim();

const publier = async (req, res, { id }) => {
  if (req.method !== 'POST') return res.status(405).end();
  if (!id) return res.status(400).json({ error: 'id manquant' });
  const { webhook, tags, site } = await lireReglages();
  if (!webhook) return res.status(500).json({ error: 'Aucun webhook Discord enregistré' });

  const [rs, rq] = await Promise.all([
    rest(`submissions?id=eq.${encodeURIComponent(id)}&select=*`),
    rest('questions?select=id,label,type,position,is_email_title,is_email_category,is_support,in_post&order=position.asc'),
  ]);
  const [s] = rs.ok ? await rs.json() : [];
  const qs = rq.ok ? await rq.json() : [];
  if (!s) return res.status(404).json({ error: 'Avis introuvable' });
  if (s.published_at) return res.status(409).json({ error: 'Avis déjà publié' });
  const a = s.answers || {};
  // une case d'accord décochée (repris dans À Contre-Courant…) : on ne publie pas
  if (qs.some((q) => q.type === 'consent' && a[q.id] === false)) return res.status(403).json({ error: 'La personne n’a pas donné son accord' });

  const titreQ = qs.find((q) => q.is_email_title), licenceQ = qs.find((q) => q.is_email_category), supportQ = qs.find((q) => q.is_support);
  // « Autre » précisé à la main arrive déjà remplacé par le texte libre (Pokémon…)
  const licence = texte(a[licenceQ?.id]);
  const titre = [texte(a[titreQ?.id]) || 'Avis à contre-courant', licence].filter(Boolean).join(' - ');
  // seulement les réponses écrites cochées « Dans le post Discord » : ni l'e-mail, ni les fichiers, ni les cases
  const blocs = qs.filter((q) => ![titreQ, licenceQ, supportQ].includes(q) && ['short_text', 'long_text'].includes(q.type) && q.in_post !== false && texte(a[q.id]))
    .map((q) => `↠ **${sansNumero(q.label)}**\n${aLaLigne('       ➥ ', sansMarkdown(texte(a[q.id])))}`);
  const lien = site || adresse(process.env.SITE_URL);
  const fin = lien ? `\n\n${aLaLigne('━ ', `Toi aussi, envoie ton avis : ${lien}`)}\n${PARCHEMIN}` : `\n${PARCHEMIN}`;
  // les étoiles entre les questions sautent si le post dépasse les 2 000 caractères de Discord
  const corpsAvec = (sep) => blocs.join(sep);
  const place = 2000 - PARCHEMIN.length - 1 - fin.length;
  const milieu = corpsAvec(`\n\n${ETOILES}\n\n`).length <= place ? corpsAvec(`\n\n${ETOILES}\n\n`) : coupe(corpsAvec('\n\n'), place);
  const post = `${PARCHEMIN}\n${milieu}${fin}`;

  // un tag pour la licence (Autre si elle n'en a pas), plus un par support ; Discord en accepte 5
  const cle = (t) => String(t).trim().toLowerCase();
  const parNom = Object.fromEntries(Object.entries(tags).map(([k, v]) => [cle(k), v]));
  const supports = [].concat(a[supportQ?.id] || []);
  const choisis = [licence ? parNom[cle(licence)] || parNom.autre : null, ...supports.map((s) => parNom[cle(s)])];
  const appliques = [...new Set(choisis.filter(Boolean))].slice(0, 5);
  // flags 4 plus bas : pas d'aperçu du lien du site sous le post

  const envoi = await fetch(`${webhook}?wait=true`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ thread_name: coupe(titre, 100), content: post, applied_tags: appliques, allowed_mentions: { parse: [] }, flags: 4 }),
  });
  if (!envoi.ok) return res.status(502).json({ error: `Discord ${envoi.status} : ${await envoi.text()}` });
  const message = await envoi.json();
  // le fil d'un post de forum porte l'identifiant renvoyé dans channel_id
  relayer(res, await rest(`submissions?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ published_at: maintenant(), discord_thread_id: message.channel_id }) }));
};

const ROUTES = { questions, content: contenu, legal: legales, submissions: avis, logo, publish: publier, discord, mots };

module.exports = async (req, res) => {
  if (!pret() || !process.env.SESSION_SECRET) return res.status(500).json({ error: 'Variables Supabase ou SESSION_SECRET manquantes' });
  const jeton = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!valide(jeton, process.env.SESSION_SECRET)) return res.status(401).json({ error: 'Session invalide ou expirée' });
  const route = ROUTES[req.query.resource];
  if (!route) return res.status(400).json({ error: 'Ressource inconnue' });
  try { await route(req, res, req.query); } catch (e) { res.status(500).json({ error: e.message || 'Erreur serveur' }); }
};
