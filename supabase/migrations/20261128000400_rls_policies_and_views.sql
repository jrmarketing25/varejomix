-- VarejoMix V2 — Migration 0004: RLS, permissões por coluna e projeções públicas seguras
-- Regras:
-- 1. RLS habilitada em todas as tabelas comerciais e administrativas.
-- 2. Leitura pública somente de categorias/marcas ativas e produtos publicados com variantes/imagens vendáveis.
-- 3. cost_cents nunca exposto para anon ou authenticated comum.
-- 4. Nenhuma permissão direta de escrita para anon ou authenticated.
-- Executar sob `psql --single-transaction -v ON_ERROR_STOP=1`.

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_reservations ENABLE ROW LEVEL SECURITY;

-- Revoga privilégios padrão antes de conceder acesso explícito mínimo
REVOKE ALL ON TABLE public.admin_users FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.categories FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.brands FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.products FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.product_variants FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.product_images FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.inventory_locations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.inventory_balances FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.stock_movements FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.stock_reservations FROM PUBLIC, anon, authenticated;

-- Imutabilidade adicional por privilégio em stock_movements (inclusive service_role)
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.stock_movements FROM PUBLIC, anon, authenticated, service_role;

-- Grants mínimos de leitura pública
GRANT SELECT ON TABLE public.categories TO anon, authenticated;
GRANT SELECT ON TABLE public.brands TO anon, authenticated;
GRANT SELECT ON TABLE public.products TO anon, authenticated;
GRANT SELECT ON TABLE public.product_images TO anon, authenticated;

-- Em product_variants, concede SELECT apenas nas colunas seguras (exclui cost_cents)
GRANT SELECT (
  id,
  product_id,
  sku,
  gtin,
  title,
  attributes,
  price_cents,
  promo_price_cents,
  weight_grams,
  height_cm,
  width_cm,
  length_cm,
  is_active,
  archived_at,
  created_at,
  updated_at
) ON TABLE public.product_variants TO anon, authenticated;

-- admin_users: usuário autenticado consulta apenas seu próprio vínculo ativo
GRANT SELECT ON TABLE public.admin_users TO authenticated;

-- Políticas de leitura pública
DROP POLICY IF EXISTS "categories_public_read_active" ON public.categories;
CREATE POLICY "categories_public_read_active"
  ON public.categories
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true AND archived_at IS NULL);

DROP POLICY IF EXISTS "brands_public_read_active" ON public.brands;
CREATE POLICY "brands_public_read_active"
  ON public.brands
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true AND archived_at IS NULL);

DROP POLICY IF EXISTS "products_public_read_published" ON public.products;
CREATE POLICY "products_public_read_published"
  ON public.products
  FOR SELECT
  TO anon, authenticated
  USING (
    status = 'published'
    AND archived_at IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.categories AS c
      WHERE c.id = products.category_id
        AND c.is_active = true
        AND c.archived_at IS NULL
    )
    AND (
      products.brand_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.brands AS b
        WHERE b.id = products.brand_id
          AND b.is_active = true
          AND b.archived_at IS NULL
      )
    )
  );

DROP POLICY IF EXISTS "product_variants_public_read_sellable" ON public.product_variants;
CREATE POLICY "product_variants_public_read_sellable"
  ON public.product_variants
  FOR SELECT
  TO anon, authenticated
  USING (
    is_active = true
    AND archived_at IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.products AS p
      WHERE p.id = product_variants.product_id
        AND p.status = 'published'
        AND p.archived_at IS NULL
        AND EXISTS (
          SELECT 1
          FROM public.categories AS c
          WHERE c.id = p.category_id
            AND c.is_active = true
            AND c.archived_at IS NULL
        )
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
    )
  );

DROP POLICY IF EXISTS "product_images_public_read_published" ON public.product_images;
CREATE POLICY "product_images_public_read_published"
  ON public.product_images
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.products AS p
      WHERE p.id = product_images.product_id
        AND p.status = 'published'
        AND p.archived_at IS NULL
        AND EXISTS (
          SELECT 1
          FROM public.categories AS c
          WHERE c.id = p.category_id
            AND c.is_active = true
            AND c.archived_at IS NULL
        )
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
    )
    AND (
      product_images.variant_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.product_variants AS pv
        WHERE pv.id = product_images.variant_id
          AND pv.product_id = product_images.product_id
          AND pv.is_active = true
          AND pv.archived_at IS NULL
      )
    )
  );

DROP POLICY IF EXISTS "admin_users_read_self" ON public.admin_users;
CREATE POLICY "admin_users_read_self"
  ON public.admin_users
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() AND is_active = true);

-- Função pública mínima de disponibilidade booleana sem expor saldo físico interno
CREATE OR REPLACE FUNCTION public.is_variant_in_stock(p_variant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.inventory_balances AS ib
    INNER JOIN public.inventory_locations AS il
      ON il.id = ib.location_id
    INNER JOIN public.product_variants AS pv
      ON pv.id = ib.variant_id
    INNER JOIN public.products AS p
      ON p.id = pv.product_id
    INNER JOIN public.categories AS c
      ON c.id = p.category_id
    WHERE ib.variant_id = p_variant_id
      AND il.is_active = true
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
      AND ib.available_qty > 0
  );
$$;

REVOKE ALL ON FUNCTION public.is_variant_in_stock(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_variant_in_stock(uuid) TO anon, authenticated, service_role;

-- View pública segura sem cost_cents e sem saldos numéricos internos
CREATE OR REPLACE VIEW public.storefront_variants_v
WITH (security_invoker = true) AS
SELECT
  pv.id,
  pv.product_id,
  pv.sku,
  pv.gtin,
  pv.title,
  pv.attributes,
  pv.price_cents,
  pv.promo_price_cents,
  COALESCE(pv.promo_price_cents, pv.price_cents) AS effective_price_cents,
  pv.weight_grams,
  pv.height_cm,
  pv.width_cm,
  pv.length_cm,
  public.is_variant_in_stock(pv.id) AS in_stock
FROM public.product_variants AS pv
WHERE pv.is_active = true
  AND pv.archived_at IS NULL;

REVOKE ALL ON TABLE public.storefront_variants_v FROM PUBLIC;
GRANT SELECT ON TABLE public.storefront_variants_v TO anon, authenticated, service_role;
