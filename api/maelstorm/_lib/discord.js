const { souci, appeler } = require('./outils');

const WEBHOOK = /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;
// un titre s'affiche tel quel, même avec des * ou des _
const sansMarkdown = (t) => t.replace(/[\\*_~`|<>#[\]]/g, '\\$&');

// {jeu} peut être vide : la ligne qu'il laisse est retirée
const composer = (texte, video, role) => {
  const valeurs = { titre: sansMarkdown(video.titre || ''), lien: video.lien, jeu: sansMarkdown(video.jeu || ''), role: role ? `<@&${role}>` : '' };
  return texte.split('\n').map((ligne) => {
    const pleine = ligne.replace(/\{(titre|lien|jeu|role)\}/g, (_, cle) => valeurs[cle] || '').trim();
    return pleine || !ligne.trim() ? pleine : null;
  }).filter((l) => l !== null).join('\n').trim();
};

const erreurDiscord = (statut) => {
  if ([401, 403, 404].includes(statut)) return souci('Discord ne reconnaît plus le webhook. Crées-en un nouveau dans Discord et colle son adresse dans Réglages.');
  if (statut === 400) return souci('Discord refuse le message. Raccourcis son texte et fais un essai avec « Envoyer un message test ».');
  return souci('Discord a un problème en ce moment. Rien à faire, le bot réessaie tout seul.', true);
};

// rend l'id du message ; un test ne notifie personne (flag 4096 : message silencieux)
const envoyer = async (webhook, texte, { role, test } = {}) => {
  const r = await appeler('Discord', `${webhook}?wait=true`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: texte, allowed_mentions: !test && role ? { roles: [role] } : { parse: [] }, ...(test && { flags: 4096 }) }),
  });
  if (!r.ok) throw erreurDiscord(r.status);
  // le message est parti : une réponse illisible ne doit pas le faire renvoyer
  return (await r.json().catch(() => null))?.id || null;
};

const verifier = async (webhook) => {
  const r = await appeler('Discord', webhook);
  if (!r.ok) throw erreurDiscord(r.status);
  return (await r.json()).name;
};

module.exports = { WEBHOOK, composer, envoyer, verifier };
