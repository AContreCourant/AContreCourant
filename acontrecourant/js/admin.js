// tout passe par /api/admin : aucune clé privilégiée côté navigateur
const API = '/api/admin';
const LOGIN = '/api/login';
const JETON = 'admin_session_token';
const VUE = 'acc-admin-vue';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pluriel = (n, mot, pl = mot + 's') => `${n} ${n > 1 ? pl : mot}`;
const CHOIX = ['select', 'radio', 'checkbox'];
const TEXTE = ['short_text', 'long_text', 'email'];

// deux réglages : la marque et la teinte des gris, le reste de la palette en découle (mêmes clés qu'avant en base)
const COULEURS = {
  brand: { key: 'color_gold', css: '--brand', defaut: '#fabb00' },
  gray: { key: 'color_blue_bg', css: '--gray-from', defaut: '#1d55c4' },
};
const CHAMPS = { title: 'c-title', subtitle: 'c-subtitle', intro: 'c-intro', submit_label: 'c-submit-label', success_message: 'c-success', discord_url: 'c-discord' };

let questions = [], avis = [], resultatsCharges = false;
let tri = { col: 'created_at', sens: 'desc' }, filtre = { q: '', texte: '' };


const toast = $('#save-feedback');
const dire = (message, erreur = false) => {
  toast.textContent = message;
  toast.classList.toggle('erreur', erreur);
  toast.classList.add('on');
  clearTimeout(dire.t);
  dire.t = setTimeout(() => toast.classList.remove('on'), 2600);
};

const api = async (chemin, options = {}) => {
  const res = await fetch(API + chemin, {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem(JETON)}`, ...(options.headers || {}) },
  });
  if (res.status === 401) { sessionStorage.removeItem(JETON); location.reload(); throw new Error('session expirée'); }
  if (!res.ok) { dire('Ça n’a pas marché. Réessaie dans un instant.', true); throw new Error(res.status); }
  return res;
};
const enregistrer = (chemin, corps, methode = 'PUT') => api(chemin, { method: methode, body: JSON.stringify(corps) });


$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const erreur = $('#login-error');
  erreur.hidden = true;
  const res = await fetch(LOGIN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $('#admin-password').value }) });
  if (!res.ok) { erreur.textContent = [429, 503].includes(res.status) ? (await res.json()).error : 'Ce n’est pas le bon mot de passe.'; erreur.hidden = false; $('#admin-password').select(); return; }
  sessionStorage.setItem(JETON, (await res.json()).token);
  ouvrir();
});
$('#logout-btn').addEventListener('click', () => { sessionStorage.removeItem(JETON); location.reload(); });


const montrer = (vue) => {
  $$('.menu-admin [data-vue]').forEach((b) => (b.dataset.vue === vue ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  $$('.vue').forEach((v) => { v.hidden = v.dataset.vue !== vue; });
  try { sessionStorage.setItem(VUE, vue); } catch (e) {}
  if (['resume', 'avis', 'recherche'].includes(vue) && !resultatsCharges) { resultatsCharges = true; chargerResultats(); }
  if (vue === 'discord') chargerDiscord();
};
$$('.menu-admin [data-vue]').forEach((b) => b.addEventListener('click', () => { montrer(b.dataset.vue); $('.admin-main').scrollTo?.(0, 0); scrollTo(0, 0); }));

const ouvrir = async () => {
  $('#login-screen').hidden = true;
  $('#editor-screen').hidden = false;
  let vue = 'resume';
  try { vue = sessionStorage.getItem(VUE) || vue; } catch (e) {}
  await chargerTout();
  montrer(vue);
};


const chargerTout = async () => {
  const [contenu, qs, legales] = await Promise.all(['content', 'questions', 'legal'].map((r) => api(`?resource=${r}`).then((x) => x.json())));
  questions = qs;
  const map = Object.fromEntries(contenu.map((r) => [r.key, r.value]));
  for (const [cle, id] of Object.entries(CHAMPS)) $('#' + id).value = map[cle] || '';
  $('#c-footer').value = map.footer_text || '';
  for (const [nom, c] of Object.entries(COULEURS)) {
    const v = map[c.key] || c.defaut;
    $(`#c-color-${nom}`).value = v;
    document.documentElement.style.setProperty(c.css, v);
  }
  if (map.logo_url) { $('#c-logo-preview').src = map.logo_url; $('#c-logo-preview').hidden = false; }
  if (Array.isArray(legales)) legales.forEach((p) => {
    if ($(`#legal-${p.slug}-title`)) $(`#legal-${p.slug}-title`).value = p.title || '';
    if ($(`#legal-${p.slug}-content`)) $(`#legal-${p.slug}-content`).value = p.content || '';
  });
  afficherQuestions();
  const { mots } = await (await api('?resource=mots')).json();
  $('#m-mots').value = mots.join('\n');
};


