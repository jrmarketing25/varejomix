-- VarejoMix V2 — Suíte de Testes de Segurança: Bootstrap Administrativo, Rate Limit e Auditoria
-- ATENÇÃO: NÃO executar em produção/HospedeAqui. Usar apenas em PostgreSQL descartável com migrations 0001..0007 aplicadas.

BEGIN;

-- Usuários fictícios apenas em memória transacional de teste (revertida pelo ROLLBACK ao final)
INSERT INTO auth.users (id, email)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'owner-bootstrap@local.invalid'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', 'operador-catalog@local.invalid'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', 'usuario-comum@local.invalid'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', 'admin-secundario@local.invalid')
ON CONFLICT (id) DO NOTHING;

-- 1. Teste de Rate Limiting persistente em banco
DO $$
DECLARE
  v_rl record;
  v_i integer;
BEGIN
  FOR v_i IN 1..5 LOOP
    SELECT * INTO v_rl FROM public.admin_check_rate_limit('admin_bootstrap', 'ip_test_hash_01', 5, 900);
    ASSERT v_rl.allowed = true AND v_rl.remaining = (5 - v_i) AND v_rl.retry_after_seconds = 0,
      format('Tentativa %s deveria ser permitida', v_i);
  END LOOP;

  SELECT * INTO v_rl FROM public.admin_check_rate_limit('admin_bootstrap', 'ip_test_hash_01', 5, 900);
  ASSERT v_rl.allowed = false AND v_rl.remaining = 0 AND v_rl.retry_after_seconds > 0,
    '6a tentativa deveria ser bloqueada pelo rate limit persistente';
END $$;

-- 2. Teste de falha parcial + compensação + conclusão do bootstrap + bloqueio de reabertura
DO $$
DECLARE
  v_claim record;
  v_claim_dup record;
  v_released boolean;
  v_completed boolean;
  v_log_id uuid;
  v_audit_cnt integer;
