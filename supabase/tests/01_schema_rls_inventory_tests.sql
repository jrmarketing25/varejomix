-- VarejoMix V2 — Suíte de Testes SQL (PostgreSQL descartável / ambiente controlado)
-- ATENÇÃO: NÃO executar em produção/HospedeAqui.
-- Este script pressupõe que as migrations 0001..0005 já foram aplicadas em um banco descartável
-- (seja na imagem oficial Supabase PostgreSQL ou com 00_bootstrap_disposable_supabase_stubs.sql).

BEGIN;

-- 0. Usuários e depósito de teste apenas no banco descartável
INSERT INTO auth.users (id, email)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'cliente-teste@local.invalid'),
  ('22222222-2222-2222-2222-222222222222', 'operador-ativo@local.invalid'),
  ('22222222-2222-2222-2222-222222222223', 'operador-inativo@local.invalid')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.admin_users (user_id, role, is_active, granted_by)
VALUES
  ('22222222-2222-2222-2222-222222222222', 'admin', true, '22222222-2222-2222-2222-222222222222'),
  ('22222222-2222-2222-2222-222222222223', 'catalog', false, '22222222-2222-2222-2222-222222222222')
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.inventory_locations (id, code, name, postal_code, is_default, is_active)
VALUES (
  '33333333-3333-3333-3333-333333333333',
  'TEST_CD',
  'Deposito Descartavel Teste',
  '01001000',
  true,
  true
)
ON CONFLICT (code) DO NOTHING;

-- 1. Teste de schema, categorias, marcas (ativa e inativa), produtos (published, draft, archived), variantes e imagens
INSERT INTO public.categories (id, name, slug, is_active, sort_order)
VALUES
  ('44444444-4444-4444-4444-444444444441', 'Categoria Teste Publica', 'cat-teste-pub', true, 1),
  ('44444444-4444-4444-4444-444444444442', 'Categoria Teste Inativa', 'cat-teste-ina', false, 2);

INSERT INTO public.brands (id, name, slug, is_active)
VALUES
  ('55555555-5555-5555-5555-555555555551', 'Marca Teste Ativa', 'marca-teste-ativa', true),
  ('55555555-5555-5555-5555-555555555552', 'Marca Teste Inativa', 'marca-teste-inativa', false);

INSERT INTO public.products (id, category_id, brand_id, name, slug, status)
VALUES
  ('66666666-6666-6666-6666-666666666661', '44444444-4444-4444-4444-444444444441', '55555555-5555-5555-5555-555555555551', 'Produto Publicado Teste', 'prod-pub-teste', 'published'),
  ('66666666-6666-6666-6666-666666666662', '44444444-4444-4444-4444-444444444441', '55555555-5555-5555-5555-555555555551', 'Produto Rascunho Teste', 'prod-draft-teste', 'draft'),
  ('66666666-6666-6666-6666-666666666663', '44444444-4444-4444-4444-444444444441', '55555555-5555-5555-5555-555555555552', 'Produto Marca Inativa Teste', 'prod-marca-ina-teste', 'published'),
  ('66666666-6666-6666-6666-666666666664', '44444444-4444-4444-4444-444444444441', '55555555-5555-5555-5555-555555555551', 'Produto Arquivado Teste', 'prod-arch-teste', 'archived'),
  ('66666666-6666-6666-6666-666666666665', '44444444-4444-4444-4444-444444444442', '55555555-5555-5555-5555-555555555551', 'Produto Categoria Inativa Teste', 'prod-cat-ina-teste', 'published');

