import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { applyColorMap } from './apply-colors.js';
import { entree, reduced, doux } from './mouvement.js';
import { estNu, preparer } from './nudite.js';

const ENVOI = '/api/submit';
const FICHIER = '/api/upload';
const LONGUEURS = { short_text: 500, long_text: 10000, email: 254 };
const PIECES = 10, POIDS = 50 * 1024 * 1024;
const BROUILLON = 'acc-brouillon';
const OUT = 'cubic-bezier(.16, 1, .3, 1)';

const { url, anonKey } = window.SUPABASE_CONFIG;
const supabase = createClient(url, anonKey);
const $ = (s, el = document) => el.querySelector(s);
const el = (tag, props = {}, ...enfants) => { const n = Object.assign(document.createElement(tag), props); n.append(...enfants); return n; };

const form = $('#avis'), entete = $('#entete'), envoye = $('#envoye'), suite = $('#suite');
const CROIX = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const FLECHE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

let questions = [], texte = {};
const pieces = new Map();
const estAutre = (o) => (o?.label || '').trim().toLowerCase() === 'autre';
const CHOIX = ['select', 'radio', 'checkbox'];


const contenu = (rows) => {
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  applyColorMap(map);
  if (map.title) { document.title = map.title; $('#titre').textContent = map.title; }
  for (const [id, cle] of [['sous-titre', 'subtitle'], ['intro', 'intro'], ['pied-texte', 'footer_text']]) {
    if (map[cle]) { $('#' + id).textContent = map[cle]; $('#' + id).hidden = false; }
  }
  if (/^https:\/\//.test(map.discord_url || '')) { const d = $('#vers-discord'); d.href = map.discord_url; d.hidden = false; }
  if (map.logo_url) { const logo = $('#logo'); logo.src = map.logo_url; logo.alt = map.title || 'À Contre-Courant'; logo.hidden = false; }
  texte = {
    envoyer: map.submit_label || 'Envoyer mon avis',
    merci: map.success_message || 'Merci pour ta participation. Lanfey lira ton avis, et s’il est sélectionné, il pourra être repris anonymement dans À Contre-Courant.',
    discord: /^https:\/\//.test(map.discord_url || '') ? map.discord_url : '',
  };
};


const aide = (q) => q.help_text ? el('p', { className: 'question-aide', id: `aide-${q.id}`, textContent: q.help_text }) : null;
const decrit = (champ, q) => { if (q.help_text) champ.setAttribute('aria-describedby', `aide-${q.id}`); return champ; };

const saisie = (q) => {
  const id = `q-${q.id}`;
  if (q.type === 'long_text') return decrit(el('textarea', { className: 'saisie', id, name: q.id, rows: 5, maxLength: LONGUEURS.long_text }), q);
  // le navigateur accepte « nom@exemple » sans extension : on exige un point après l'arobase
  if (q.type === 'email') return decrit(el('input', { className: 'saisie', id, name: q.id, type: 'email', maxLength: LONGUEURS.email, autocomplete: 'email', inputMode: 'email', placeholder: 'nom@exemple.com', pattern: '[^@\\s]+@[^@\\s]+\\.[^@\\s]{2,}' }), q);
  if (q.type === 'select') {
    const s = decrit(el('select', { className: 'saisie', id, name: q.id }, el('option', { value: '', textContent: 'Choisis…' })), q);
    (q.options || []).forEach((o) => s.append(el('option', { value: o.value, textContent: o.label })));
    return [s, autre(q, () => s.value === (q.options || []).find(estAutre)?.value, s)];
  }
  if (q.type === 'radio' || q.type === 'checkbox') {
    const liste = el('div', { className: 'choix' });
    (q.options || []).forEach((o) => liste.append(el('label', { className: 'pilule' },
      el('input', { type: q.type, name: q.type === 'radio' ? q.id : `${q.id}[]`, value: o.value }), el('span', { textContent: o.label }))));
    const oA = (q.options || []).find(estAutre);
    return [liste, oA ? autre(q, () => !!liste.querySelector(`input[value="${CSS.escape(oA.value)}"]:checked`), liste) : null];
  }
  if (q.type === 'file') return depot(q);
  return decrit(el('input', { className: 'saisie', id, name: q.id, type: 'text', maxLength: LONGUEURS.short_text, autocomplete: 'off' }), q);
};

// option « Autre » : un petit champ libre apparaît quand elle est choisie
const autre = (q, choisie, source) => {
  if (!(q.options || []).some(estAutre)) return null;
  const champ = el('input', { className: 'saisie autre', id: `q-${q.id}-autre`, type: 'text', placeholder: 'Précise…', maxLength: 200, hidden: true });
  champ.setAttribute('aria-label', `${q.label} : précise`);
  source.addEventListener('change', () => {
    const on = choisie(), etait = !champ.hidden;
    champ.hidden = !on;
    if (on && !etait) champ.focus();
    if (!on) champ.value = '';
  });
  return champ;
};

// redessiner une image la débarrasse de ses métadonnées (GPS, appareil, date) ; un format absent d'ici ressort en JPEG
const SORTIES = { 'image/png': 'image/png', 'image/svg+xml': 'image/png', 'image/webp': 'image/webp', 'image/avif': 'image/webp' };
// Windows ne donne pas toujours de type aux photos HEIC
const estImage = (f) => f.type.startsWith('image/') || /\.hei[cf]$/i.test(f.name);
const nettoyer = async (f) => {
  const img = new Image(), adresse = URL.createObjectURL(f);
  try {
    img.src = adresse;
    await img.decode();
    const toile = el('canvas', { width: img.naturalWidth, height: img.naturalHeight });
    toile.getContext('2d').drawImage(img, 0, 0);
    if (await estNu(toile)) return { nue: true };
    // un GIF redessiné perdrait son animation : il part tel quel (un autre format renommé en .gif, non)
    if (f.type === 'image/gif' && (await f.slice(0, 4).text()) === 'GIF8') return f;
    const blob = await new Promise((ok) => toile.toBlob(ok, SORTIES[f.type] || 'image/jpeg', .9));
    return blob && new File([blob], f.name, { type: blob.type });
  } catch (e) { return null; } finally { URL.revokeObjectURL(adresse); }
};

const depot = (q) => {
  const etat = { fichiers: [], liens: [], lots: 0, travail: Promise.resolve() };
  pieces.set(q.id, etat);
  const input = el('input', { type: 'file', id: `q-${q.id}`, multiple: true, accept: 'image/*' });
  decrit(input, q);
  const INFO = 'Images et captures : 50 Mo par fichier';
  const info = el('span', { textContent: INFO });
  info.setAttribute('role', 'status');
  const zone = el('label', { className: 'depot-zone', htmlFor: input.id }, el('strong', { textContent: 'Glisse tes fichiers ici, ou clique pour choisir' }), info);
  const liste = el('ul', { className: 'pieces' });
  const lien = el('input', { className: 'saisie', type: 'url', maxLength: 1990, inputMode: 'url', placeholder: '…ou colle un lien : TikTok, YouTube, X, article…' });
  lien.setAttribute('aria-label', 'Lien à ajouter');
  const ajouter = el('button', { type: 'button', className: 'btn fin creux', textContent: 'Ajouter le lien' });
  const boite = el('div', { className: 'depot' }, input, zone, liste, el('div', { className: 'lien' }, lien, ajouter));

  const taille = (o) => (o < 1e6 ? `${Math.max(1, Math.round(o / 1e3))} Ko` : `${(o / 1e6).toFixed(1).replace('.', ',')} Mo`);
  const afficher = () => {
    liste.replaceChildren(...[...etat.fichiers.map((f, i) => ['f', i, f.name, taille(f.size)]), ...etat.liens.map((l, i) => ['l', i, l, 'lien'])].map(([t, i, nom, info]) => {
      const retirer = el('button', { type: 'button', className: 'retirer', innerHTML: CROIX });
      retirer.setAttribute('aria-label', `Retirer ${nom}`);
      retirer.addEventListener('click', () => { (t === 'f' ? etat.fichiers : etat.liens).splice(i, 1); effacerErreur(boiteDe(q)); afficher(); changement(); (liste.querySelector('.retirer') || input).focus(); });
      return el('li', {}, el('span', { className: 'nom', textContent: nom }), el('small', { textContent: info }), retirer);
    }));
  };
  const plein = () => etat.fichiers.length + etat.liens.length >= PIECES;
  const ajouterFichiers = async (files) => {
    const cible = etat.fichiers;
    let refus = '';
    effacerErreur(boiteDe(q));
    for (const f of files) {
      if (f.type.startsWith('video/')) { refus = `« ${f.name} » est une vidéo : elles ne sont pas acceptées. Colle plutôt un lien.`; continue; }
      if (!estImage(f)) { refus = `« ${f.name} » n’est pas une image.`; continue; }
      if (!f.size || f.size > POIDS) { refus = `« ${f.name} » est vide ou dépasse 50 Mo.`; continue; }
      if (plein()) { refus = `${PIECES} fichiers et liens au maximum.`; break; }
      const pret = await nettoyer(f);
      // « Tout effacer » a été cliqué entre-temps
      if (etat.fichiers !== cible) return;
      if (pret?.nue) refus = `« ${f.name} » ressemble à une image de nudité : elle n’est pas acceptée ici.`;
      else if (!pret) refus = `« ${f.name} » ne peut pas être lue par ton navigateur. Envoie-la en JPEG ou en PNG.`;
      else if (pret.size > POIDS) refus = `« ${f.name} » dépasse 50 Mo une fois préparée. Envoie-la en JPEG.`;
      else if (plein()) refus = `${PIECES} fichiers et liens au maximum.`;
      else if (!cible.some((g) => g.name === pret.name && g.size === pret.size)) cible.push(pret);
    }
    afficher(); changement();
    if (refus) signaler(q, refus);
    return refus;
  };
  // la détection se charge pendant que la personne choisit sa photo
  input.addEventListener('click', () => { preparer().catch(() => {}); }, { once: true });
  // un lot après l'autre ; l'envoi attend etat.travail
  const prendre = (files) => {
    const lot = [...files];
    etat.lots++;
    info.textContent = 'On vérifie tes fichiers…';
    etat.travail = etat.travail.then(() => ajouterFichiers(lot)).finally(() => { if (!--etat.lots) info.textContent = INFO; });
  };
  input.addEventListener('change', () => { prendre(input.files); input.value = ''; });
  const poser = () => {
    let v = lien.value.trim();
    if (!v) return;
    if (plein()) { signaler(q, `${PIECES} fichiers et liens au maximum.`); return; }
    if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
    etat.liens.push(v); lien.value = ''; afficher(); changement();
  };
  ajouter.addEventListener('click', poser);
  lien.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); poser(); } });
  ['dragenter', 'dragover'].forEach((t) => zone.addEventListener(t, (e) => { e.preventDefault(); boite.classList.add('survol'); }));
  ['dragleave', 'drop'].forEach((t) => zone.addEventListener(t, () => boite.classList.remove('survol')));
  zone.addEventListener('drop', (e) => { e.preventDefault(); if (e.dataTransfer?.files.length) prendre(e.dataTransfer.files); });
  etat.vider = () => { etat.fichiers = []; etat.liens = []; afficher(); };
  return boite;
};

