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

const ROUTES = { questions, content: contenu, legal: legales, submissions: avis, logo };

module.exports = async (req, res) => {
  if (!pret() || !process.env.SESSION_SECRET) return res.status(500).json({ error: 'Variables Supabase ou SESSION_SECRET manquantes' });
  const jeton = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!valide(jeton, process.env.SESSION_SECRET)) return res.status(401).json({ error: 'Session invalide ou expirée' });
  const route = ROUTES[req.query.resource];
  if (!route) return res.status(400).json({ error: 'Ressource inconnue' });
  try { await route(req, res, req.query); } catch (e) { res.status(500).json({ error: e.message || 'Erreur serveur' }); }
};
