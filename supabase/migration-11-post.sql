-- case « Dans le post Discord » sur chaque question : cochée par défaut
alter table questions add column if not exists in_post boolean not null default true;