const marque = (q, titre) => {
  if (q.required) titre.append(el('span', { className: 'requis', textContent: '*', ariaHidden: 'true' }), el('span', { className: 'sr', textContent: ' (obligatoire)' }));
  else titre.append(el('span', { className: 'facultatif', textContent: 'facultatif' }));
  return titre;
};

const question = (q, n) => {
  const groupe = q.type === 'radio' || q.type === 'checkbox';
  const titre = el(groupe ? 'legend' : 'label', { className: 'question-titre' }, el('span', { className: 'num', textContent: `${n}.` }), q.label);
  if (!groupe) titre.htmlFor = `q-${q.id}`;
  const boite = el(groupe ? 'fieldset' : 'div', { className: 'question' }, marque(q, titre));
  if (groupe && q.help_text) boite.setAttribute('aria-describedby', `aide-${q.id}`);
  boite.dataset.id = q.id;
  const a = aide(q);
  if (a) boite.append(a);
  boite.append(...[saisie(q)].flat().filter(Boolean));
  return boite;
};

const accords = (liste) => {
  const boite = el('section', { className: 'question accords' }, el('h2', { textContent: 'Avant d’envoyer' }));
  liste.forEach((q) => {
    const case_ = el('input', { type: 'checkbox', id: `q-${q.id}`, name: q.id });
    if (q.help_text) case_.setAttribute('aria-describedby', `aide-${q.id}`);
    const bloc = el('div', { className: 'accord' }, ...[aide(q), marque(q, el('label', { htmlFor: case_.id }, case_, el('span', { textContent: q.label })))].filter(Boolean));
    bloc.dataset.id = q.id;
    boite.append(bloc);
  });
  return boite;
};

