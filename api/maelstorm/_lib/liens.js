// retrouve la même vidéo sur les autres plateformes, poste les Shorts en attente et complète les messages
const { base, souci } = require('./outils');
const { NOMS, boutons, modifierMessage } = require('./discord');
const { jeton, perdu } = require('./comptes');
const { TABLE, poster } = require('./envois');

// une plateforme de plus à relier = un fichier de plus dans cette liste
const RESEAUX = [require('./tiktok')];

const JOUR = 86400000;
const TOLERANCE = 60000; // le cron n'arrive jamais pile à l'heure

// les paramètres de suivi (?igsh=…) sont retirés
const nettoyerLien = (reseau, v) => {
  const t = String(v || '').trim();
  if (!t) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    if (new RegExp(`(^|\\.)${reseau}\\.com$`).test(u.hostname) && u.pathname.length > 1) return `https://${u.hostname}${u.pathname}`;
  } catch (e) {}
  throw souci(`Le lien ${NOMS[reseau]} n’est pas bon. Ouvre la vidéo sur ${NOMS[reseau]}, puis Partager › Copier le lien.`);
};

// sans majuscules, accents, hashtags, emojis ni ponctuation
const mots = (t) => String(t || '').replace(/#[\p{L}\p{N}_]+/gu, ' ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// 2 : même texte · 1 : le post commence par le titre · 0 : rien à voir
const proximite = (titre, textes) => {
  const t = mots(titre), lus = textes.map(mots);
  if (!t) return 0;
  if (lus.some((x) => x.replaceAll(' ', '') === t.replaceAll(' ', ''))) return 2;
  return t.length >= 10 && lus.some((x) => x.startsWith(`${t} `)) ? 1 : 0;
};

const parution = (s) => new Date(s.publie || s.detecte || 0).getTime();

// rend, pour chaque Short, ses posts possibles ; un seul post, pour un seul Short : c'est le bon
const rapprocher = (shorts, posts, fenetre) => {
  const paires = shorts.flatMap((s) => posts
    .filter((post) => Math.abs(post.date - parution(s)) <= fenetre)
    .map((post) => ({ s, post, force: proximite(s.titre, post.textes) }))
    .filter((x) => x.force));
  // un texte identique l'emporte sur un texte qui commence pareil
  const nettes = paires.filter((a) => !paires.some((b) => b.force > a.force && (b.s === a.s || b.post === a.post)));
  return (s) => {
    const possibles = nettes.filter((x) => x.s === s);
    if (!possibles.length) return null;
    const seul = possibles.length === 1 && nettes.filter((x) => x.post === possibles[0].post).length === 1;
    return seul ? possibles[0].post.lien : 'plusieurs';
  };
};

// n'écrit que si les liens n'ont pas changé entre-temps, pour ne jamais écraser une saisie
const ecrireLiens = async (s, valeurs) => {
  const chemin = `${TABLE}?id=eq.${s.id}&liens=eq.${encodeURIComponent(JSON.stringify(s.liens))}`;
  const [ligne] = await base(chemin, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(valeurs) });
  if (ligne) Object.assign(s, ligne);
  return !!ligne;
};

const chercher = async (p, lignes, fenetre, limite) => {
  let acces = await jeton(p);
  if (!acces) return false;
  const recents = lignes.filter((s) => Date.now() - parution(s) <= fenetre);
  const manquants = recents.filter((s) => !s.liens[p.cle] && s.recherche[p.cle] !== 'main');
  if (!manquants.length) return true;

  let posts;
  try {
    posts = await p.posts(acces).catch(async (e) => {
      if (!e.perime || Date.now() > limite) throw e;
      acces = await jeton(p, acces);
      return p.posts(acces);
    });
  } catch (e) {
    throw e.refuse || (e.perime && Date.now() < limite) ? await perdu(p) : e;
  }
  posts.forEach((x) => { x.lien = nettoyerLien(p.cle, x.lien); });

  const pris = new Set(lignes.map((s) => s.liens[p.cle]));
  const trouver = rapprocher(recents, posts.filter((x) => !pris.has(x.lien)), fenetre);
  for (const s of manquants) {
    let lien = trouver(s);
    if (lien && lien !== 'plusieurs') {
      const trouve = { liens: { ...s.liens, [p.cle]: lien }, recherche: { ...s.recherche, [p.cle]: undefined }, a_modifier: s.etat !== 'enregistre' };
      try { await ecrireLiens(s, trouve); continue; } catch (e) {
        if (!e.doublon) throw e;
        lien = 'plusieurs'; // déjà pris par un Short plus ancien
      }
    }
    if ((s.recherche[p.cle] || null) !== lien) await ecrireLiens(s, { recherche: { ...s.recherche, [p.cle]: lien || undefined } });
  }
  return true;
};

// rend « modifie », « absent » (pas de message à modifier) ou « plus tard »
const completer = async (r, s) => {
  const [ligne] = await base(`${TABLE}?id=eq.${s.id}&etat=eq.envoye&a_modifier=is.true`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ a_modifier: false }) });
  if (!ligne?.message_id) return 'absent';
  const noter = (valeurs) => base(`${TABLE}?id=eq.${s.id}`, { method: 'PATCH', body: JSON.stringify(valeurs) });
  try {
    if (await modifierMessage(r.webhook, ligne.message_id, boutons(ligne))) return 'modifie';
  } catch (e) {
    await noter({ a_modifier: true });
    throw e;
  }
  await noter({ message_id: null }); // supprimé sur Discord : on n'insiste pas
  return 'absent';
};

const suivre = async (p, r, limite, noter) => {
  const fenetre = r.fenetre * JOUR, depuis = new Date(Date.now() - fenetre).toISOString();
  const lignes = await base(`${TABLE}?plateforme=eq.${p.cle}&or=(etat.eq.attente,a_modifier.is.true,publie.gt."${depuis}",and(publie.is.null,detecte.gt."${depuis}"))&order=id`);

  // on n'attend que les plateformes qui répondent
  const attendus = [];
  await Promise.all(RESEAUX.filter((x) => r[`${x.cle}_actif`]).map((x) => noter(x, async () => {
    try {
      if (!await chercher(x, lignes, fenetre, limite)) return 'pas connecté';
    } catch (e) { if (!e.occupe) throw e; }
    attendus.push(x.cle);
    return 'ok';
  })));

  let postes = 0, attente = 0;
  for (const s of lignes.filter((x) => x.etat === 'attente' && r[`${p.cle}_actif`])) {
    const complet = attendus.every((x) => s.liens[x] || s.recherche[x] === 'main');
    const ecoule = Date.now() - new Date(s.detecte) >= r.attente * 60000 - TOLERANCE;
    if ((!complet && !ecoule) || Date.now() > limite) attente++;
    else if (await poster(p, s, r, 'attente')) postes++;
  }
  for (const s of lignes.filter((x) => x.a_modifier && x.etat === 'envoye')) {
    if (Date.now() > limite) break;
    await completer(r, s);
  }
  return { postes, attente };
};

module.exports = { RESEAUX, nettoyerLien, ecrireLiens, completer, suivre };
