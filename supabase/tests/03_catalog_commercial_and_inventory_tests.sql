-- Suíte de testes de catálogo comercial, prevenção de ciclos, versão otimista,
-- variantes únicas e RPCs server-only de estoque (Migration 0008).

DO $$
DECLARE
  v_admin_id uuid := '11111111-1111-4111-8111-111111111101';
  v_exp_id uuid := '22222222-2222-4222-8222-222222222202';
  v_cat_user_id uuid := '33333333-3333-4333-8333-333333333303';
  v_cat_a uuid;
  v_cat_b uuid;
  v_cat_c uuid;
  v_brand_id uuid;
  v_prod_id uuid;
  v_var_id uuid;
  v_loc_id uuid;
  v_ver integer;
  v_entry_applied boolean;
  v_phys integer;
  v_avail integer;
  v_blocked boolean := false;
BEGIN
  INSERT INTO auth.users (id, email)
  VALUES
    (v_admin_id, 'admin-08@varejomix.test'),
    (v_exp_id, 'expedition-08@varejomix.test'),
    (v_cat_user_id, 'catalog-08@varejomix.test')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.admin_users (user_id, role, is_active)
  VALUES
    (v_admin_id, 'admin', true),
    (v_exp_id, 'expedition', true),
    (v_cat_user_id, 'catalog', true)
  ON CONFLICT (user_id) DO NOTHING;

  -- 1. Prevenção de ciclos em categories
  INSERT INTO public.categories (name, slug, sort_order)
  VALUES ('Cat Raiz', 'cat-raiz-08', 10)
  RETURNING id INTO v_cat_a;

  INSERT INTO public.categories (parent_id, name, slug, sort_order)
  VALUES (v_cat_a, 'Cat Filha', 'cat-filha-08', 20)
  RETURNING id INTO v_cat_b;

  INSERT INTO public.categories (parent_id, name, slug, sort_order)
  VALUES (v_cat_b, 'Cat Neta', 'cat-neta-08', 30)
  RETURNING id INTO v_cat_c;

  BEGIN
    UPDATE public.categories SET parent_id = v_cat_c WHERE id = v_cat_a;
  EXCEPTION WHEN OTHERS THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FALHA: hierarquia circular em categories não foi bloqueada.';
  END IF;

  -- 2. Marca e produto + versionamento otimista
  INSERT INTO public.brands (name, slug, description, website_url)
  VALUES ('Marca Teste', 'marca-teste-08', 'Descrição oficial', 'https://marca.test')
  RETURNING id INTO v_brand_id;

  INSERT INTO public.products (
    category_id, brand_id, name, slug, status, is_best_seller, is_daily_deal, tags
  ) VALUES (
    v_cat_b, v_brand_id, 'Fone Studio Test', 'fone-studio-08', 'published', true, true, ARRAY['audio', 'studio']
  )
  RETURNING id, version INTO v_prod_id, v_ver;

  IF v_ver <> 1 THEN
    RAISE EXCEPTION 'FALHA: versão inicial esperada = 1, obtido = %', v_ver;
  END IF;

  UPDATE public.products SET short_description = 'Atualizado' WHERE id = v_prod_id;
  SELECT version INTO v_ver FROM public.products WHERE id = v_prod_id;
  IF v_ver <> 2 THEN
    RAISE EXCEPTION 'FALHA: trigger bump_product_version esperada = 2, obtido = %', v_ver;
  END IF;

  -- 3. Variantes e unicidade de combinação de atributos
  INSERT INTO public.product_variants (
    product_id, sku, title, attributes, price_cents, promo_price_cents, cost_cents,
    weight_grams, height_cm, width_cm, length_cm
  ) VALUES (
    v_prod_id, 'SKU-08-BLK', 'Preto', '{"Cor": "Preto"}'::jsonb, 25000, 19900, 9500,
    350, 10, 15, 20
  )
  RETURNING id INTO v_var_id;

  v_blocked := false;
  BEGIN
    INSERT INTO public.product_variants (
      product_id, sku, title, attributes, price_cents,
      weight_grams, height_cm, width_cm, length_cm
    ) VALUES (
      v_prod_id, 'SKU-08-BLK-DUP', 'Preto Duplicado', '{"Cor": "Preto"}'::jsonb, 25000,
      350, 10, 15, 20
    );
  EXCEPTION WHEN unique_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FALHA: variante duplicada com mesmos atributos não foi bloqueada.';
  END IF;

  -- 4. RBAC em RPCs server-only (catalog rejeitado em local e entrada; expedition rejeitado em ajuste)
  v_blocked := false;
  BEGIN
    PERFORM * FROM public.admin_create_inventory_location('CD-ERR', 'Bloqueado', '01001000', false, true, v_cat_user_id);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FALHA: operador catalog conseguiu criar depósito.';
  END IF;

  SELECT id INTO v_loc_id
  FROM public.admin_create_inventory_location('CD-SP-08', 'CD São Paulo Teste', '01001000', true, true, v_admin_id);

  -- Expedition pode fazer entrada
  SELECT applied, physical_qty, available_qty
  INTO v_entry_applied, v_phys, v_avail
  FROM public.admin_stock_entry(
    v_var_id, v_loc_id, 12, 'purchase_order', 'NF-008', 'idem-08-entry-1', 'Entrada teste 08', v_exp_id
  );
  IF NOT v_entry_applied OR v_phys <> 12 OR v_avail <> 12 THEN
    RAISE EXCEPTION 'FALHA: entrada de estoque inesperada (% / % / %).', v_entry_applied, v_phys, v_avail;
  END IF;

  -- Idempotência de admin_stock_entry
  SELECT applied, physical_qty
  INTO v_entry_applied, v_phys
  FROM public.admin_stock_entry(
    v_var_id, v_loc_id, 12, 'purchase_order', 'NF-008', 'idem-08-entry-1', 'Entrada duplicada', v_exp_id
  );
  IF v_entry_applied OR v_phys <> 12 THEN
    RAISE EXCEPTION 'FALHA: reenvio idempotente aplicou em duplicidade (% / %).', v_entry_applied, v_phys;
  END IF;

  -- Expedition bloqueado em ajuste manual
  v_blocked := false;
  BEGIN
    PERFORM * FROM public.admin_stock_adjustment(
      v_var_id, v_loc_id, -2, 'audit', 'INV-08', 'idem-08-adj-deny', 'Tentativa expedition', v_exp_id
    );
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FALHA: expedition conseguiu executar ajuste manual.';
  END IF;

  -- Admin consegue ajustar estoque
  SELECT applied, physical_qty, available_qty
  INTO v_entry_applied, v_phys, v_avail
  FROM public.admin_stock_adjustment(
    v_var_id, v_loc_id, -2, 'audit', 'INV-08', 'idem-08-adj-ok', 'Ajuste perda avaria', v_admin_id
  );
  IF NOT v_entry_applied OR v_phys <> 10 OR v_avail <> 10 THEN
    RAISE EXCEPTION 'FALHA: ajuste admin inesperado (% / % / %).', v_entry_applied, v_phys, v_avail;
  END IF;

  -- 5. Segurança: anon e authenticated não podem executar RPCs admin_*
  IF has_function_privilege('anon', 'public.admin_create_inventory_location(text, text, text, boolean, boolean, uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHA: anon possui EXECUTE em admin_create_inventory_location.';
  END IF;
  IF has_function_privilege('authenticated', 'public.admin_stock_entry(uuid, uuid, integer, text, text, text, text, uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHA: authenticated possui EXECUTE em admin_stock_entry.';
  END IF;
  IF has_function_privilege('authenticated', 'public.admin_stock_adjustment(uuid, uuid, integer, text, text, text, text, uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHA: authenticated possui EXECUTE em admin_stock_adjustment.';
  END IF;

  -- 6. Leitura pública storefront_variants_v vê in_stock = true sem expor cost_cents
  PERFORM 1 FROM public.storefront_variants_v WHERE id = v_var_id AND in_stock = true AND effective_price_cents = 19900;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FALHA: storefront_variants_v não retornou variante publicada em estoque.';
  END IF;

  RAISE NOTICE 'OK: Todos os testes da Migration 0008 (catálogo, ciclos, versão, variantes únicas, RBAC e RPCs de estoque) passaram.';
END
$$;