const construire = () => {
  form.replaceChildren();
  let n = 0;
  questions.filter((q) => q.type !== 'consent').forEach((q) => form.append(question(q, ++n)));
  const c = questions.filter((q) => q.type === 'consent');
  if (c.length) form.append(accords(c));

  const bouton = el('button', { type: 'submit', className: 'btn' }, el('span', { className: 'on', textContent: texte.envoyer }), el('span', { textContent: 'Envoi en cours…' }));
  const effacer = el('button', { type: 'button', textContent: 'Tout effacer' });
  const note = el('p', { className: 'brouillon', id: 'brouillon', hidden: true }, el('span', { textContent: 'Tes réponses sont gardées sur cet appareil tant que tu n’as pas envoyé.' }), effacer);
  let sur = 0;
  effacer.addEventListener('click', () => {
    if (!sur) { effacer.textContent = 'Sûr ? Clique encore'; sur = setTimeout(() => { effacer.textContent = 'Tout effacer'; sur = 0; }, 3000); return; }
    clearTimeout(sur); sur = 0; effacer.textContent = 'Tout effacer';
    vider(); form.querySelector('.saisie, input')?.focus();
  });
  form.append(el('div', { className: 'envoi' }, bouton, el('p', { className: 'etat', id: 'etat', role: 'alert' }),
    questions.some((q) => q.required) ? el('p', { className: 'mention', textContent: '* obligatoire' }) : '', note));
};


