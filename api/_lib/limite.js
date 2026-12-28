// compte les appels par adresse IP. L'IP n'est jamais enregistrée : seule son empreinte l'est, effacée chaque matin
const crypto = require('crypto');
const { rest } = require('./supabase');

// Vercel remplit x-real-ip lui-même : un visiteur ne peut pas le falsifier
const empreinte = (req) => crypto.createHmac('sha256', process.env.SESSION_SECRET).update(String(req.headers['x-real-ip'] || 'inconnue')).digest('base64url');

const depasse = async (req, quoi, max, minutes) => {
  const r = await rest('rpc/compter', { method: 'POST', body: JSON.stringify({ p_cle: `${quoi}:${empreinte(req)}`, p_minutes: minutes }) });
  if (!r.ok) throw new Error(`compteur ${r.status}`);
  return (await r.json()) > max;
};

module.exports = { depasse };
