-- VarejoMix V2 — Migration 0003: Estoque próprio, saldos, ledger imutável e reservas
-- Sem exclusão em cascata de dados operacionais; stock_movements é append-only.

BEGIN;

CREATE TABLE IF NOT EXISTS public.inventory_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9_-]{2,32}$'),
  name text NOT NULL CHECK (length(trim(name)) >= 2),
  postal_code char(8) NOT NULL CHECK (postal_code ~ '^[0-9]{8}$'),
  is_default boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_locations_default
  ON public.inventory_locations (is_default)
  WHERE is_default = true;

DROP TRIGGER IF EXISTS trg_inventory_locations_touch_updated_at ON public.inventory_locations;
CREATE TRIGGER trg_inventory_locations_touch_updated_at
  BEFORE UPDATE ON public.inventory_locations
  FOR EACH ROW
  EXECUTE FUNCTION private.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.inventory_balances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  location_id uuid NOT NULL REFERENCES public.inventory_locations(id) ON DELETE RESTRICT,
  physical_qty integer NOT NULL DEFAULT 0 CHECK (physical_qty >= 0),
  reserved_qty integer NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0),
  available_qty integer GENERATED ALWAYS AS (physical_qty - reserved_qty) STORED,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_inventory_balances_variant_location UNIQUE (variant_id, location_id),
  CONSTRAINT chk_inventory_balances_reserved_le_physical CHECK (reserved_qty <= physical_qty)
);

CREATE INDEX IF NOT EXISTS idx_inventory_balances_available
  ON public.inventory_balances (variant_id, available_qty)
  WHERE available_qty > 0;

DROP TRIGGER IF EXISTS trg_inventory_balances_touch_updated_at ON public.inventory_balances;
CREATE TRIGGER trg_inventory_balances_touch_updated_at
  BEFORE UPDATE ON public.inventory_balances
  FOR EACH ROW
  EXECUTE FUNCTION private.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  location_id uuid NOT NULL REFERENCES public.inventory_locations(id) ON DELETE RESTRICT,
  movement_type text NOT NULL CHECK (
    movement_type IN (
      'entry',
      'adjustment',
      'reservation_commit',
      'late_payment_commit',
      'return_restock',
      'loss'
    )
  ),
  quantity_delta integer NOT NULL CHECK (quantity_delta <> 0),
  physical_qty_before integer NOT NULL CHECK (physical_qty_before >= 0),
  physical_qty_after integer NOT NULL CHECK (physical_qty_after >= 0),
  reference_type text NOT NULL CHECK (length(trim(reference_type)) >= 2),
  reference_id text,
  idempotency_key text UNIQUE,
  reason text NOT NULL CHECK (length(trim(reason)) >= 3),
  actor_user_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_stock_movements_math CHECK (
    physical_qty_after = physical_qty_before + quantity_delta
  )
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_variant_created
  ON public.stock_movements (variant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_stock_movements_reference
  ON public.stock_movements (reference_type, reference_id)
  WHERE reference_id IS NOT NULL;

CREATE OR REPLACE FUNCTION private.prevent_stock_movement_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION 'public.stock_movements é imutável (append-only); utilize lançamento compensatório.';
END;
$$;

REVOKE ALL ON FUNCTION private.prevent_stock_movement_mutation() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.prevent_stock_movement_mutation() FROM anon;
REVOKE ALL ON FUNCTION private.prevent_stock_movement_mutation() FROM authenticated;

DROP TRIGGER IF EXISTS trg_stock_movements_prevent_update_delete ON public.stock_movements;
CREATE TRIGGER trg_stock_movements_prevent_update_delete
  BEFORE UPDATE OR DELETE ON public.stock_movements
  FOR EACH ROW
  EXECUTE FUNCTION private.prevent_stock_movement_mutation();

DROP TRIGGER IF EXISTS trg_stock_movements_prevent_truncate ON public.stock_movements;
CREATE TRIGGER trg_stock_movements_prevent_truncate
  BEFORE TRUNCATE ON public.stock_movements
  FOR EACH STATEMENT
  EXECUTE FUNCTION private.prevent_stock_movement_mutation();

CREATE TABLE IF NOT EXISTS public.stock_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  location_id uuid NOT NULL REFERENCES public.inventory_locations(id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity > 0),
  status text NOT NULL DEFAULT 'active' CHECK (
    status IN ('active', 'confirmed', 'cancelled', 'expired', 'expired_payment_conflict')
  ),
  expires_at timestamptz NOT NULL,
  reference_type text NOT NULL CHECK (length(trim(reference_type)) >= 2),
  reference_id text NOT NULL CHECK (length(trim(reference_id)) >= 1),
  idempotency_key text NOT NULL UNIQUE,
  actor_user_id uuid,
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  expired_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_reservations_active_expires
  ON public.stock_reservations (expires_at, variant_id, location_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_stock_reservations_reference
  ON public.stock_reservations (reference_type, reference_id);

DROP TRIGGER IF EXISTS trg_stock_reservations_touch_updated_at ON public.stock_reservations;
CREATE TRIGGER trg_stock_reservations_touch_updated_at
  BEFORE UPDATE ON public.stock_reservations
  FOR EACH ROW
  EXECUTE FUNCTION private.touch_updated_at();

COMMIT;
