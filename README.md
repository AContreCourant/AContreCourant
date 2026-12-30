# Lanfey

Le site de Lanfey, en trois parties :

| Partie | Adresse | Admin |
| --- | --- | --- |
| Accueil | `/` | plus tard ; en attendant, `/` redirige vers `/acontrecourant` |
| À Contre-Courant, un formulaire pour envoyer un avis anonyme | `/acontrecourant` | `/admin/acontrecourant` |
| Maelström, un bot qui annonce les Shorts YouTube et les lives Twitch sur Discord | aucune page publique | `/admin/maelstorm` |

Un seul mot de passe et une seule connexion, sur `/admin`. L'ancienne adresse `/acontrecourant/admin` redirige. Tout se règle dans l'admin, sans toucher au code. Le site tourne sur Vercel, les données sont dans Supabase.

## Les fichiers

```
acontrecourant/                le site, servi sous /acontrecourant (la racine y redirige)
  index.html                   le formulaire
  cgu.html                     /acontrecourant/cgu
  confidentialite.html         /acontrecourant/confidentialite

  css/base-ui.css              la base du guide de style (couleurs, espaces, mouvement)
  css/acc.css                  le site public, posé sur base-ui.css
  css/acc-admin.css            la mise en page de l'admin

  js/effets.js                 réglage des animations (tous, doux, aucun), chargé dans le <head>
  js/fond.js                   les rayons et les bulles du fond, et les gerbes de bulles
  js/pied.js                   le réglage Tous / Doux / Aucun du pied de page et la mesure de fluidité
  js/mouvement.js              entrée des titres
  js/main.js                   construit le formulaire, garde le brouillon, envoie l'avis
  js/nudite.js                 repère les images de nudité avant l'envoi, sur l'appareil
  js/legal.js                  affiche une page légale
  js/admin.js                  l'admin
  js/apply-colors.js           applique les deux couleurs choisies dans l'admin
  js/config.js                 URL et clé publique Supabase

admin/                         l'admin de tout le site, protégé par mot de passe et en noindex
  index.html                   /admin : la connexion, puis le menu
  acontrecourant.html          /admin/acontrecourant (son JS et son CSS sont dans acontrecourant/)
  maelstorm.html               /admin/maelstorm
  css/admin.css                le menu commun et la page Maelström
  js/commun.js                 session, appels à l'API, icônes
  maelstorm/connexion.html     retour de TikTok après l'autorisation
  js/accueil.js, js/maelstorm.js, js/connexion.js

api/submit.js       contrôle un avis (réponses, mots interdits, liens), l'enregistre et prévient par e-mail
api/upload.js       donne l'adresse d'envoi d'une image
api/login.js        vérifie le mot de passe de l'admin, rend un jeton valable 12 h
api/admin.js        tout ce que fait l'admin d'À Contre-Courant (questions, contenu, logo, pages légales, avis, Discord)
api/keepalive.js    réveil quotidien de Supabase, lancé par Vercel
api/_lib/           le code partagé (les fichiers en _ ne deviennent pas des routes) : session, compteurs, mots interdits, liens

api/maelstorm/passage.js       cherche les nouveautés et les poste, appelée par cron-job.org
api/maelstorm/admin.js         tout ce que fait la page Maelström
api/maelstorm/_lib/            une plateforme par fichier (youtube.js, twitch.js, tiktok.js), Discord, réglages, envois,
                               comptes.js (jetons) et liens.js (retrouve la même vidéo ailleurs)

vercel.json         adresses propres, redirections, noindex de l'admin, tâche quotidienne
supabase/           migrations à lancer une fois dans le SQL Editor (la 12, la 14, la 15 et la 16 avant la mise en ligne, la 13 après)
```

## Variables d'environnement (Vercel)