// brouillon : tout sauf les fichiers, gardé localement jusqu'à l'envoi
const lireValeurs = () => {
  const v = {};
  for (const q of questions) {
    if (q.type === 'file') continue;
    if (q.type === 'consent') v[q.id] = form.elements[q.id]?.checked || false;
    else if (q.type === 'checkbox') v[q.id] = [...form.querySelectorAll(`input[name="${CSS.escape(q.id)}[]"]:checked`)].map((c) => c.value);
    else if (q.type === 'radio') v[q.id] = form.querySelector(`input[name="${CSS.escape(q.id)}"]:checked`)?.value || '';
    else v[q.id] = form.elements[q.id]?.value || '';
    const a = $(`#q-${CSS.escape(q.id)}-autre`);
    if (a?.value) v[q.id + ':autre'] = a.value;
  }
  return v;
};
let attente = 0;
const sauver = () => {
  clearTimeout(attente);
  attente = setTimeout(() => {
    const v = lireValeurs();
    const plein = Object.values(v).some((x) => (Array.isArray(x) ? x.length : x));
    try { if (plein) localStorage.setItem(BROUILLON, JSON.stringify(v)); else localStorage.removeItem(BROUILLON); } catch (e) {}
    $('#brouillon').hidden = !plein;
  }, 400);
};
const reprendre = () => {
  let v = null;
  try { v = JSON.parse(localStorage.getItem(BROUILLON) || 'null'); } catch (e) {}
  if (!v) return;
  for (const q of questions) {
    const x = v[q.id];
    if (x === undefined || q.type === 'file') continue;
    if (q.type === 'consent') { if (form.elements[q.id]) form.elements[q.id].checked = !!x; }
    else if (q.type === 'checkbox' || q.type === 'radio') {
      const n = q.type === 'radio' ? q.id : `${q.id}[]`;
      form.querySelectorAll(`input[name="${CSS.escape(n)}"]`).forEach((c) => { c.checked = [].concat(x).includes(c.value); });
    } else if (form.elements[q.id]) form.elements[q.id].value = x;
    const a = $(`#q-${CSS.escape(q.id)}-autre`);
    if (a && v[q.id + ':autre']) { a.value = v[q.id + ':autre']; a.hidden = false; }
  }
  $('#brouillon').hidden = false;
};
const vider = () => {
  form.reset();
  form.querySelectorAll('.autre').forEach((a) => { a.hidden = true; });
  pieces.forEach((p) => p.vider());
  form.querySelectorAll('.question.erreur, .accord.erreur').forEach(effacerErreur);
  try { localStorage.removeItem(BROUILLON); } catch (e) {}
  $('#brouillon').hidden = true;
  progression();
};


