-- 005 — Situation électorale
--
-- Ajoute la situation électorale déclarée lors de la porte-à-porte.
-- Chiffrée comme les autres champs (AES-256-GCM côté application).
-- Valeurs attendues :
--   non-aborde      → Non abordé
--   inscrit-idf     → Inscrit·e à Paris / en Île-de-France
--   inscrit-ailleurs→ Inscrit·e ailleurs (sans procuration)
--   ne-peut-pas     → Ne peut pas voter (mineur·e ou étranger·e)
--   ne-veut-pas     → Ne veut pas voter (abstentionniste revendiqué·e)
-- NULL pour les portes fermées / anciennes portes.
--
-- Non destructive.
--
-- Rollback :
--   alter table public.doors drop column if exists electoral;

alter table public.doors add column if not exists electoral text;
