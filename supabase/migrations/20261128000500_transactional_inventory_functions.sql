-- VarejoMix V2 — Migration 0005: Funções transacionais isoladas de estoque (schema private)
-- Todas as funções executam em transação atômica, com SET search_path = pg_catalog,
-- bloqueio FOR UPDATE, locks de idempotência e EXECUTE revogado de PUBLIC, anon e authenticated.
-- Executar sob `psql --single-transaction -v ON_ERROR_STOP=1`.

-- 1. Entrada auditável de estoque
CREATE OR REPLACE FUNCTION private.stock_entry(
  p_variant_id uuid,
  p_location_id uuid,
  p_quantity integer,
  p_reference_type text,
  p_reference_id text,
  p_idempotency_key text,
  p_reason text,
  p_actor_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
  movement_id uuid,
  physical_qty integer,
  reserved_qty integer,
  available_qty integer,
  applied boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_existing public.stock_movements%ROWTYPE;
  v_balance public.inventory_balances%ROWTYPE;
  v_before integer;
  v_after integer;
  v_movement_id uuid;
BEGIN
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Quantidade de entrada deve ser maior que zero.';
  END IF;

  IF p_idempotency_key IS NULL OR pg_catalog.length(trim(p_idempotency_key)) < 3 THEN
    RAISE EXCEPTION 'Chave de idempotência obrigatória para entrada de estoque.';
  END IF;

  IF p_reason IS NULL OR pg_catalog.length(trim(p_reason)) < 3 THEN
    RAISE EXCEPTION 'Motivo obrigatório para entrada de estoque.';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('vmx:stock_entry:' || p_idempotency_key, 0)
  );

  SELECT *
  INTO v_existing
  FROM public.stock_movements AS sm
  WHERE sm.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    SELECT *
    INTO v_balance
    FROM public.inventory_balances AS ib
    WHERE ib.variant_id = v_existing.variant_id
      AND ib.location_id = v_existing.location_id;

    RETURN QUERY SELECT
      v_existing.id,
      v_balance.physical_qty,
      v_balance.reserved_qty,
      v_balance.available_qty,
      false;
    RETURN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.product_variants WHERE id = p_variant_id AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'Variante % inexistente ou arquivada.', p_variant_id;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.inventory_locations WHERE id = p_location_id AND is_active = true) THEN
    RAISE EXCEPTION 'Local de estoque % inexistente ou inativo.', p_location_id;
  END IF;

  INSERT INTO public.inventory_balances (variant_id, location_id, physical_qty, reserved_qty)
  VALUES (p_variant_id, p_location_id, 0, 0)
  ON CONFLICT (variant_id, location_id) DO NOTHING;

  SELECT *
  INTO v_balance
  FROM public.inventory_balances AS ib
  WHERE ib.variant_id = p_variant_id
    AND ib.location_id = p_location_id
  FOR UPDATE;

  v_before := v_balance.physical_qty;
  v_after := v_before + p_quantity;

  UPDATE public.inventory_balances AS ib
  SET physical_qty = v_after
  WHERE ib.id = v_balance.id
  RETURNING * INTO v_balance;

  INSERT INTO public.stock_movements (
    variant_id,
    location_id,
    movement_type,
    quantity_delta,
    physical_qty_before,
    physical_qty_after,
    reference_type,
    reference_id,
    idempotency_key,
    reason,
    actor_user_id
  ) VALUES (
    p_variant_id,
    p_location_id,
    'entry',
    p_quantity,
    v_before,
    v_after,
    p_reference_type,
    p_reference_id,
    p_idempotency_key,
    p_reason,
    p_actor_user_id
  )
  RETURNING id INTO v_movement_id;

  RETURN QUERY SELECT
    v_movement_id,
    v_balance.physical_qty,
    v_balance.reserved_qty,
    v_balance.available_qty,
    true;
END;
$$;

