-- à passer APRÈS la mise en ligne : l'ancien code envoie encore les fichiers avec la clé publique
-- la clé publique ne sert plus qu'à lire le contenu du site ; tout le reste passe par /api
revoke all on submissions from anon, authenticated;
revoke insert, update, delete, truncate on questions, site_content, legal_pages from anon, authenticated;

-- les liens publics des fichiers marchent toujours, mais plus d'envoi direct ni de liste
drop policy if exists "attachments par api seulement" on storage.objects;
create policy "attachments par api seulement" on storage.objects
  as restrictive for all to anon, authenticated
  using (bucket_id <> 'attachments') with check (bucket_id <> 'attachments');

-- retour en arrière :
-- drop policy "attachments par api seulement" on storage.objects;
-- grant all on submissions, questions, site_content, legal_pages to anon, authenticated;
