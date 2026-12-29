import { $, JETON, connecte, deconnecter } from './commun.js';

const afficher = () => {
  $('#login-screen').hidden = connecte();
  $('#accueil').hidden = !connecte();
};

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const erreur = $('#login-error');
  erreur.hidden = true;
  const res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $('#admin-password').value }) }).catch(() => null);
  if (!res?.ok) {
    erreur.textContent = res?.status === 401 ? 'Ce n’est pas le bon mot de passe.' : (await res?.json().catch(() => null))?.error || 'Connexion impossible. Réessaie dans un instant.';
    erreur.hidden = false;
    $('#admin-password').select();
    return;
  }
  sessionStorage.setItem(JETON, (await res.json()).token);
  $('#admin-password').value = '';
  afficher();
});
$('#logout-btn').addEventListener('click', deconnecter);

afficher();
