// donne au navigateur une adresse d'envoi à usage unique pour une pièce jointe
const crypto = require('crypto');
const { stockage, pret } = require('./_lib/supabase');
const { depasse } = require('./_lib/limite');

const MAX = 50 * 1024 * 1024;

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  if (!pret()) return res.status(500).json({ error: 'SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY manquant' });
  const { nom, type, taille } = req.body || {};
  if (typeof nom !== 'string' || !/^(image|video)\//.test(type)) return res.status(400).json({ error: 'Seules les images et les vidéos sont acceptées.' });
  if (!(taille > 0 && taille <= MAX)) return res.status(400).json({ error: 'Chaque fichier doit faire moins de 50 Mo.' });
  try {
    if (await depasse(req, 'upload', 40, 60)) return res.status(429).json({ error: 'Trop de fichiers envoyés. Réessaie dans une heure.' });
    const chemin = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${nom.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80)}`;
    const r = await stockage(`object/upload/sign/attachments/${chemin}`, { method: 'POST', body: '{}' });
    if (!r.ok) throw new Error(`stockage ${r.status}`);
    const token = new URL((await r.json()).url, 'https://x').searchParams.get('token');
    res.json({ chemin, token });
  } catch (e) {
    console.error('Pièce jointe :', e.message);
    res.status(503).json({ error: 'L’envoi de fichiers ne répond pas. Réessaie dans quelques minutes.' });
  }
};