INSERT INTO public.product_variants (
  id, product_id, sku, title, price_cents, promo_price_cents, cost_cents,
  weight_grams, height_cm, width_cm, length_cm, is_active
)
VALUES
  ('77777777-7777-7777-7777-777777777771', '66666666-6666-6666-6666-666666666661', 'SKU-TEST-001', 'Padrao', 10000, 8990, 4500, 500, 10, 15, 20, true),
  ('77777777-7777-7777-7777-777777777772', '66666666-6666-6666-6666-666666666662', 'SKU-TEST-002', 'Rascunho', 5000, NULL, 2000, 300, 5, 10, 10, true),
  ('77777777-7777-7777-7777-777777777773', '66666666-6666-6666-6666-666666666663', 'SKU-TEST-003', 'Marca Inativa', 7000, NULL, 3000, 400, 5, 10, 10, true),
  ('77777777-7777-7777-7777-777777777774', '66666666-6666-6666-6666-666666666664', 'SKU-TEST-004', 'Arquivado', 6000, NULL, 2500, 400, 5, 10, 10, true),
  ('77777777-7777-7777-7777-777777777775', '66666666-6666-6666-6666-666666666665', 'SKU-TEST-005', 'Cat Inativa', 6500, NULL, 2800, 400, 5, 10, 10, true);

INSERT INTO public.product_images (product_id, variant_id, storage_path, alt_text, position, is_primary)
VALUES
  ('66666666-6666-6666-6666-666666666661', NULL, 'catalog/test/main.webp', 'Imagem teste', 0, true),
  ('66666666-6666-6666-6666-666666666663', NULL, 'catalog/test/inactive-brand.webp', 'Imagem marca inativa', 0, true),
  ('66666666-6666-6666-6666-666666666664', NULL, 'catalog/test/archived.webp', 'Imagem arquivada', 0, true),
  ('66666666-6666-6666-6666-666666666665', NULL, 'catalog/test/inactive-cat.webp', 'Imagem categoria inativa', 0, true);

-- 2. Constraints monetárias, SKU/slug duplicados e múltiplas imagens principais
DO $$
BEGIN
  BEGIN
    INSERT INTO public.product_variants (
      product_id, sku, title, price_cents, promo_price_cents,
      weight_grams, height_cm, width_cm, length_cm
    ) VALUES (
      '66666666-6666-6666-6666-666666666661', 'SKU-INVALID-PROMO', 'Erro', 1000, 1500, 100, 1, 1, 1
    );
    RAISE EXCEPTION 'Esperado erro para promo_price_cents > price_cents';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.product_variants (
      product_id, sku, title, price_cents,
      weight_grams, height_cm, width_cm, length_cm
    ) VALUES (
      '66666666-6666-6666-6666-666666666661', 'SKU-TEST-001', 'Duplicado', 1000, 100, 1, 1, 1
    );
    RAISE EXCEPTION 'Esperado erro para SKU duplicado';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.products (category_id, name, slug, status)
    VALUES ('44444444-4444-4444-4444-444444444441', 'Outro', 'prod-pub-teste', 'draft');
    RAISE EXCEPTION 'Esperado erro para slug duplicado';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.product_images (product_id, storage_path, alt_text, position, is_primary)
    VALUES ('66666666-6666-6666-6666-666666666661', 'catalog/test/dup.webp', 'Duplicada', 1, true);
    RAISE EXCEPTION 'Esperado erro para segunda imagem principal';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;
END $$;

-- 3. Operações transacionais de estoque, idempotência, cancelamento, pagamento tardio e imutabilidade
DO $$
DECLARE
  v_entry record;
  v_entry_dup record;
  v_res1 record;
  v_res1_dup record;
  v_conf1 record;
  v_conf1_dup record;
  v_res2 record;
  v_cancel2 record;
  v_res3 record;
  v_expired_count integer;
  v_late_ok record;
  v_res4 record;
  v_res5 record;
  v_late_conflict record;
