-- VarejoMix V2 — Migration 0002: Entidades comerciais de catálogo
-- Preços e custos sempre em centavos inteiros; peso e dimensões obrigatórios para cotação real.
-- Executar sob `psql --single-transaction -v ON_ERROR_STOP=1`.

CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id uuid REFERENCES public.categories(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(trim(name)) >= 2),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description text,
  image_path text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_categories_no_self_parent CHECK (parent_id IS DISTINCT FROM id)
);

CREATE INDEX IF NOT EXISTS idx_categories_active_sort
  ON public.categories (is_active, sort_order, name)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_categories_parent
  ON public.categories (parent_id)
  WHERE parent_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_categories_touch_updated_at ON public.categories;
CREATE TRIGGER trg_categories_touch_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION private.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.brands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) >= 2),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  logo_path text,
  is_active boolean NOT NULL DEFAULT true,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_brands_active_name
  ON public.brands (is_active, name)
  WHERE archived_at IS NULL;

DROP TRIGGER IF EXISTS trg_brands_touch_updated_at ON public.brands;
CREATE TRIGGER trg_brands_touch_updated_at
  BEFORE UPDATE ON public.brands
  FOR EACH ROW
  EXECUTE FUNCTION private.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  brand_id uuid REFERENCES public.brands(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(trim(name)) >= 2),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  short_description text,
  description text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  is_best_seller boolean NOT NULL DEFAULT false,
  is_daily_deal boolean NOT NULL DEFAULT false,
  daily_deal_ends_at timestamptz,
  seo_title text,
  seo_description text,
  published_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_products_published_category
  ON public.products (category_id, created_at DESC)
  WHERE status = 'published' AND archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_products_published_brand
  ON public.products (brand_id)
  WHERE status = 'published' AND archived_at IS NULL AND brand_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_products_best_sellers
  ON public.products (is_best_seller, updated_at DESC)
  WHERE status = 'published' AND is_best_seller = true AND archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_products_daily_deals
  ON public.products (is_daily_deal, daily_deal_ends_at)
  WHERE status = 'published' AND is_daily_deal = true AND archived_at IS NULL;

DROP TRIGGER IF EXISTS trg_products_touch_updated_at ON public.products;
CREATE TRIGGER trg_products_touch_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION private.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  sku text NOT NULL UNIQUE CHECK (length(trim(sku)) >= 2),
  gtin text UNIQUE CHECK (gtin IS NULL OR gtin ~ '^[0-9]{8,14}$'),
  title text NOT NULL CHECK (length(trim(title)) >= 1),
  attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  price_cents integer NOT NULL CHECK (price_cents > 0),
  promo_price_cents integer CHECK (
    promo_price_cents IS NULL OR (promo_price_cents > 0 AND promo_price_cents <= price_cents)
  ),
  cost_cents integer CHECK (cost_cents IS NULL OR cost_cents >= 0),
  weight_grams integer NOT NULL CHECK (weight_grams > 0),
  height_cm numeric(8, 2) NOT NULL CHECK (height_cm > 0),
  width_cm numeric(8, 2) NOT NULL CHECK (width_cm > 0),
  length_cm numeric(8, 2) NOT NULL CHECK (length_cm > 0),
  is_active boolean NOT NULL DEFAULT true,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_variants_product_active
  ON public.product_variants (product_id, is_active)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_product_variants_price
  ON public.product_variants (COALESCE(promo_price_cents, price_cents))
  WHERE is_active = true AND archived_at IS NULL;

DROP TRIGGER IF EXISTS trg_product_variants_touch_updated_at ON public.product_variants;
CREATE TRIGGER trg_product_variants_touch_updated_at
  BEFORE UPDATE ON public.product_variants
  FOR EACH ROW
  EXECUTE FUNCTION private.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL,
  storage_path text NOT NULL CHECK (length(trim(storage_path)) >= 3),
  alt_text text NOT NULL CHECK (length(trim(alt_text)) >= 1),
  position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_images_product_position
  ON public.product_images (product_id, position, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS uq_product_images_primary_product
  ON public.product_images (product_id)
  WHERE is_primary = true AND variant_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_product_images_primary_variant
  ON public.product_images (variant_id)
  WHERE is_primary = true AND variant_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_product_images_touch_updated_at ON public.product_images;
CREATE TRIGGER trg_product_images_touch_updated_at
  BEFORE UPDATE ON public.product_images
  FOR EACH ROW
  EXECUTE FUNCTION private.touch_updated_at();
