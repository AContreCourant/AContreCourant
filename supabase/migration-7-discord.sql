-- lien d'invitation Discord affiché après l'envoi d'un avis (vide = bouton caché)
insert into site_content (key, value) values ('discord_url', '')
on conflict (key) do nothing;