BEGIN
  -- Entrada de 3 unidades + idempotência
  SELECT * INTO v_entry FROM private.stock_entry(
    '77777777-7777-7777-7777-777777777771',
    '33333333-3333-3333-3333-333333333333',
    3, 'purchase', 'NF-TEST-1', 'idem-entry-1', 'Entrada inicial teste',
    '22222222-2222-2222-2222-222222222222'
  );
  ASSERT v_entry.physical_qty = 3 AND v_entry.applied = true;

  SELECT * INTO v_entry_dup FROM private.stock_entry(
    '77777777-7777-7777-7777-777777777771',
    '33333333-3333-3333-3333-333333333333',
    3, 'purchase', 'NF-TEST-1', 'idem-entry-1', 'Entrada inicial teste',
    '22222222-2222-2222-2222-222222222222'
  );
  ASSERT v_entry_dup.physical_qty = 3 AND v_entry_dup.applied = false;

  -- Reserva 1 unidade + idempotência + confirmação + confirmação duplicada
  SELECT * INTO v_res1 FROM private.reserve_stock(
    '77777777-7777-7777-7777-777777777771',
    '33333333-3333-3333-3333-333333333333',
    1, 900, 'order', 'ORD-TEST-1', 'idem-res-1'
  );
  ASSERT v_res1.available_qty = 2 AND v_res1.applied = true;

  SELECT * INTO v_res1_dup FROM private.reserve_stock(
    '77777777-7777-7777-7777-777777777771',
    '33333333-3333-3333-3333-333333333333',
    1, 900, 'order', 'ORD-TEST-1', 'idem-res-1'
  );
  ASSERT v_res1_dup.reservation_id = v_res1.reservation_id AND v_res1_dup.applied = false;

  SELECT * INTO v_conf1 FROM private.confirm_reservation(
    v_res1.reservation_id, 'MP-PAY-1', 'idem-conf-1'
  );
  ASSERT v_conf1.status = 'confirmed' AND v_conf1.physical_qty = 2 AND v_conf1.applied = true;

  SELECT * INTO v_conf1_dup FROM private.confirm_reservation(
    v_res1.reservation_id, 'MP-PAY-1', 'idem-conf-1'
  );
  ASSERT v_conf1_dup.status = 'confirmed' AND v_conf1_dup.physical_qty = 2 AND v_conf1_dup.applied = false;

  -- Reserva + cancelamento idempotente
  SELECT * INTO v_res2 FROM private.reserve_stock(
    '77777777-7777-7777-7777-777777777771',
    '33333333-3333-3333-3333-333333333333',
    1, 900, 'order', 'ORD-TEST-2', 'idem-res-2'
  );
  ASSERT v_res2.available_qty = 1;

  SELECT * INTO v_cancel2 FROM private.cancel_reservation(v_res2.reservation_id, 'Teste cancelamento');
  ASSERT v_cancel2.status = 'cancelled' AND v_cancel2.available_qty = 2 AND v_cancel2.released = true;

  SELECT * INTO v_cancel2 FROM private.cancel_reservation(v_res2.reservation_id, 'Teste cancelamento duplicado');
  ASSERT v_cancel2.status = 'cancelled' AND v_cancel2.available_qty = 2 AND v_cancel2.released = false;

  -- Expiração + pagamento tardio COM saldo
  SELECT * INTO v_res3 FROM private.reserve_stock(
    '77777777-7777-7777-7777-777777777771',
    '33333333-3333-3333-3333-333333333333',
    1, 60, 'order', 'ORD-TEST-3', 'idem-res-3'
  );
  UPDATE public.stock_reservations
  SET expires_at = now() - interval '5 minutes'
  WHERE id = v_res3.reservation_id;

  SELECT private.release_expired_reservations(10) INTO v_expired_count;
  ASSERT v_expired_count = 1;

  SELECT * INTO v_late_ok FROM private.confirm_reservation(
    v_res3.reservation_id, 'MP-PAY-LATE-OK', 'idem-conf-late-ok'
  );
  ASSERT v_late_ok.status = 'confirmed_after_expiry' AND v_late_ok.physical_qty = 1;

  -- Expiração + outro comprador leva última unidade + pagamento tardio gera conflito SEM saldo negativo
  SELECT * INTO v_res4 FROM private.reserve_stock(
    '77777777-7777-7777-7777-777777777771',
    '33333333-3333-3333-3333-333333333333',
    1, 60, 'order', 'ORD-TEST-4', 'idem-res-4'
  );
  UPDATE public.stock_reservations
  SET expires_at = now() - interval '5 minutes'
  WHERE id = v_res4.reservation_id;
  PERFORM private.release_expired_reservations(10);

  SELECT * INTO v_res5 FROM private.reserve_stock(
    '77777777-7777-7777-7777-777777777771',
    '33333333-3333-3333-3333-333333333333',
    1, 900, 'order', 'ORD-TEST-5', 'idem-res-5'
  );
  PERFORM private.confirm_reservation(v_res5.reservation_id, 'MP-PAY-5', 'idem-conf-5');

  SELECT * INTO v_late_conflict FROM private.confirm_reservation(
    v_res4.reservation_id, 'MP-PAY-LATE-CONFLICT', 'idem-conf-late-conflict'
  );
  ASSERT v_late_conflict.status = 'expired_payment_conflict' AND v_late_conflict.physical_qty = 0;

  -- Imutabilidade de stock_movements (UPDATE, DELETE e TRUNCATE bloqueados)
  BEGIN
    UPDATE public.stock_movements SET reason = 'Adulterado' WHERE id = v_entry.movement_id;
    RAISE EXCEPTION 'Esperado bloqueio de UPDATE em stock_movements';
  EXCEPTION WHEN raise_exception THEN
    NULL;
  END;

  BEGIN
    DELETE FROM public.stock_movements WHERE id = v_entry.movement_id;
    RAISE EXCEPTION 'Esperado bloqueio de DELETE em stock_movements';
  EXCEPTION WHEN raise_exception THEN
    NULL;
  END;

  BEGIN
    TRUNCATE TABLE public.stock_movements;
    RAISE EXCEPTION 'Esperado bloqueio de TRUNCATE em stock_movements';
  EXCEPTION WHEN raise_exception THEN
    NULL;
  END;
