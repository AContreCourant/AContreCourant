// repère les sites adultes avec le filtre familial de Cloudflare, qui ne reçoit que le nom du site
const FILTRE = 'https://family.cloudflare-dns.com/dns-query?type=A&name=';
// sans https://, seulement les fins courantes : « fini.Puis » n'est pas un site
const LIEN = /https?:\/\/(?:[^\s/@]+@)?((?:[a-z0-9-]+\.)+[a-z]{2,})/gi;
const NU = /(?<![\p{L}\p{N}@._/-])((?:[a-z0-9-]+\.)+(?:com|net|org|fr|tv|xxx|porn|sex|adult|cam|cc|info|eu|ru))(?![\p{L}\p{N}@-])/giu;

const sites = (textes) => [...new Set(textes.flatMap((t) => [LIEN, NU].flatMap((r) => [...String(t).matchAll(r)]).map((m) => m[1].toLowerCase())))];

const bloque = async (site) => {
  const r = await fetch(FILTRE + encodeURIComponent(site), { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(3000) });
  if (!r.ok) throw new Error(`filtre ${r.status}`);
  return ((await r.json()).Answer || []).some((a) => a.data === '0.0.0.0');
};

// filtre en panne : le lien passe
const contientSiteAdulte = async (textes) => (await Promise.all(sites(textes).slice(0, 30).map((s) => bloque(s).catch((e) => { console.error('Liens :', e.message); return false; })))).some(Boolean);

module.exports = { contientSiteAdulte, sites };