const repondu = (q) => {
  if (q.type === 'consent') return !!form.elements[q.id]?.checked;
  if (q.type === 'file') { const p = pieces.get(q.id); return !!(p.fichiers.length || p.liens.length); }
  if (q.type === 'checkbox') return !!form.querySelector(`input[name="${CSS.escape(q.id)}[]"]:checked`);
  if (q.type === 'radio') return !!form.querySelector(`input[name="${CSS.escape(q.id)}"]:checked`);
  return !!form.elements[q.id]?.value.trim();
};
const boiteDe = (q) => form.querySelector(`[data-id="${CSS.escape(q.id)}"]`);

const effacerErreur = (boite) => { boite.classList.remove('erreur'); boite.querySelector('.question-erreur')?.remove(); boite.querySelectorAll('[aria-invalid]').forEach((c) => c.removeAttribute('aria-invalid')); };
const ALERTE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5h.01"/></svg>';
const signaler = (q, message) => {
  const boite = boiteDe(q);
  effacerErreur(boite);
  boite.classList.add('erreur');
  const msg = el('p', { className: 'question-erreur', id: `err-${q.id}`, innerHTML: ALERTE }, el('span', { textContent: message }));
  boite.append(msg);
  const champ = boite.querySelector('.saisie, input');
  champ?.setAttribute('aria-invalid', 'true');
  return boite;
};
const verifier = () => {
  let premier = null;
  for (const q of questions) {
    const boite = boiteDe(q);
    effacerErreur(boite);
    let m = '';
    if (q.required && !repondu(q)) {
      m = q.type === 'consent' ? 'Il faut cocher cette case pour envoyer.'
        : q.type === 'file' ? 'Ajoute au moins un fichier ou un lien.'
        : CHOIX.includes(q.type) ? 'Choisis au moins une réponse.' : 'Il manque ta réponse ici.';
    } else if (q.type === 'email' && form.elements[q.id]?.value && !form.elements[q.id].checkValidity()) {
      m = 'Cette adresse ne ressemble pas à un e-mail.';
    }
    if (m) { signaler(q, m); premier ||= boite; }
  }
  if (premier) {
    premier.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'center' });
    (premier.querySelector('.saisie:not([hidden]), input:not([type="file"])') || premier.querySelector('input'))?.focus({ preventScroll: true });
  }
  return !premier;
};


const requises = () => questions.filter((q) => q.required);
const progression = () => {
  const r = requises();
  if (!r.length) { suite.hidden = true; return; }
  const faites = r.filter(repondu).length, reste = r.length - faites;
  suite.style.setProperty('--p', (faites / r.length).toFixed(3));
  const chiffre = $('#suite-reste');
  if (reste) { chiffre.textContent = reste; suite.setAttribute('aria-label', `Encore ${reste} question${reste > 1 ? 's' : ''} obligatoire${reste > 1 ? 's' : ''} : y aller`); }
  else { chiffre.innerHTML = FLECHE; suite.setAttribute('aria-label', 'Tout est rempli : aller au bouton d’envoi'); }
  suite.title = suite.getAttribute('aria-label');
};
const montrerSuite = () => suite.classList.toggle('visible', !form.hidden && entete.getBoundingClientRect().bottom < 0);
suite.addEventListener('click', () => {
  const q = requises().find((x) => !repondu(x));
  const cible = q ? boiteDe(q) : form.querySelector('.envoi');
  cible.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'center' });
  (q ? cible.querySelector('.saisie, input:not([type="file"]), input') : cible.querySelector('button'))?.focus({ preventScroll: true });
});
let rafSuite = 0;
addEventListener('scroll', () => { if (!rafSuite) rafSuite = requestAnimationFrame(() => { rafSuite = 0; montrerSuite(); }); }, { passive: true });

const changement = (e) => {
  const boite = e?.target?.closest?.('.question.erreur, .accord.erreur');
  // le champ fichier gère lui-même ses messages, dans prendre()
  if (boite && e.target.type !== 'file') effacerErreur(boite);
  progression(); sauver();
};


