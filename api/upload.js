// donne au navigateur une adresse d'envoi à usage unique pour une pièce jointe
const crypto = require('crypto');
const { stockage, pret } = require('./_lib/supabase');
const { depasse } = require('./_lib/limite');

const MAX = 50 * 1024 * 1024;
// l'extension vient du type, jamais du nom du fichier, qui peut trahir son auteur ; type inconnu : pas d'extension
const EXTENSIONS = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp', 'image/avif': '.avif', 'image/heic': '.heic', 'image/heif': '.heif', 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov' };

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  if (!pret()) return res.status(500).json({ error: 'SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY manquant' });
  const { type, taille } = req.body || {};
  if (!/^(image|video)\//.test(type)) return res.status(400).json({ error: 'Seules les images et les vidéos sont acceptées.' });
  if (!(taille > 0 && taille <= MAX)) return res.status(400).json({ error: 'Chaque fichier doit faire moins de 50 Mo.' });
  try {
    if (await depasse(req, 'upload', 40, 60)) return res.status(429).json({ error: 'Trop de fichiers envoyés. Réessaie dans une heure.' });
    const chemin = `${crypto.randomBytes(16).toString('hex')}${EXTENSIONS[type] || ''}`;
    const r = await stockage(`object/upload/sign/attachments/${chemin}`, { method: 'POST', body: '{}' });
    if (!r.ok) throw new Error(`stockage ${r.status}`);
    const token = new URL((await r.json()).url, 'https://x').searchParams.get('token');
    res.json({ chemin, token });
  } catch (e) {
    console.error('Pièce jointe :', e.message);
    res.status(503).json({ error: 'L’envoi de fichiers ne répond pas. Réessaie dans quelques minutes.' });
  }
};
