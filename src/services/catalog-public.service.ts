import { buildCatalogMediaUrl } from "@/lib/catalog-media";
import { createPublicSupabaseClient } from "@/lib/supabase/public";
import type { HomeProductCard } from "@/types/catalog";

export interface PublicCategorySummary {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
}

export interface PublicBrandSummary {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
}

export interface PublicProductVariant {
  id: string;
  productId: string;
  sku: string;
  gtin: string | null;
  title: string;
  attributes: Record<string, string>;
  priceCents: number;
  promoPriceCents: number | null;
  effectivePriceCents: number;
  weightGrams: number;
  heightCm: number;
  widthCm: number;
  lengthCm: number;
  inStock: boolean;
}

export interface PublicProductImage {
  id: string;
  variantId: string | null;
  url: string;
  altText: string;
  position: number;
  isPrimary: boolean;
}

export interface PublicProductDetail {
  id: string;
  name: string;
  slug: string;
  shortDescription: string | null;
  description: string | null;
  isBestSeller: boolean;
  isDailyDeal: boolean;
  dailyDealEndsAt: string | null;
  tags: string[];
  seoTitle: string | null;
  seoDescription: string | null;
  canonicalUrl: string | null;
  category: PublicCategorySummary;
  brand: PublicBrandSummary | null;
  variants: PublicProductVariant[];
  images: PublicProductImage[];
  relatedProducts: HomeProductCard[];
}

interface RawPublicProductRow {
  id: string;
  category_id: string;
  brand_id: string | null;
  name: string;
  slug: string;
  short_description: string | null;
  description: string | null;
  is_best_seller: boolean;
  is_daily_deal: boolean;
  daily_deal_ends_at: string | null;
  tags?: string[] | null;
  seo_title: string | null;
  seo_description: string | null;
  canonical_url?: string | null;
  updated_at: string;
}

interface RawStorefrontVariantRow {
  id: string;
  product_id: string;
  sku: string;
  gtin: string | null;
  title: string;
  attributes: Record<string, string> | null;
  price_cents: number;
  promo_price_cents: number | null;
  effective_price_cents: number;
  weight_grams: number;
  height_cm: number;
  width_cm: number;
  length_cm: number;
  in_stock: boolean;
}

function normalizeAttrs(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const entries = Object.entries(raw as Record<string, unknown>).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  );
  return Object.fromEntries(entries);
}

function mapVariantRow(row: RawStorefrontVariantRow): PublicProductVariant {
  return {
    id: row.id,
    productId: row.product_id,
    sku: row.sku,
    gtin: row.gtin,
    title: row.title,
    attributes: normalizeAttrs(row.attributes),
    priceCents: Number(row.price_cents),
    promoPriceCents: row.promo_price_cents !== null ? Number(row.promo_price_cents) : null,
    effectivePriceCents: Number(row.effective_price_cents),
    weightGrams: Number(row.weight_grams),
    heightCm: Number(row.height_cm),
    widthCm: Number(row.width_cm),
    lengthCm: Number(row.length_cm),
    inStock: Boolean(row.in_stock),
  };
}

function buildHomeCards(
  products: RawPublicProductRow[],
  variantsByProductId: Map<string, PublicProductVariant[]>,
  primaryImageByProductId: Map<string, string>,
): HomeProductCard[] {
  const cards: HomeProductCard[] = [];

  for (const prod of products) {
    const variants = variantsByProductId.get(prod.id) ?? [];
    if (variants.length === 0) {
      continue;
    }

    const sortedVariants = [...variants].sort((a, b) => {
      if (a.inStock !== b.inStock) return a.inStock ? -1 : 1;
      return a.effectivePriceCents - b.effectivePriceCents;
    });

    const lead = sortedVariants[0];
    if (!lead) continue;

    const hasPromo =
      lead.promoPriceCents !== null && lead.promoPriceCents < lead.priceCents;
    const discountPercent = hasPromo
      ? Math.max(
          1,
          Math.round(((lead.priceCents - lead.effectivePriceCents) / lead.priceCents) * 100),
        )
      : null;

    const anyInStock = variants.some((v) => v.inStock);

    cards.push({
      id: prod.id,
      slug: prod.slug,
      sku: lead.sku,
      name: prod.name,
      imageUrl: primaryImageByProductId.get(prod.id) ?? "",
      priceInCents: lead.effectivePriceCents,
      compareAtPriceInCents: hasPromo ? lead.priceCents : null,
      discountPercent,
      ratingAverage: null,
      salesCount: null,
      badge: prod.is_daily_deal
        ? { label: "Oferta do dia", variant: "orange" }
        : prod.is_best_seller
          ? { label: "Mais vendido", variant: "purple" }
          : null,
      inStock: anyInStock,
    });
  }

  return cards;
}

