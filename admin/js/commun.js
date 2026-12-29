// session et petits outils partagés par les pages de l'admin
export const JETON = 'admin_session_token';
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Papicons (Association Papillon, licence MIT) : tracés recopiés de @getpapillon/papicons
const TRACES = {
  chevron: 'M10.56 4.44a1.5 1.5 0 1 0-2.12 2.12l5.303 5.304-5.304 5.303a1.5 1.5 0 0 0 2.121 2.121l6.365-6.363a1.5 1.5 0 0 0 0-2.122z',
  check: 'M20.923 10.825c-.646-4.896-5.201-8.394-10.098-7.748-4.896.646-8.394 5.201-7.748 10.098.646 4.896 5.201 8.394 10.098 7.748 4.896-.646 8.394-5.201 7.748-10.098m-10.165 3.062 3.545-4.738c.404-.54.747-1.172 1.533-.99.211.049.422.162.569.324.721.794.107 1.39-.425 2.013l-3.546 4.149-.645.754c-.291.34-.552.715-1.053.666-.41-.04-.694-.364-.988-.618l-1.783-1.538c-.314-.272-.648-.519-.682-.967-.057-.75.746-1.426 1.471-1.173.39.136.631.527.888.825z',
  alerte: 'M10.946 3.121a2.5 2.5 0 0 1 2.108 0c.768.357 1.342 1.453 2.49 3.644l4.388 8.378c1.013 1.934 1.52 2.902 1.414 3.69a2.5 2.5 0 0 1-1.033 1.707c-.649.46-1.74.46-3.924.46H7.611c-2.183 0-3.275 0-3.924-.46a2.5 2.5 0 0 1-1.033-1.707c-.106-.788.401-1.756 1.414-3.69l4.389-8.378c1.147-2.191 1.721-3.287 2.489-3.644M12 15.869a1.566 1.566 0 1 0 0 3.132 1.566 1.566 0 0 0 0-3.132M12 7a1.968 1.968 0 0 0-1.893 2.509l1.227 4.295a.693.693 0 0 0 1.33 0l1.227-4.295A1.967 1.967 0 0 0 12.001 7',
};
export const icone = (nom) => `<svg class="icone" viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="${TRACES[nom]}"/></svg>`;

export const connecte = () => !!sessionStorage.getItem(JETON);
export const deconnecter = () => { sessionStorage.removeItem(JETON); location.href = '/admin'; };

export const dire = (message, erreur = false) => {
  const toast = $('#save-feedback');
  toast.textContent = message;
  toast.classList.toggle('erreur', erreur);
  toast.classList.add('on');
  clearTimeout(dire.t);
  dire.t = setTimeout(() => toast.classList.remove('on'), erreur ? 6000 : 2600);
};

// le serveur renvoie des phrases à afficher telles quelles
export const appeler = async (chemin, method = 'GET', corps) => {
  let res;
  try {
    res = await fetch(chemin, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem(JETON)}` },
      ...(corps && { body: JSON.stringify(corps) }),
    });
  } catch (e) { dire('Pas de connexion. Vérifie internet et réessaie.', true); throw new Error('Pas de connexion. Vérifie internet et réessaie.', { cause: e }); }
  if (res.status === 401) { deconnecter(); throw new Error('session expirée'); }
  const donnees = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = donnees.error || 'Ça n’a pas marché. Réessaie dans un instant.';
    dire(message, true);
    throw new Error(message);
  }
  return donnees;
};
