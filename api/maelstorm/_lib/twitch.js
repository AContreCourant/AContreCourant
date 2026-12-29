const { souci, appeler } = require('./outils');

const lireTwitch = async (chemin) => {
  const { TWITCH_CLIENT_ID: id, TWITCH_CLIENT_SECRET: secret } = process.env;
  if (!id || !secret) throw souci('Le bot n’est pas encore relié à Twitch. Préviens la personne qui s’occupe du site.');
  const jeton = await appeler('Twitch', 'https://id.twitch.tv/oauth2/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: 'client_credentials' }),
  });
  if (jeton.status >= 400 && jeton.status < 500 && jeton.status !== 429) throw souci('Twitch refuse la connexion du bot. Préviens la personne qui s’occupe du site.');
  const r = jeton.ok && await appeler('Twitch', `https://api.twitch.tv/helix/${chemin}`, {
    headers: { 'Client-Id': id, Authorization: `Bearer ${(await jeton.json()).access_token}` },
  });
  if (!r?.ok) throw souci('Twitch a un problème en ce moment. Rien à faire, le bot réessaie tout seul.', true);
  return (await r.json()).data;
};

module.exports = {
  cle: 'twitch',
  nom: 'Lives Twitch',
  texte: '{role} Le live commence : {titre}\n{jeu}\n{lien}',
  variables: ['titre', 'lien', 'jeu', 'role'],
  exemple: (pseudo) => ({ titre: 'Titre du live', lien: `https://www.twitch.tv/${pseudo || '…'}`, jeu: 'Nom du jeu' }),
  delai: 6,
  compte: {
    label: 'Pseudo Twitch',
    exemple: 'pseudo',
    aide: 'Le nom à la fin de l’adresse de la chaîne : twitch.tv/pseudo.',
    refus: 'Un pseudo Twitch ne contient que des lettres, des chiffres et des tirets bas.',
    inconnu: 'Twitch ne connaît pas ce pseudo. Vérifie l’orthographe.',
  },
  aideRole: 'Le rôle à prévenir quand un live commence.',

  nettoyer: (v) => /^(?:(?:https?:\/\/)?(?:www\.)?twitch\.tv\/|@)?(\w{3,25})\/?$/.exec(v)?.[1].toLowerCase() || '',
  existe: async (pseudo) => (await lireTwitch(`users?login=${pseudo}`)).length > 0,

  chercher: async (r) => (await lireTwitch(`streams?user_login=${r.twitch_compte}`))
    .filter((s) => s.type === 'live')
    .map((s) => ({ identifiant: s.id, titre: s.title, jeu: s.game_name, lien: `https://www.twitch.tv/${r.twitch_compte}` })),
};
