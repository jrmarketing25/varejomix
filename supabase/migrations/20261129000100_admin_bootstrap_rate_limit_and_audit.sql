-- VarejoMix V2 — Migration 0007: Estado persistente de bootstrap administrativo,
-- rate limiting persistente, trilha de auditoria append-only e gestão segura de operadores.
-- IMPORTANTE: Não altera migrations 0001..0006 nem schemas internos do Supabase (auth, storage, realtime).
-- Executar sob `psql --single-transaction -v ON_ERROR_STOP=1`.

-- 1. Nome de exibição opcional do operador administrativo (compatível com registros existentes)
ALTER TABLE public.admin_users
  ADD COLUMN IF NOT EXISTS display_name text;

-- 2. Estado persistente singleton do bootstrap inicial (impede reabertura automática)
CREATE TABLE IF NOT EXISTS public.admin_bootstrap_state (
  id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'compensation_required')),
  lock_token uuid,
  locked_until timestamptz,
  secret_hash_used text,
  bootstrapped_user_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  compensation_user_id uuid,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_admin_bootstrap_state_touch_updated_at ON public.admin_bootstrap_state;
CREATE TRIGGER trg_admin_bootstrap_state_touch_updated_at
  BEFORE UPDATE ON public.admin_bootstrap_state
  FOR EACH ROW
  EXECUTE FUNCTION private.touch_updated_at();

INSERT INTO public.admin_bootstrap_state (id, status)
VALUES (true, 'pending')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.admin_bootstrap_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_bootstrap_state FROM PUBLIC, anon, authenticated;

-- 3. Rate limiting persistente em banco para autenticação e bootstrap
CREATE TABLE IF NOT EXISTS public.auth_rate_limits (
  bucket text NOT NULL,
  key_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  blocked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (bucket, key_hash)
);

DROP TRIGGER IF EXISTS trg_auth_rate_limits_touch_updated_at ON public.auth_rate_limits;
CREATE TRIGGER trg_auth_rate_limits_touch_updated_at
  BEFORE UPDATE ON public.auth_rate_limits
  FOR EACH ROW
  EXECUTE FUNCTION private.touch_updated_at();

ALTER TABLE public.auth_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.auth_rate_limits FROM PUBLIC, anon, authenticated;

-- 4. Trilha de auditoria administrativa imutável (append-only)
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  actor_role text,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  ip_hash text,
  user_agent text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created_at
  ON public.admin_audit_logs (created_at DESC);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_audit_logs FROM PUBLIC, anon, authenticated;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.admin_audit_logs FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.prevent_admin_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION 'public.admin_audit_logs é imutável (append-only); operação % não permitida.', TG_OP
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION private.prevent_admin_audit_mutation() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_admin_audit_logs_prevent_mutation ON public.admin_audit_logs;
CREATE TRIGGER trg_admin_audit_logs_prevent_mutation
  BEFORE UPDATE OR DELETE OR TRUNCATE ON public.admin_audit_logs
  FOR EACH STATEMENT
  EXECUTE FUNCTION private.prevent_admin_audit_mutation();

-- 5. Funções atômicas exclusivas de servidor (service_role)

