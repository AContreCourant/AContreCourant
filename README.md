# À Contre-Courant

Le formulaire où l'on envoie, anonymement, un avis qui va à contre-courant. Textes, questions, couleurs et pages légales se changent depuis `/acontrecourant/admin`, sans toucher au code. Le site tourne sur Vercel, les avis et les pièces jointes vivent dans Supabase.

## Les fichiers

```
acontrecourant/                le site, servi sous /acontrecourant (la racine y redirige)
  index.html                   le formulaire
  admin.html                   /acontrecourant/admin, protégé par mot de passe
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

api/submit.js       contrôle un avis, l'enregistre et prévient par e-mail
api/upload.js       donne l'adresse d'envoi d'une pièce jointe
api/login.js        vérifie le mot de passe de l'admin, rend un jeton valable 12 h
api/admin.js        tout ce que fait l'admin (questions, contenu, logo, pages légales, avis, Discord)
api/keepalive.js    réveil quotidien de Supabase, lancé par Vercel
api/_lib/           le code partagé (les fichiers en _ ne deviennent pas des routes)

vercel.json         adresses propres, redirection vers /acontrecourant, tâche quotidienne
supabase/           migrations à lancer une fois dans le SQL Editor (la 12 avant la mise en ligne, la 13 après)
```

## Variables d'environnement (Vercel)

| Variable | À quoi elle sert |
| --- | --- |
| `SUPABASE_URL` | adresse du projet Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | clé service_role, secrète, jamais dans le code |
| `ADMIN_PASSWORD` | mot de passe de /admin |
| `SESSION_SECRET` | longue chaîne au hasard qui signe les sessions |
| `CRON_SECRET` | longue chaîne au hasard, protège le réveil quotidien |
| `RESEND_API_KEY`, `NOTIFY_EMAIL` | facultatives : un e-mail à chaque avis |
| `DISCORD_WEBHOOK_FORUM` | facultative : adresse du webhook du forum avis-contre-courant, pour le bouton « Publier dans le forum » |
| `FORUM_TAGS` | avec la précédente : `{"Le Seigneur des Anneaux": "identifiant du tag", …, "Autre": "…"}` |
| `SITE_URL` | facultative : adresse du site en bas des posts du forum, si elle n'est pas remplie dans l'admin |

## Côté visiteur

- Les réponses sont gardées sur l'appareil tant que l'avis n'est pas envoyé (pas les fichiers).
- L'anneau en bas à droite montre ce qui reste à remplir et emmène à la prochaine question obligatoire.
- Après l'envoi, l'avis part dans une enveloppe. « Rejoindre le Galion » n'apparaît que si un lien Discord est rempli dans l'admin.
- Les animations suivent `prefers-reduced-motion`, se calment toutes seules si l'appareil rame, et le pied de page permet de les couper.

## Côté admin

Le menu de gauche mène au résumé, aux avis un par un (flèches du clavier pour passer de l'un à l'autre), à la recherche, puis à l'édition du contenu, des questions, des pages légales et du pied de page.

Un avis se supprime depuis « Une par une », en deux clics : ses fichiers partent avec lui, son post Discord reste.

Une option nommée « Autre » dans une question à choix ouvre un champ libre ; ce qui y est tapé remplace « Autre » dans la réponse. Dans le résumé, on choisit quelle question sert de titre et de thématique : c'est ce qui donne l'objet des e-mails.

Les mots interdits se règlent dans Contenu : un avis qui en contient un est refusé par `api/submit.js`. Un lien vers un site adulte aussi : seul le nom du site est envoyé au filtre familial de Cloudflare.

Sans domaine vérifié chez Resend, les e-mails ne partent que vers l'adresse du compte Resend : `NOTIFY_EMAIL` doit être celle-là.
