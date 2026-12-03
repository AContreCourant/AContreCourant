// accès à Supabase avec la clé service_role, qui ne quitte jamais le serveur
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: CLE } = process.env;

const entetes = (extra = {}) => ({ apikey: CLE, Authorization: `Bearer ${CLE}`, 'Content-Type': 'application/json', ...extra });
const rest = (chemin, options = {}) => fetch(`${SUPABASE_URL}/rest/v1/${chemin}`, { ...options, headers: entetes(options.headers) });
const stockage = (chemin, options = {}) => fetch(`${SUPABASE_URL}/storage/v1/${chemin}`, { ...options, headers: entetes(options.headers) });

// renvoie tel quel ce que Supabase a répondu
const relayer = async (res, r) => {
  const texte = await r.text();
  res.status(r.status).setHeader('Content-Type', 'application/json');
  res.send(texte || JSON.stringify({ ok: r.ok }));
};

module.exports = { rest, stockage, relayer, URL_SUPABASE: SUPABASE_URL, pret: () => !!(SUPABASE_URL && CLE) };
