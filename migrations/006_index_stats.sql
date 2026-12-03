-- 006 — Index composite pour la compilation des résultats
--
-- Les stats agrègent toutes les portes d'une action, triées par date
-- (créneaux horaires, « meilleure heure », export). L'index simple sur
-- action_id est déjà là (supabase_schema.sql), celui-ci couvre le tri.
--
-- Non destructif. Appliqué en prod le 03/12/2026.
--
-- Rollback :
--   drop index if exists public.idx_doors_action_created;

create index if not exists idx_doors_action_created
  on public.doors (action_id, created_at desc);
