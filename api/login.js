const { signer, egal } = require('./_lib/session');
const { depasse } = require('./_lib/limite');

const DUREE = 12 * 3600 * 1000;

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  const { ADMIN_PASSWORD, SESSION_SECRET } = process.env;
  if (!ADMIN_PASSWORD || !SESSION_SECRET) return res.status(500).json({ error: 'ADMIN_PASSWORD ou SESSION_SECRET manquant' });
  // sans compteur, pas de connexion : sinon une panne rouvrirait les essais illimités
  try {
    if (await depasse(req, 'login', 10, 15)) return res.status(429).json({ error: 'Trop d’essais. Réessaie dans 15 minutes.' });
  } catch (e) {
    console.error('Connexion :', e.message);
    return res.status(503).json({ error: 'Connexion indisponible pour l’instant. Réessaie dans quelques minutes.' });
  }
  if (!egal(req.body?.password ?? '', ADMIN_PASSWORD)) return res.status(401).json({ error: 'Mot de passe incorrect' });
  res.json({ token: signer({ exp: Date.now() + DUREE }, SESSION_SECRET) });
};
