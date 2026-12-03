-- type de question « email » et affichage de chaque question dans le résumé
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'questions_type_check') then
    alter table questions drop constraint questions_type_check;
  end if;
end $$;

alter table questions add constraint questions_type_check check (type in (
  'short_text', 'long_text', 'select', 'radio', 'checkbox', 'consent', 'file', 'email'
));

alter table questions add column if not exists summary_display text;
