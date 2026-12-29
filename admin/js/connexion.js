// retour de TikTok après l'autorisation
import { $, esc, icone, appeler, connecte } from './commun.js';

const recu = new URLSearchParams(location.search);
// le code ne reste ni dans l'adresse ni dans l'historique
history.replaceState(null, '', location.pathname);

const finir = (titre, texte, ok = false) => {
  $('#titre').textContent = titre;
  $('#resultat').className = `bot-etat ${ok ? '' : 'bloque'}`;
  $('#resultat').innerHTML = `${icone(ok ? 'check' : 'alerte')}<p>${esc(texte)}</p>`;
  $('#retour').hidden = false;
};

const connecter = async () => {
  if (!connecte()) {
    $('#retour').href = '/admin';
    $('#retour').textContent = 'Se connecter à l’admin';
    return finir('Compte non connecté', 'Ta session admin n’est pas ouverte ici. Connecte-toi à l’admin, puis relance la connexion depuis Réglages, dans le même onglet.');
  }
  const attendu = sessionStorage.getItem('maelstorm-connexion');
  sessionStorage.removeItem('maelstorm-connexion');
  if (recu.get('error') === 'access_denied') return finir('Compte non connecté', 'L’autorisation a été refusée. Relance la connexion depuis Réglages et accepte la demande.');
  if (recu.get('error')) return finir('Compte non connecté', 'TikTok a refusé ce compte. Vérifie que c’est le bon, et qu’il fait partie des comptes autorisés de l’application, puis relance la connexion.');
  if (!recu.get('code') || !attendu || recu.get('state') !== attendu) return finir('Compte non connecté', 'Cette page ne correspond à aucune demande en cours. Relance la connexion depuis Réglages.');
  try {
    const { nom, compte } = await appeler('/api/maelstorm/admin?action=connecter', 'POST', { code: recu.get('code'), state: attendu });
    finir('Compte connecté', `${nom} est relié${compte ? ` au compte « ${compte} »` : ''}. Le bot cherchera les liens dès son prochain passage.`, true);
  } catch (e) { finir('Compte non connecté', e.message); }
};
connecter();