-- 2. Ajuste auditável com justificativa obrigatória
CREATE OR REPLACE FUNCTION private.stock_adjustment(
  p_variant_id uuid,
  p_location_id uuid,
  p_quantity_delta integer,
  p_reference_type text,
  p_reference_id text,
  p_idempotency_key text,
  p_reason text,
  p_actor_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
  movement_id uuid,
  physical_qty integer,
  reserved_qty integer,
  available_qty integer,
  applied boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_existing public.stock_movements%ROWTYPE;
  v_balance public.inventory_balances%ROWTYPE;
  v_before integer;
  v_after integer;
  v_movement_id uuid;
BEGIN
  IF p_quantity_delta IS NULL OR p_quantity_delta = 0 THEN
    RAISE EXCEPTION 'Delta de ajuste deve ser diferente de zero.';
  END IF;

  IF p_idempotency_key IS NULL OR pg_catalog.length(trim(p_idempotency_key)) < 3 THEN
    RAISE EXCEPTION 'Chave de idempotência obrigatória para ajuste.';
  END IF;

  IF p_reason IS NULL OR pg_catalog.length(trim(p_reason)) < 5 THEN
    RAISE EXCEPTION 'Justificativa detalhada obrigatória para ajuste de estoque.';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('vmx:stock_adjustment:' || p_idempotency_key, 0)
  );

  SELECT *
  INTO v_existing
  FROM public.stock_movements AS sm
  WHERE sm.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    SELECT *
    INTO v_balance
    FROM public.inventory_balances AS ib
    WHERE ib.variant_id = v_existing.variant_id
      AND ib.location_id = v_existing.location_id;

    RETURN QUERY SELECT
      v_existing.id,
      v_balance.physical_qty,
      v_balance.reserved_qty,
      v_balance.available_qty,
      false;
    RETURN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.product_variants WHERE id = p_variant_id AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'Variante % inexistente ou arquivada.', p_variant_id;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.inventory_locations WHERE id = p_location_id AND is_active = true) THEN
    RAISE EXCEPTION 'Local de estoque % inexistente ou inativo.', p_location_id;
  END IF;

  SELECT *
  INTO v_balance
  FROM public.inventory_balances AS ib
  WHERE ib.variant_id = p_variant_id
    AND ib.location_id = p_location_id
  FOR UPDATE;

  IF NOT FOUND THEN
    IF p_quantity_delta < 0 THEN
      RAISE EXCEPTION 'Saldo inexistente para ajuste negativo.';
    END IF;

    INSERT INTO public.inventory_balances (variant_id, location_id, physical_qty, reserved_qty)
    VALUES (p_variant_id, p_location_id, 0, 0)
    ON CONFLICT (variant_id, location_id) DO NOTHING;

    SELECT *
    INTO v_balance
    FROM public.inventory_balances AS ib
    WHERE ib.variant_id = p_variant_id
      AND ib.location_id = p_location_id
    FOR UPDATE;
  END IF;

  v_before := v_balance.physical_qty;
  v_after := v_before + p_quantity_delta;

  IF v_after < 0 THEN
    RAISE EXCEPTION 'Ajuste resultaria em saldo físico negativo (%).', v_after;
  END IF;

  IF v_after < v_balance.reserved_qty THEN
    RAISE EXCEPTION 'Saldo físico (%) não pode ficar abaixo do reservado (%).', v_after, v_balance.reserved_qty;
  END IF;

  UPDATE public.inventory_balances AS ib
  SET physical_qty = v_after
  WHERE ib.id = v_balance.id
  RETURNING * INTO v_balance;

  INSERT INTO public.stock_movements (
    variant_id,
    location_id,
    movement_type,
    quantity_delta,
    physical_qty_before,
    physical_qty_after,
    reference_type,
    reference_id,
    idempotency_key,
    reason,
    actor_user_id
  ) VALUES (
    p_variant_id,
    p_location_id,
    'adjustment',
    p_quantity_delta,
    v_before,
    v_after,
    p_reference_type,
    p_reference_id,
    p_idempotency_key,
    p_reason,
    p_actor_user_id
  )
  RETURNING id INTO v_movement_id;

  RETURN QUERY SELECT
    v_movement_id,
    v_balance.physical_qty,
    v_balance.reserved_qty,
    v_balance.available_qty,
    true;
END;
$$;