const valeurAutre = (q, v) => {
  const oA = (q.options || []).find(estAutre), libre = $(`#q-${CSS.escape(q.id)}-autre`)?.value.trim();
  if (!oA || !libre) return v;
  return Array.isArray(v) ? v.map((x) => (x === oA.value ? libre : x)) : v === oA.value ? libre : v;
};
// envoie du JSON ; si le serveur refuse, son explication est montrée à la personne
const poster = async (chemin, corps) => {
  const res = await fetch(chemin, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
  if (res.ok) return res.json();
  const err = new Error(res.status);
  if ([400, 429, 503].includes(res.status)) { const d = await res.json().catch(() => ({})); err.explication = d.error; err.refus = d.refus; }
  throw err;
};
const televerser = async (file) => {
  const { chemin, token } = await poster(FICHIER, { type: file.type, taille: file.size });
  // slice garde le contenu et le type, mais pas le nom
  const { error } = await supabase.storage.from('attachments').uploadToSignedUrl(chemin, token, file.slice(0, file.size, file.type));
  if (error) throw error;
  return supabase.storage.from('attachments').getPublicUrl(chemin).data.publicUrl;
};
const reponses = async (avecFichiers = true) => {
  const r = {};
  for (const q of questions) {
    if (q.type === 'consent') r[q.id] = !!form.elements[q.id]?.checked;
    else if (q.type === 'checkbox') r[q.id] = valeurAutre(q, [...form.querySelectorAll(`input[name="${CSS.escape(q.id)}[]"]:checked`)].map((c) => c.value));
    else if (q.type === 'radio') r[q.id] = valeurAutre(q, form.querySelector(`input[name="${CSS.escape(q.id)}"]:checked`)?.value || '');
    else if (q.type === 'select') r[q.id] = valeurAutre(q, form.elements[q.id]?.value || '');
    else if (q.type === 'file') {
      const p = pieces.get(q.id), urls = [];
      if (!avecFichiers) { r[q.id] = p.liens; continue; }
      // un fichier déjà parti ne repart pas quand on réessaie
      for (const f of p.fichiers) urls.push(f.enLigne ||= await televerser(f));
      r[q.id] = urls.length || p.liens.length ? [...urls, ...p.liens] : null;
    } else r[q.id] = form.elements[q.id]?.value || '';
  }
  return r;
};

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const etat = $('#etat'), bouton = form.querySelector('button[type="submit"]');
  etat.textContent = '';
  bouton.disabled = true;
  // des photos sont peut-être encore en préparation ; si l'une est refusée, l'avis ne part pas sans elle
  const refus = (await Promise.all([...pieces.values()].filter((p) => p.lots).map((p) => p.travail))).find(Boolean);
  if (refus) { etat.textContent = refus; bouton.disabled = false; return; }
  if (!verifier()) { bouton.disabled = false; return; }
  const b = bouton.getBoundingClientRect();
  window.accBulles?.(b.left + b.width / 2, b.top + b.height / 2, { n: 22, force: 1.2 });
  bouton.querySelectorAll('span').forEach((s, k) => s.classList.toggle('on', k === 1));
  try {
    // les textes et les liens sont contrôlés d'abord : un avis refusé n'envoie aucun fichier
    if ([...pieces.values()].some((p) => p.fichiers.length)) await poster(ENVOI, { answers: await reponses(false), verifier: true });
    const answers = await reponses();
    await poster(ENVOI, { answers });
    const titreQ = questions.find((q) => q.is_email_title) || questions.find((q) => q.type === 'short_text');
    try { localStorage.removeItem(BROUILLON); } catch (err) {}
    await partir(titreQ ? String(answers[titreQ.id] || '') : '');
  } catch (err) {
    etat.textContent = err.explication || 'L’envoi n’a pas abouti. Vérifie ta connexion et réessaie : tes réponses sont toujours là.';
    // le serveur dit quelles questions bloquent
    const boites = questions.flatMap((q) => { const r = err.refus?.find((x) => x.id === q.id); return r ? [signaler(q, r.message)] : []; });
    boites[0]?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'center' });
  }
  bouton.disabled = false;
  bouton.querySelectorAll('span').forEach((s, k) => s.classList.toggle('on', k === 0));
});
form.addEventListener('input', changement);
form.addEventListener('change', changement);


