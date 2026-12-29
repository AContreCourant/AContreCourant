-- à passer AVANT la mise en ligne
-- liens Instagram et TikTok d'un Short, remplis dans l'admin : { "instagram": "…", "tiktok": "…" }
alter table maelstorm_envois add column if not exists liens jsonb not null default '{}';

notify pgrst, 'reload schema';

-- retour en arrière, après avoir remis l'ancien code en ligne :
-- alter table maelstorm_envois drop column liens;
