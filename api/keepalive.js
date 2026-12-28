// lancée chaque matin par Vercel : une petite lecture suffit à empêcher Supabase de se mettre en pause,
// et les compteurs périmés sont effacés
const { rest } = require('./_lib/supabase');

module.exports = async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).end();
  const r = await rest('site_content?select=key&limit=1').catch(() => null);
  await rest(`limites?fin=lt.${new Date().toISOString()}`, { method: 'DELETE' }).catch(() => null);
  res.json({ ok: !!r?.ok, etat: r?.status ?? 0 });
};