-- 5.1 Rate limiting persistente
CREATE OR REPLACE FUNCTION public.admin_check_rate_limit(
  p_bucket text,
  p_key_hash text,
  p_max_attempts integer,
  p_window_seconds integer
)
RETURNS TABLE (
  allowed boolean,
  remaining integer,
  retry_after_seconds integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_row public.auth_rate_limits%ROWTYPE;
  v_window interval := pg_catalog.make_interval(secs => p_window_seconds);
  v_retry integer;
BEGIN
  IF p_max_attempts <= 0 OR p_window_seconds <= 0 THEN
    RAISE EXCEPTION 'Parâmetros inválidos para admin_check_rate_limit.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.auth_rate_limits AS arl (
    bucket,
    key_hash,
    attempts,
    window_started_at,
    blocked_until
  )
  VALUES (p_bucket, p_key_hash, 0, v_now, NULL)
  ON CONFLICT (bucket, key_hash) DO NOTHING;

  SELECT arl.*
  INTO v_row
  FROM public.auth_rate_limits AS arl
  WHERE arl.bucket = p_bucket
    AND arl.key_hash = p_key_hash
  FOR UPDATE;

  IF v_row.blocked_until IS NOT NULL AND v_row.blocked_until > v_now THEN
    v_retry := GREATEST(
      1,
      pg_catalog.ceil(pg_catalog.date_part('epoch', (v_row.blocked_until - v_now)))::integer
    );
    RETURN QUERY SELECT false, 0, v_retry;
    RETURN;
  END IF;

  IF v_row.window_started_at + v_window <= v_now OR (v_row.blocked_until IS NOT NULL AND v_row.blocked_until <= v_now) THEN
    UPDATE public.auth_rate_limits AS arl
    SET attempts = 1,
        window_started_at = v_now,
        blocked_until = NULL
    WHERE arl.bucket = p_bucket
      AND arl.key_hash = p_key_hash;

    RETURN QUERY SELECT true, GREATEST(0, p_max_attempts - 1), 0;
    RETURN;
  END IF;

  v_row.attempts := v_row.attempts + 1;

  IF v_row.attempts > p_max_attempts THEN
    UPDATE public.auth_rate_limits AS arl
    SET attempts = v_row.attempts,
        blocked_until = v_row.window_started_at + v_window
    WHERE arl.bucket = p_bucket
      AND arl.key_hash = p_key_hash;

    v_retry := GREATEST(
      1,
      pg_catalog.ceil(pg_catalog.date_part('epoch', ((v_row.window_started_at + v_window) - v_now)))::integer
    );
    RETURN QUERY SELECT false, 0, v_retry;
    RETURN;
  END IF;

  UPDATE public.auth_rate_limits AS arl
  SET attempts = v_row.attempts
  WHERE arl.bucket = p_bucket
    AND arl.key_hash = p_key_hash;

  RETURN QUERY SELECT true, GREATEST(0, p_max_attempts - v_row.attempts), 0;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_check_rate_limit(text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_check_rate_limit(text, text, integer, integer) TO service_role;

-- 5.2 Registro auditável append-only
CREATE OR REPLACE FUNCTION public.admin_record_audit_log(
  p_actor_user_id uuid,
  p_actor_role text,
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_ip_hash text,
  p_user_agent text,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO public.admin_audit_logs (
    actor_user_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    ip_hash,
    user_agent,
    metadata
  )
  VALUES (
    p_actor_user_id,
    p_actor_role,
    p_action,
    p_entity_type,
    p_entity_id,
    p_ip_hash,
    p_user_agent,
    COALESCE(p_metadata, '{}'::jsonb)
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_record_audit_log(uuid, text, text, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_record_audit_log(uuid, text, text, text, text, text, text, jsonb) TO service_role;

-- 5.3 Reserva atômica do lock de bootstrap (protege contra corrida simultânea e reabertura)
CREATE OR REPLACE FUNCTION public.admin_claim_bootstrap(
  p_secret_hash text,
  p_lease_seconds integer DEFAULT 60
)
RETURNS TABLE (
  claimed boolean,
  reason text,
  lock_token uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_state public.admin_bootstrap_state%ROWTYPE;
  v_token uuid;
  v_lease interval := pg_catalog.make_interval(secs => GREATEST(10, p_lease_seconds));
BEGIN
  INSERT INTO public.admin_bootstrap_state (id, status)
  VALUES (true, 'pending')
  ON CONFLICT (id) DO NOTHING;

  SELECT abs.*
  INTO v_state
  FROM public.admin_bootstrap_state AS abs
  WHERE abs.id = true
  FOR UPDATE;

  IF v_state.status = 'completed' THEN
    RETURN QUERY SELECT false, 'already_completed'::text, NULL::uuid;
    RETURN;
  END IF;

  IF v_state.status = 'compensation_required' THEN
    RETURN QUERY SELECT false, 'compensation_required'::text, NULL::uuid;
    RETURN;
  END IF;

  -- Caso já exista registro administrativo prévio fora do fluxo de bootstrap, sela permanentemente
  IF EXISTS (SELECT 1 FROM public.admin_users) THEN
    UPDATE public.admin_bootstrap_state AS abs
    SET status = 'completed',
        lock_token = NULL,
        locked_until = NULL,
        completed_at = COALESCE(abs.completed_at, v_now)
    WHERE abs.id = true;

    RETURN QUERY SELECT false, 'already_completed'::text, NULL::uuid;
    RETURN;
  END IF;

  IF v_state.status = 'in_progress' AND v_state.locked_until IS NOT NULL AND v_state.locked_until > v_now THEN
    RETURN QUERY SELECT false, 'in_progress'::text, NULL::uuid;
    RETURN;
  END IF;

  v_token := pg_catalog.gen_random_uuid();

  UPDATE public.admin_bootstrap_state AS abs
  SET status = 'in_progress',
      lock_token = v_token,
      locked_until = v_now + v_lease,
      secret_hash_used = NULLIF(pg_catalog.btrim(p_secret_hash), '')
  WHERE abs.id = true;

  RETURN QUERY SELECT true, 'claimed'::text, v_token;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_claim_bootstrap(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_claim_bootstrap(text, integer) TO service_role;

-- 5.4 Conclusão atômica do bootstrap + vínculo em public.admin_users + auditoria
CREATE OR REPLACE FUNCTION public.admin_complete_bootstrap(
  p_lock_token uuid,
  p_user_id uuid,
  p_display_name text,
  p_secret_hash text,
  p_ip_hash text,
  p_user_agent text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_state public.admin_bootstrap_state%ROWTYPE;
BEGIN
  SELECT abs.*
  INTO v_state
  FROM public.admin_bootstrap_state AS abs
  WHERE abs.id = true
  FOR UPDATE;

  IF NOT FOUND OR v_state.status <> 'in_progress' OR v_state.lock_token IS DISTINCT FROM p_lock_token THEN
    RAISE EXCEPTION 'BOOTSTRAP_LOCK_INVALID' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (SELECT 1 FROM public.admin_users) THEN
    RAISE EXCEPTION 'BOOTSTRAP_ALREADY_POPULATED' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.admin_users (
    user_id,
    role,
    is_active,
    granted_by,
    display_name
  )
  VALUES (
    p_user_id,
    'admin',
    true,
    p_user_id,
    NULLIF(pg_catalog.btrim(p_display_name), '')
  );

  UPDATE public.admin_bootstrap_state AS abs
  SET status = 'completed',
      lock_token = NULL,
      locked_until = NULL,
      secret_hash_used = p_secret_hash,
      bootstrapped_user_id = p_user_id,
      completed_at = v_now
  WHERE abs.id = true;

  INSERT INTO public.admin_audit_logs (
    actor_user_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    ip_hash,
    user_agent,
    metadata
  )
  VALUES (
    p_user_id,
    'admin',
    'bootstrap.completed',
    'admin_users',
    p_user_id::text,
    p_ip_hash,
    p_user_agent,
    pg_catalog.jsonb_build_object('email_auto_confirmed_bootstrap', true)
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_complete_bootstrap(uuid, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_complete_bootstrap(uuid, uuid, text, text, text, text) TO service_role;

-- 5.5 Liberação segura / compensação em caso de falha parcial antes de concluir o bootstrap
CREATE OR REPLACE FUNCTION public.admin_release_bootstrap_lock(
  p_lock_token uuid,
  p_failure_reason text,
  p_ip_hash text,
  p_user_agent text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_state public.admin_bootstrap_state%ROWTYPE;
BEGIN
  SELECT abs.*
  INTO v_state
  FROM public.admin_bootstrap_state AS abs
  WHERE abs.id = true
  FOR UPDATE;

  IF NOT FOUND OR v_state.status <> 'in_progress' OR v_state.lock_token IS DISTINCT FROM p_lock_token THEN
    RETURN false;
  END IF;

  UPDATE public.admin_bootstrap_state AS abs
  SET status = 'pending',
      lock_token = NULL,
      locked_until = NULL,
      secret_hash_used = NULL
  WHERE abs.id = true;

  INSERT INTO public.admin_audit_logs (
    actor_user_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    ip_hash,
    user_agent,
    metadata
  )
  VALUES (
    NULL,
    NULL,
    'bootstrap.failed_compensated',
    'admin_bootstrap_state',
    'singleton',
    p_ip_hash,
    p_user_agent,
    pg_catalog.jsonb_build_object('reason', COALESCE(p_failure_reason, 'unknown'))
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_release_bootstrap_lock(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_release_bootstrap_lock(uuid, text, text, text) TO service_role;

-- 5.5B Quarentena explícita quando a compensação no Supabase Auth falhar (impede reabertura sobre conta órfã)
CREATE OR REPLACE FUNCTION public.admin_mark_bootstrap_compensation_failed(
  p_lock_token uuid,
  p_orphan_user_id uuid,
  p_failure_reason text,
  p_ip_hash text,
  p_user_agent text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_state public.admin_bootstrap_state%ROWTYPE;
BEGIN
  SELECT abs.*
  INTO v_state
  FROM public.admin_bootstrap_state AS abs
  WHERE abs.id = true
  FOR UPDATE;

  IF NOT FOUND OR v_state.status <> 'in_progress' OR v_state.lock_token IS DISTINCT FROM p_lock_token THEN
    RETURN false;
  END IF;

  UPDATE public.admin_bootstrap_state AS abs
  SET status = 'compensation_required',
      lock_token = NULL,
      locked_until = NULL,
      compensation_user_id = p_orphan_user_id
  WHERE abs.id = true;

  INSERT INTO public.admin_audit_logs (
    actor_user_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    ip_hash,
    user_agent,
    metadata
  )
  VALUES (
    NULL,
    NULL,
    'bootstrap.compensation_failed',
    'admin_bootstrap_state',
    'singleton',
    p_ip_hash,
    p_user_agent,
    pg_catalog.jsonb_build_object(
      'reason', COALESCE(p_failure_reason, 'unknown'),
      'orphan_user_id', p_orphan_user_id::text
    )
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_mark_bootstrap_compensation_failed(uuid, uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_mark_bootstrap_compensation_failed(uuid, uuid, text, text, text) TO service_role;

-- 5.6 Vinculação controlada de novo operador administrativo por um admin ativo
CREATE OR REPLACE FUNCTION public.admin_create_operator_link(
  p_actor_user_id uuid,
  p_target_user_id uuid,
  p_role text,
  p_display_name text,
  p_ip_hash text,
  p_user_agent text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF NOT private.has_admin_role(p_actor_user_id, ARRAY['admin']) THEN
    RAISE EXCEPTION 'ACTOR_NOT_AUTHORIZED' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.admin_users (
    user_id,
    role,
    is_active,
    granted_by,
    display_name
  )
  VALUES (
    p_target_user_id,
    p_role,
    true,
    p_actor_user_id,
    NULLIF(pg_catalog.btrim(p_display_name), '')
  );

  INSERT INTO public.admin_audit_logs (
    actor_user_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    ip_hash,
    user_agent,
    metadata
  )
  VALUES (
    p_actor_user_id,
    'admin',
    'admin_user.created',
    'admin_users',
    p_target_user_id::text,
    p_ip_hash,
    p_user_agent,
    pg_catalog.jsonb_build_object('assigned_role', p_role)
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_operator_link(uuid, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_operator_link(uuid, uuid, text, text, text, text) TO service_role;

-- 5.7 Atualização segura de operador (impede remover/rebaixar o último admin ativo)
CREATE OR REPLACE FUNCTION public.admin_update_operator(
  p_actor_user_id uuid,
  p_target_user_id uuid,
  p_new_role text,
  p_new_is_active boolean,
  p_display_name text,
  p_ip_hash text,
  p_user_agent text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_target public.admin_users%ROWTYPE;
  v_other_active_admins integer;
BEGIN
  IF NOT private.has_admin_role(p_actor_user_id, ARRAY['admin']) THEN
    RAISE EXCEPTION 'ACTOR_NOT_AUTHORIZED' USING ERRCODE = '42501';
  END IF;

  -- Serializa alterações simultâneas envolvendo administradores ativos em ordem determinística
  PERFORM 1
  FROM public.admin_users AS au
  WHERE au.role = 'admin'
    AND au.is_active = true
  ORDER BY au.user_id
  FOR UPDATE;

  SELECT au.*
  INTO v_target
  FROM public.admin_users AS au
  WHERE au.user_id = p_target_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'OPERATOR_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_target.role = 'admin' AND v_target.is_active = true AND (p_new_is_active = false OR p_new_role <> 'admin') THEN
    SELECT pg_catalog.count(*)::integer
    INTO v_other_active_admins
    FROM public.admin_users AS au
    WHERE au.role = 'admin'
      AND au.is_active = true
      AND au.user_id <> p_target_user_id;

    IF v_other_active_admins = 0 THEN
      RAISE EXCEPTION 'LAST_ACTIVE_ADMIN_PROTECTED' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  UPDATE public.admin_users AS au
  SET role = p_new_role,
      is_active = p_new_is_active,
      display_name = COALESCE(
        NULLIF(pg_catalog.btrim(p_display_name), ''),
        au.display_name
      )
  WHERE au.user_id = p_target_user_id;

  INSERT INTO public.admin_audit_logs (
    actor_user_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    ip_hash,
    user_agent,
    metadata
  )
  VALUES (
    p_actor_user_id,
    'admin',
    'admin_user.updated',
    'admin_users',
    p_target_user_id::text,
    p_ip_hash,
    p_user_agent,
    pg_catalog.jsonb_build_object(
      'previous_role', v_target.role,
      'new_role', p_new_role,
      'previous_is_active', v_target.is_active,
      'new_is_active', p_new_is_active
    )
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_operator(uuid, uuid, text, boolean, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_operator(uuid, uuid, text, boolean, text, text, text) TO service_role;
