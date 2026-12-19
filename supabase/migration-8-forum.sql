-- publication d'un avis dans le forum avis-contre-courant depuis l'admin
alter table submissions add column if not exists published_at timestamptz;
alter table submissions add column if not exists discord_thread_id text;