END $$;

-- Teste explícito de rollback após exceção (SAVEPOINT)
SAVEPOINT sp_rollback_test;
DO $$
DECLARE
  v_res record;
BEGIN
  PERFORM private.stock_entry(
    '77777777-7777-7777-7777-777777777771',
    '33333333-3333-3333-3333-333333333333',
    5, 'test', 'RB-1', 'idem-rb-entry', 'Teste rollback'
  );
  SELECT * INTO v_res FROM private.reserve_stock(
    '77777777-7777-7777-7777-777777777771',
    '33333333-3333-3333-3333-333333333333',
    2, 300, 'order', 'RB-ORD', 'idem-rb-res'
  );
  ASSERT v_res.available_qty = 3;
END $$;
ROLLBACK TO SAVEPOINT sp_rollback_test;

DO $$
DECLARE
  v_phys integer;
  v_resv integer;
BEGIN
  SELECT physical_qty, reserved_qty
  INTO v_phys, v_resv
  FROM public.inventory_balances
  WHERE variant_id = '77777777-7777-7777-7777-777777777771'
    AND location_id = '33333333-3333-3333-3333-333333333333';
  ASSERT v_phys = 0 AND v_resv = 0, 'Rollback deve restaurar integralmente saldo fisico e reservado';
END $$;

-- 3B. Verificação de hardening da view public.storefront_variants_v (Migration 0006)
DO $$
DECLARE
  v_reloptions text[];
  v_role text;