-- 3. Reserva atômica com TTL e prevenção de overselling
CREATE OR REPLACE FUNCTION private.reserve_stock(
  p_variant_id uuid,
  p_location_id uuid,
  p_quantity integer,
  p_ttl_seconds integer,
  p_reference_type text,
  p_reference_id text,
  p_idempotency_key text,
  p_actor_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
  reservation_id uuid,
  status text,
  expires_at timestamptz,
  available_qty integer,
  applied boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_existing public.stock_reservations%ROWTYPE;
  v_balance public.inventory_balances%ROWTYPE;
  v_expires_at timestamptz;
  v_reservation_id uuid;
BEGIN
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Quantidade de reserva deve ser maior que zero.';
  END IF;

  IF p_ttl_seconds IS NULL OR p_ttl_seconds < 60 OR p_ttl_seconds > 86400 THEN
    RAISE EXCEPTION 'TTL da reserva deve estar entre 60 e 86400 segundos.';
  END IF;

  IF p_idempotency_key IS NULL OR pg_catalog.length(trim(p_idempotency_key)) < 3 THEN
    RAISE EXCEPTION 'Chave de idempotência obrigatória para reserva.';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('vmx:reserve_stock:' || p_idempotency_key, 0)
  );

  SELECT *
  INTO v_existing
  FROM public.stock_reservations AS sr
  WHERE sr.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    SELECT *
    INTO v_balance
    FROM public.inventory_balances AS ib
    WHERE ib.variant_id = v_existing.variant_id
      AND ib.location_id = v_existing.location_id;

    RETURN QUERY SELECT
      v_existing.id,
      v_existing.status,
      v_existing.expires_at,
      COALESCE(v_balance.available_qty, 0),
      false;
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.product_variants AS pv
    INNER JOIN public.products AS p ON p.id = pv.product_id
    INNER JOIN public.categories AS c ON c.id = p.category_id
    WHERE pv.id = p_variant_id
      AND pv.is_active = true
      AND pv.archived_at IS NULL
      AND p.status = 'published'
      AND p.archived_at IS NULL
      AND c.is_active = true
      AND c.archived_at IS NULL
      AND (
        p.brand_id IS NULL
        OR EXISTS (
          SELECT 1
          FROM public.brands AS b
          WHERE b.id = p.brand_id
            AND b.is_active = true
            AND b.archived_at IS NULL
        )
      )
  ) THEN
    RAISE EXCEPTION 'Variante % indisponível para venda.', p_variant_id;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.inventory_locations AS il
    WHERE il.id = p_location_id
      AND il.is_active = true
  ) THEN
    RAISE EXCEPTION 'Local de estoque % inexistente ou inativo.', p_location_id;
  END IF;

  SELECT *
  INTO v_balance
  FROM public.inventory_balances AS ib
  WHERE ib.variant_id = p_variant_id
    AND ib.location_id = p_location_id
  FOR UPDATE;

  IF NOT FOUND OR v_balance.available_qty < p_quantity THEN
    RAISE EXCEPTION 'Estoque insuficiente para reservar % unidade(s) da variante %.', p_quantity, p_variant_id;
  END IF;

  UPDATE public.inventory_balances AS ib
  SET reserved_qty = ib.reserved_qty + p_quantity
  WHERE ib.id = v_balance.id
    AND (ib.physical_qty - ib.reserved_qty) >= p_quantity
  RETURNING * INTO v_balance;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Concorrência de estoque impediu reserva da variante %.', p_variant_id;
  END IF;

  v_expires_at := pg_catalog.now() + pg_catalog.make_interval(secs => p_ttl_seconds);

  INSERT INTO public.stock_reservations (
    variant_id,
    location_id,
    quantity,
    status,
    expires_at,
    reference_type,
    reference_id,
    idempotency_key,
    actor_user_id
  ) VALUES (
    p_variant_id,
    p_location_id,
    p_quantity,
    'active',
    v_expires_at,
    p_reference_type,
    p_reference_id,
    p_idempotency_key,
    p_actor_user_id
  )
  RETURNING id INTO v_reservation_id;

  RETURN QUERY SELECT
    v_reservation_id,
    'active'::text,
    v_expires_at,
    v_balance.available_qty,
    true;
