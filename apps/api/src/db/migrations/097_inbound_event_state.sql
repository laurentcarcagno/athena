-- 097 : état d'un événement entrant (lot L24c, première tâche, D-39).
-- Un événement entrant est réservé par sa clé d'idempotence avant d'être appliqué. Sans état, un second envoi arrivé pendant l'application du premier
-- était pris pour un doublon, et l'événement se perdait quand le premier échouait sur un ticket verrouillé (la clé est alors rendue). Désormais :
-- `pending` tant que l'application est en cours, `done` une fois appliqué (ou refusé pour une raison qui se reproduirait à l'identique).
-- Les lignes existantes ont toutes été appliquées : elles passent à `done`.
alter table inbound_event add column state text not null default 'done' check (state in ('pending', 'done'));
