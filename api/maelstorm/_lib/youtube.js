const { souci, appeler } = require('./outils');

const ENTITES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };
const decoder = (t) => t.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, e) => ENTITES[e]);

// la playlist UUSH… contient les Shorts de la chaîne UC… : ni vidéos longues, ni lives.
// Elle n'est pas documentée, donc on vérifie aussi que chaque lien est bien en /shorts/
const flux = async (chaine) => {
  const r = await appeler('YouTube', `https://www.youtube.com/feeds/videos.xml?playlist_id=UUSH${chaine.slice(2)}`);
  if (r.status === 404) return null;
  if (!r.ok) throw souci('YouTube a un problème en ce moment. Rien à faire, le bot réessaie tout seul.', true);
  const xml = await r.text();
  return xml.split('<entry>').slice(1).filter((e) => /<link rel="alternate" href="[^"]*\/shorts\//.test(e)).map((e) => {
    const identifiant = /<yt:videoId>([\w-]+)</.exec(e)[1];
    return { identifiant, titre: decoder(/<title>([^<]*)</.exec(e)?.[1] || ''), lien: `https://www.youtube.com/shorts/${identifiant}`, publie: /<published>([^<]+)</.exec(e)?.[1] || null };
  });
};

module.exports = {
  cle: 'youtube',
  nom: 'YouTube Shorts',
  texte: '{role} Nouveau Short : {titre}\n{lien}',
  variables: ['titre', 'lien', 'role'],
  attend: true, // le message part une fois les autres liens trouvés, voir liens.js
  exemple: () => ({ titre: 'Titre du Short', lien: 'https://www.youtube.com/shorts/…' }),
  compte: {
    label: 'Chaîne YouTube',
    exemple: 'UC…',
    aide: 'L’identifiant de la chaîne, qui commence par UC. Sur YouTube : Paramètres › Paramètres avancés › ID de la chaîne.',
    refus: 'L’identifiant de la chaîne commence par UC et fait 24 caractères. Copie-le depuis les paramètres avancés de YouTube.',
    inconnu: 'YouTube ne trouve aucun Short sur cette chaîne. Vérifie l’identifiant et réessaie dans quelques minutes.',
  },
  aideRole: 'Le rôle à prévenir pour un Short.',

  nettoyer: (v) => /(?:^|\/channel\/)(UC[\w-]{22})(?![\w-])/.exec(v)?.[1] || '',
  existe: async (chaine) => !!(await flux(chaine))?.length,

  // du plus récent au plus ancien
  chercher: async (r) => {
    const liste = await flux(r.youtube_compte);
    if (!liste?.length) throw souci('YouTube ne donne plus la liste des Shorts. Vérifie l’identifiant de la chaîne dans Réglages.', true);
    return liste;
  },

  // interrogé avec une adresse en /shorts/, YouTube donne un lecteur vertical pour un Short, horizontal pour une vidéo longue
  depuisLien: async (lien) => {
    const identifiant = /^(?:https?:\/\/)?(?:(?:www|m)\.)?(?:youtube\.com\/(?:shorts\/|watch\?(?:.*&)?v=)|youtu\.be\/)([\w-]{11})(?![\w-])/.exec(lien)?.[1];
    if (!identifiant) return null;
    const adresse = `https://www.youtube.com/shorts/${identifiant}`;
    const r = await appeler('YouTube', `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(adresse)}`);
    if ([400, 401, 403, 404].includes(r.status)) throw souci('YouTube ne trouve pas ce Short. Vérifie le lien, et que la vidéo est bien publique.');
    if (!r.ok) throw souci('Impossible de vérifier ce lien auprès de YouTube. Réessaie dans quelques minutes.');
    const { title, width, height } = await r.json();
    if (!(height > width)) throw souci('C’est une vidéo longue : le bot ne poste que les Shorts.');
    return { identifiant, titre: title || '', lien: adresse };
  },
};
