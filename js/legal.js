import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { applyColorMap } from './apply-colors.js';
import { reveal, entree } from './mouvement.js';

const { url, anonKey } = window.SUPABASE_CONFIG;
const supabase = createClient(url, anonKey);
const slug = document.documentElement.dataset.page;
const titre = document.getElementById('legal-titre'), corps = document.getElementById('legal');

// « # » titre, « ## » sous-titre, une ligne vide entre deux paragraphes
const blocs = (brut) => brut.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean).map((b) => {
  const n = b.startsWith('## ') ? document.createElement('h3') : b.startsWith('# ') ? document.createElement('h2') : document.createElement('p');
  const t = n.tagName === 'P' ? b : b.replace(/^#{1,2} /, '');
  t.split('\n').forEach((ligne, i) => { if (i) n.append(document.createElement('br')); n.append(ligne); });
  return n;
});

entree(document.querySelector('.legal-entete'));
const [{ data: page, error }, { data: rows }] = await Promise.all([
  supabase.from('legal_pages').select('title,content').eq('slug', slug).single(),
  supabase.from('site_content').select('key,value'),
]);
const map = Object.fromEntries((rows || []).map((r) => [r.key, r.value]));
applyColorMap(map);
if (map.footer_text) { const p = document.getElementById('pied-texte'); p.textContent = map.footer_text; p.hidden = false; }

if (error || !page) {
  corps.replaceChildren(Object.assign(document.createElement('p'), { textContent: 'Cette page ne se charge pas pour l’instant. Réessaie dans quelques minutes.' }));
} else {
  if (page.title) { titre.textContent = page.title; document.title = `${page.title} · À Contre-Courant`; }
  corps.replaceChildren(...(page.content ? blocs(page.content) : [Object.assign(document.createElement('p'), { textContent: 'Cette page arrive bientôt.' })]));
  reveal(corps, ':scope > *');
}
corps.removeAttribute('aria-busy');