// l'avis se roule, descend dans la bouteille, le bouchon se met, et elle prend le large
const btl = $('#btl');
const boucherBouteille = () => {
  btl.classList.remove('ouverte', 'au-large');
  if (reduced()) return Promise.resolve();
  if (doux()) return btl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500 }).finished;
  const a = (cible, kf, o) => cible.animate(kf, { fill: 'backwards', ...o }).finished;
  const q = (s) => btl.querySelector(s);
  return Promise.all([
    a(btl, [{ opacity: 0, transform: 'translateY(30px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 600, easing: OUT }),
    a(q('.btl-carte'), [
      { opacity: 0, transform: 'translateY(12px)' },
      { opacity: 1, transform: 'none', offset: .2 },
      { opacity: 1, transform: 'none', offset: .45 },
      { opacity: 1, transform: 'scale(.42, .26)', offset: .7 },
      { opacity: 0, transform: 'translateY(125%) scale(.42, .26)' },
    ], { duration: 1700, delay: 200, easing: 'cubic-bezier(.5, 0, .3, 1)' }),
    a(q('.btl-rouleau'), [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 1650 }),
    a(q('.btl-bouchon'), [
      { translate: '2.4rem -.6rem', rotate: '30deg', opacity: 0 },
      { translate: '-3px 0', rotate: '0deg', opacity: 1, offset: .6 },
      { translate: '0 0', rotate: '0deg', opacity: 1 },
    ], { duration: 650, delay: 1950, easing: 'cubic-bezier(.3, 0, .2, 1)' }),
  ]);
};

const partir = async (titre) => {
  $('#btl-titre').textContent = titre || 'Ton avis';
  $('#envoye-texte').textContent = texte.merci;
  const rejoindre = $('#rejoindre');
  rejoindre.hidden = !texte.discord;
  if (texte.discord) rejoindre.href = texte.discord;
  if (!reduced()) await Promise.all([form, entete].map((x) => x.animate([{ opacity: 1 }, { opacity: 0, translate: '0 -12px' }], { duration: 280, easing: OUT, fill: 'forwards' }).finished));
  form.hidden = true; entete.hidden = true; suite.classList.remove('visible');
  form.getAnimations().concat(entete.getAnimations()).forEach((x) => x.cancel());
  envoye.hidden = false;
  scrollTo({ top: 0, behavior: 'instant' });
  const fini = boucherBouteille();
  entree(envoye, doux() ? 0 : 2300);
  $('#envoye-titre').focus({ preventScroll: true });
  await fini;
  btl.classList.add('au-large');
  const r = btl.getBoundingClientRect();
  if (!doux()) window.accBulles?.(r.left + r.width / 2, r.bottom, { n: 14, force: .8 });
};

$('#encore').addEventListener('click', () => {
  vider();
  envoye.hidden = true; entete.hidden = false; form.hidden = false;
  btl.classList.add('ouverte');
  scrollTo({ top: 0, behavior: 'instant' });
  form.querySelector('.saisie, input')?.focus({ preventScroll: true });
});


// petit secret : tape « sirène » n'importe où
let tape = '';
const sansAccents = (s) => s.normalize('NFD').replace(/\p{M}/gu, '');
console.log('%cUne voix chante sous la surface…', 'font: italic 600 15px Georgia, serif; color: #fabb00');
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  tape = (tape + sansAccents(e.key.toLowerCase())).slice(-6);
  if (tape !== 'sirene') return;
  tape = '';
  for (let i = 0; i < 7; i++) setTimeout(() => window.accBulles?.(innerWidth * (.08 + i * .14), innerHeight + 10, { n: 10, force: 2.4 }), i * 120);
});


const demarrer = async () => {
  btl.classList.add('ouverte');
  const [{ data: rows }, { data: qs, error }] = await Promise.all([
    supabase.from('site_content').select('key,value'),
    supabase.from('questions').select('*').eq('active', true).order('position', { ascending: true }),
  ]);
  contenu(rows || []);
  $('#chargement').hidden = true;
  if (error) { $('#chargement').textContent = 'Le formulaire ne répond pas pour l’instant. Réessaie dans quelques minutes.'; $('#chargement').hidden = false; return; }
  questions = qs || [];
  if (!questions.length) { form.replaceWith(el('p', { className: 'vide', textContent: 'Pas de questions pour le moment : reviens un peu plus tard.' })); suite.hidden = true; return; }
  construire();
  reprendre();
  form.hidden = false;
  progression();
  montrerSuite();
};
demarrer();