async function fetchVariantsAndPrimaryImages(productIds: string[]) {
  const client = createPublicSupabaseClient();
  const variantsByProductId = new Map<string, PublicProductVariant[]>();
  const primaryImageByProductId = new Map<string, string>();

  if (!client || productIds.length === 0) {
    return { variantsByProductId, primaryImageByProductId };
  }

  const [variantsRes, imagesRes] = await Promise.all([
    client
      .from("storefront_variants_v")
      .select(
        "id, product_id, sku, gtin, title, attributes, price_cents, promo_price_cents, effective_price_cents, weight_grams, height_cm, width_cm, length_cm, in_stock",
      )
      .in("product_id", productIds),
    client
      .from("product_images")
      .select("product_id, storage_path, is_primary, position")
      .in("product_id", productIds)
      .order("is_primary", { ascending: false })
      .order("position", { ascending: true }),
  ]);

  for (const raw of (variantsRes.data ?? []) as RawStorefrontVariantRow[]) {
    const mapped = mapVariantRow(raw);
    const list = variantsByProductId.get(mapped.productId) ?? [];
    list.push(mapped);
    variantsByProductId.set(mapped.productId, list);
  }

  for (const img of imagesRes.data ?? []) {
    const pid = String(img.product_id);
    if (!primaryImageByProductId.has(pid)) {
      const url = buildCatalogMediaUrl(String(img.storage_path));
      if (url) {
        primaryImageByProductId.set(pid, url);
      }
    }
  }

  return { variantsByProductId, primaryImageByProductId };
}

export async function getPublicHomeCatalogData(): Promise<{
  bestSellers: HomeProductCard[];
  dailyDeals: HomeProductCard[];
  dailyDealsEndsAt: string | null;
}> {
  const client = createPublicSupabaseClient();
  if (!client) {
    return { bestSellers: [], dailyDeals: [], dailyDealsEndsAt: null };
  }

  const nowMs = Date.now();
  const [bestRes, dealsRes] = await Promise.all([
    client
      .from("products")
      .select(
        "id, category_id, brand_id, name, slug, short_description, description, is_best_seller, is_daily_deal, daily_deal_ends_at, seo_title, seo_description, updated_at",
      )
      .eq("status", "published")
      .eq("is_best_seller", true)
      .is("archived_at", null)
      .order("updated_at", { ascending: false })
      .limit(10),
    client
      .from("products")
      .select(
        "id, category_id, brand_id, name, slug, short_description, description, is_best_seller, is_daily_deal, daily_deal_ends_at, seo_title, seo_description, updated_at",
      )
      .eq("status", "published")
      .eq("is_daily_deal", true)
      .is("archived_at", null)
      .order("updated_at", { ascending: false })
      .limit(10),
  ]);

  const bestRows = (bestRes.data ?? []) as RawPublicProductRow[];
  const dealRows = ((dealsRes.data ?? []) as RawPublicProductRow[]).filter((row) => {
    if (!row.daily_deal_ends_at) return true;
    return new Date(row.daily_deal_ends_at).getTime() > nowMs;
  });

  const allIds = Array.from(new Set([...bestRows, ...dealRows].map((p) => p.id)));
  const { variantsByProductId, primaryImageByProductId } =
    await fetchVariantsAndPrimaryImages(allIds);

  const bestSellers = buildHomeCards(bestRows, variantsByProductId, primaryImageByProductId).slice(
    0,
    5,
  );
  const dailyDeals = buildHomeCards(dealRows, variantsByProductId, primaryImageByProductId).slice(
    0,
    4,
  );

  const futureEndTimes = dealRows
    .map((r) => (r.daily_deal_ends_at ? new Date(r.daily_deal_ends_at).getTime() : null))
    .filter((t): t is number => t !== null && Number.isFinite(t) && t > nowMs)
    .sort((a, b) => a - b);

  const dailyDealsEndsAt =
    futureEndTimes.length > 0 && futureEndTimes[0] !== undefined
      ? new Date(futureEndTimes[0]).toISOString()
      : null;

  return { bestSellers, dailyDeals, dailyDealsEndsAt };
}

