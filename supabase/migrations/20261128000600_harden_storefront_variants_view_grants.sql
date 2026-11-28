-- VarejoMix V2 — Migration 0006: Hardening de privilégios da view pública public.storefront_variants_v
-- Remove grants residuais (INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER) herdados do pg_default_acl
-- para anon e authenticated, preservando security_invoker = true.
-- NÃO altera grants de tabelas internas, schemas internos do Supabase nem ALTER DEFAULT PRIVILEGES.
-- Executar sob `psql --single-transaction -v ON_ERROR_STOP=1`.

ALTER VIEW public.storefront_variants_v SET (security_invoker = true);

REVOKE ALL ON TABLE public.storefront_variants_v FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.storefront_variants_v TO anon, authenticated;
