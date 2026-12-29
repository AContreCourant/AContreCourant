// contrôle et enregistre un avis, puis prévient par e-mail si Resend est configuré.
// les pièces jointes partent du navigateur vers le bucket attachments, avec une adresse donnée par upload.js
const { rest, pret } = require('./_lib/supabase');
const { depasse } = require('./_lib/limite');
const { contientInterdit } = require('./_lib/mots');
const { contientSiteAdulte } = require('./_lib/liens');

const texte = (v) => (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length) ? '—' : Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'Oui' : 'Non') : String(v));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const estLien = (v) => typeof v === 'string' && /^https?:\/\//.test(v);
const html = (v) => {
  if (estLien(v)) return `<a href="${esc(v)}">Voir le fichier</a>`;
  if (Array.isArray(v) && v.length && v.every(estLien)) return v.map((x, i) => `<a href="${esc(x)}">Fichier ${i + 1}</a>`).join(', ');
  return esc(texte(v)).replace(/\n/g, '<br>');
};

// ce que chaque type de question accepte ; les mêmes longueurs sont posées sur les champs dans main.js
const LONGUEURS = { short_text: 500, long_text: 10000, email: 254 };
const estAutre = (o) => (o?.label || '').trim().toLowerCase() === 'autre';
const choix = (q, v) => typeof v === 'string' && v.length <= 500 && (q.options || []).some((o) => o.value === v || estAutre(o));
const accepte = (q, v) => {
  if (q.type === 'consent') return typeof v === 'boolean';
  if (q.type === 'checkbox') return Array.isArray(v) && v.length <= 50 && v.every((x) => choix(q, x));
  if (q.type === 'file') return Array.isArray(v) && v.length <= 10 && v.every((x) => estLien(x) && x.length <= 2000);
  if (q.type === 'select' || q.type === 'radio') return choix(q, v);
  if (typeof v !== 'string' || v.length > (LONGUEURS[q.type] || 500)) return false;
  return q.type !== 'email' || /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(v);
};
const vide = (v) => v === undefined || v === null || v === false || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length);

// ne garde que les questions du formulaire ; renvoie null si une réponse ne va pas
const controler = (qs, brut) => {
  const propres = {};
  for (const q of qs) {
    const v = Object.hasOwn(brut, q.id) ? brut[q.id] : undefined;
    if (vide(v)) {
      if (q.required) return null;
      propres[q.id] = q.type === 'consent' ? false : q.type === 'checkbox' ? [] : q.type === 'file' ? null : '';
    } else if (accepte(q, v)) propres[q.id] = v;
    else return null;
  }
  return propres;
};

// ce que la personne a tapé elle-même : les champs texte et les « Autre » précisés
const textesLibres = (qs, answers) => qs.flatMap((q) => {
  if (LONGUEURS[q.type]) return [answers[q.id]];
  if (!['select', 'radio', 'checkbox'].includes(q.type)) return [];
  return [].concat(answers[q.id]).filter((v) => v && !(q.options || []).some((o) => o.value === v));
});
const lireInterdits = async () => {
  const r = await rest('reglages?select=value&key=eq.mots_interdits');
  if (!r.ok) throw new Error(`reglages ${r.status}`);
  const [ligne] = await r.json();
  return Array.isArray(ligne?.value) ? ligne.value : [];
};

// dit quelle question bloque et pourquoi, jamais quel mot
const refuser = async (q, answers, interdits) => {
  const textes = textesLibres([q], answers);
  if (contientInterdit(textes, interdits)) return { id: q.id, message: 'Cette réponse contient un terme qui n’est pas accepté ici. Reformule-la.' };
  // l'e-mail n'est pas un lien, et les fichiers déjà envoyés sont chez nous
  if (q.type === 'email') return null;
  const chezNous = `${process.env.SUPABASE_URL}/`;
  const liens = q.type === 'file' ? (answers[q.id] || []).filter((v) => !v.startsWith(chezNous)) : textes;
  return (await contientSiteAdulte(liens)) ? { id: q.id, message: 'Un lien mène vers un site qui n’est pas accepté ici. Retire-le.' } : null;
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
  const brut = req.body?.answers;
  if (!brut || typeof brut !== 'object' || Array.isArray(brut)) return res.status(400).json({ error: 'answers manquant' });

  // avant d'envoyer ses fichiers, le navigateur fait contrôler les textes et les liens : rien n'est enregistré
  const essai = req.body.verifier === true;

  // un compteur en panne ne doit pas faire perdre un avis
  const trop = await depasse(req, essai ? 'verif' : 'submit', essai ? 30 : 10, 60).catch((e) => { console.error('Envoi :', e.message); return false; });
  if (trop) return res.status(429).json({ error: 'Tu as envoyé beaucoup d’avis d’un coup. Réessaie dans une heure : tes réponses sont toujours là.' });

  const rq = await rest('questions?select=id,type,options,required&active=eq.true');
  if (!rq.ok) return res.status(502).json({ error: 'Questions illisibles' });
  const qs = (await rq.json()).map((q) => (essai && q.type === 'file' ? { ...q, required: false } : q));
  const answers = controler(qs, brut);
  if (!answers) return res.status(400).json({ error: 'Une réponse manque ou n’est pas valable. Recharge la page et vérifie : tes textes sont gardés.' });

  // liste illisible : l'avis passe quand même, il sera relu avant toute publication
  const interdits = await lireInterdits().catch((e) => { console.error('Mots interdits :', e.message); return []; });
  const refus = (await Promise.all(qs.map((q) => refuser(q, answers, interdits)))).filter(Boolean);
  if (refus.length) return res.status(400).json({ error: 'Ton avis ne peut pas être envoyé en l’état. Corrige ce qui est signalé en rouge et réessaie : tes réponses sont toujours là.', refus });
  if (essai) return res.json({ ok: true });

  const r = await rest('submissions', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ answers }) });
  if (!r.ok) { console.error('Avis non enregistré :', await r.text()); return res.status(502).json({ error: 'Avis non enregistré' }); }
  const [avis] = await r.json();

  // l'avis est déjà enregistré : un e-mail raté ne doit pas faire échouer l'envoi
  try { await prevenir(answers, avis); } catch (e) { console.error('E-mail non envoyé :', e.message); }
  res.json({ ok: true, id: avis?.id });
};