export async function getPublicTaxonomyFilters(): Promise<{
  categories: PublicCategorySummary[];
  brands: PublicBrandSummary[];
}> {
  const client = createPublicSupabaseClient();
  if (!client) {
    return { categories: [], brands: [] };
  }

  const [catRes, brandRes] = await Promise.all([
    client
      .from("categories")
      .select("id, parent_id, name, slug, description, image_path")
      .eq("is_active", true)
      .is("archived_at", null)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    client
      .from("brands")
      .select("id, name, slug, logo_path")
      .eq("is_active", true)
      .is("archived_at", null)
      .order("name", { ascending: true }),
  ]);

  const categories: PublicCategorySummary[] = (catRes.data ?? []).map((c) => ({
    id: String(c.id),
    parentId: c.parent_id ? String(c.parent_id) : null,
    name: String(c.name),
    slug: String(c.slug),
    description: c.description ? String(c.description) : null,
    imageUrl: buildCatalogMediaUrl(c.image_path ? String(c.image_path) : null),
    seoTitle: null,
    seoDescription: null,
  }));

  const brands: PublicBrandSummary[] = (brandRes.data ?? []).map((b) => ({
    id: String(b.id),
    name: String(b.name),
    slug: String(b.slug),
    logoUrl: buildCatalogMediaUrl(b.logo_path ? String(b.logo_path) : null),
  }));

  return { categories, brands };
}

function collectCategorySubtreeIds(
  rootId: string,
  categories: PublicCategorySummary[],
): Set<string> {
  const result = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const cat of categories) {
      if (cat.parentId && result.has(cat.parentId) && !result.has(cat.id)) {
        result.add(cat.id);
        changed = true;
      }
    }
  }
  return result;
}

export interface PublicCatalogFilters {
  q?: string;
  categorySlug?: string;
  brandSlug?: string;
  destaque?: "mais-vendidos" | "ofertas" | "";
  sort?: "recentes" | "menor-preco" | "maior-preco" | "nome";
  page?: number;
  pageSize?: number;
}

export async function getPublicCatalogProducts(filters: PublicCatalogFilters = {}): Promise<{
  products: HomeProductCard[];
  total: number;
  page: number;
  totalPages: number;
  categories: PublicCategorySummary[];
  brands: PublicBrandSummary[];
}> {
  const client = createPublicSupabaseClient();
  const taxonomy = await getPublicTaxonomyFilters();

  if (!client) {
    return {
      products: [],
      total: 0,
      page: 1,
      totalPages: 1,
      categories: taxonomy.categories,
      brands: taxonomy.brands,
    };
  }

  let prodQuery = client
    .from("products")
    .select(
      "id, category_id, brand_id, name, slug, short_description, description, is_best_seller, is_daily_deal, daily_deal_ends_at, seo_title, seo_description, updated_at",
    )
    .eq("status", "published")
    .is("archived_at", null)
    .order("updated_at", { ascending: false });

  if (filters.destaque === "mais-vendidos") {
    prodQuery = prodQuery.eq("is_best_seller", true);
  } else if (filters.destaque === "ofertas") {
    prodQuery = prodQuery.eq("is_daily_deal", true);
  }

  if (filters.categorySlug) {
    const targetCat = taxonomy.categories.find((c) => c.slug === filters.categorySlug);
    if (!targetCat) {
      return {
        products: [],
        total: 0,
        page: 1,
        totalPages: 1,
        categories: taxonomy.categories,
        brands: taxonomy.brands,
      };
    }
    const subtreeIds = Array.from(collectCategorySubtreeIds(targetCat.id, taxonomy.categories));
    prodQuery = prodQuery.in("category_id", subtreeIds);
  }

  if (filters.brandSlug) {
    const targetBrand = taxonomy.brands.find((b) => b.slug === filters.brandSlug);
    if (!targetBrand) {
      return {
        products: [],
        total: 0,
        page: 1,
        totalPages: 1,
        categories: taxonomy.categories,
        brands: taxonomy.brands,
      };
    }
    prodQuery = prodQuery.eq("brand_id", targetBrand.id);
  }

  const { data: rawProducts } = await prodQuery;
  const rows = (rawProducts ?? []) as RawPublicProductRow[];
  const ids = rows.map((r) => r.id);

  const { variantsByProductId, primaryImageByProductId } =
    await fetchVariantsAndPrimaryImages(ids);

  const q = filters.q?.trim().toLowerCase() ?? "";
  const filteredRows = rows.filter((row) => {
    if (!q) return true;
    const variants = variantsByProductId.get(row.id) ?? [];
    return (
      row.name.toLowerCase().includes(q) ||
      (row.short_description?.toLowerCase().includes(q) ?? false) ||
      variants.some((v) => v.sku.toLowerCase().includes(q))
    );
  });

  const cards = buildHomeCards(filteredRows, variantsByProductId, primaryImageByProductId);

  if (filters.sort === "menor-preco") {
    cards.sort((a, b) => a.priceInCents - b.priceInCents);
  } else if (filters.sort === "maior-preco") {
    cards.sort((a, b) => b.priceInCents - a.priceInCents);
  } else if (filters.sort === "nome") {
    cards.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }

  const pageSize = Math.min(Math.max(filters.pageSize ?? 20, 1), 40);
  const total = cards.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(filters.page ?? 1, 1), totalPages);
  const offset = (page - 1) * pageSize;

  return {
    products: cards.slice(offset, offset + pageSize),
    total,
    page,
    totalPages,
    categories: taxonomy.categories,
    brands: taxonomy.brands,
  };
}