BEGIN
  SELECT c.reloptions
  INTO v_reloptions
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = 'storefront_variants_v';

  ASSERT v_reloptions IS NOT NULL AND 'security_invoker=true' = ANY (v_reloptions),
    'storefront_variants_v deve preservar security_invoker=true';

  ASSERT NOT has_table_privilege('public', 'public.storefront_variants_v', 'SELECT')
     AND NOT has_table_privilege('public', 'public.storefront_variants_v', 'INSERT')
     AND NOT has_table_privilege('public', 'public.storefront_variants_v', 'UPDATE')
     AND NOT has_table_privilege('public', 'public.storefront_variants_v', 'DELETE')
     AND NOT has_table_privilege('public', 'public.storefront_variants_v', 'TRUNCATE')
     AND NOT has_table_privilege('public', 'public.storefront_variants_v', 'REFERENCES')
     AND NOT has_table_privilege('public', 'public.storefront_variants_v', 'TRIGGER'),
    'PUBLIC não deve possuir privilégios em storefront_variants_v';

  FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    ASSERT has_table_privilege(v_role, 'public.storefront_variants_v', 'SELECT'),
      format('%s deve manter SELECT em storefront_variants_v', v_role);
    ASSERT NOT has_table_privilege(v_role, 'public.storefront_variants_v', 'INSERT')
       AND NOT has_table_privilege(v_role, 'public.storefront_variants_v', 'UPDATE')
       AND NOT has_table_privilege(v_role, 'public.storefront_variants_v', 'DELETE')
       AND NOT has_table_privilege(v_role, 'public.storefront_variants_v', 'TRUNCATE')
       AND NOT has_table_privilege(v_role, 'public.storefront_variants_v', 'REFERENCES')
       AND NOT has_table_privilege(v_role, 'public.storefront_variants_v', 'TRIGGER'),
      format('%s não pode possuir privilégios de escrita ou DDL/referência em storefront_variants_v', v_role);
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN
    ASSERT NOT has_table_privilege('authenticator', 'public.storefront_variants_v', 'INSERT')
       AND NOT has_table_privilege('authenticator', 'public.storefront_variants_v', 'UPDATE')
       AND NOT has_table_privilege('authenticator', 'public.storefront_variants_v', 'DELETE')
       AND NOT has_table_privilege('authenticator', 'public.storefront_variants_v', 'TRUNCATE'),
      'authenticator não pode herdar privilégios de escrita em storefront_variants_v';
  END IF;
END $$;

-- 4. Testes de permissões, storefront_variants_v e RLS para anon
SET LOCAL ROLE anon;

DO $$
DECLARE
  v_count integer;
  v_in_stock boolean;
  v_has_cost_col boolean;
BEGIN
  -- Somente produto publicado com categoria e marca ativas visível (bloqueia draft, archived, cat inativa, marca inativa)
  SELECT count(*) INTO v_count FROM public.products;
  ASSERT v_count = 1, 'anon deve enxergar apenas 1 produto published com categoria e marca ativas';

  SELECT count(*) INTO v_count FROM public.product_variants;
  ASSERT v_count = 1, 'anon deve enxergar apenas 1 variante vendavel';

  SELECT count(*) INTO v_count FROM public.product_images;
  ASSERT v_count = 1, 'anon deve enxergar apenas 1 imagem de produto publicado valido';

  SELECT count(*) INTO v_count FROM public.categories;
  ASSERT v_count = 1, 'anon deve enxergar apenas categoria ativa';

  SELECT count(*) INTO v_count FROM public.brands;
  ASSERT v_count = 1, 'anon deve enxergar apenas marca ativa';

  -- storefront_variants_v com security_invoker = true deve funcionar para anon sem cost_cents
  SELECT count(*), bool_or(in_stock) INTO v_count, v_in_stock FROM public.storefront_variants_v;
  ASSERT v_count = 1 AND v_in_stock = false, 'storefront_variants_v deve retornar 1 variante sem estoque após baixa total';

  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'storefront_variants_v'
      AND column_name = 'cost_cents'
  ) INTO v_has_cost_col;
  ASSERT v_has_cost_col = false, 'storefront_variants_v não pode conter coluna cost_cents';

  -- cost_cents deve falhar para anon na tabela base
  BEGIN
    EXECUTE 'SELECT cost_cents FROM public.product_variants LIMIT 1';
    RAISE EXCEPTION 'anon não pode ler cost_cents';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Escrita direta negada
  BEGIN
    INSERT INTO public.categories (name, slug) VALUES ('Hack', 'hack');
    RAISE EXCEPTION 'anon não pode inserir em categories';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.storefront_variants_v (sku, title) VALUES ('SKU-VIEW-HACK', 'Hack');
    RAISE EXCEPTION 'anon não pode inserir em storefront_variants_v';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    UPDATE public.storefront_variants_v SET title = 'Hack' WHERE sku = 'SKU-TEST-001';
    RAISE EXCEPTION 'anon não pode atualizar storefront_variants_v';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    DELETE FROM public.storefront_variants_v WHERE sku = 'SKU-TEST-001';
    RAISE EXCEPTION 'anon não pode deletar storefront_variants_v';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Tabela interna negada
  BEGIN
    EXECUTE 'SELECT count(*) FROM public.inventory_balances';
    RAISE EXCEPTION 'anon não pode ler inventory_balances';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Funções e schema private negados
  BEGIN
    PERFORM private.reserve_stock(
      '77777777-7777-7777-7777-777777777771',
      '33333333-3333-3333-3333-333333333333',
      1, 60, 'order', 'HACK', 'idem-hack'
    );
    RAISE EXCEPTION 'anon não pode executar private.reserve_stock';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    PERFORM private.has_admin_role('11111111-1111-1111-1111-111111111111', ARRAY['admin']);
    RAISE EXCEPTION 'anon não pode executar private.has_admin_role';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;

