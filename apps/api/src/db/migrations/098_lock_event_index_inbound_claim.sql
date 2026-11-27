-- 098 : deux compléments de L24c (revue de L24b).
-- 1. Index sur `artifact_lock_event(created_at)` : la purge des événements de plus de 24 h du balayage du flux (contexte système, toutes les
--    organisations) filtre sur `created_at` seul ; l'index existant commence par `organization_id` et ne la sert pas.
create index if not exists artifact_lock_event_created on artifact_lock_event (created_at);

-- 2. Jeton de réservation d'un événement entrant (migration 097) : une réservation reprise après sa minute (traitement interrompu ou plus long)
--    change de jeton, et seul le traitement qui porte le jeton courant peut la marquer faite ou la rendre. Le premier traitement, s'il finit
--    après la reprise, ne touche plus à la réservation du second.
alter table inbound_event add column claim text;