| Variable | À quoi elle sert |
| --- | --- |
| `SUPABASE_URL` | adresse du projet Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | clé service_role, secrète, jamais dans le code |
| `ADMIN_PASSWORD` | mot de passe de /admin |
| `SESSION_SECRET` | longue chaîne au hasard qui signe les sessions |
| `CRON_SECRET` | longue chaîne au hasard, protège le réveil quotidien et le passage de Maelström |
| `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET` | pour Maelström : une application créée sur dev.twitch.tv/console |
| `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | pour Maelström : une application créée sur developers.tiktok.com |
| `RESEND_API_KEY`, `NOTIFY_EMAIL` | facultatives : un e-mail à chaque avis |
| `DISCORD_WEBHOOK_FORUM` | facultative : adresse du webhook du forum avis-contre-courant, pour le bouton « Publier dans le forum » |
| `FORUM_TAGS` | avec la précédente : `{"Le Seigneur des Anneaux": "identifiant du tag", …, "Autre": "…"}` |
| `SITE_URL` | facultative : adresse du site en bas des posts du forum, si elle n'est pas remplie dans l'admin |

## À Contre-Courant, côté visiteur

- Les réponses sont gardées sur l'appareil tant que l'avis n'est pas envoyé (pas les fichiers).
- L'anneau en bas à droite montre combien de questions obligatoires il reste et emmène à la suivante.
- Seules les images sont acceptées, 50 Mo chacune. Le navigateur les redessine pour retirer les métadonnées (GPS, appareil, date), sauf les GIF, envoyés tels quels pour rester animés. Pour une vidéo, il faut coller un lien.
- Les nudes sont refusées avant l'envoi. L'image est analysée sur l'appareil ; si l'outil ne charge pas, elle passe.
- Les textes et les liens sont vérifiés avant l'envoi des fichiers. Les questions qui bloquent passent en rouge, sans dire quel mot est en cause.
- Après l'envoi, l'avis part dans une bouteille à la mer. « Rejoindre le Galion » n'apparaît que si un lien Discord est rempli dans l'admin.
- Les animations suivent `prefers-reduced-motion`, passent en Doux si l'appareil rame, et se coupent dans le pied de page.

## À Contre-Courant, côté admin

Dans le menu de gauche : le résumé, les avis un par un (flèches du clavier pour passer de l'un à l'autre) et la recherche, puis l'édition du contenu, des questions, des pages légales, du pied de page et des réglages Discord.

Un avis se supprime depuis « Une par une », en deux clics : ses fichiers sont supprimés avec, son post Discord reste.

Une option nommée « Autre » dans une question à choix ouvre un champ libre ; ce qui y est tapé remplace « Autre » dans la réponse.

Les questions qui servent de titre, de licence et de support se choisissent dans Résumé. Le titre et la licence donnent l'objet des e-mails et le titre du post, la licence et le support donnent les tags du forum.

Les couleurs se règlent dans Contenu : « Couleur de marque » pour les boutons et les liens, « Teinte des fonds » pour le reste.

L'adresse affichée en bas des posts du forum se règle dans Discord. Si le champ est vide, `SITE_URL` sert de secours ; sans les deux, le post n'a pas de lien.

Les mots interdits se règlent dans Contenu, un par ligne. Seuls les mots entiers comptent, sans tenir compte des majuscules ni des accents. `api/submit.js` refuse l'avis s'il en trouve un.

Les liens vers des sites adultes sont refusés aussi, avec le filtre familial de Cloudflare, qui ne reçoit que le nom du site. Si la liste ou le filtre est en panne, l'avis passe : relis toujours avant de publier.

Sans domaine vérifié chez Resend, les e-mails ne partent que vers l'adresse du compte Resend : `NOTIFY_EMAIL` doit être celle-là.

## Maelström

Le webhook, la chaîne, le pseudo, les rôles, les textes et le délai entre deux lives se remplissent dans `/admin/maelstorm`. Les adresses, les fichiers et les tables gardent leur premier nom, `maelstorm`.

- Les Shorts viennent du flux public de la playlist `UUSH…` (l'identifiant de la chaîne, `UC` remplacé par `UUSH`). Elle ne contient ni vidéos longues ni lives, mais YouTube ne la documente pas. Le flux est gardé 15 minutes en cache chez YouTube : un Short peut arriver avec un peu de retard.
- Au premier passage sur une chaîne ou un pseudo, et tant qu'une plateforme est en pause, tout est enregistré sans être posté.
- La ligne est réservée en base avant l'envoi. Si Discord refuse, elle est libérée et repart au passage suivant. Si Discord ne répond pas à temps, elle reste « pas confirmée » et l'admin demande quoi faire.
- L'onglet Shorts liste tout ce que le bot a vu : les 15 derniers Shorts au premier passage, puis les nouveaux. Le flux de YouTube ne remonte pas plus loin. Les liens s'y corrigent à la main (Instagram seulement à la main) ; le message Discord suit, et le bot ne touche plus à un lien modifié ainsi.
- Un nouveau Short attend ses autres liens avant de partir : 5 minutes au plus par défaut, avec une minute de tolérance pour les écarts du cron. Seules les plateformes connectées, activées et qui répondent sont attendues. Un lien trouvé plus tard s'ajoute au message, sans notifier.
- Le titre du Short est comparé au texte du post, sans majuscules, accents, emojis, hashtags ni ponctuation : même texte, ou un post qui commence par le titre (10 caractères au moins). Au moindre doute, rien n'est mis et l'onglet Shorts le signale.
- Un message supprimé sur Discord n'est ni reposté ni modifié.
- Une panne passagère n'apparaît dans l'admin que si elle dure plus de 30 minutes.

Pour ajouter une plateforme : un fichier dans `api/maelstorm/_lib/` sur le modèle de `twitch.js`, puis une entrée dans `PLATEFORMES` (`reglages.js`).

Pour relier un compte dont il faut retrouver les vidéos : un fichier sur le modèle de `tiktok.js`, puis une entrée dans `RESEAUX` (`liens.js`).

### TikTok

- L'application a besoin de Login Kit (Web) et des scopes `user.info.basic` et `video.list`.
- Adresse de retour à déclarer, sans barre à la fin : `https://<le site>/admin/maelstorm/connexion`. Le bot envoie l'adresse du site sur lequel l'admin est ouvert : si le domaine change, déclare aussi la nouvelle.
- Connexion : `/admin/maelstorm` › Réglages › « Connecter TikTok ». Les jetons restent dans la table `maelstorm_comptes` et se renouvellent tout seuls. Si TikTok les refuse, « Au quotidien » affiche « Reconnecter TikTok ».
- Seules les 20 dernières vidéos publiques du compte sont lues.
- Sandbox : le compte doit être ajouté dans Sandbox settings › Target users (10 comptes au plus).
- Passage en production : importer la configuration de la sandbox dans la version de production, la faire valider par TikTok, remplacer les deux variables dans Vercel par les clés de production, redéployer, puis déconnecter et reconnecter le compte.

### cron-job.org

- Adresse : `https://<le site>/api/maelstorm/passage`, méthode GET, toutes les 5 minutes.
- En-tête (Advanced › Headers) : `Authorization` avec la valeur `Bearer <CRON_SECRET>`.
- Réponse attendue : `200` et un court JSON, par exemple `{"ok":true,"youtube":"rien de neuf","twitch":"rien de neuf"}`. Pour TikTok : "ok", "pas connecté" ou "erreur". `ok` passe à `false` si une plateforme est en panne, le détail est dans l'admin. `401` : le secret n'est pas le bon.
