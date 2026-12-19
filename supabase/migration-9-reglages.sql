-- réglages privés de l'admin (webhook Discord, tags du forum) : RLS sans aucune règle,
-- donc illisibles avec la clé publique ; seules les fonctions /api, en service_role, y accèdent
create table if not exists reglages (
  key text primary key,
  value jsonb,
  updated_at timestamptz default now()
);
alter table reglages enable row level security;
