const { souci, appeler } = require('./outils');

const API = 'https://open.tiktokapis.com/v2';
const PANNE = 'TikTok a un problème en ce moment. Rien à faire, le bot réessaie tout seul.';

const cles = () => {
  const { TIKTOK_CLIENT_KEY: client_key, TIKTOK_CLIENT_SECRET: client_secret } = process.env;
  if (!client_key || !client_secret) throw souci('Le bot n’est pas encore relié à TikTok. Préviens la personne qui s’occupe du site.');
  return { client_key, client_secret };
};

// refuse : le code ou le jeton ne vaut plus rien, inutile d'insister
const demander = async (champs) => {
  const r = await appeler('TikTok', `${API}/oauth/token/`, { method: 'POST', body: new URLSearchParams({ ...cles(), ...champs }) });
  const j = await r.json().catch(() => ({}));
  if (j.access_token) return { acces: j.access_token, duree: j.expires_in, renouvellement: j.refresh_token, droits: j.scope || '' };
  if (j.error === 'invalid_grant') throw Object.assign(souci('TikTok n’accepte plus cette autorisation. Relance la connexion.'), { refuse: true });
  if (j.error && r.status < 500 && r.status !== 429 && !['server_error', 'temporarily_unavailable'].includes(j.error)) throw souci('TikTok refuse la connexion du bot. Préviens la personne qui s’occupe du site.');
  throw souci(PANNE, true);
};

const lire = async (jeton, chemin, options = {}) => {
  const r = await appeler('TikTok', `${API}/${chemin}`, { ...options, headers: { Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' } });
  const { data, error } = await r.json().catch(() => ({}));
  if (r.ok && error?.code === 'ok') return data;
  throw Object.assign(souci(PANNE, true), { perime: error?.code === 'access_token_invalid', refuse: /^scope_/.test(error?.code) });
};

module.exports = {
  cle: 'tiktok',
  nom: 'TikTok',

  adresse: (state, retour) => `https://www.tiktok.com/v2/auth/authorize/?${new URLSearchParams({ client_key: cles().client_key, response_type: 'code', scope: 'user.info.basic,video.list', redirect_uri: retour, state, disable_auto_auth: 1 })}`,
  echanger: async (code, retour) => {
    const jetons = await demander({ grant_type: 'authorization_code', code, redirect_uri: retour });
    if (!jetons.droits.split(',').includes('video.list')) throw souci('Le bot a besoin de voir les vidéos publiques du compte. Recommence en laissant cette case cochée sur TikTok.');
    return jetons;
  },
  renouveler: (renouvellement) => demander({ grant_type: 'refresh_token', refresh_token: renouvellement }),
  revoquer: (token) => appeler('TikTok', `${API}/oauth/revoke/`, { method: 'POST', body: new URLSearchParams({ ...cles(), token }) }),
  compte: async (jeton) => (await lire(jeton, 'user/info/?fields=open_id,display_name')).user.display_name,

  // les 20 dernières vidéos publiques
  posts: async (jeton) => ((await lire(jeton, 'video/list/?fields=id,title,video_description,create_time,share_url', { method: 'POST', body: JSON.stringify({ max_count: 20 }) })).videos || [])
    .filter((v) => v.share_url)
    .map((v) => ({ textes: [v.title, v.video_description], date: v.create_time * 1000, lien: v.share_url })),
};