for (const [nom, c] of Object.entries(COULEURS)) {
  $(`#c-color-${nom}`).addEventListener('input', (e) => document.documentElement.style.setProperty(c.css, e.target.value));
}
$('#save-content-btn').addEventListener('click', async () => {
  const champs = Object.fromEntries(Object.entries(CHAMPS).map(([cle, id]) => [cle, $('#' + id).value.trim()]));
  for (const [nom, c] of Object.entries(COULEURS)) champs[c.key] = $(`#c-color-${nom}`).value;
  await Promise.all(Object.entries(champs).map(([cle, value]) => enregistrer(`?resource=content&key=${cle}`, { value })));
  dire('Contenu enregistré.');
});
$('#save-mots-btn').addEventListener('click', async () => {
  await enregistrer('?resource=mots', { mots: $('#m-mots').value.split('\n') });
  dire('Mots interdits enregistrés.');
});
$('#save-footer-btn').addEventListener('click', async () => {
  await enregistrer('?resource=content&key=footer_text', { value: $('#c-footer').value });
  dire('Pied de page enregistré.');
});
$$('[data-legal-save]').forEach((b) => b.addEventListener('click', async () => {
  const slug = b.dataset.legalSave;
  await enregistrer(`?resource=legal&slug=${slug}`, { title: $(`#legal-${slug}-title`).value, content: $(`#legal-${slug}-content`).value });
  dire('Page enregistrée.');
}));

$('#c-logo').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const dataUrl = await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = ko; r.readAsDataURL(file); });
  const [row] = await (await enregistrer('?resource=logo', { filename: file.name, dataUrl }, 'POST')).json();
  $('#c-logo-preview').src = row.value; $('#c-logo-preview').hidden = false;
  dire('Logo mis à jour.');
});


const chargerResultats = async () => {
  $('#results-table-wrap').textContent = 'Chargement…';
  const data = await (await api('?resource=submissions')).json();
  avis = Array.isArray(data) ? data : [];
  remplirControles();
  afficherTableau();
  afficherResume();
};