END;
$$;

-- 4. Confirmação autorizada de reserva (chamada exclusiva server-side / webhook validado)
-- Nota: reservas ainda em status='active' (mesmo com expires_at passado, antes da varredura de expiração)
-- continuam com a quantidade retida em reserved_qty e são baixadas normalmente.
CREATE OR REPLACE FUNCTION private.confirm_reservation(
  p_reservation_id uuid,
  p_payment_reference text,
  p_idempotency_key text,
  p_actor_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
  reservation_id uuid,
  status text,
  movement_id uuid,
  physical_qty integer,
  reserved_qty integer,
  applied boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_res public.stock_reservations%ROWTYPE;
  v_balance public.inventory_balances%ROWTYPE;
  v_existing_mov public.stock_movements%ROWTYPE;
  v_before integer;
  v_after integer;
  v_movement_id uuid;
BEGIN
  IF p_payment_reference IS NULL OR pg_catalog.length(trim(p_payment_reference)) < 3 THEN
    RAISE EXCEPTION 'Referência de pagamento autorizada obrigatória.';
  END IF;

  IF p_idempotency_key IS NULL OR pg_catalog.length(trim(p_idempotency_key)) < 3 THEN
    RAISE EXCEPTION 'Chave de idempotência obrigatória para confirmação.';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('vmx:confirm_reservation:' || p_idempotency_key, 0)
  );

  SELECT *
  INTO v_res
  FROM public.stock_reservations AS sr
  WHERE sr.id = p_reservation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reserva % não encontrada.', p_reservation_id;
  END IF;

  SELECT *
  INTO v_balance
  FROM public.inventory_balances AS ib
  WHERE ib.variant_id = v_res.variant_id
    AND ib.location_id = v_res.location_id
  FOR UPDATE;

  IF v_res.status = 'confirmed' THEN
    SELECT *
    INTO v_existing_mov
    FROM public.stock_movements AS sm
    WHERE sm.reference_type = 'stock_reservation'
      AND sm.reference_id = v_res.id::text
    ORDER BY sm.created_at DESC
    LIMIT 1;

    RETURN QUERY SELECT
      v_res.id,
      'confirmed'::text,
      v_existing_mov.id,
      v_balance.physical_qty,
      v_balance.reserved_qty,
      false;
    RETURN;
  END IF;

  IF v_res.status = 'expired_payment_conflict' THEN
    RETURN QUERY SELECT
      v_res.id,
      'expired_payment_conflict'::text,
      NULL::uuid,
      v_balance.physical_qty,
      v_balance.reserved_qty,
      false;
    RETURN;
  END IF;

  IF v_res.status = 'cancelled' THEN
    RAISE EXCEPTION 'Reserva % já foi cancelada e não pode ser confirmada.', p_reservation_id;
  END IF;

  SELECT *
  INTO v_existing_mov
  FROM public.stock_movements AS sm
  WHERE sm.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN QUERY SELECT
      v_res.id,
      v_res.status,
      v_existing_mov.id,
      v_balance.physical_qty,
      v_balance.reserved_qty,
      false;
    RETURN;
  END IF;

  IF v_res.status = 'active' THEN
    v_before := v_balance.physical_qty;
    v_after := v_before - v_res.quantity;

    IF v_after < 0 OR v_balance.reserved_qty < v_res.quantity THEN
      RAISE EXCEPTION 'Inconsistência de saldo ao confirmar reserva %.', p_reservation_id;
    END IF;

    UPDATE public.inventory_balances AS ib
    SET physical_qty = v_after,
        reserved_qty = ib.reserved_qty - v_res.quantity
    WHERE ib.id = v_balance.id
    RETURNING * INTO v_balance;

    UPDATE public.stock_reservations AS sr
    SET status = 'confirmed',
        confirmed_at = pg_catalog.now(),
        notes = COALESCE(sr.notes, '') || pg_catalog.format(' | payment_ref=%s', p_payment_reference)
    WHERE sr.id = v_res.id;

    INSERT INTO public.stock_movements (
      variant_id,
      location_id,
      movement_type,
      quantity_delta,
      physical_qty_before,
      physical_qty_after,
      reference_type,
      reference_id,
      idempotency_key,
      reason,
      actor_user_id,
      metadata
    ) VALUES (
      v_res.variant_id,
      v_res.location_id,
      'reservation_commit',
      -v_res.quantity,
      v_before,
      v_after,
      'stock_reservation',
      v_res.id::text,
      p_idempotency_key,
      'Baixa transacional após pagamento autorizado',
      p_actor_user_id,
      pg_catalog.jsonb_build_object('payment_reference', p_payment_reference, 'order_ref', v_res.reference_id)
    )
    RETURNING id INTO v_movement_id;

    RETURN QUERY SELECT
      v_res.id,
      'confirmed'::text,
      v_movement_id,
      v_balance.physical_qty,
      v_balance.reserved_qty,
      true;
    RETURN;
  END IF;

  -- Caso especial: pagamento confirmado após expiração da reserva (status = 'expired')
  IF v_res.status = 'expired' THEN
    IF v_balance.available_qty >= v_res.quantity THEN
      v_before := v_balance.physical_qty;
      v_after := v_before - v_res.quantity;

      UPDATE public.inventory_balances AS ib
      SET physical_qty = v_after
      WHERE ib.id = v_balance.id
        AND (ib.physical_qty - ib.reserved_qty) >= v_res.quantity
      RETURNING * INTO v_balance;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Concorrência ao baixar pagamento tardio da reserva %.', p_reservation_id;
      END IF;

      UPDATE public.stock_reservations AS sr
      SET status = 'confirmed',
          confirmed_at = pg_catalog.now(),
          notes = COALESCE(sr.notes, '') || pg_catalog.format(' | late_payment_commit payment_ref=%s', p_payment_reference)
      WHERE sr.id = v_res.id;

      INSERT INTO public.stock_movements (
        variant_id,
        location_id,
        movement_type,
        quantity_delta,
        physical_qty_before,
        physical_qty_after,
        reference_type,
        reference_id,
        idempotency_key,
        reason,
        actor_user_id,
        metadata
      ) VALUES (
        v_res.variant_id,
        v_res.location_id,
        'late_payment_commit',
        -v_res.quantity,
        v_before,
        v_after,
        'stock_reservation',
        v_res.id::text,
        p_idempotency_key,
        'Baixa de pagamento tardio após expiração com saldo disponível',
        p_actor_user_id,
        pg_catalog.jsonb_build_object('payment_reference', p_payment_reference, 'late_payment', true)
      )
      RETURNING id INTO v_movement_id;

      RETURN QUERY SELECT
        v_res.id,
        'confirmed_after_expiry'::text,
        v_movement_id,
        v_balance.physical_qty,
        v_balance.reserved_qty,
        true;
      RETURN;
    END IF;

    -- Sem saldo suficiente: NÃO permitir estoque negativo; sinalizar conflito para reembolso/triagem
    UPDATE public.stock_reservations AS sr
    SET status = 'expired_payment_conflict',
        notes = COALESCE(sr.notes, '') || pg_catalog.format(' | expired_payment_conflict payment_ref=%s', p_payment_reference)
    WHERE sr.id = v_res.id;

    RETURN QUERY SELECT
      v_res.id,
      'expired_payment_conflict'::text,
      NULL::uuid,
      v_balance.physical_qty,
      v_balance.reserved_qty,
      true;
    RETURN;
  END IF;

  RAISE EXCEPTION 'Estado de reserva não suportado: %.', v_res.status;
