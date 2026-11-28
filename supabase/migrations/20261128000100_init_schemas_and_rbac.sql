-- VarejoMix V2 — Migration 0001: Schema privado interno e base de RBAC administrativo
-- IMPORTANTE: Não modificar schemas internos do Supabase (auth, storage, realtime).
-- Este arquivo prepara apenas o schema privado "private" (não exposto via PostgREST)
-- e a tabela public.admin_users para autorização server-side futura.

BEGIN;

CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private FROM PUBLIC;
REVOKE ALL ON SCHEMA private FROM anon;
REVOKE ALL ON SCHEMA private FROM authenticated;
GRANT USAGE ON SCHEMA private TO service_role;

CREATE OR REPLACE FUNCTION private.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.touch_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.touch_updated_at() FROM anon;
REVOKE ALL ON FUNCTION private.touch_updated_at() FROM authenticated;

CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  role text NOT NULL CHECK (
    role IN ('admin', 'catalog', 'expedition', 'finance_fiscal', 'support')
  ),
  is_active boolean NOT NULL DEFAULT true,
  granted_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_users_active_role
  ON public.admin_users (role)
  WHERE is_active = true;

DROP TRIGGER IF EXISTS trg_admin_users_touch_updated_at ON public.admin_users;
CREATE TRIGGER trg_admin_users_touch_updated_at
  BEFORE UPDATE ON public.admin_users
  FOR EACH ROW
  EXECUTE FUNCTION private.touch_updated_at();

CREATE OR REPLACE FUNCTION private.has_admin_role(p_allowed_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users AS au
    WHERE au.user_id = auth.uid()
      AND au.is_active = true
      AND au.role = ANY (p_allowed_roles)
  );
$$;

REVOKE ALL ON FUNCTION private.has_admin_role(text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.has_admin_role(text[]) FROM anon;
GRANT EXECUTE ON FUNCTION private.has_admin_role(text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION private.has_admin_role(text[]) TO service_role;

COMMIT;
