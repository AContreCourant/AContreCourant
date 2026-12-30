-- à passer AVANT la mise en ligne
-- Maelström : réglages du bot et mémoire de ce qui est déjà passé.
-- RLS sans aucune règle : seules les fonctions /api, en service_role, y accèdent
create table if not exists maelstorm_reglages (
  cle text primary key,
  valeur jsonb,
  date timestamptz not null default now()
);
alter table maelstorm_reglages enable row level security;
revoke all on maelstorm_reglages from anon, authenticated;
grant all on maelstorm_reglages to service_role;

-- reserve : envoi en cours, ou dont on n'a pas eu la réponse · envoye : posté · enregistre : vu, jamais posté
create table if not exists maelstorm_envois (
  id bigint generated always as identity primary key,
  plateforme text not null,
  identifiant text not null,
  titre text,
  lien text,
  etat text not null check (etat in ('reserve', 'envoye', 'enregistre')),
  message_id text,
  date timestamptz not null default now(),
  unique (plateforme, identifiant)
);
alter table maelstorm_envois enable row level security;
revoke all on maelstorm_envois from anon, authenticated;
grant all on maelstorm_envois to service_role;

notify pgrst, 'reload schema';

-- retour en arrière, après avoir remis l'ancien code en ligne :
-- drop table maelstorm_envois;
-- drop table maelstorm_reglages;