END;
$$;

-- 5. Cancelamento idempotente de reserva ativa
CREATE OR REPLACE FUNCTION private.cancel_reservation(
  p_reservation_id uuid,
  p_reason text DEFAULT 'Cancelamento operacional',
  p_actor_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
  reservation_id uuid,
  status text,
  available_qty integer,
  released boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_res public.stock_reservations%ROWTYPE;
  v_balance public.inventory_balances%ROWTYPE;
BEGIN
  SELECT *
  INTO v_res
  FROM public.stock_reservations AS sr
  WHERE sr.id = p_reservation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reserva % não encontrada.', p_reservation_id;
  END IF;

  SELECT *
  INTO v_balance
  FROM public.inventory_balances AS ib
  WHERE ib.variant_id = v_res.variant_id
    AND ib.location_id = v_res.location_id
  FOR UPDATE;

  IF v_res.status IN ('cancelled', 'expired', 'expired_payment_conflict') THEN
    RETURN QUERY SELECT
      v_res.id,
      v_res.status,
      v_balance.available_qty,
      false;
    RETURN;
  END IF;

  IF v_res.status = 'confirmed' THEN
    RAISE EXCEPTION 'Reserva % já confirmada; devolução após baixa exige lançamento de estorno/retorno.', p_reservation_id;
  END IF;

  UPDATE public.inventory_balances AS ib
  SET reserved_qty = ib.reserved_qty - v_res.quantity
  WHERE ib.id = v_balance.id
    AND ib.reserved_qty >= v_res.quantity
  RETURNING * INTO v_balance;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Saldo reservado insuficiente para liberar reserva %.', p_reservation_id;
  END IF;

  UPDATE public.stock_reservations AS sr
  SET status = 'cancelled',
      cancelled_at = pg_catalog.now(),
      actor_user_id = COALESCE(p_actor_user_id, sr.actor_user_id),
      notes = COALESCE(sr.notes, '') || pg_catalog.format(' | cancelled: %s', COALESCE(p_reason, 'sem motivo'))
  WHERE sr.id = v_res.id;

  RETURN QUERY SELECT
    v_res.id,
    'cancelled'::text,
    v_balance.available_qty,
    true;
END;
$$;

-- 6. Liberação em lote de reservas vencidas (para job/worker futuro; sem scheduler nesta etapa)
CREATE OR REPLACE FUNCTION private.release_expired_reservations(
  p_batch_limit integer DEFAULT 100
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_rec record;
  v_count integer := 0;
BEGIN
  IF p_batch_limit IS NULL OR p_batch_limit <= 0 OR p_batch_limit > 1000 THEN
    RAISE EXCEPTION 'p_batch_limit deve estar entre 1 e 1000.';
  END IF;

  FOR v_rec IN
    SELECT sr.id, sr.variant_id, sr.location_id, sr.quantity
    FROM public.stock_reservations AS sr
    WHERE sr.status = 'active'
      AND sr.expires_at <= pg_catalog.now()
    ORDER BY sr.variant_id, sr.location_id, sr.expires_at
    LIMIT p_batch_limit
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.inventory_balances AS ib
    SET reserved_qty = ib.reserved_qty - v_rec.quantity
    WHERE ib.variant_id = v_rec.variant_id
      AND ib.location_id = v_rec.location_id
      AND ib.reserved_qty >= v_rec.quantity;

    IF FOUND THEN
      UPDATE public.stock_reservations AS sr
      SET status = 'expired',
          expired_at = pg_catalog.now()
      WHERE sr.id = v_rec.id
        AND sr.status = 'active';

      v_count := v_count + 1;
    END IF;
  END LOOP;

  RETURN v_count;
END;
$$;

-- Restrição explícita de privilégios em todas as funções críticas
REVOKE ALL ON FUNCTION private.stock_entry(uuid, uuid, integer, text, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.stock_entry(uuid, uuid, integer, text, text, text, text, uuid) TO service_role;

REVOKE ALL ON FUNCTION private.stock_adjustment(uuid, uuid, integer, text, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.stock_adjustment(uuid, uuid, integer, text, text, text, text, uuid) TO service_role;

REVOKE ALL ON FUNCTION private.reserve_stock(uuid, uuid, integer, integer, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.reserve_stock(uuid, uuid, integer, integer, text, text, text, uuid) TO service_role;

REVOKE ALL ON FUNCTION private.confirm_reservation(uuid, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.confirm_reservation(uuid, text, text, uuid) TO service_role;

REVOKE ALL ON FUNCTION private.cancel_reservation(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.cancel_reservation(uuid, text, uuid) TO service_role;

REVOKE ALL ON FUNCTION private.release_expired_reservations(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.release_expired_reservations(integer) TO service_role;
