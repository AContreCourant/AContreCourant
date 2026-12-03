const { signer, egal } = require('./_lib/session');

const DUREE = 12 * 3600 * 1000;

module.exports = (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  const { ADMIN_PASSWORD, SESSION_SECRET } = process.env;
  if (!ADMIN_PASSWORD || !SESSION_SECRET) return res.status(500).json({ error: 'ADMIN_PASSWORD ou SESSION_SECRET manquant' });
  if (!egal(req.body?.password ?? '', ADMIN_PASSWORD)) return res.status(401).json({ error: 'Mot de passe incorrect' });
  res.json({ token: signer({ exp: Date.now() + DUREE }, SESSION_SECRET) });
};
