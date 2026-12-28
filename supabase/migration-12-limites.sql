-- à passer AVANT la mise en ligne
-- compteur d'essais et d'envois par visiteur (empreinte de l'IP, jamais l'IP elle-même)
create table if not exists limites (
  cle text primary key,
  nombre int not null,
  fin timestamptz not null
);
alter table limites enable row level security;
revoke all on limites from anon, authenticated;
grant all on limites to service_role;

create or replace function compter(p_cle text, p_minutes int) returns int
language sql set search_path = public as $$
  insert into limites as l (cle, nombre, fin)
  values (p_cle, 1, now() + make_interval(mins => p_minutes))
  on conflict (cle) do update set
    nombre = case when l.fin < now() then 1 else l.nombre + 1 end,
    fin = case when l.fin < now() then excluded.fin else l.fin end
  returning l.nombre;
$$;
revoke execute on function compter(text, int) from public, anon, authenticated;
grant execute on function compter(text, int) to service_role;

-- pièces jointes : images et vidéos, 50 Mo au plus
update storage.buckets
set file_size_limit = 52428800, allowed_mime_types = array['image/*', 'video/*']
where id = 'attachments';

notify pgrst, 'reload schema';

-- retour en arrière, après avoir remis l'ancien code en ligne :
-- drop function compter(text, int);
-- drop table limites;
-- update storage.buckets set file_size_limit = null, allowed_mime_types = null where id = 'attachments';