const brut = (v) => (v === null || v === undefined || v === '' ? '' : Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'Oui' : 'Non') : String(v));
const estLien = (v) => typeof v === 'string' && /^https?:\/\//.test(v);
const formater = (v) => {
  const t = brut(v);
  if (!t) return '—';
  if (estLien(v)) return `<a href="${esc(v)}" target="_blank" rel="noopener">Voir le fichier</a>`;
  if (Array.isArray(v) && v.length && v.every(estLien)) return v.map((x, i) => `<a href="${esc(x)}" target="_blank" rel="noopener">Fichier ${i + 1}</a>`).join(', ');
  return esc(t);
};
const parPosition = () => questions.slice().sort((a, b) => a.position - b.position);
const position = (id) => questions.find((q) => q.id === id)?.position ?? 9999;
const libelle = (id) => questions.find((q) => q.id === id)?.label || '(question supprimée)';
const titreDe = (s) => { const q = questions.find((x) => x.is_email_title); return q && s.answers?.[q.id] ? brut(s.answers[q.id]) : null; };
const date = (s, long = true) => new Date(s.created_at).toLocaleString('fr-FR', long ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' });


// résumé : une carte par question, l'affichage se règle depuis la carte
const optionsResume = (type) => CHOIX.includes(type) ? [['bars', 'Barres'], ['pie', 'Camembert'], ['hidden', 'Masquée']]
  : TEXTE.includes(type) ? [['wordcloud', 'Nuage de mots'], ['list', 'Liste'], ['hidden', 'Masquée']]
  : [['visible', 'Visible'], ['hidden', 'Masquée']];

const afficherResume = () => {
  const total = avis.length;
  $('#results-summary-stats').innerHTML = `
    <div class="stat-tile"><span class="stat-label">Avis reçus</span><span class="stat-value">${total}</span></div>
    ${total ? `<div class="stat-tile"><span class="stat-label">Dernier reçu</span><span class="stat-value">${new Date(avis[0].created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span></div>` : ''}`;
  reglagesResume();
  const zone = $('#results-summary-questions');
  if (!total) { zone.innerHTML = '<p class="field-help">Aucun avis pour l’instant.</p>'; return; }
  zone.innerHTML = parPosition().map(carteResume).join('');
  $$('.summary-display-select', zone).forEach((s) => s.addEventListener('change', async () => {
    const q = questions.find((x) => x.id === s.dataset.qid);
    q.summary_display = s.value;
    await enregistrer(`?resource=questions&id=${q.id}`, { summary_display: s.value });
    afficherResume();
  }));
};

const reglagesResume = () => {
  const opts = (actuel) => '<option value="">Aucune</option>' + parPosition().map((q) => `<option value="${q.id}"${q.id === actuel ? ' selected' : ''}>${esc(q.label)}</option>`).join('');
  $('#results-summary-settings').innerHTML = `
    <div class="field"><label class="field-label" for="r-titre">Question qui sert de titre</label><select class="input" id="r-titre">${opts(questions.find((q) => q.is_email_title)?.id)}</select></div>
    <div class="field"><label class="field-label" for="r-theme">Question de la licence</label><select class="input" id="r-theme">${opts(questions.find((q) => q.is_email_category)?.id)}</select></div>
    <div class="field"><label class="field-label" for="r-support">Question du support</label><select class="input" id="r-support">${opts(questions.find((q) => q.is_support)?.id)}</select></div>
    <p class="field-help">Le titre et la licence font l’objet des e-mails et le titre des posts Discord ; la licence et le support donnent les tags du forum.</p>`;
  $('#r-titre').addEventListener('change', (e) => role('is_email_title', e.target.value));
  $('#r-theme').addEventListener('change', (e) => role('is_email_category', e.target.value));
  $('#r-support').addEventListener('change', (e) => role('is_support', e.target.value));
};

// une seule question peut porter chaque rôle
const role = async (champ, id) => {
  await Promise.all(questions.filter((x) => x.id && x.id !== id && x[champ]).map((x) => { x[champ] = false; return enregistrer(`?resource=questions&id=${x.id}`, { [champ]: false }); }));
  if (id) { questions.find((x) => x.id === id)[champ] = true; await enregistrer(`?resource=questions&id=${id}`, { [champ]: true }); }
  remplirControles();
  if ($('#results-detail-select').value !== '') detail(avis[$('#results-detail-select').value]);
  dire('C’est noté.');
};

const carteResume = (q) => {
  const mode = q.summary_display || optionsResume(q.type)[0][0];
  const choix = `<select class="input summary-display-select" data-qid="${q.id}" aria-label="Affichage de « ${esc(q.label)} »">${optionsResume(q.type).map(([v, l]) => `<option value="${v}"${v === mode ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
  const tete = `<div class="summary-question-head"><h3 class="summary-question-title">${esc(q.label)}</h3>${choix}</div>`;
  if (mode === 'hidden') return `<div class="summary-question-card summary-question-hidden">${tete}</div>`;

  const valeurs = avis.map((s) => s.answers?.[q.id]).filter((v) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length));
  let corps;
  if (CHOIX.includes(q.type)) corps = (mode === 'pie' ? camembert : barres)(compter(q, valeurs), valeurs.length);
  else if (q.type === 'consent') { const oui = valeurs.filter((v) => v === true).length; corps = barres([{ label: 'Oui', count: oui }, { label: 'Non', count: valeurs.length - oui }], valeurs.length); }
  else if (q.type === 'file') { const f = valeurs.flat().filter(estLien); corps = f.length ? `<ul class="summary-text-list">${f.map((u, i) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">Fichier ${i + 1}</a></li>`).join('')}</ul>` : '<p class="field-help">Aucun fichier.</p>'; }
  else corps = mode === 'list' ? `<ul class="summary-text-list">${valeurs.map((v) => `<li>${esc(String(v))}</li>`).join('')}</ul>` : nuage(valeurs);
  return `<div class="summary-question-card">${tete}<p class="field-help">${pluriel(valeurs.length, 'réponse')}</p>${corps}</div>`;
};

const compter = (q, valeurs) => {
  const n = new Map((q.options || []).map((o) => [o.value, 0]));
  valeurs.flat().forEach((v) => n.set(v, (n.get(v) || 0) + 1));
  const lignes = (q.options || []).map((o) => ({ label: o.label, count: n.get(o.value) || 0 }));
  // les réponses « Autre » précisées à la main n'ont pas d'option : on les regroupe
  const libres = [...n].filter(([v]) => !(q.options || []).some((o) => o.value === v)).reduce((t, [, c]) => t + c, 0);
  const autre = lignes.find((l) => l.label.trim().toLowerCase() === 'autre');
  if (autre) autre.count += libres; else if (libres) lignes.push({ label: 'Autre', count: libres });
  return lignes;
};

const barres = (lignes, total) => {
  const max = Math.max(1, ...lignes.map((l) => l.count));
  return `<div class="bar-chart">${lignes.map((l) => `
    <div class="bar-row">
      <span class="bar-label">${esc(l.label)}</span>
      <span class="bar-track"><span class="bar-fill" style="width:${Math.round((l.count / max) * 100)}%"></span></span>
      <span class="bar-value">${l.count} · ${total ? Math.round((l.count / total) * 100) : 0} %</span>
    </div>`).join('')}</div>`;
};

const TEINTES = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#6b6b68'];
const camembert = (lignes, total) => {
  if (lignes.length > 8) lignes = [...lignes.slice(0, 7), { label: 'Autres', count: lignes.slice(7).reduce((t, l) => t + l.count, 0) }];
  const somme = lignes.reduce((t, l) => t + l.count, 0) || 1;
  let c = 0;
  const parts = lignes.map((l, i) => { const a = (c / somme) * 360; c += l.count; return `${TEINTES[i]} ${a}deg ${(c / somme) * 360}deg`; }).join(', ');
  return `<div class="pie-chart"><div class="pie-donut" style="background:conic-gradient(${parts})"></div>
    <ul class="pie-legend">${lignes.map((l, i) => `<li><span class="pie-swatch" style="background:${TEINTES[i]}"></span>${esc(l.label)} · ${l.count} (${total ? Math.round((l.count / total) * 100) : 0} %)</li>`).join('')}</ul></div>`;
};

const VIDES = new Set('le la les de des du un une et est que qui pour dans sur avec sans sous par pas plus ce cet cette ces mais ou où donc car ni son sa ses mon ma mes ton ta tes notre nos votre vos leur leurs se ça il elle ils elles on nous vous je tu au aux en être avoir fait faire très trop bien comme tout tous toute toutes aussi alors si non oui déjà encore été avait était sont suis sommes étaient cela celui celle ceux celles dont lui eux moi toi me te y à'.split(' '));
const nuage = (valeurs) => {
  const f = new Map();
  valeurs.forEach((t) => (String(t).toLowerCase().match(/\p{L}+/gu) || []).forEach((m) => { if (m.length > 2 && !VIDES.has(m)) f.set(m, (f.get(m) || 0) + 1); }));
  const top = [...f].sort((a, b) => b[1] - a[1]).slice(0, 30);
  if (!top.length) return '<p class="field-help">Pas encore assez de texte pour un nuage.</p>';
  const max = top[0][1], min = top.at(-1)[1];
  const taille = (n) => (max === min ? 1.4 : .85 + ((n - min) / (max - min)) * 1.75);
  // gros, moyens et petits mots mélangés, sinon tous les gros finissent en tête
  const t = Math.ceil(top.length / 3), melange = [];
  for (let i = 0; i < t; i++) [top[t + i], top[i], top[2 * t + i]].forEach((x) => x && melange.push(x));
  return `<div class="word-cloud">${melange.map(([mot, n], i) => {
    const s = taille(n);
    return `<span class="word-cloud-item" style="--tilt:${((i * 37) % 7) - 3}deg;font-size:${s.toFixed(2)}rem;font-weight:${Math.round(400 + ((s - .85) / 1.75) * 350)}" title="${n} fois">${esc(mot)}</span>`;
  }).join('')}</div>`;
};


const remplirControles = () => {
  const sel = $('#results-detail-select');
  sel.innerHTML = '<option value="">Choisir une réponse…</option>' + avis.map((s, i) => { const t = titreDe(s); return `<option value="${i}">${esc(t ? `${t} · ${date(s)}` : date(s))}</option>`; }).join('');
  sel.onchange = () => choisir(avis[sel.value], false);
  const ids = [...new Set(avis.flatMap((s) => Object.keys(s.answers || {})))].sort((a, b) => position(a) - position(b));
  $('#results-filter-question').innerHTML = '<option value="">Toutes les questions</option>' + ids.map((id) => `<option value="${esc(id)}">${esc(libelle(id))}</option>`).join('');
  $('#results-filter-question').value = filtre.q;
  pastilles();
  placer(null);
};

const pastilles = () => {
  const zone = $('#results-theme-chips');
  const q = questions.find((x) => x.id === filtre.q);
  const opts = q && CHOIX.includes(q.type) ? q.options || [] : [];
  zone.innerHTML = opts.map((o) => `<button type="button" class="theme-chip" aria-pressed="${filtre.texte === o.value.toLowerCase()}" data-value="${esc(o.value)}">${esc(o.label)}</button>`).join('');
  $$('.theme-chip', zone).forEach((b) => b.addEventListener('click', () => {
    const v = b.dataset.value.toLowerCase();
    filtre.texte = filtre.texte === v ? '' : v;
    $('#results-filter-value').value = filtre.texte;
    afficherTableau(); pastilles();
  }));
};

const detail = (s) => {
  const vue = $('#results-detail-view'), tete = $('#results-detail-header');
  if (!s) { vue.innerHTML = ''; tete.hidden = true; $('#results-publish-row').hidden = true; return; }
  $('#results-detail-title').textContent = titreDe(s) || 'Avis sans titre';
  $('#results-detail-date').textContent = date(s);
  tete.hidden = false;
  boutonPublier(s); boutonSupprimer();
  const ids = Object.keys(s.answers || {}).sort((a, b) => position(a) - position(b));
  vue.innerHTML = `<dl class="results-detail-list">${ids.map((id) => `<div><dt>${esc(libelle(id))}</dt><dd>${formater(s.answers[id])}</dd></div>`).join('')}</dl>`;
  $$('#results-table-wrap tr.selected').forEach((tr) => tr.classList.remove('selected'));
  $(`#results-table-wrap tr[data-id="${s.id}"]`)?.classList.add('selected');
};

// réglages Discord : le webhook part au serveur et n'en revient jamais
const chargerDiscord = async () => {
  const { webhook, tags, site } = await (await api('?resource=discord')).json();
  $('#d-webhook').value = '';
  $('#d-site').value = site;
  $('#d-webhook').placeholder = webhook ? 'Enregistrée : colle une nouvelle adresse pour la changer' : 'https://discord.com/api/webhooks/…';
  $('#d-webhook-etat').textContent = webhook ? 'Une adresse est enregistrée. Gardée sur le serveur, jamais visible côté site public.' : 'Aucune adresse enregistrée : le bouton Publier ne marchera pas.';
  const licence = questions.find((q) => q.is_email_category), support = questions.find((q) => q.is_support);
  const options = (q) => (q?.options || []).map((o) => o.label);
  // une seule liste de tags : les licences (avec Autre pour celles tapées à la main), puis les supports
  const noms = [...new Set([...options(licence).filter((n) => n.trim().toLowerCase() !== 'autre'), 'Autre', ...options(support)])];
  $('#d-tags').innerHTML = noms.map((n, i) => `<div class="field"><label class="field-label" for="d-tag-${i}">${esc(n)}</label><input class="input" id="d-tag-${i}" data-licence="${esc(n)}" inputmode="numeric" placeholder="Identifiant du tag" value="${esc(tags[n] || '')}"></div>`).join('');
  const titre = questions.find((q) => q.is_email_title);
  const lignes = [
    ['Titre', titre ? `${titre.label}${licence ? ` - ${licence.label}` : ''}` : 'Aucune question choisie'],
    ['Tags', [licence ? `${licence.label} (Autre si la licence est tapée à la main)` : '', support ? support.label : ''].filter(Boolean).join(' + ') || 'Aucune question choisie : tag Autre'],
    ['Texte', parPosition().filter((q) => ![titre, licence, support].includes(q) && ['short_text', 'long_text'].includes(q.type) && q.in_post !== false).map((q) => q.label).join('\n') || 'Aucune question cochée « Dans le post Discord »'],
    ['Signature', 'Aucune : l’avis reste anonyme'],
    ['Jamais', 'L’e-mail, les fichiers, les cases à cocher'],
  ];
  $('#d-contenu').innerHTML = lignes.map(([t, d]) => `<div><dt>${t}</dt><dd>${esc(d)}</dd></div>`).join('');
};
$('#save-discord-btn').addEventListener('click', async () => {
  const tags = Object.fromEntries($$('#d-tags [data-licence]').map((c) => [c.dataset.licence, c.value.trim()]).filter(([, v]) => v));
  await enregistrer('?resource=discord', { webhook: $('#d-webhook').value.trim(), tags, site: $('#d-site').value.trim() });
  dire('Réglages Discord enregistrés.');
  chargerDiscord();
});
$('#d-verifier').addEventListener('click', async () => {
  const { nom } = await (await api('?resource=discord&action=verifier', { method: 'POST' })).json();
  dire(`Webhook « ${nom} » joignable.`);
});

// publier dans le forum : deux clics, comme la suppression, car le post est public
const publier = $('#results-publish');
let courant = null, confirme = 0;
const boutonPublier = (s) => {
  courant = s; clearTimeout(confirme); confirme = 0;
  $('#results-publish-row').hidden = false;
  publier.disabled = !!s.published_at;
  publier.textContent = s.published_at ? `Publié le ${new Date(s.published_at).toLocaleDateString('fr-FR', { dateStyle: 'medium' })}` : 'Publier dans le forum';
};
publier.addEventListener('click', async () => {
  const s = courant;
  if (!s || s.published_at) return;
  if (!confirme) {
    publier.textContent = 'Publier ? Clique encore';
    confirme = setTimeout(() => boutonPublier(s), 3000);
    return;
  }
  clearTimeout(confirme); confirme = 0;
  publier.disabled = true; publier.textContent = 'Publication…';
  try {
    const [maj] = await (await api(`?resource=publish&id=${s.id}`, { method: 'POST' })).json();
    Object.assign(s, maj);
    dire('Avis publié dans le forum.');
  } catch (e) {}
  if (courant === s) boutonPublier(s);
});

// supprimer un avis : définitif, donc deux clics aussi
const supprimer = $('#results-delete');
let suppression = 0;
const boutonSupprimer = () => {
  clearTimeout(suppression); suppression = 0;
  supprimer.disabled = false; supprimer.classList.remove('confirmer');
  supprimer.textContent = 'Supprimer l’avis';
};
supprimer.addEventListener('click', async () => {
  const s = courant;
  if (!s) return;
  if (!suppression) {
    supprimer.classList.add('confirmer'); supprimer.textContent = 'Supprimer pour toujours ? Clique encore';
    suppression = setTimeout(boutonSupprimer, 3000);
    return;
  }
  clearTimeout(suppression);
  supprimer.disabled = true; supprimer.textContent = 'Suppression…';
  try { await api(`?resource=submissions&id=${s.id}`, { method: 'DELETE' }); } catch (e) { if (courant === s) boutonSupprimer(); return; }
  const suivant = courant === s ? avis[avis.indexOf(s) + 1] || avis[avis.indexOf(s) - 1] : courant;
  avis = avis.filter((x) => x !== s);
  remplirControles(); afficherTableau(); afficherResume();
  choisir(suivant, false);
  dire(s.published_at ? 'Avis supprimé. Son post reste dans le forum Discord.' : 'Avis supprimé.');
});

const choisir = (s, basculer = true) => {
  const i = avis.indexOf(s);
  $('#results-detail-select').value = i === -1 ? '' : String(i);
  detail(s); placer(s);
  if (basculer) { montrer('avis'); scrollTo(0, 0); }
};
const placer = (s) => {
  const i = s ? avis.indexOf(s) : -1;
  $('#results-detail-position').textContent = i === -1 ? pluriel(avis.length, 'avis', 'avis') : `${i + 1} sur ${avis.length}`;
  $('#results-detail-prev').disabled = i <= 0;
  $('#results-detail-next').disabled = i === -1 ? !avis.length : i >= avis.length - 1;
};
const pas = (d) => {
  const v = $('#results-detail-select').value, i = v === '' ? (d > 0 ? -1 : 0) : Number(v), j = i + d;
  if (j >= 0 && j < avis.length) choisir(avis[j], false);
};
$('#results-detail-prev').addEventListener('click', () => pas(-1));
$('#results-detail-next').addEventListener('click', () => pas(1));
addEventListener('keydown', (e) => {
  if ($('#results-view-individual').hidden || e.target.closest('input, textarea, select')) return;
  if (e.key === 'ArrowLeft') pas(-1);
  if (e.key === 'ArrowRight') pas(1);
});


$('#results-filter-question').addEventListener('change', (e) => { filtre.q = e.target.value; afficherTableau(); pastilles(); });
$('#results-filter-value').addEventListener('input', (e) => { filtre.texte = e.target.value.toLowerCase(); afficherTableau(); pastilles(); });
$('#results-filter-reset').addEventListener('click', () => {
  filtre = { q: '', texte: '' };
  $('#results-filter-question').value = ''; $('#results-filter-value').value = '';
  afficherTableau(); pastilles();
});

const afficherTableau = () => {
  const zone = $('#results-table-wrap');
  const cols = [...new Set(avis.flatMap((s) => Object.keys(s.answers || {})))].sort((a, b) => position(a) - position(b));
  let lignes = avis;
  if (filtre.texte) lignes = lignes.filter((s) => (filtre.q ? [filtre.q] : cols).some((id) => brut(s.answers?.[id]).toLowerCase().includes(filtre.texte)));
  else if (filtre.q) lignes = lignes.filter((s) => brut(s.answers?.[filtre.q]) !== '');
  $('#results-count').textContent = `${lignes.length} sur ${avis.length}.`;
  if (!lignes.length) { zone.innerHTML = `<p class="field-help">${avis.length ? 'Rien ne correspond.' : 'Aucun avis pour l’instant.'}</p>`; return; }

  const val = (s) => (tri.col === 'created_at' ? s.created_at : brut(s.answers?.[tri.col]));
  lignes = lignes.slice().sort((a, b) => String(val(a)).localeCompare(String(val(b)), 'fr', { numeric: true }) * (tri.sens === 'asc' ? 1 : -1));
  const fleche = (c) => (tri.col === c ? (tri.sens === 'asc' ? ' ▲' : ' ▼') : '');
  const aria = (c) => (tri.col === c ? ` aria-sort="${tri.sens === 'asc' ? 'ascending' : 'descending'}"` : '');
  zone.innerHTML = `<div class="results-table-scroll"><table class="results-table">
    <thead><tr><th${aria('created_at')}><button type="button" data-sort="created_at">Reçu le${fleche('created_at')}</button></th>${cols.map((id) => `<th${aria(id)}><button type="button" data-sort="${esc(id)}">${esc(libelle(id))}${fleche(id)}</button></th>`).join('')}</tr></thead>
    <tbody>${lignes.map((s) => `<tr data-id="${s.id}" tabindex="0"><td>${date(s)}</td>${cols.map((id) => `<td title="${esc(brut(s.answers?.[id]))}">${formater(s.answers?.[id])}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
  $$('th button', zone).forEach((b) => b.addEventListener('click', () => {
    const c = b.dataset.sort;
    tri = tri.col === c ? { col: c, sens: tri.sens === 'asc' ? 'desc' : 'asc' } : { col: c, sens: 'asc' };
    afficherTableau();
  }));
  $$('tbody tr', zone).forEach((tr) => {
    const ouvrirLigne = (e) => { if (!e.target.closest('a')) choisir(avis.find((s) => String(s.id) === tr.dataset.id)); };
    tr.addEventListener('click', ouvrirLigne);
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') ouvrirLigne(e); });
  });
};


const TYPES = { short_text: 'Texte court', long_text: 'Texte long', email: 'E-mail', select: 'Liste', radio: 'Choix unique', checkbox: 'Choix multiple', file: 'Fichiers', consent: 'Accord' };
const modele = $('#question-row-template');
const liste = $('#questions-list');

const afficherQuestions = () => liste.replaceChildren(...parPosition().map(ligne));

const ligne = (q, i) => {
  const n = modele.content.firstElementChild.cloneNode(true);
  const f = (s) => $(s, n);
  const uid = q.id || 'nouvelle';
  f('.drag-order').textContent = i + 1;
  f('.q-label-preview').textContent = q.label || 'Nouvelle question';
  f('.q-type-badge').textContent = TYPES[q.type] || q.type;
  f('.q-active-badge').textContent = q.active ? 'Visible' : 'Masquée';
  f('.q-active-badge').classList.toggle('inactive', !q.active);
  $$('.field', n).forEach((champ, k) => { const c = $('.input', champ); if (c) { c.id = `q-${uid}-${k}`; $('label', champ).htmlFor = c.id; } });

  const edit = f('.question-row-edit'), type = f('.q-type'), opts = f('.q-options-field');
  f('.q-label').value = q.label || '';
  f('.q-help').value = q.help_text || '';
  type.value = q.type;
  f('.q-options').value = (q.options || []).map((o) => o.label).join('\n');
  f('.q-required').checked = !!q.required;
  f('.q-active').checked = q.active !== false;
  f('.q-in-post').checked = q.in_post !== false;
  const optionsVisibles = () => { opts.hidden = !CHOIX.includes(type.value); };
  optionsVisibles();
  type.addEventListener('change', optionsVisibles);

  const basculer = (ouvert) => { edit.hidden = !ouvert; f('.edit-toggle').setAttribute('aria-expanded', String(ouvert)); };
  if (!q.id) basculer(true);
  f('.edit-toggle').addEventListener('click', () => basculer(edit.hidden));
  f('.move-up').addEventListener('click', () => deplacer(q, -1));
  f('.move-down').addEventListener('click', () => deplacer(q, 1));

  // suppression en deux clics, sans fenêtre de confirmation
  const sup = f('.delete-btn'), icone = [...sup.childNodes];
  sup.addEventListener('click', async () => {
    if (q.id && !sup.classList.contains('confirmer')) {
      sup.classList.add('confirmer'); sup.textContent = 'Supprimer ?'; sup.setAttribute('aria-label', 'Confirmer la suppression');
      setTimeout(() => { sup.classList.remove('confirmer'); sup.replaceChildren(...icone); sup.setAttribute('aria-label', 'Supprimer la question'); }, 3000);
      return;
    }
    if (q.id) await api(`?resource=questions&id=${q.id}`, { method: 'DELETE' });
    questions = questions.filter((x) => x !== q);
    afficherQuestions();
    if (q.id) dire('Question supprimée.');
  });

  f('.save-question-btn').addEventListener('click', async () => {
    const corps = {
      label: f('.q-label').value.trim(),
      help_text: f('.q-help').value.trim(),
      type: type.value,
      required: f('.q-required').checked,
      active: f('.q-active').checked,
      in_post: f('.q-in-post').checked,
      options: f('.q-options').value.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => ({ label: l, value: l })),
    };
    if (!corps.label) { dire('Donne d’abord un intitulé à la question.', true); f('.q-label').focus(); return; }
    if (q.id) await enregistrer(`?resource=questions&id=${q.id}`, corps);
    else {
      corps.position = questions.length;
      const [cree] = await (await enregistrer('?resource=questions', corps, 'POST')).json();
      Object.assign(q, cree);
    }
    Object.assign(q, corps);
    afficherQuestions();
    dire('Question enregistrée.');
  });
  return n;
};

const deplacer = async (q, d) => {
  const tries = parPosition(), i = tries.indexOf(q), j = i + d;
  if (j < 0 || j >= tries.length) return;
  [tries[i].position, tries[j].position] = [tries[j].position, tries[i].position];
  questions = tries;
  afficherQuestions();
  liste.children[j]?.querySelector(d < 0 ? '.move-up' : '.move-down')?.focus();
  await enregistrer('?resource=questions', tries.filter((x) => x.id).map((x) => ({ id: x.id, position: x.position })));
};

$('#add-question-btn').addEventListener('click', () => {
  questions.push({ id: null, label: '', help_text: '', type: 'short_text', options: [], required: false, active: true, position: questions.length });
  afficherQuestions();
  liste.lastElementChild.scrollIntoView({ behavior: 'smooth', block: 'center' });
  liste.lastElementChild.querySelector('.q-label').focus({ preventScroll: true });
});


if (sessionStorage.getItem(JETON)) ouvrir();
