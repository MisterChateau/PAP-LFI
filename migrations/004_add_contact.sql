-- 004 — Suivi des contacts créés (Action Populaire)
--
-- Ajoute une colonne booléenne `contact` sur les portes : true quand le militant
-- a cliqué sur « ➕ Créer le contact (Action Populaire) » pendant la saisie de
-- cette porte. Permet d'afficher la statistique « contacts créés » dans la
-- compilation, sans stocker de donnée nominative supplémentaire.
--
-- ⚠️ Non chiffrée (comme created_at) : c'est un compteur agrégé, pas une donnée
-- personnelle. Aucun nom, aucun numéro n'est enregistré ici.
--
-- Non destructive : les portes existantes prennent la valeur false.
--
-- Rollback :
--   alter table public.doors drop column if exists contact;

alter table public.doors add column if not exists contact boolean not null default false;