RESET ROLE;

-- 5. Testes sob authenticated (usuário comum vs operador ativo vs operador inativo)
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);

DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.storefront_variants_v;
  ASSERT v_count = 1, 'authenticated deve ler storefront_variants_v normalmente';

  -- Usuário comum vê zero linhas em admin_users (sem recursão RLS)
  SELECT count(*) INTO v_count FROM public.admin_users;
  ASSERT v_count = 0, 'authenticated sem vínculo admin não deve ver registros de admin_users';

  -- Escrita administrativa e autoatribuição bloqueadas
  BEGIN
    INSERT INTO public.admin_users (user_id, role)
    VALUES ('11111111-1111-1111-1111-111111111111', 'admin');
    RAISE EXCEPTION 'authenticated não pode inserir em admin_users';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    UPDATE public.products SET name = 'Adulterado' WHERE id = '66666666-6666-6666-6666-666666666661';
    RAISE EXCEPTION 'authenticated não pode atualizar products';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.storefront_variants_v (sku, title) VALUES ('SKU-VIEW-HACK-AUTH', 'Hack');
    RAISE EXCEPTION 'authenticated não pode inserir em storefront_variants_v';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    UPDATE public.storefront_variants_v SET title = 'Hack' WHERE sku = 'SKU-TEST-001';
    RAISE EXCEPTION 'authenticated não pode atualizar storefront_variants_v';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    DELETE FROM public.storefront_variants_v WHERE sku = 'SKU-TEST-001';
    RAISE EXCEPTION 'authenticated não pode deletar storefront_variants_v';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Acesso a cost_cents, stock_movements e private.has_admin_role bloqueado
  BEGIN
    EXECUTE 'SELECT cost_cents FROM public.product_variants LIMIT 1';
    RAISE EXCEPTION 'authenticated não pode ler cost_cents';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    EXECUTE 'SELECT count(*) FROM public.stock_movements';
    RAISE EXCEPTION 'authenticated comum não pode ler stock_movements';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    PERFORM private.has_admin_role('11111111-1111-1111-1111-111111111111', ARRAY['admin']);
    RAISE EXCEPTION 'authenticated não pode executar private.has_admin_role';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;

-- Operador ativo vê apenas o próprio registro
SELECT set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
SELECT set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);

DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.admin_users;
  ASSERT v_count = 1, 'operador ativo deve enxergar apenas seu próprio registro em admin_users';
END $$;

-- Operador inativo não vê registros em admin_users
SELECT set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222223', true);
SELECT set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222223"}', true);

DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.admin_users;
  ASSERT v_count = 0, 'operador inativo não deve enxergar registros em admin_users';
END $$;

RESET ROLE;

-- 6. Rollback limpo: desfaz todos os dados de teste sem sujar o banco descartável
ROLLBACK;
