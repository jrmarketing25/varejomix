-- VarejoMix V2 — Migration 0008: Extensões de catálogo comercial, bucket catalog-media
-- e RPCs server-only de estoque (ponte segura para funções transacionais private.*).
-- IMPORTANTE: Não altera migrations 0001..0007.
-- Executar sob `psql --single-transaction -v ON_ERROR_STOP=1`.

-- 1. Categorias: ícone, SEO e trigger de prevenção de ciclos na árvore pai/filho
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS icon_name text,
  ADD COLUMN IF NOT EXISTS seo_title text,
  ADD COLUMN IF NOT EXISTS seo_description text;

CREATE OR REPLACE FUNCTION private.prevent_category_cycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_has_cycle boolean;
BEGIN
  IF NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.parent_id = NEW.id THEN
    RAISE EXCEPTION 'Uma categoria não pode ser pai de si mesma.';
  END IF;

  WITH RECURSIVE ancestors AS (
    SELECT c.id, c.parent_id, 1 AS depth
    FROM public.categories AS c
    WHERE c.id = NEW.parent_id
    UNION ALL
    SELECT parent.id, parent.parent_id, a.depth + 1
    FROM public.categories AS parent
    INNER JOIN ancestors AS a ON a.parent_id = parent.id
    WHERE a.depth < 64
  )
  SELECT EXISTS (
    SELECT 1
    FROM ancestors AS a
    WHERE a.id = NEW.id
  )
  INTO v_has_cycle;

  IF v_has_cycle THEN
    RAISE EXCEPTION 'Hierarquia circular detectada na árvore de categorias.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.prevent_category_cycle() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_categories_prevent_cycle ON public.categories;
CREATE TRIGGER trg_categories_prevent_cycle
  BEFORE INSERT OR UPDATE OF parent_id ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION private.prevent_category_cycle();

-- 2. Marcas: descrição, site oficial e metadados de SEO
ALTER TABLE public.brands
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS website_url text,
  ADD COLUMN IF NOT EXISTS seo_title text,
  ADD COLUMN IF NOT EXISTS seo_description text;

-- 3. Produtos: tags, canonical_url e controle de versão otimista
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS canonical_url text,
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1 CHECK (version >= 1);

CREATE OR REPLACE FUNCTION private.bump_product_version()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  NEW.version := COALESCE(OLD.version, 1) + 1;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.bump_product_version() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_products_bump_version ON public.products;
CREATE TRIGGER trg_products_bump_version
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION private.bump_product_version();

-- 4. Variantes: impedir combinações duplicadas de atributos no mesmo produto ativo
CREATE UNIQUE INDEX IF NOT EXISTS uq_product_variants_product_attributes
  ON public.product_variants (product_id, attributes)
  WHERE archived_at IS NULL;

-- 5. Bucket público catalog-media (leitura pública via Storage API; storage.objects permanece sob RLS sem políticas de escrita para anon/authenticated)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'storage'
      AND table_name = 'buckets'
  ) THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'catalog-media',
      'catalog-media',
      true,
      5242880,
      ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif']
    )
    ON CONFLICT (id) DO UPDATE
      SET public = EXCLUDED.public,
          file_size_limit = EXCLUDED.file_size_limit,
          allowed_mime_types = EXCLUDED.allowed_mime_types;
  END IF;
END
$$;

-- 6. RPCs server-only (service_role) para depósitos e ponte transacional para private.*
CREATE OR REPLACE FUNCTION public.admin_create_inventory_location(
  p_code text,
  p_name text,
  p_postal_code text,
  p_is_default boolean DEFAULT false,
  p_is_active boolean DEFAULT true,
  p_actor_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  code text,
  name text,
  postal_code text,
  is_default boolean,
  is_active boolean,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_code text;
  v_name text;
  v_postal_code text;
  v_created public.inventory_locations%ROWTYPE;
BEGIN
  IF p_actor_user_id IS NULL OR NOT private.has_admin_role(p_actor_user_id, ARRAY['admin']) THEN
    RAISE EXCEPTION 'Somente um administrador ativo pode cadastrar locais de estoque.'
      USING ERRCODE = '42501';
  END IF;

  v_code := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_code, '')));
  v_name := pg_catalog.btrim(COALESCE(p_name, ''));
  v_postal_code := pg_catalog.regexp_replace(COALESCE(p_postal_code, ''), '[^0-9]', '', 'g');

  IF pg_catalog.length(v_code) < 2 OR v_code !~ '^[A-Z0-9_-]{2,32}$' THEN
    RAISE EXCEPTION 'Código de depósito inválido (use 2-32 caracteres A-Z, 0-9, _ ou -).';
  END IF;

  IF pg_catalog.length(v_name) < 2 THEN
    RAISE EXCEPTION 'Nome do depósito deve ter pelo menos 2 caracteres.';
  END IF;

  IF v_postal_code !~ '^[0-9]{8}$' THEN
    RAISE EXCEPTION 'CEP do depósito inválido (informe exatamente 8 dígitos numéricos).';
  END IF;

  IF COALESCE(p_is_default, false) THEN
    UPDATE public.inventory_locations AS il
    SET is_default = false
    WHERE il.is_default = true;
  END IF;

  INSERT INTO public.inventory_locations (code, name, postal_code, is_default, is_active)
  VALUES (v_code, v_name, v_postal_code, COALESCE(p_is_default, false), COALESCE(p_is_active, true))
  RETURNING * INTO v_created;

  RETURN QUERY SELECT
    v_created.id,
    v_created.code,
    v_created.name,
    v_created.postal_code::text,
    v_created.is_default,
    v_created.is_active,
    v_created.created_at,
    v_created.updated_at;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_inventory_location(text, text, text, boolean, boolean, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_inventory_location(text, text, text, boolean, boolean, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.admin_stock_entry(
  p_variant_id uuid,
  p_location_id uuid,
  p_quantity integer,
  p_reference_type text,
  p_reference_id text,
  p_idempotency_key text,
  p_reason text,
  p_actor_user_id uuid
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
BEGIN
  IF p_actor_user_id IS NULL OR NOT private.has_admin_role(p_actor_user_id, ARRAY['admin', 'expedition']) THEN
    RAISE EXCEPTION 'Operador sem permissão para entrada de estoque.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT *
  FROM private.stock_entry(
    p_variant_id,
    p_location_id,
    p_quantity,
    p_reference_type,
    p_reference_id,
    p_idempotency_key,
    p_reason,
    p_actor_user_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_stock_entry(uuid, uuid, integer, text, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_stock_entry(uuid, uuid, integer, text, text, text, text, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.admin_stock_adjustment(
  p_variant_id uuid,
  p_location_id uuid,
  p_quantity_delta integer,
  p_reference_type text,
  p_reference_id text,
  p_idempotency_key text,
  p_reason text,
  p_actor_user_id uuid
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
BEGIN
  IF p_actor_user_id IS NULL OR NOT private.has_admin_role(p_actor_user_id, ARRAY['admin']) THEN
    RAISE EXCEPTION 'Somente administradores podem executar ajuste manual de estoque.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT *
  FROM private.stock_adjustment(
    p_variant_id,
    p_location_id,
    p_quantity_delta,
    p_reference_type,
    p_reference_id,
    p_idempotency_key,
    p_reason,
    p_actor_user_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_stock_adjustment(uuid, uuid, integer, text, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_stock_adjustment(uuid, uuid, integer, text, text, text, text, uuid) TO service_role;
