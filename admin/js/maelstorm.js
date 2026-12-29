import { $, $$, esc, icone, dire, appeler, connecte, deconnecter } from './commun.js';

const API = '/api/maelstorm/admin';
const VUE = 'maelstorm-vue';
let plateformes = [], reglages = {};

const date = (d) => new Date(d).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
const nomDe = (cle) => plateformes.find((p) => p.cle === cle)?.nom || cle;

const montrer = (vue) => {
  $$('.menu-admin [data-vue]').forEach((b) => (b.dataset.vue === vue ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  $$('.admin-main > .vue').forEach((v) => { v.hidden = v.dataset.vue !== vue; });
  try { sessionStorage.setItem(VUE, vue); } catch (e) {}
  if (vue === 'shorts') chargerShorts().catch(() => { $('#shorts-nombre').textContent = 'Impossible de lire la liste. Rouvre cet onglet dans un instant.'; });
};
$$('.menu-admin [data-vue]').forEach((b) => b.addEventListener('click', () => { montrer(b.dataset.vue); scrollTo(0, 0); }));
$('#logout-btn').addEventListener('click', deconnecter);

// bouton occupé pendant l'appel ; l'erreur est déjà affichée par appeler()
const occuper = async (bouton, faire) => {
  bouton.disabled = true;
  try { await faire(); } catch (e) { console.error(e); } finally { bouton.disabled = false; }
};


// la page part chez TikTok et revient sur /admin/maelstorm/connexion
const relier = (bouton) => occuper(bouton, async () => {
  const { adresse, state } = await appeler(`${API}?action=connexion`, 'POST', { plateforme: bouton.dataset.relier });
  sessionStorage.setItem('maelstorm-connexion', state);
  montrer('reglages');
  location.href = adresse;
});

const afficherEtat = ({ problemes, passage, envois, comptes }) => {
  const soucis = [...problemes];
  if (envois.some((e) => e.aVerifier)) soucis.push('Discord n’a pas confirmé un message. Regarde dans le salon s’il est arrivé, puis réponds dans « Derniers envois ».');
  const active = plateformes.some((p) => p.valeurs.actif);
  const vu = passage ? `Dernier passage : ${date(passage)}.` : '';
  const zone = $('#etat');
  zone.className = `bot-etat ${soucis.length ? 'bloque' : active ? '' : 'pause'}`;
  zone.innerHTML = soucis.length
    ? `${icone('alerte')}<div><h2>${soucis.length > 1 ? 'Des choses à régler' : 'Une chose à régler'}</h2><ul>${soucis.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>${comptes.filter((c) => c.actif && c.aReconnecter).map((c) => `<div class="btn-row"><button type="button" class="btn fin" data-relier="${c.cle}">Reconnecter ${esc(c.nom)}</button></div>`).join('')}</div>`
    : active
      ? `${icone('check')}<div><h2>Tout fonctionne</h2><p class="field-help">${vu}</p></div>`
      : `${icone('alerte')}<div><h2>Le bot est en pause</h2><p class="field-help">Rien n’est posté tant qu’aucun interrupteur n’est allumé. ${vu}</p></div>`;

  $$('[data-relier]', zone).forEach((b) => b.addEventListener('click', () => relier(b)));

  $('#envois').innerHTML = envois.length ? envois.map((e) => `
    <li>
      <a href="${esc(e.lien)}" target="_blank" rel="noopener">${esc(e.titre || e.lien)}</a>
      <span class="field-help">${esc(nomDe(e.plateforme))} · ${date(e.date)}${e.etat === 'reserve' ? (e.aVerifier ? ' · pas confirmé par Discord' : ' · envoi en cours') : ''}</span>
      ${e.aVerifier ? `<div class="btn-row"><button type="button" class="btn fin creux" data-id="${e.id}" data-arrive="1">Il est arrivé</button><button type="button" class="btn fin creux" data-id="${e.id}">Le renvoyer</button></div>` : ''}
    </li>`).join('') : '<li class="field-help">Rien n’a encore été posté.</li>';
  $$('#envois [data-id]').forEach((b) => b.addEventListener('click', () => occuper(b, async () => {
    await appeler(`${API}?action=trancher`, 'POST', { id: Number(b.dataset.id), arrive: !!b.dataset.arrive });
    dire(b.dataset.arrive ? 'C’est noté.' : 'Il repartira au prochain passage, d’ici 5 minutes.');
    await rafraichir();
  })));
};

// les textes en cours de frappe ne sont pas touchés
const rafraichir = async () => {
  const donnees = reglages = await appeler(API);
  donnees.plateformes.forEach((p) => Object.assign(plateformes.find((x) => x.cle === p.cle), p));
  afficherEtat(donnees);
  return donnees;
};


const ETATS = { envoye: (s) => `Posté le ${date(s.date)}`, reserve: () => 'Envoi en cours', enregistre: () => 'Pas posté sur Discord', attente: () => 'Recherche des liens…' };
const chargerShorts = async () => {
  const liste = await appeler(`${API}?liste=shorts`);
  $('#shorts-nombre').textContent = liste.length ? `${liste.length} Short${liste.length > 1 ? 's' : ''}` : 'Aucun Short pour l’instant. La liste se remplit au premier passage du bot, une fois la chaîne et le webhook remplis dans Réglages.';
  $('#shorts').replaceChildren(...liste.map(ligneShort));

  const attente = liste.filter((s) => s.etat === 'attente');
  $('#attente').hidden = !attente.length;
  $('#attente-aide').textContent = `Le bot cherche leurs liens avant de les poster. Ils partent au plus tard ${reglages.attente ?? 5} minutes après leur détection, au passage du bot.`;
  $('#attente-liste').innerHTML = attente.map((s) => `
    <li>
      <a href="${esc(s.lien)}" target="_blank" rel="noopener">${esc(s.titre || s.lien)}</a>
      <span class="field-help">Recherche des liens…</span>
      <div class="btn-row"><button type="button" class="btn fin" data-id="${s.id}">Publier maintenant</button></div>
    </li>`).join('');
  $$('#attente-liste [data-id]').forEach((b) => b.addEventListener('click', () => occuper(b, async () => {
    try {
      await appeler(`${API}?action=maintenant`, 'POST', { id: Number(b.dataset.id) });
      dire('Le Short est posté. Les liens manquants s’ajouteront tout seuls.');
    } finally { await Promise.all([chargerShorts(), rafraichir()]); }
  })));
};

const RESEAUX = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram' };
const ligneShort = (s) => {
  const n = document.createElement('details');
  n.className = 'short';
  const dessiner = () => {
    const liens = { youtube: s.lien, ...s.liens };
    n.innerHTML = `
      <summary>
        ${icone('chevron')}
        <span><strong>${esc(s.titre || s.lien)}</strong><span class="field-help">${ETATS[s.etat](s)} · ${Object.keys(RESEAUX).filter((r) => liens[r]).map((r) => RESEAUX[r]).join(', ')}</span>${Object.keys(RESEAUX).filter((r) => s.recherche[r] === 'plusieurs').map((r) => `<span class="doute">${icone('alerte')}${RESEAUX[r]} : plusieurs vidéos possibles, colle le bon lien</span>`).join('')}</span>
      </summary>
      <form>
        ${Object.entries(RESEAUX).map(([r, nom]) => `
          <div class="field">
            <label class="field-label" for="l-${s.id}-${r}">${nom}</label>
            <div class="ligne-champ">
              <input class="input" id="l-${s.id}-${r}" name="${r}" inputmode="url" autocomplete="off" spellcheck="false" value="${esc(liens[r] || '')}" ${r === 'youtube' ? 'readonly' : `placeholder="Colle le lien ${nom}"`}>
              ${liens[r] ? `<button type="button" class="btn fin creux" data-copier="${esc(liens[r])}" aria-label="Copier le lien ${nom}">Copier</button><a class="btn fin creux" href="${esc(liens[r])}" target="_blank" rel="noopener" aria-label="Ouvrir sur ${nom}">Ouvrir</a>` : ''}
            </div>
          </div>`).join('')}
        <p class="field-help">Un lien changé ici n’est plus jamais remplacé par le bot. Vide un champ pour retirer son lien. Le message Discord suit.</p>
        <div class="btn-row"><button type="submit" class="btn fin">Enregistrer les liens</button></div>
      </form>`;
  };
  dessiner();
  n.addEventListener('submit', (e) => {
    e.preventDefault();
    const changes = [...e.target.elements].filter((c) => c.name && c.value !== c.defaultValue).map((c) => [c.name, c.value]);
    if (!changes.length) { dire('Aucun lien n’a changé.'); return; }
    occuper($('[type="submit"]', n), async () => {
      const { liens, recherche, message } = await appeler(`${API}?action=liens`, 'POST', { id: s.id, ...Object.fromEntries(changes) });
      Object.assign(s, { liens, recherche });
      dessiner();
      dire({ modifie: 'Liens enregistrés, message Discord à jour.', 'plus tard': 'Liens enregistrés. Discord ne répond pas : le message sera mis à jour au prochain passage.' }[message] || 'Liens enregistrés.');
    });
  });
  n.addEventListener('click', async (e) => {
    const lien = e.target.closest('[data-copier]')?.dataset.copier;
    if (!lien) return;
    try { await navigator.clipboard.writeText(lien); dire('Lien copié.'); } catch (err) { dire('Le navigateur bloque la copie. Sélectionne le lien et copie-le.', true); }
  });
  return n;
};


// mêmes règles que composer() dans api/maelstorm/_lib/discord.js : changer les deux
const apercu = (p, texte) => {
  const { titre, lien, jeu } = p.exemple;
  const valeurs = { titre: esc(titre), lien: `<span class="adresse">${esc(lien)}</span>`, jeu: esc(jeu), role: p.valeurs.role ? '<span class="mention">@rôle</span>' : '' };
  return texte.split('\n').map((ligne) => {
    const pleine = esc(ligne)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\{(titre|lien|jeu|role)\}/g, (_, cle) => valeurs[cle] || '').trim();
    return pleine || !ligne.trim() ? pleine : null;
  }).filter((l) => l !== null).join('\n').trim();
};

const cartePlateforme = (p) => {
  const n = document.createElement('div');
  n.className = 'admin-card';
  n.innerHTML = `
    <div class="carte-tete">
      <h2>${esc(p.nom)}</h2>
      <label class="bascule"><span></span><input type="checkbox" role="switch" aria-label="Annoncer : ${esc(p.nom)}"></label>
    </div>
    <div class="field">
      <label class="field-label" for="t-${p.cle}">Message</label>
      <textarea class="input" id="t-${p.cle}" maxlength="1500">${esc(p.valeurs.texte)}</textarea>
      <div class="theme-chips" role="group" aria-label="Insérer dans le message">${p.variables.map((v) => `<button type="button" class="theme-chip" data-variable="{${v}}">{${v}}</button>`).join('')}</div>
      <p class="field-help sans-role">Aucun rôle n’est rempli dans Réglages : {role} ne prévient personne.</p>
    </div>
    <div class="field">
      <span class="field-label">Aperçu</span>
      <div class="apercu"></div>
      ${p.boutons.length ? `<div class="apercu-boutons" aria-hidden="true">${p.boutons.map((b) => `<span>${esc(b)}</span>`).join('')}</div>` : ''}
      <p class="field-help">Discord ajoute la vignette sous le lien.${p.boutons.length ? ' Seuls les liens connus ont leur bouton.' : ''}</p>
    </div>
    <div class="btn-row">
      <button type="button" class="btn fin" data-role="enregistrer">Enregistrer le message</button>
      <button type="button" class="btn fin creux" data-role="test">Envoyer un message test</button>
    </div>
    <p class="field-help">Le test arrive dans le vrai salon, mais ne notifie personne.</p>`;

  const texte = $('textarea', n), actif = $('.bascule input', n);
  const dessiner = () => {
    $('.apercu', n).innerHTML = apercu(p, texte.value) || '…';
    $('.sans-role', n).hidden = !!p.valeurs.role || !texte.value.includes('{role}');
    actif.checked = p.valeurs.actif;
    $('.bascule span', n).textContent = p.valeurs.actif ? 'Activé' : 'En pause';
  };
  // sans clic dans le champ, un mot inséré va à la fin
  texte.setSelectionRange(texte.value.length, texte.value.length);
  p.dessiner = dessiner;
  dessiner();
  texte.addEventListener('input', dessiner);

  $$('[data-variable]', n).forEach((b) => b.addEventListener('click', () => {
    texte.setRangeText(b.dataset.variable, texte.selectionStart, texte.selectionEnd, 'end');
    texte.focus();
    dessiner();
  }));
  actif.addEventListener('change', () => occuper(actif, async () => {
    p.valeurs.actif = actif.checked;
    dessiner();
    try {
      await appeler(API, 'PUT', { [`${p.cle}_actif`]: p.valeurs.actif });
    } catch (e) { p.valeurs.actif = !p.valeurs.actif; dessiner(); throw e; }
    dire(p.valeurs.actif ? `${p.nom} : activé.` : `${p.nom} : en pause.`);
    await rafraichir();
  }));
  $('[data-role="enregistrer"]', n).addEventListener('click', (e) => occuper(e.currentTarget, async () => {
    await appeler(API, 'PUT', { [`${p.cle}_texte`]: texte.value });
    await rafraichir();
    // vidé : le message d'origine revient
    if (!texte.value.trim()) texte.value = p.valeurs.texte;
    dessiner();
    dire('Message enregistré.');
  }));
  $('[data-role="test"]', n).addEventListener('click', (e) => occuper(e.currentTarget, async () => {
    await appeler(`${API}?action=test`, 'POST', { plateforme: p.cle, texte: texte.value });
    dire('Message test envoyé dans le salon.');
  }));
  return n;
};


// deux clics : le message est public et prévient du monde
const publier = $('#p-publier');
let confirme = 0;
const annuler = () => { clearTimeout(confirme); confirme = 0; publier.textContent = 'Publier le Short'; };
$('#p-lien').addEventListener('input', annuler);
publier.addEventListener('click', () => {
  const lien = $('#p-lien').value.trim();
  if (!lien) { dire('Colle d’abord le lien du Short.', true); $('#p-lien').focus(); return; }
  if (!confirme) { publier.textContent = 'Publier ? Clique encore'; confirme = setTimeout(annuler, 3000); return; }
  annuler();
  occuper(publier, async () => {
    try {
      const { titre } = await appeler(`${API}?action=publier`, 'POST', { lien });
      $('#p-lien').value = '';
      dire(`« ${titre} » est posté.`);
    } finally { await rafraichir(); }
  });
});


const champ = (id, label, valeur, aide, extra = '') => `
  <div class="field">
    <label class="field-label" for="${id}">${esc(label)}</label>
    <input class="input" id="${id}" value="${esc(valeur)}" autocomplete="off" spellcheck="false" aria-describedby="${id}-aide" ${extra}>
    <p class="field-help" id="${id}-aide">${esc(aide)}</p>
  </div>`;

const afficherReglages = ({ webhook, attente, fenetre, comptes }) => {
  $('#r-webhook').value = '';
  $('#r-webhook').placeholder = webhook ? 'Enregistrée : colle une nouvelle adresse pour la changer' : 'https://discord.com/api/webhooks/…';
  $('#r-webhook-etat').textContent = webhook ? 'Une adresse est enregistrée. Elle reste sur le serveur et ne s’affiche plus jamais.' : 'Aucune adresse enregistrée : le bot ne peut rien poster.';
  $('#comptes').innerHTML = plateformes.map((p) => `
    <div class="admin-card">
      <h2>${esc(p.nom)}</h2>
      ${champ(`${p.cle}_compte`, p.compte.label, p.valeurs.compte, p.compte.aide, `placeholder="${esc(p.compte.exemple)}"`)}
      ${champ(`${p.cle}_role`, 'Identifiant du rôle', p.valeurs.role, `${p.aideRole} Dans Discord : Paramètres du serveur › Rôles, puis clic droit sur le rôle › Copier l’identifiant. Il faut le mode développeur (Paramètres › Avancés). Vide : personne n’est prévenu.`, 'inputmode="numeric"')}
      ${p.valeurs.delai === null ? '' : champ(`${p.cle}_delai`, 'Heures entre deux annonces', String(p.valeurs.delai).replace('.', ','), 'À toi de choisir. Un live qui reprend avant ce délai n’est pas annoncé une deuxième fois. Compte à partir de la dernière annonce : prends plus long que tes lives.', 'inputmode="decimal"').replace('class="input"', 'class="input court"')}
    </div>`).join('') + `
    <div class="admin-card">
      <h2>Liens des autres plateformes</h2>
      <p class="field-help">Un Short attend que ses autres liens soient trouvés avant de partir sur Discord.</p>
      ${champ('attente', 'Minutes d’attente', String(attente).replace('.', ','), 'Passé ce temps, le Short part sans les liens manquants. Ils s’ajoutent au message s’ils arrivent ensuite. Le bot passe toutes les 5 minutes.', 'inputmode="decimal"').replace('class="input"', 'class="input court"')}
      ${champ('fenetre', 'Jours de recherche', String(fenetre).replace('.', ','), 'Au-delà, le bot arrête de chercher. Il ne compare que des vidéos sorties à moins de ce nombre de jours d’écart.', 'inputmode="decimal"').replace('class="input"', 'class="input court"')}
    </div>`;

  $('#reseaux').innerHTML = comptes.map((c) => `
    <div class="admin-card">
      <div class="carte-tete">
        <h2>${esc(c.nom)}</h2>
        ${c.connecte ? `<label class="bascule"><span>${c.actif ? 'Activé' : 'En pause'}</span><input type="checkbox" role="switch" data-actif="${c.cle}" aria-label="Chercher les liens ${esc(c.nom)}" ${c.actif ? 'checked' : ''}></label>` : ''}
      </div>
      <p>${!c.connecte ? 'Aucun compte connecté : les liens se remplissent à la main dans Shorts.' : c.aReconnecter ? 'Le compte n’est plus relié. Reconnecte-le pour que le bot retrouve ses vidéos.' : `Compte connecté${c.compte ? ` : <strong>${esc(c.compte)}</strong>` : ''}`}</p>
      <div class="btn-row">
        ${c.connecte && !c.aReconnecter ? '' : `<button type="button" class="btn fin" data-relier="${c.cle}">${c.connecte ? 'Reconnecter' : 'Connecter'} ${esc(c.nom)}</button>`}
        ${c.connecte ? `<button type="button" class="btn fin creux" data-delier="${c.cle}">Déconnecter</button>` : ''}
      </div>
    </div>`).join('');
  $$('#reseaux [data-relier]').forEach((b) => b.addEventListener('click', () => relier(b)));
  $$('#reseaux [data-actif]').forEach((b) => b.addEventListener('change', () => occuper(b, async () => {
    try { await appeler(API, 'PUT', { [`${b.dataset.actif}_actif`]: b.checked }); } catch (e) { b.checked = !b.checked; throw e; }
    b.previousElementSibling.textContent = b.checked ? 'Activé' : 'En pause';
    await rafraichir();
  })));
  $$('#reseaux [data-delier]').forEach((b) => b.addEventListener('click', () => {
    if (!b.dataset.sur) {
      b.dataset.sur = 1;
      b.textContent = 'Déconnecter ? Clique encore';
      setTimeout(() => { delete b.dataset.sur; b.textContent = 'Déconnecter'; }, 3000);
      return;
    }
    occuper(b, async () => {
      await appeler(`${API}?action=deconnecter`, 'POST', { plateforme: b.dataset.delier });
      afficherReglages(await rafraichir());
      dire('Compte déconnecté.');
    });
  }));
};

$('#r-enregistrer').addEventListener('click', (e) => occuper(e.currentTarget, async () => {
  const valeurs = Object.fromEntries($$('#comptes .input').map((c) => [c.id, c.value]));
  await appeler(API, 'PUT', { webhook: $('#r-webhook').value, ...valeurs });
  afficherReglages(await rafraichir());
  plateformes.forEach((p) => p.dessiner());
  dire('Réglages enregistrés.');
}));
$('#r-verifier').addEventListener('click', (e) => occuper(e.currentTarget, async () => {
  if ($('#r-webhook').value.trim()) { dire('Enregistre d’abord la nouvelle adresse, puis vérifie-la.', true); return; }
  const { nom } = await appeler(`${API}?action=verifier`, 'POST');
  dire(`Le webhook « ${nom} » répond.`);
}));


const ouvrir = async () => {
  $('#coque').hidden = false;
  let vue = 'quotidien';
  try { vue = sessionStorage.getItem(VUE) || vue; } catch (e) {}
  montrer(vue);
  const donnees = reglages = await appeler(API);
  plateformes = donnees.plateformes;
  $('#plateformes').replaceChildren(...plateformes.map(cartePlateforme));
  afficherEtat(donnees);
  afficherReglages(donnees);
};

if (connecte()) ouvrir().catch(() => { $('#etat').textContent = 'Impossible de lire l’état du bot. Recharge la page dans un instant.'; });
else location.replace('/admin');
