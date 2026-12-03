// enregistre un avis, puis prévient par e-mail si Resend est configuré.
// les pièces jointes, elles, partent directement du navigateur vers le bucket attachments
const { rest, pret } = require('./_lib/supabase');

const texte = (v) => (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length) ? '—' : Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'Oui' : 'Non') : String(v));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const estLien = (v) => typeof v === 'string' && /^https?:\/\//.test(v);
const html = (v) => {
  if (estLien(v)) return `<a href="${esc(v)}">Voir le fichier</a>`;
  if (Array.isArray(v) && v.length && v.every(estLien)) return v.map((x, i) => `<a href="${esc(x)}">Fichier ${i + 1}</a>`).join(', ');
  return esc(texte(v)).replace(/\n/g, '<br>');
};

const prevenir = async (answers, avis) => {
  const { RESEND_API_KEY, NOTIFY_EMAIL } = process.env;
  if (!RESEND_API_KEY || !NOTIFY_EMAIL) return;
  const r = await rest('questions?select=id,label,position,is_email_title,is_email_category&order=position.asc');
  const qs = r.ok ? await r.json() : [];
  const ids = Object.keys(answers).sort((a, b) => (qs.find((q) => q.id === a)?.position ?? 9999) - (qs.find((q) => q.id === b)?.position ?? 9999));
  const libelle = (id) => qs.find((q) => q.id === id)?.label || id;
  const quand = new Date(avis?.created_at || Date.now()).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Paris' });
  const titre = texte(answers[qs.find((q) => q.is_email_title)?.id]), theme = texte(answers[qs.find((q) => q.is_email_category)?.id]);
  const objet = titre !== '—' ? (theme !== '—' ? `${titre} · ${theme}` : titre) : theme !== '—' ? `Nouvel avis · ${theme}` : `Nouvel avis · ${quand}`;

  const envoi = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'À Contre-Courant <onboarding@resend.dev>',
      to: [NOTIFY_EMAIL],
      subject: objet,
      html: `<p>Un nouvel avis est arrivé le ${esc(quand)}.</p><table style="border-collapse:collapse">${ids.map((id) => `<tr><td style="padding:6px 12px;font-weight:600;vertical-align:top">${esc(libelle(id))}</td><td style="padding:6px 12px">${html(answers[id])}</td></tr>`).join('')}</table>`,
      text: `Un nouvel avis est arrivé le ${quand}.\n\n${ids.map((id) => `${libelle(id)} : ${texte(answers[id])}`).join('\n')}`,
    }),
  });
  if (!envoi.ok) throw new Error(`Resend ${envoi.status} : ${await envoi.text()}`);
};

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  if (!pret()) return res.status(500).json({ error: 'SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY manquant' });
  const answers = req.body?.answers;
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return res.status(400).json({ error: 'answers manquant' });

  const r = await rest('submissions', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ answers }) });
  if (!r.ok) return res.status(r.status).json({ error: await r.text() });
  const [avis] = await r.json();

  // l'avis est déjà enregistré : un e-mail raté ne doit pas faire échouer l'envoi
  try { await prevenir(answers, avis); } catch (e) { console.error('E-mail non envoyé :', e.message); }
  res.json({ ok: true, id: avis?.id });
};
