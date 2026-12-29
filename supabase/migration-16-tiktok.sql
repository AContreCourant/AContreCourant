-- à passer AVANT la mise en ligne
-- attente : Short détecté, on cherche ses liens avant de le poster
alter table maelstorm_envois drop constraint if exists maelstorm_envois_etat_check;
alter table maelstorm_envois add constraint maelstorm_envois_etat_check check (etat in ('attente', 'reserve', 'envoye', 'enregistre'));

-- publie : date de la vidéo sur YouTube · detecte : début de l'attente (vide pour les lignes déjà là)
-- recherche : { "tiktok": "plusieurs" } si le bot hésite, "main" si le lien a été touché dans l'admin
-- a_modifier : le message Discord n'a pas encore les derniers liens
alter table maelstorm_envois add column if not exists publie timestamptz;
alter table maelstorm_envois add column if not exists detecte timestamptz;
alter table maelstorm_envois alter column detecte set default now();
alter table maelstorm_envois add column if not exists recherche jsonb not null default '{}';
alter table maelstorm_envois add column if not exists a_modifier boolean not null default false;

-- un même post ne sert pas à deux Shorts
create unique index if not exists maelstorm_envois_tiktok on maelstorm_envois ((liens->>'tiktok'));
create unique index if not exists maelstorm_envois_instagram on maelstorm_envois ((liens->>'instagram'));

-- comptes connectés et leurs jetons.
-- RLS sans aucune règle : seules les fonctions /api, en service_role, y accèdent
create table if not exists maelstorm_comptes (
  plateforme text primary key,
  nom text,
  acces text not null,
  expire timestamptz not null,
  renouvellement text not null,
  verrou timestamptz,
  a_reconnecter boolean not null default false
);
alter table maelstorm_comptes enable row level security;
revoke all on maelstorm_comptes from anon, authenticated;
grant all on maelstorm_comptes to service_role;

notify pgrst, 'reload schema';

-- retour en arrière, après avoir remis l'ancien code en ligne :
-- drop table maelstorm_comptes;
-- drop index maelstorm_envois_tiktok, maelstorm_envois_instagram;
-- update maelstorm_envois set etat = 'enregistre' where etat = 'attente';
-- alter table maelstorm_envois drop constraint maelstorm_envois_etat_check;
-- alter table maelstorm_envois add constraint maelstorm_envois_etat_check check (etat in ('reserve', 'envoye', 'enregistre'));
-- alter table maelstorm_envois drop column publie, drop column detecte, drop column recherche, drop column a_modifier;