BEGIN
  -- Claim inicial bem-sucedido
  SELECT * INTO v_claim FROM public.admin_claim_bootstrap('hash_secret_1', 60);
  ASSERT v_claim.claimed = true AND v_claim.reason = 'claimed' AND v_claim.lock_token IS NOT NULL,
    'Primeiro claim deve obter lock';

  -- Segundo claim simultâneo antes de liberar deve falhar (in_progress)
  SELECT * INTO v_claim_dup FROM public.admin_claim_bootstrap('hash_secret_1', 60);
  ASSERT v_claim_dup.claimed = false AND v_claim_dup.reason = 'in_progress' AND v_claim_dup.lock_token IS NULL,
    'Claim concorrente deve ser bloqueado enquanto lock ativo';

  -- Simula falha intermediária no Auth e executa compensação
  SELECT public.admin_release_bootstrap_lock(v_claim.lock_token, 'auth_create_failed', 'ip1', 'ua-test') INTO v_released;
  ASSERT v_released = true, 'Compensação deve liberar lock pendente';

  -- Simula processo travado com lease expirado -> novo claim deve recuperar com segurança
  SELECT * INTO v_claim FROM public.admin_claim_bootstrap('hash_secret_expired', 60);
  ASSERT v_claim.claimed = true;
  UPDATE public.admin_bootstrap_state
  SET locked_until = now() - interval '5 seconds'
  WHERE id = true;
  SELECT * INTO v_claim FROM public.admin_claim_bootstrap('hash_secret_reclaimed', 60);
  ASSERT v_claim.claimed = true AND v_claim.reason = 'claimed',
    'Claim após expiração de lease deve recuperar lock pendente';

  -- Simula falha na compensação Auth -> quarentena permanente (compensation_required) bloqueia novo claim
  SELECT public.admin_mark_bootstrap_compensation_failed(
    v_claim.lock_token,
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',
    'auth_delete_failed',
    'ip1',
    'ua-test'
  ) INTO v_released;
  ASSERT v_released = true, 'Quarentena de compensação deve ser registrada';

  SELECT * INTO v_claim_dup FROM public.admin_claim_bootstrap('hash_secret_after_quarantine', 60);
  ASSERT v_claim_dup.claimed = false AND v_claim_dup.reason = 'compensation_required',
    'Bootstrap em compensation_required deve permanecer bloqueado';

  -- Reseta estado apenas neste bloco de teste para testar o caminho feliz completo em seguida
  UPDATE public.admin_bootstrap_state
  SET status = 'pending', lock_token = NULL, locked_until = NULL, compensation_user_id = NULL
  WHERE id = true;

  -- Confirma nenhum admin órfão após compensação
  ASSERT (SELECT count(*) FROM public.admin_users) = 0, 'Nenhum admin órfão após falha parcial';

  -- Novo claim após compensação deve funcionar e concluir com sucesso
  SELECT * INTO v_claim FROM public.admin_claim_bootstrap('hash_secret_1', 60);
  ASSERT v_claim.claimed = true AND v_claim.lock_token IS NOT NULL, 'Claim após compensação deve funcionar';

  SELECT public.admin_complete_bootstrap(
    v_claim.lock_token,
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',
    'Proprietário Teste',
    'hash_secret_1',
    'ip1',
    'ua-test'
  ) INTO v_completed;
  ASSERT v_completed = true, 'Bootstrap deve concluir com sucesso';

  -- Tentativa após bootstrap concluído deve ser bloqueada
  SELECT * INTO v_claim_dup FROM public.admin_claim_bootstrap('hash_secret_1', 60);
  ASSERT v_claim_dup.claimed = false AND v_claim_dup.reason = 'already_completed',
    'Bootstrap após conclusão deve permanecer bloqueado';

  -- Quarentena não pode sobrescrever bootstrap concluído
  SELECT public.admin_mark_bootstrap_compensation_failed(
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'::uuid,
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'::uuid,
    'forged',
    'ip-x',
    'ua-x'
  ) INTO v_released;
  ASSERT v_released = false, 'Quarentena nunca pode sobrescrever estado completed';

  -- Registra evento adicional de auditoria e confirma imutabilidade append-only
  SELECT public.admin_record_audit_log(
    NULL, NULL, 'bootstrap.rejected_secret', 'admin_bootstrap_state', 'singleton', 'ip2', 'ua-test', '{}'::jsonb
  ) INTO v_log_id;
  ASSERT v_log_id IS NOT NULL;

  SELECT count(*) INTO v_audit_cnt FROM public.admin_audit_logs;
  ASSERT v_audit_cnt >= 3, 'Trilha de auditoria deve conter eventos registrados';

  BEGIN
    UPDATE public.admin_audit_logs SET action = 'adulterado' WHERE id = v_log_id;
    RAISE EXCEPTION 'Esperado bloqueio de UPDATE em admin_audit_logs';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    DELETE FROM public.admin_audit_logs WHERE id = v_log_id;
    RAISE EXCEPTION 'Esperado bloqueio de DELETE em admin_audit_logs';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    TRUNCATE TABLE public.admin_audit_logs;
    RAISE EXCEPTION 'Esperado bloqueio de TRUNCATE em admin_audit_logs';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;

-- 3. Teste de gestão de operadores + proteção do último admin ativo + não-reabertura
DO $$
DECLARE
  v_ok boolean;
  v_reopen record;
