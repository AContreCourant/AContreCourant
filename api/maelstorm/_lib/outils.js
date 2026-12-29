const { rest } = require('../../_lib/supabase');

// une erreur affichable telle quelle dans l'admin ; passagère : on n'en parle que si elle dure
const souci = (message, passager = false) => Object.assign(new Error(message), { clair: true, passager });

// cron-job.org coupe à 30 secondes : aucune requête n'attend plus de 5
const appeler = async (nom, url, options = {}) => {
  try {
    return await fetch(url, { signal: AbortSignal.timeout(5000), ...options });
  } catch (e) {
    throw Object.assign(souci(`${nom} ne répond pas. Rien à faire, le bot réessaie tout seul.`, true), { expire: e.name === 'TimeoutError' });
  }
};

const base = async (chemin, options = {}) => {
  const r = await rest(chemin, { signal: AbortSignal.timeout(4000), ...options });
  const texte = await r.text();
  if (!r.ok) throw Object.assign(new Error(`Supabase ${r.status} : ${texte}`), { doublon: r.status === 409 });
  return texte ? JSON.parse(texte) : null;
};

module.exports = { souci, appeler, base };
