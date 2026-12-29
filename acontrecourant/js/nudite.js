// tout se passe sur l'appareil : la photo n'est envoyée à personne
const SEUIL = .8, ATTENTE = 20000;
const DEPS = '?deps=@tensorflow/tfjs@4.22.0';

// lourd, donc chargé seulement si quelqu'un ajoute un fichier
let modele = null;
const charger = async () => {
  const [{ load }, { MobileNetV2Model }] = await Promise.all([
    import(`https://esm.sh/nsfwjs@4.4.0/core${DEPS}`),
    import(`https://esm.sh/nsfwjs@4.4.0/models/mobilenet_v2${DEPS}`),
  ]);
  return load('MobileNetV2', { modelDefinitions: [MobileNetV2Model] });
};

export const preparer = () => (modele ||= charger().catch((e) => { modele = null; throw e; }));
const scores = async (image) => (await preparer()).classify(image);

// Sexy (maillot, cosplay) ne bloque pas ; en panne ou trop lent, l'image passe
export const estNu = async (image) => {
  let minuteur;
  try {
    const trop = new Promise((_, ko) => { minuteur = setTimeout(ko, ATTENTE, new Error('trop long')); });
    const s = await Promise.race([scores(image), trop]);
    return s.filter((x) => ['Porn', 'Hentai'].includes(x.className)).reduce((t, x) => t + x.probability, 0) >= SEUIL;
  } catch (e) { console.warn('Détection indisponible :', e.message); return false; } finally { clearTimeout(minuteur); }
};