BEGIN
  -- Operador comum NÃO pode criar vínculo administrativo
  BEGIN
    PERFORM public.admin_create_operator_link(
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3',
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2',
      'catalog',
      'Tentativa Invasao',
      'ip3',
      'ua-test'
    );
    RAISE EXCEPTION 'Usuário comum não pode criar operador';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Proprietário admin cria operador catalog
  SELECT public.admin_create_operator_link(
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2',
    'catalog',
    'Operador Catalogo',
    'ip1',
    'ua-test'
  ) INTO v_ok;
  ASSERT v_ok = true;

  -- Proteção contra desativação ou rebaixamento do último admin ativo
  BEGIN
    PERFORM public.admin_update_operator(
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',
      'admin',
      false,
      NULL,
      'ip1',
      'ua-test'
    );
    RAISE EXCEPTION 'Não pode desativar o último admin ativo';
  EXCEPTION WHEN raise_exception THEN
    ASSERT SQLERRM LIKE '%LAST_ACTIVE_ADMIN_PROTECTED%';
  END;

  BEGIN
    PERFORM public.admin_update_operator(
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',
      'catalog',
      true,
      NULL,
      'ip1',
      'ua-test'
    );
    RAISE EXCEPTION 'Não pode rebaixar o último admin ativo';
  EXCEPTION WHEN raise_exception THEN
    ASSERT SQLERRM LIKE '%LAST_ACTIVE_ADMIN_PROTECTED%';
  END;

  -- Ao adicionar um segundo admin ativo, o primeiro pode ser desativado e bootstrap continua fechado
  SELECT public.admin_create_operator_link(
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4',
    'admin',
    'Segundo Admin',
    'ip1',
    'ua-test'
  ) INTO v_ok;
  ASSERT v_ok = true;

  SELECT public.admin_update_operator(
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',
    'admin',
    false,
    NULL,
    'ip4',
    'ua-test'
  ) INTO v_ok;
  ASSERT v_ok = true;

  -- Bootstrap nunca reabre mesmo se todos os admins forem desativados manualmente
  UPDATE public.admin_users SET is_active = false;
  SELECT * INTO v_reopen FROM public.admin_claim_bootstrap('hash_secret_1', 60);
  ASSERT v_reopen.claimed = false AND v_reopen.reason = 'already_completed',
    'Bootstrap nunca deve reabrir automaticamente';
END $$;

-- 4. Bloqueios de anon e authenticated nas novas tabelas, funções e usuário inativo
SET LOCAL ROLE anon;
DO $$
BEGIN
  BEGIN
    EXECUTE 'SELECT count(*) FROM public.admin_bootstrap_state';
    RAISE EXCEPTION 'anon não pode ler admin_bootstrap_state';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    EXECUTE 'SELECT count(*) FROM public.auth_rate_limits';
    RAISE EXCEPTION 'anon não pode ler auth_rate_limits';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    EXECUTE 'SELECT count(*) FROM public.admin_audit_logs';
    RAISE EXCEPTION 'anon não pode ler admin_audit_logs';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    PERFORM public.admin_claim_bootstrap('x', 60);
    RAISE EXCEPTION 'anon não pode chamar admin_claim_bootstrap';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    PERFORM public.admin_mark_bootstrap_compensation_failed(
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'::uuid,
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'::uuid,
      'hack',
      'ip',
      'ua'
    );
    RAISE EXCEPTION 'anon não pode chamar admin_mark_bootstrap_compensation_failed';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;
RESET ROLE;

SET LOCAL ROLE authenticated;
-- Simula administrador inativo (aaaaaaaa-...-1 foi desativado na etapa 3)
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', true);
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1"}', true);
DO $$
DECLARE
  v_cnt integer;
BEGIN
  SELECT count(*) INTO v_cnt FROM public.admin_users;
  ASSERT v_cnt = 0, 'Administrador inativo não pode enxergar vínculo ativo em admin_users';

  BEGIN
    PERFORM public.admin_update_operator(
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',
      'admin',
      true,
      NULL,
      'ip',
      'ua'
    );
    RAISE EXCEPTION 'authenticated não pode executar admin_update_operator';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    UPDATE public.admin_users SET is_active = true WHERE user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1';
    RAISE EXCEPTION 'authenticated não pode reativar a si mesmo em admin_users';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;
RESET ROLE;

ROLLBACK;
