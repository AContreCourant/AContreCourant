-- 4 bis devient le support (film, série, jeu vidéo…) : un troisième rôle à côté du titre et de la licence
alter table questions add column if not exists is_support boolean not null default false;