export async function getPublicCategoryBySlug(slug: string): Promise<{
  category: PublicCategorySummary;
  parent: PublicCategorySummary | null;
  subcategories: PublicCategorySummary[];
} | null> {
  const client = createPublicSupabaseClient();
  if (!client) return null;

  let catRow: Record<string, unknown> | null = null;
  const fullRes = await client
    .from("categories")
    .select("id, parent_id, name, slug, description, image_path, seo_title, seo_description")
    .eq("slug", slug)
    .eq("is_active", true)
    .is("archived_at", null)
    .maybeSingle();

  if (fullRes.error?.code === "42703") {
    const baseRes = await client
      .from("categories")
      .select("id, parent_id, name, slug, description, image_path")
      .eq("slug", slug)
      .eq("is_active", true)
      .is("archived_at", null)
      .maybeSingle();
    catRow = (baseRes.data as Record<string, unknown> | null) ?? null;
  } else {
    catRow = (fullRes.data as Record<string, unknown> | null) ?? null;
  }

  if (!catRow) {
    return null;
  }

  const { categories } = await getPublicTaxonomyFilters();
  const category: PublicCategorySummary = {
    id: String(catRow.id),
    parentId: catRow.parent_id ? String(catRow.parent_id) : null,
    name: String(catRow.name),
    slug: String(catRow.slug),
    description: catRow.description ? String(catRow.description) : null,
    imageUrl: buildCatalogMediaUrl(catRow.image_path ? String(catRow.image_path) : null),
    seoTitle: catRow.seo_title ? String(catRow.seo_title) : null,
    seoDescription: catRow.seo_description ? String(catRow.seo_description) : null,
  };

  const parent = category.parentId
    ? (categories.find((c) => c.id === category.parentId) ?? null)
    : null;
  const subcategories = categories.filter((c) => c.parentId === category.id);

  return { category, parent, subcategories };
}

