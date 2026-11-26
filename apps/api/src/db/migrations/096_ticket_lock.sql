-- 096 : verrou d'édition d'un ticket (lot L24b, D-39, B-15).
-- Une ligne par ticket verrouillé : le titulaire, depuis quand, jusqu'à quand. Le verrou est tenu par une personne (son identifiant de compte),
-- porte sur le ticket entier et expire seul : une ligne dont `expires_at` est passé ne verrouille plus rien (les écritures et les lectures
-- ne tiennent compte que des lignes non échues), elle est supprimée à la prochaine prise ou au prochain balayage, avec un événement `expired`.
-- Le ticket supprimé emporte son verrou (cascade). Même isolation que le ticket : organisation (RLS) et listes d'ayants droit (acl_read).
create table artifact_lock (
  artifact_id uuid primary key,
  organization_id uuid not null,
  project_id uuid not null,
  holder text not null check (char_length(holder) between 1 and 200),
  since timestamptz not null default now(),
  renewed_at timestamptz not null default now(),
  expires_at timestamptz not null,
  foreign key (artifact_id, organization_id) references artifact(id, organization_id) on delete cascade,
  foreign key (project_id, organization_id) references project(id, organization_id) on delete cascade
);
create index artifact_lock_expires on artifact_lock (expires_at);

-- Journal court des changements de verrou : source du flux en direct (`lock` sur `GET /v1/me/events`). Ni valeur de champ, ni contenu : la
-- clé du ticket (par jointure), le titulaire concerné et, pour une reprise, la personne qui perd le verrou. Purgé au-delà de vingt-quatre heures.
-- Volontairement hors de `outbox_event` : ni webhook sortant, ni commit d'historique, ni déclencheur d'automatisation pour un verrou.
create table artifact_lock_event (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  artifact_id uuid not null,
  project_id uuid not null,
  type text not null check (type in ('taken', 'released', 'expired', 'taken_over')),
  holder text not null check (char_length(holder) between 1 and 200),
  previous_holder text check (char_length(previous_holder) between 1 and 200),
  since timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (artifact_id, organization_id) references artifact(id, organization_id) on delete cascade,
  foreign key (project_id, organization_id) references project(id, organization_id) on delete cascade
);
create index artifact_lock_event_at on artifact_lock_event (organization_id, created_at);

do $$
declare t text;
begin
  foreach t in array array['artifact_lock', 'artifact_lock_event'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy org_isolation on %I using (organization_id = current_org()) with check (organization_id = current_org())', t);
    execute format('create policy acl_read on %I as restrictive for all using ((select acl_off()) or acl_artifact_ok(%I.artifact_id)) with check ((select acl_off()) or acl_artifact_ok(%I.artifact_id))', t, t, t);
  end loop;
end $$;
grant select, insert, update, delete on artifact_lock, artifact_lock_event to athena_app;
