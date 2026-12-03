// jeton de session de l'admin : un contenu signé en HMAC, sans dépendance
const crypto = require('crypto');

const signature = (corps, secret) => crypto.createHmac('sha256', secret).update(corps).digest('base64url');
const egal = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

const signer = (contenu, secret) => {
  const corps = Buffer.from(JSON.stringify(contenu)).toString('base64url');
  return `${corps}.${signature(corps, secret)}`;
};

const valide = (jeton, secret) => {
  if (typeof jeton !== 'string' || !jeton.includes('.')) return false;
  const [corps, sig] = jeton.split('.');
  if (!egal(sig, signature(corps, secret))) return false;
  try { return JSON.parse(Buffer.from(corps, 'base64url').toString('utf8')).exp > Date.now(); } catch (e) { return false; }
};

module.exports = { signer, valide, egal };