export async function getPublicProductBySlug(
  slug: string,
): Promise<PublicProductDetail | null> {
  const client = createPublicSupabaseClient();
  if (!client) return null;

  let productRow: RawPublicProductRow | null = null;
  const fullRes = await client
    .from("products")
    .select(
      "id, category_id, brand_id, name, slug, short_description, description, is_best_seller, is_daily_deal, daily_deal_ends_at, tags, seo_title, seo_description, canonical_url, updated_at",
    )
    .eq("slug", slug)
    .eq("status", "published")
    .is("archived_at", null)
    .maybeSingle();

  if (fullRes.error?.code === "42703") {
    const baseRes = await client
      .from("products")
      .select(
        "id, category_id, brand_id, name, slug, short_description, description, is_best_seller, is_daily_deal, daily_deal_ends_at, seo_title, seo_description, updated_at",
      )
      .eq("slug", slug)
      .eq("status", "published")
      .is("archived_at", null)
      .maybeSingle();
    productRow = (baseRes.data as RawPublicProductRow | null) ?? null;
  } else {
    productRow = (fullRes.data as RawPublicProductRow | null) ?? null;
  }

  if (!productRow) {
    return null;
  }

  const [catRes, brandRes, variantsRes, imagesRes, relatedRes] = await Promise.all([
    client
      .from("categories")
      .select("id, parent_id, name, slug, description, image_path")
      .eq("id", productRow.category_id)
      .eq("is_active", true)
      .is("archived_at", null)
      .maybeSingle(),
    productRow.brand_id
      ? client
          .from("brands")
          .select("id, name, slug, logo_path")
          .eq("id", productRow.brand_id)
          .eq("is_active", true)
          .is("archived_at", null)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    client
      .from("storefront_variants_v")
      .select(
        "id, product_id, sku, gtin, title, attributes, price_cents, promo_price_cents, effective_price_cents, weight_grams, height_cm, width_cm, length_cm, in_stock",
      )
      .eq("product_id", productRow.id)
      .order("effective_price_cents", { ascending: true }),
    client
      .from("product_images")
      .select("id, variant_id, storage_path, alt_text, position, is_primary")
      .eq("product_id", productRow.id)
      .order("is_primary", { ascending: false })
      .order("position", { ascending: true }),
    client
      .from("products")
      .select(
        "id, category_id, brand_id, name, slug, short_description, description, is_best_seller, is_daily_deal, daily_deal_ends_at, seo_title, seo_description, updated_at",
      )
      .eq("category_id", productRow.category_id)
      .eq("status", "published")
      .is("archived_at", null)
      .neq("id", productRow.id)
      .order("updated_at", { ascending: false })
      .limit(6),
  ]);

  if (!catRes.data) {
    return null;
  }

  const variants = ((variantsRes.data ?? []) as RawStorefrontVariantRow[]).map(mapVariantRow);
  if (variants.length === 0) {
    return null;
  }

  const images: PublicProductImage[] = (imagesRes.data ?? [])
    .map((img) => {
      const url = buildCatalogMediaUrl(String(img.storage_path));
      if (!url) return null;
      return {
        id: String(img.id),
        variantId: img.variant_id ? String(img.variant_id) : null,
        url,
        altText: String(img.alt_text),
        position: Number(img.position),
        isPrimary: Boolean(img.is_primary),
      };
    })
    .filter((item): item is PublicProductImage => item !== null);

  const relatedRows = (relatedRes.data ?? []) as RawPublicProductRow[];
  const relatedIds = relatedRows.map((r) => r.id);
  const { variantsByProductId: relVariants, primaryImageByProductId: relImages } =
    await fetchVariantsAndPrimaryImages(relatedIds);

  const relatedProducts = buildHomeCards(relatedRows, relVariants, relImages).slice(0, 4);

  return {
    id: productRow.id,
    name: productRow.name,
    slug: productRow.slug,
    shortDescription: productRow.short_description,
    description: productRow.description,
    isBestSeller: productRow.is_best_seller,
    isDailyDeal: productRow.is_daily_deal,
    dailyDealEndsAt: productRow.daily_deal_ends_at,
    tags: Array.isArray(productRow.tags) ? productRow.tags : [],
    seoTitle: productRow.seo_title,
    seoDescription: productRow.seo_description,
    canonicalUrl: productRow.canonical_url ?? null,
    category: {
      id: String(catRes.data.id),
      parentId: catRes.data.parent_id ? String(catRes.data.parent_id) : null,
      name: String(catRes.data.name),
      slug: String(catRes.data.slug),
      description: catRes.data.description ? String(catRes.data.description) : null,
      imageUrl: buildCatalogMediaUrl(
        catRes.data.image_path ? String(catRes.data.image_path) : null,
      ),
      seoTitle: null,
      seoDescription: null,
    },
    brand: brandRes.data
      ? {
          id: String(brandRes.data.id),
          name: String(brandRes.data.name),
          slug: String(brandRes.data.slug),
          logoUrl: buildCatalogMediaUrl(
            brandRes.data.logo_path ? String(brandRes.data.logo_path) : null,
          ),
        }
      : null,
    variants,
    images,
    relatedProducts,
  };
}
