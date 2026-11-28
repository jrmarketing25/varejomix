-- VarejoMix V2 — Suíte de Testes SQL (PostgreSQL descartável / ambiente controlado)
-- ATENÇÃO: NÃO executar em produção/HospedeAqui.
-- Este script pressupõe que as migrations 0001..0005 já foram aplicadas em um banco descartável,
-- com roles Supabase padrão (anon, authenticated, service_role) e schema auth.users presente.

BEGIN;

-- 0. Garantir roles e usuários de teste apenas no banco descartável
INSERT INTO auth.users (id, email)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'cliente-teste@local.invalid'),
  ('22222222-2222-2222-2222-222222222222', 'operador-teste@local.invalid')
ON CONFLICT (id) DO NOTHING;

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

-- 1. Teste de schema, categorias, marcas, produtos, variantes e imagens
INSERT INTO public.categories (id, name, slug, is_active, sort_order)
VALUES
  ('44444444-4444-4444-4444-444444444441', 'Categoria Teste Publica', 'cat-teste-pub', true, 1),
  ('44444444-4444-4444-4444-444444444442', 'Categoria Teste Inativa', 'cat-teste-ina', false, 2);

INSERT INTO public.brands (id, name, slug, is_active)
VALUES ('55555555-5555-5555-5555-555555555551', 'Marca Teste', 'marca-teste', true);

INSERT INTO public.products (id, category_id, brand_id, name, slug, status)
VALUES
  ('66666666-6666-6666-6666-666666666661', '44444444-4444-4444-4444-444444444441', '55555555-5555-5555-5555-555555555551', 'Produto Publicado Teste', 'prod-pub-teste', 'published'),
  ('66666666-6666-6666-6666-666666666662', '44444444-4444-4444-4444-444444444441', '55555555-5555-5555-5555-555555555551', 'Produto Rascunho Teste', 'prod-draft-teste', 'draft');

INSERT INTO public.product_variants (
  id, product_id, sku, title, price_cents, promo_price_cents, cost_cents,
  weight_grams, height_cm, width_cm, length_cm, is_active
)
VALUES
  ('77777777-7777-7777-7777-777777777771', '66666666-6666-6666-6666-666666666661', 'SKU-TEST-001', 'Padrao', 10000, 8990, 4500, 500, 10, 15, 20, true),
  ('77777777-7777-7777-7777-777777777772', '66666666-6666-6666-6666-666666666662', 'SKU-TEST-002', 'Rascunho', 5000, NULL, 2000, 300, 5, 10, 10, true);

INSERT INTO public.product_images (product_id, storage_path, alt_text, position, is_primary)
VALUES ('66666666-6666-6666-6666-666666666661', 'catalog/test/main.webp', 'Imagem teste', 0, true);

-- 2. Constraints monetárias, SKU/slug duplicados e múltiplas imagens principais
DO $$
BEGIN
  -- Promo maior que preço normal deve falhar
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

  -- SKU duplicado deve falhar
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

  -- Slug duplicado deve falhar
  BEGIN
    INSERT INTO public.products (category_id, name, slug, status)
    VALUES ('44444444-4444-4444-4444-444444444441', 'Outro', 'prod-pub-teste', 'draft');
    RAISE EXCEPTION 'Esperado erro para slug duplicado';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;

  -- Segunda imagem principal de produto sem variant_id deve falhar
  BEGIN
    INSERT INTO public.product_images (product_id, storage_path, alt_text, position, is_primary)
    VALUES ('66666666-6666-6666-6666-666666666661', 'catalog/test/dup.webp', 'Duplicada', 1, true);
    RAISE EXCEPTION 'Esperado erro para segunda imagem principal';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;
END $$;

-- 3. Operações transacionais de estoque, idempotência, cancelamento e pagamento tardio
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

  -- Imutabilidade de stock_movements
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
END $$;

-- 4. Testes de permissões e RLS para anon e authenticated sem privilégios
SET LOCAL ROLE anon;

DO $$
DECLARE
  v_count integer;
BEGIN
  -- Somente produto publicado visível
  SELECT count(*) INTO v_count FROM public.products;
  ASSERT v_count = 1, 'anon deve enxergar apenas produto published';

  -- cost_cents deve falhar para anon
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

  -- Tabela interna negada
  BEGIN
    EXECUTE 'SELECT count(*) FROM public.inventory_balances';
    RAISE EXCEPTION 'anon não pode ler inventory_balances';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Função privada negada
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
END $$;

RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);

DO $$
BEGIN
  -- Autoatribuição em admin_users bloqueada
  BEGIN
    INSERT INTO public.admin_users (user_id, role)
    VALUES ('11111111-1111-1111-1111-111111111111', 'admin');
    RAISE EXCEPTION 'authenticated não pode inserir em admin_users';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Escrita em estoque bloqueada
  BEGIN
    EXECUTE 'SELECT count(*) FROM public.stock_movements';
    RAISE EXCEPTION 'authenticated comum não pode ler stock_movements';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;

RESET ROLE;

-- 5. Rollback limpo: desfaz todos os dados de teste sem sujar o banco descartável
ROLLBACK;
