import "server-only";

import type { z } from "zod";
import { recordAdminActionAudit } from "@/lib/admin/audit";
import type {
  productBulkActionSchema,
  productCreateSchema,
  productImageCreateSchema,
  productImagePatchSchema,
  productUpdateSchema,
  productVariantBaseSchema,
  productVariantUpdateSchema,
} from "@/lib/admin/catalog-schemas";
import type { AdminIdentity } from "@/lib/admin/roles";
import { removeCatalogMediaObjects } from "@/lib/admin/storage";
import { buildCatalogMediaUrl, formatCatalogDbError } from "@/lib/catalog-media";
import type { ProductStatus } from "@/types/catalog";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface AdminProductListItem {
  id: string;
  name: string;
  slug: string;
  status: ProductStatus;
  categoryId: string;
  categoryName: string;
  brandId: string | null;
  brandName: string | null;
  isBestSeller: boolean;
  isDailyDeal: boolean;
  dailyDealEndsAt: string | null;
  primaryImageUrl: string | null;
  variantCount: number;
  activeVariantCount: number;
  minPriceCents: number | null;
  maxPriceCents: number | null;
  availableStockTotal: number;
  physicalStockTotal: number;
  reservedStockTotal: number;
  version: number;
  updatedAt: string;
  archivedAt: string | null;
}

export interface AdminProductVariantRecord {
  id: string;
  productId: string;
  sku: string;
  gtin: string | null;
  title: string;
  attributes: Record<string, string>;
  priceCents: number;
  promoPriceCents: number | null;
  effectivePriceCents: number;
  costCents: number | null;
  weightGrams: number;
  heightCm: number;
  widthCm: number;
  lengthCm: number;
  isActive: boolean;
  archivedAt: string | null;
  physicalQty: number;
  reservedQty: number;
  availableQty: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminProductImageRecord {
  id: string;
  productId: string;
  variantId: string | null;
  storagePath: string;
  publicUrl: string | null;
  altText: string;
  position: number;
  isPrimary: boolean;
  createdAt: string;
}

export interface AdminProductDetailRecord {
  id: string;
  categoryId: string;
  brandId: string | null;
  name: string;
  slug: string;
  shortDescription: string | null;
  description: string | null;
  status: ProductStatus;
  isBestSeller: boolean;
  isDailyDeal: boolean;
  dailyDealEndsAt: string | null;
  tags: string[];
  seoTitle: string | null;
  seoDescription: string | null;
  canonicalUrl: string | null;
  version: number;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  variants: AdminProductVariantRecord[];
  images: AdminProductImageRecord[];
}

export interface AdminProductListFilters {
  q?: string;
  categoryId?: string;
  brandId?: string;
  status?: "all" | ProductStatus;
  flag?: "all" | "best_seller" | "daily_deal";
  stock?: "all" | "in_stock" | "low_stock" | "out_of_stock";
  page?: number;
  pageSize?: number;
}

interface RawProductRow {
  id: string;
  category_id: string;
  brand_id: string | null;
  name: string;
  slug: string;
  short_description: string | null;
  description: string | null;
  status: ProductStatus;
  is_best_seller: boolean;
  is_daily_deal: boolean;
  daily_deal_ends_at: string | null;
  tags?: string[] | null;
  seo_title: string | null;
  seo_description: string | null;
  canonical_url?: string | null;
  version?: number;
  published_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

const FULL_PRODUCT_SELECT =
  "id, category_id, brand_id, name, slug, short_description, description, status, is_best_seller, is_daily_deal, daily_deal_ends_at, tags, seo_title, seo_description, canonical_url, version, published_at, archived_at, created_at, updated_at";
const BASE_PRODUCT_SELECT =
  "id, category_id, brand_id, name, slug, short_description, description, status, is_best_seller, is_daily_deal, daily_deal_ends_at, seo_title, seo_description, published_at, archived_at, created_at, updated_at";

const LOW_STOCK_THRESHOLD = 5;

function normalizeVariantAttributes(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter((entry): entry is [string, string] => typeof entry[1] === "string")
    .sort(([a], [b]) => a.localeCompare(b));
  return Object.fromEntries(entries);
}

export async function listAdminProducts(filters: AdminProductListFilters = {}): Promise<
  | {
      ok: true;
      products: AdminProductListItem[];
      total: number;
      page: number;
      pageSize: number;
      totalPages: number;
      migration0008Pending: boolean;
    }
  | { ok: false; status: number; message: string; code?: string }
> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return {
      ok: false,
      status: 503,
      message: "Credenciais administrativas de servidor ausentes.",
      code: "requires_server_credentials",
    };
  }

  let migration0008Pending = false;
  let productRows: RawProductRow[] = [];

  const fullRes = await adminClient
    .from("products")
    .select(FULL_PRODUCT_SELECT)
    .order("updated_at", { ascending: false });

  if (fullRes.error) {
    const mapped = formatCatalogDbError(fullRes.error, "Falha ao listar produtos.");
    if (mapped.code === "migration_0008_required") {
      migration0008Pending = true;
      const baseRes = await adminClient
        .from("products")
        .select(BASE_PRODUCT_SELECT)
        .order("updated_at", { ascending: false });
      if (baseRes.error) {
        return { ok: false, ...formatCatalogDbError(baseRes.error, "Falha ao listar produtos.") };
      }
      productRows = (baseRes.data ?? []) as RawProductRow[];
    } else {
      return { ok: false, ...mapped };
    }
  } else {
    productRows = (fullRes.data ?? []) as RawProductRow[];
  }

  const [categoriesRes, brandsRes, variantsRes, imagesRes, balancesRes] = await Promise.all([
    adminClient.from("categories").select("id, name"),
    adminClient.from("brands").select("id, name"),
    adminClient
      .from("product_variants")
      .select("id, product_id, sku, price_cents, promo_price_cents, is_active, archived_at"),
    adminClient
      .from("product_images")
      .select("product_id, storage_path, is_primary, position")
      .order("is_primary", { ascending: false })
      .order("position", { ascending: true }),
    adminClient
      .from("inventory_balances")
      .select("variant_id, physical_qty, reserved_qty, available_qty"),
  ]);

  const categoryNameById = new Map<string, string>(
    (categoriesRes.data ?? []).map((c) => [c.id as string, c.name as string]),
  );
  const brandNameById = new Map<string, string>(
    (brandsRes.data ?? []).map((b) => [b.id as string, b.name as string]),
  );

  const stockByVariantId = new Map<
    string,
    { physical: number; reserved: number; available: number }
  >();
  for (const bal of balancesRes.data ?? []) {
    const vid = bal.variant_id as string;
    const prev = stockByVariantId.get(vid) ?? { physical: 0, reserved: 0, available: 0 };
    prev.physical += Number(bal.physical_qty ?? 0);
    prev.reserved += Number(bal.reserved_qty ?? 0);
    prev.available += Number(bal.available_qty ?? 0);
    stockByVariantId.set(vid, prev);
  }

  const variantsByProductId = new Map<
    string,
    Array<{
      id: string;
      sku: string;
      effectivePriceCents: number;
      isActive: boolean;
      archivedAt: string | null;
    }>
  >();

  for (const variant of variantsRes.data ?? []) {
    const pid = variant.product_id as string;
    const bucket = variantsByProductId.get(pid) ?? [];
    bucket.push({
      id: variant.id as string,
      sku: variant.sku as string,
      effectivePriceCents: Number(variant.promo_price_cents ?? variant.price_cents),
      isActive: Boolean(variant.is_active),
      archivedAt: (variant.archived_at as string | null) ?? null,
    });
    variantsByProductId.set(pid, bucket);
  }

  const primaryImageByProductId = new Map<string, string>();
  for (const img of imagesRes.data ?? []) {
    const pid = img.product_id as string;
    if (!primaryImageByProductId.has(pid)) {
      const url = buildCatalogMediaUrl(img.storage_path as string);
      if (url) {
        primaryImageByProductId.set(pid, url);
      }
    }
  }

  const query = filters.q?.trim().toLowerCase() ?? "";

  const enriched: AdminProductListItem[] = productRows
    .map((row) => {
      const variants = variantsByProductId.get(row.id) ?? [];
      const nonArchivedVariants = variants.filter((v) => !v.archivedAt);
      const activeVariants = nonArchivedVariants.filter((v) => v.isActive);
      const priceSource = activeVariants.length > 0 ? activeVariants : nonArchivedVariants;
      const prices = priceSource.map((v) => v.effectivePriceCents);

      let availableStockTotal = 0;
      let physicalStockTotal = 0;
      let reservedStockTotal = 0;
      for (const variant of nonArchivedVariants) {
        const s = stockByVariantId.get(variant.id);
        if (s) {
          availableStockTotal += s.available;
          physicalStockTotal += s.physical;
          reservedStockTotal += s.reserved;
        }
      }

      return {
        id: row.id,
        name: row.name,
        slug: row.slug,
        status: row.status,
        categoryId: row.category_id,
        categoryName: categoryNameById.get(row.category_id) ?? "Sem categoria",
        brandId: row.brand_id,
        brandName: row.brand_id ? (brandNameById.get(row.brand_id) ?? null) : null,
        isBestSeller: row.is_best_seller,
        isDailyDeal: row.is_daily_deal,
        dailyDealEndsAt: row.daily_deal_ends_at,
        primaryImageUrl: primaryImageByProductId.get(row.id) ?? null,
        variantCount: nonArchivedVariants.length,
        activeVariantCount: activeVariants.length,
        minPriceCents: prices.length > 0 ? Math.min(...prices) : null,
        maxPriceCents: prices.length > 0 ? Math.max(...prices) : null,
        availableStockTotal,
        physicalStockTotal,
        reservedStockTotal,
        version: row.version ?? 1,
        updatedAt: row.updated_at,
        archivedAt: row.archived_at,
        _skuSearchText: variants.map((v) => v.sku.toLowerCase()).join(" "),
      };
    })
    .filter((item) => {
      if (filters.status && filters.status !== "all" && item.status !== filters.status) {
        return false;
      }
      if (filters.categoryId && item.categoryId !== filters.categoryId) {
        return false;
      }
      if (filters.brandId && item.brandId !== filters.brandId) {
        return false;
      }
      if (filters.flag === "best_seller" && !item.isBestSeller) {
        return false;
      }
      if (filters.flag === "daily_deal" && !item.isDailyDeal) {
        return false;
      }
      if (filters.stock === "in_stock" && item.availableStockTotal <= 0) {
        return false;
      }
      if (
        filters.stock === "low_stock" &&
        (item.availableStockTotal <= 0 || item.availableStockTotal > LOW_STOCK_THRESHOLD)
      ) {
        return false;
      }
      if (filters.stock === "out_of_stock" && item.availableStockTotal > 0) {
        return false;
      }
      if (query) {
        const matchesName = item.name.toLowerCase().includes(query);
        const matchesSlug = item.slug.toLowerCase().includes(query);
        const matchesSku = item._skuSearchText.includes(query);
        if (!matchesName && !matchesSlug && !matchesSku) {
          return false;
        }
      }
      return true;
    })
    .map((item) => {
      const cleanItem: AdminProductListItem = {
        id: item.id,
        name: item.name,
        slug: item.slug,
        status: item.status,
        categoryId: item.categoryId,
        categoryName: item.categoryName,
        brandId: item.brandId,
        brandName: item.brandName,
        isBestSeller: item.isBestSeller,
        isDailyDeal: item.isDailyDeal,
        dailyDealEndsAt: item.dailyDealEndsAt,
        primaryImageUrl: item.primaryImageUrl,
        variantCount: item.variantCount,
        activeVariantCount: item.activeVariantCount,
        minPriceCents: item.minPriceCents,
        maxPriceCents: item.maxPriceCents,
        availableStockTotal: item.availableStockTotal,
        physicalStockTotal: item.physicalStockTotal,
        reservedStockTotal: item.reservedStockTotal,
        version: item.version,
        updatedAt: item.updatedAt,
        archivedAt: item.archivedAt,
      };
      return cleanItem;
    });

  const pageSize = Math.min(Math.max(filters.pageSize ?? 20, 1), 50);
  const total = enriched.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(filters.page ?? 1, 1), totalPages);
  const offset = (page - 1) * pageSize;

  return {
    ok: true,
    products: enriched.slice(offset, offset + pageSize),
    total,
    page,
    pageSize,
    totalPages,
    migration0008Pending,
  };
}

export async function getAdminProductDetail(productId: string): Promise<
  | { ok: true; product: AdminProductDetailRecord; migration0008Pending: boolean }
  | { ok: false; status: number; message: string; code?: string }
> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return {
      ok: false,
      status: 503,
      message: "Credenciais administrativas de servidor ausentes.",
      code: "requires_server_credentials",
    };
  }

  let migration0008Pending = false;
  let productRow: RawProductRow | null = null;

  const fullRes = await adminClient
    .from("products")
    .select(FULL_PRODUCT_SELECT)
    .eq("id", productId)
    .maybeSingle();

  if (fullRes.error) {
    const mapped = formatCatalogDbError(fullRes.error, "Falha ao carregar produto.");
    if (mapped.code === "migration_0008_required") {
      migration0008Pending = true;
      const baseRes = await adminClient
        .from("products")
        .select(BASE_PRODUCT_SELECT)
        .eq("id", productId)
        .maybeSingle();
      if (baseRes.error) {
        return { ok: false, ...formatCatalogDbError(baseRes.error, "Falha ao carregar produto.") };
      }
      productRow = (baseRes.data as RawProductRow | null) ?? null;
    } else {
      return { ok: false, ...mapped };
    }
  } else {
    productRow = (fullRes.data as RawProductRow | null) ?? null;
  }

  if (!productRow) {
    return { ok: false, status: 404, message: "Produto não encontrado." };
  }

  const [variantsRes, imagesRes] = await Promise.all([
    adminClient
      .from("product_variants")
      .select(
        "id, product_id, sku, gtin, title, attributes, price_cents, promo_price_cents, cost_cents, weight_grams, height_cm, width_cm, length_cm, is_active, archived_at, created_at, updated_at",
      )
      .eq("product_id", productId)
      .order("created_at", { ascending: true }),
    adminClient
      .from("product_images")
      .select("id, product_id, variant_id, storage_path, alt_text, position, is_primary, created_at")
      .eq("product_id", productId)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  const variantIds = (variantsRes.data ?? []).map((v) => v.id as string);
  const stockByVariantId = new Map<
    string,
    { physical: number; reserved: number; available: number }
  >();

  if (variantIds.length > 0) {
    const { data: balanceRows } = await adminClient
      .from("inventory_balances")
      .select("variant_id, physical_qty, reserved_qty, available_qty")
      .in("variant_id", variantIds);

    for (const bal of balanceRows ?? []) {
      const vid = bal.variant_id as string;
      const prev = stockByVariantId.get(vid) ?? { physical: 0, reserved: 0, available: 0 };
      prev.physical += Number(bal.physical_qty ?? 0);
      prev.reserved += Number(bal.reserved_qty ?? 0);
      prev.available += Number(bal.available_qty ?? 0);
      stockByVariantId.set(vid, prev);
    }
  }

  const variants: AdminProductVariantRecord[] = (variantsRes.data ?? []).map((row) => {
    const stock = stockByVariantId.get(row.id as string) ?? {
      physical: 0,
      reserved: 0,
      available: 0,
    };
    return {
      id: row.id as string,
      productId: row.product_id as string,
      sku: row.sku as string,
      gtin: (row.gtin as string | null) ?? null,
      title: row.title as string,
      attributes: normalizeVariantAttributes(row.attributes),
      priceCents: Number(row.price_cents),
      promoPriceCents: row.promo_price_cents !== null ? Number(row.promo_price_cents) : null,
      effectivePriceCents: Number(row.promo_price_cents ?? row.price_cents),
      costCents: row.cost_cents !== null ? Number(row.cost_cents) : null,
      weightGrams: Number(row.weight_grams),
      heightCm: Number(row.height_cm),
      widthCm: Number(row.width_cm),
      lengthCm: Number(row.length_cm),
      isActive: Boolean(row.is_active),
      archivedAt: (row.archived_at as string | null) ?? null,
      physicalQty: stock.physical,
      reservedQty: stock.reserved,
      availableQty: stock.available,
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
    };
  });

  const images: AdminProductImageRecord[] = (imagesRes.data ?? []).map((row) => ({
    id: row.id as string,
    productId: row.product_id as string,
    variantId: (row.variant_id as string | null) ?? null,
    storagePath: row.storage_path as string,
    publicUrl: buildCatalogMediaUrl(row.storage_path as string),
    altText: row.alt_text as string,
    position: Number(row.position),
    isPrimary: Boolean(row.is_primary),
    createdAt: row.created_at as string,
  }));

  return {
    ok: true,
    migration0008Pending,
    product: {
      id: productRow.id,
      categoryId: productRow.category_id,
      brandId: productRow.brand_id,
      name: productRow.name,
      slug: productRow.slug,
      shortDescription: productRow.short_description,
      description: productRow.description,
      status: productRow.status,
      isBestSeller: productRow.is_best_seller,
      isDailyDeal: productRow.is_daily_deal,
      dailyDealEndsAt: productRow.daily_deal_ends_at,
      tags: Array.isArray(productRow.tags) ? productRow.tags : [],
      seoTitle: productRow.seo_title,
      seoDescription: productRow.seo_description,
      canonicalUrl: productRow.canonical_url ?? null,
      version: productRow.version ?? 1,
      publishedAt: productRow.published_at,
      archivedAt: productRow.archived_at,
      createdAt: productRow.created_at,
      updatedAt: productRow.updated_at,
      variants,
      images,
    },
  };
}

async function validateCategoryAndBrandForProduct(input: {
  categoryId: string;
  brandId: string | null;
  requireActiveForPublish: boolean;
}): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return { ok: false, status: 503, message: "Credenciais administrativas ausentes." };
  }

  const { data: cat } = await adminClient
    .from("categories")
    .select("id, is_active, archived_at")
    .eq("id", input.categoryId)
    .maybeSingle();

  if (!cat || cat.archived_at) {
    return {
      ok: false,
      status: 400,
      message: "A categoria selecionada não existe ou foi arquivada.",
    };
  }
  if (input.requireActiveForPublish && !cat.is_active) {
    return {
      ok: false,
      status: 400,
      message: "Não é possível publicar produto em categoria desativada.",
    };
  }

  if (input.brandId) {
    const { data: brand } = await adminClient
      .from("brands")
      .select("id, is_active, archived_at")
      .eq("id", input.brandId)
      .maybeSingle();

    if (!brand || brand.archived_at) {
      return {
        ok: false,
        status: 400,
        message: "A marca selecionada não existe ou foi arquivada.",
      };
    }
    if (input.requireActiveForPublish && !brand.is_active) {
      return {
        ok: false,
        status: 400,
        message: "Não é possível publicar produto vinculado a marca desativada.",
      };
    }
  }

  return { ok: true };
}

export async function createAdminProduct(input: {
  data: z.infer<typeof productCreateSchema>;
  actor: AdminIdentity;
  request?: Request;
}): Promise<
  | { ok: true; product: AdminProductDetailRecord }
  | { ok: false; status: number; message: string; code?: string }
> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return { ok: false, status: 503, message: "Credenciais administrativas ausentes." };
  }

  const willPublish = input.data.status === "published";
  if (willPublish && !input.data.initialVariant.isActive) {
    return {
      ok: false,
      status: 400,
      message: "Para publicar o produto, a variante inicial precisa estar ativa.",
    };
  }

  const relationsCheck = await validateCategoryAndBrandForProduct({
    categoryId: input.data.categoryId,
    brandId: input.data.brandId,
    requireActiveForPublish: willPublish,
  });
  if (!relationsCheck.ok) {
    return relationsCheck;
  }

  const nowIso = new Date().toISOString();
  const productInsert: Record<string, unknown> = {
    category_id: input.data.categoryId,
    brand_id: input.data.brandId,
    name: input.data.name,
    slug: input.data.slug,
    short_description: input.data.shortDescription,
    description: input.data.description,
    status: input.data.status,
    is_best_seller: input.data.isBestSeller,
    is_daily_deal: input.data.isDailyDeal,
    daily_deal_ends_at: input.data.dailyDealEndsAt,
    seo_title: input.data.seoTitle,
    seo_description: input.data.seoDescription,
    published_at: willPublish ? nowIso : null,
    archived_at: input.data.status === "archived" ? nowIso : null,
  };

  if (input.data.tags.length > 0 || input.data.canonicalUrl !== null) {
    productInsert.tags = input.data.tags;
    productInsert.canonical_url = input.data.canonicalUrl;
  }

  const { data: createdProduct, error: productError } = await adminClient
    .from("products")
    .insert(productInsert)
    .select("id")
    .single();

  if (productError || !createdProduct) {
    return {
      ok: false,
      ...formatCatalogDbError(productError, "Não foi possível criar o produto."),
    };
  }

  const variantPayload = input.data.initialVariant;
  const { data: createdVariant, error: variantError } = await adminClient
    .from("product_variants")
    .insert({
      product_id: createdProduct.id,
      sku: variantPayload.sku,
      gtin: variantPayload.gtin,
      title: variantPayload.title,
      attributes: variantPayload.attributes,
      price_cents: variantPayload.priceCents,
      promo_price_cents: variantPayload.promoPriceCents ?? null,
      cost_cents: variantPayload.costCents ?? null,
      weight_grams: variantPayload.weightGrams,
      height_cm: variantPayload.heightCm,
      width_cm: variantPayload.widthCm,
      length_cm: variantPayload.lengthCm,
      is_active: variantPayload.isActive,
    })
    .select("id")
    .single();

  if (variantError || !createdVariant) {
    // Rollback compensatório para não deixar produto órfão sem SKU inicial.
    await adminClient.from("products").delete().eq("id", createdProduct.id);
    return {
      ok: false,
      ...formatCatalogDbError(variantError, "Não foi possível criar a variante inicial do produto."),
    };
  }

  await recordAdminActionAudit({
    actor: input.actor,
    action: "catalog.product_created",
    entityType: "product",
    entityId: createdProduct.id as string,
    request: input.request,
    metadata: {
      slug: input.data.slug,
      status: input.data.status,
      initialSku: variantPayload.sku,
    },
  });

  const detail = await getAdminProductDetail(createdProduct.id as string);
  if (!detail.ok) return detail;
  return { ok: true, product: detail.product };
}

export async function updateAdminProduct(input: {
  productId: string;
  data: z.infer<typeof productUpdateSchema>;
  actor: AdminIdentity;
  request?: Request;
}): Promise<
  | { ok: true; product: AdminProductDetailRecord }
  | { ok: false; status: number; message: string; code?: string }
> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return { ok: false, status: 503, message: "Credenciais administrativas ausentes." };
  }

  const currentRes = await getAdminProductDetail(input.productId);
  if (!currentRes.ok) {
    return currentRes;
  }

  const current = currentRes.product;
  if (!currentRes.migration0008Pending && current.version !== input.data.expectedVersion) {
    return {
      ok: false,
      status: 409,
      code: "version_conflict",
      message:
        "Este produto foi atualizado em outra sessão. Recarregue a página antes de salvar.",
    };
  }

  const nextCategoryId = input.data.categoryId ?? current.categoryId;
  const nextBrandId = input.data.brandId !== undefined ? input.data.brandId : current.brandId;
  const nextStatus = input.data.status ?? current.status;
  const willPublish = nextStatus === "published";

  if (willPublish) {
    const activeVariants = current.variants.filter((v) => !v.archivedAt && v.isActive && v.priceCents > 0);
    if (activeVariants.length === 0) {
      return {
        ok: false,
        status: 400,
        message: "Para publicar o produto, mantenha pelo menos 1 variante ativa com preço válido.",
      };
    }
  }

  const relationsCheck = await validateCategoryAndBrandForProduct({
    categoryId: nextCategoryId,
    brandId: nextBrandId,
    requireActiveForPublish: willPublish,
  });
  if (!relationsCheck.ok) {
    return relationsCheck;
  }

  const patch: Record<string, unknown> = {};
  if (input.data.categoryId !== undefined) patch.category_id = input.data.categoryId;
  if (input.data.brandId !== undefined) patch.brand_id = input.data.brandId;
  if (input.data.name !== undefined) patch.name = input.data.name;
  if (input.data.slug !== undefined) patch.slug = input.data.slug;
  if (input.data.shortDescription !== undefined) patch.short_description = input.data.shortDescription;
  if (input.data.description !== undefined) patch.description = input.data.description;
  if (input.data.isBestSeller !== undefined) patch.is_best_seller = input.data.isBestSeller;
  if (input.data.isDailyDeal !== undefined) patch.is_daily_deal = input.data.isDailyDeal;
  if (input.data.dailyDealEndsAt !== undefined) patch.daily_deal_ends_at = input.data.dailyDealEndsAt;
  if (input.data.seoTitle !== undefined) patch.seo_title = input.data.seoTitle;
  if (input.data.seoDescription !== undefined) patch.seo_description = input.data.seoDescription;
  if (!currentRes.migration0008Pending) {
    if (input.data.tags !== undefined) patch.tags = input.data.tags;
    if (input.data.canonicalUrl !== undefined) patch.canonical_url = input.data.canonicalUrl;
  }

  if (input.data.status !== undefined) {
    patch.status = input.data.status;
    if (input.data.status === "published") {
      patch.archived_at = null;
      if (!current.publishedAt) {
        patch.published_at = new Date().toISOString();
      }
    } else if (input.data.status === "archived") {
      patch.archived_at = new Date().toISOString();
    } else {
      patch.archived_at = null;
    }
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, status: 400, message: "Nenhuma alteração enviada." };
  }

  let updateQuery = adminClient.from("products").update(patch).eq("id", input.productId);
  if (!currentRes.migration0008Pending) {
    updateQuery = updateQuery.eq("version", input.data.expectedVersion);
  }

  const { data: updatedRows, error: updateError } = await updateQuery.select("id");
  if (updateError) {
    return {
      ok: false,
      ...formatCatalogDbError(updateError, "Não foi possível atualizar o produto."),
    };
  }
  if (!updatedRows || updatedRows.length === 0) {
    return {
      ok: false,
      status: 409,
      code: "version_conflict",
      message: "Conflito de versão otimista ao salvar o produto. Recarregue e tente novamente.",
    };
  }

  await recordAdminActionAudit({
    actor: input.actor,
    action: "catalog.product_updated",
    entityType: "product",
    entityId: input.productId,
    request: input.request,
    metadata: { fields: Object.keys(patch), status: nextStatus },
  });

  const detail = await getAdminProductDetail(input.productId);
  if (!detail.ok) return detail;
  return { ok: true, product: detail.product };
}

export async function bulkUpdateAdminProducts(input: {
  data: z.infer<typeof productBulkActionSchema>;
  actor: AdminIdentity;
  request?: Request;
}): Promise<
  | { ok: true; updatedCount: number; skippedCount: number }
  | { ok: false; status: number; message: string; code?: string }
> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return { ok: false, status: 503, message: "Credenciais administrativas ausentes." };
  }

  let targetIds = input.data.ids;
  let skippedCount = 0;

  if (input.data.action === "publish") {
    const [{ data: variants }, { data: productsMeta }] = await Promise.all([
      adminClient
        .from("product_variants")
        .select("product_id, is_active, archived_at, price_cents")
        .in("product_id", targetIds),
      adminClient
        .from("products")
        .select("id, category_id, brand_id, categories!inner(is_active, archived_at), brands(is_active, archived_at)")
        .in("id", targetIds),
    ]);

    const productsWithActiveVariant = new Set<string>();
    for (const v of variants ?? []) {
      if (!v.archived_at && v.is_active && Number(v.price_cents) > 0) {
        productsWithActiveVariant.add(v.product_id as string);
      }
    }

    const publishableProducts = new Set<string>();
    for (const prod of productsMeta ?? []) {
      const pid = prod.id as string;
      if (!productsWithActiveVariant.has(pid)) continue;
      const cat = Array.isArray(prod.categories) ? prod.categories[0] : prod.categories;
      const catOk =
        cat &&
        typeof cat === "object" &&
        Boolean((cat as { is_active?: boolean }).is_active) &&
        !(cat as { archived_at?: string | null }).archived_at;
      if (!catOk) continue;

      if (prod.brand_id) {
        const brand = Array.isArray(prod.brands) ? prod.brands[0] : prod.brands;
        const brandOk =
          brand &&
          typeof brand === "object" &&
          Boolean((brand as { is_active?: boolean }).is_active) &&
          !(brand as { archived_at?: string | null }).archived_at;
        if (!brandOk) continue;
      }

      publishableProducts.add(pid);
    }

    const eligible = targetIds.filter((id) => publishableProducts.has(id));
    skippedCount = targetIds.length - eligible.length;
    targetIds = eligible;

    if (targetIds.length === 0) {
      return {
        ok: false,
        status: 400,
        message:
          "Nenhum dos produtos selecionados atende aos critérios de publicação (variante ativa com preço válido, categoria ativa e marca ativa).",
      };
    }
  }

  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = {};
  if (input.data.action === "publish") {
    patch.status = "published";
    patch.archived_at = null;
    patch.published_at = nowIso;
  } else if (input.data.action === "draft" || input.data.action === "restore") {
    patch.status = "draft";
    patch.archived_at = null;
  } else if (input.data.action === "archive") {
    patch.status = "archived";
    patch.archived_at = nowIso;
  }

  const { data: updated, error } = await adminClient
    .from("products")
    .update(patch)
    .in("id", targetIds)
    .select("id");

  if (error) {
    return {
      ok: false,
      ...formatCatalogDbError(error, "Não foi possível executar a ação em lote."),
    };
  }

  await recordAdminActionAudit({
    actor: input.actor,
    action: `catalog.products_bulk_${input.data.action}`,
    entityType: "product",
    entityId: null,
    request: input.request,
    metadata: { count: updated?.length ?? 0, skippedCount },
  });

  return { ok: true, updatedCount: updated?.length ?? 0, skippedCount };
}

export async function createAdminProductVariant(input: {
  productId: string;
  data: z.infer<typeof productVariantBaseSchema>;
  actor: AdminIdentity;
  request?: Request;
}): Promise<
  | { ok: true; product: AdminProductDetailRecord }
  | { ok: false; status: number; message: string; code?: string }
> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return { ok: false, status: 503, message: "Credenciais administrativas ausentes." };
  }

  const currentRes = await getAdminProductDetail(input.productId);
  if (!currentRes.ok) return currentRes;

  const normalizedIncoming = JSON.stringify(normalizeVariantAttributes(input.data.attributes));
  const duplicateAttrs = currentRes.product.variants.some(
    (v) => !v.archivedAt && JSON.stringify(v.attributes) === normalizedIncoming,
  );
  if (duplicateAttrs) {
    return {
      ok: false,
      status: 409,
      code: "duplicate_attributes",
      message: "Já existe uma variante ativa com essa mesma combinação de atributos neste produto.",
    };
  }

  const { data: created, error } = await adminClient
    .from("product_variants")
    .insert({
      product_id: input.productId,
      sku: input.data.sku,
      gtin: input.data.gtin,
      title: input.data.title,
      attributes: input.data.attributes,
      price_cents: input.data.priceCents,
      promo_price_cents: input.data.promoPriceCents ?? null,
      cost_cents: input.data.costCents ?? null,
      weight_grams: input.data.weightGrams,
      height_cm: input.data.heightCm,
      width_cm: input.data.widthCm,
      length_cm: input.data.lengthCm,
      is_active: input.data.isActive,
    })
    .select("id")
    .single();

  if (error || !created) {
    return {
      ok: false,
      ...formatCatalogDbError(error, "Não foi possível adicionar a variante."),
    };
  }

  await recordAdminActionAudit({
    actor: input.actor,
    action: "catalog.variant_created",
    entityType: "product_variant",
    entityId: created.id as string,
    request: input.request,
    metadata: { productId: input.productId, sku: input.data.sku },
  });

  const refreshed = await getAdminProductDetail(input.productId);
  if (!refreshed.ok) return refreshed;
  return { ok: true, product: refreshed.product };
}

export async function updateAdminProductVariant(input: {
  productId: string;
  data: z.infer<typeof productVariantUpdateSchema>;
  actor: AdminIdentity;
  request?: Request;
}): Promise<
  | { ok: true; product: AdminProductDetailRecord }
  | { ok: false; status: number; message: string; code?: string }
> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return { ok: false, status: 503, message: "Credenciais administrativas ausentes." };
  }

  const currentRes = await getAdminProductDetail(input.productId);
  if (!currentRes.ok) return currentRes;

  const target = currentRes.product.variants.find((v) => v.id === input.data.variantId);
  if (!target) {
    return { ok: false, status: 404, message: "Variante não encontrada neste produto." };
  }

  const effectivePrice = input.data.priceCents ?? target.priceCents;
  const effectivePromo =
    input.data.promoPriceCents !== undefined
      ? input.data.promoPriceCents
      : target.promoPriceCents;

  if (effectivePromo !== null && effectivePromo > effectivePrice) {
    return {
      ok: false,
      status: 400,
      message: "O preço promocional não pode ser maior que o preço regular da variante.",
    };
  }

  if (input.data.attributes !== undefined) {
    const normalizedIncoming = JSON.stringify(normalizeVariantAttributes(input.data.attributes));
    const duplicateAttrs = currentRes.product.variants.some(
      (v) =>
        v.id !== target.id &&
        !v.archivedAt &&
        JSON.stringify(v.attributes) === normalizedIncoming,
    );
    if (duplicateAttrs) {
      return {
        ok: false,
        status: 409,
        code: "duplicate_attributes",
        message: "Outra variante ativa já utiliza essa mesma combinação de atributos.",
      };
    }
  }

  const willBeInactiveOrArchived =
    input.data.archiveAction === "archive" || input.data.isActive === false;
  if (willBeInactiveOrArchived && currentRes.product.status === "published") {
    const otherActiveCount = currentRes.product.variants.filter(
      (v) => v.id !== target.id && !v.archivedAt && v.isActive,
    ).length;
    if (otherActiveCount === 0) {
      return {
        ok: false,
        status: 409,
        message:
          "Produto publicado precisa manter pelo menos 1 variante ativa. Volte o produto para rascunho antes de desativar a última variante.",
      };
    }
  }

  const patch: Record<string, unknown> = {};
  if (input.data.sku !== undefined) patch.sku = input.data.sku;
  if (input.data.gtin !== undefined) patch.gtin = input.data.gtin;
  if (input.data.title !== undefined) patch.title = input.data.title;
  if (input.data.attributes !== undefined) patch.attributes = input.data.attributes;
  if (input.data.priceCents !== undefined) patch.price_cents = input.data.priceCents;
  if (input.data.promoPriceCents !== undefined) patch.promo_price_cents = input.data.promoPriceCents;
  if (input.data.costCents !== undefined) patch.cost_cents = input.data.costCents;
  if (input.data.weightGrams !== undefined) patch.weight_grams = input.data.weightGrams;
  if (input.data.heightCm !== undefined) patch.height_cm = input.data.heightCm;
  if (input.data.widthCm !== undefined) patch.width_cm = input.data.widthCm;
  if (input.data.lengthCm !== undefined) patch.length_cm = input.data.lengthCm;
  if (input.data.isActive !== undefined) patch.is_active = input.data.isActive;
  if (input.data.archiveAction === "archive") {
    patch.archived_at = new Date().toISOString();
    patch.is_active = false;
  } else if (input.data.archiveAction === "restore") {
    patch.archived_at = null;
  }

  const { error } = await adminClient
    .from("product_variants")
    .update(patch)
    .eq("id", target.id)
    .eq("product_id", input.productId);

  if (error) {
    return {
      ok: false,
      ...formatCatalogDbError(error, "Não foi possível atualizar a variante."),
    };
  }

  await recordAdminActionAudit({
    actor: input.actor,
    action: "catalog.variant_updated",
    entityType: "product_variant",
    entityId: target.id,
    request: input.request,
    metadata: { productId: input.productId, fields: Object.keys(patch) },
  });

  const refreshed = await getAdminProductDetail(input.productId);
  if (!refreshed.ok) return refreshed;
  return { ok: true, product: refreshed.product };
}

export async function addAdminProductImage(input: {
  productId: string;
  data: z.infer<typeof productImageCreateSchema>;
  actor: AdminIdentity;
  request?: Request;
}): Promise<
  | { ok: true; product: AdminProductDetailRecord }
  | { ok: false; status: number; message: string; code?: string }
> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return { ok: false, status: 503, message: "Credenciais administrativas ausentes." };
  }

  const currentRes = await getAdminProductDetail(input.productId);
  if (!currentRes.ok) return currentRes;

  const existingImages = currentRes.product.images;
  const maxPos = existingImages.reduce((acc, item) => Math.max(acc, item.position), -1);
  const shouldBePrimary =
    input.data.isPrimary || (!input.data.variantId && !existingImages.some((i) => i.isPrimary));

  if (shouldBePrimary) {
    let clearQuery = adminClient
      .from("product_images")
      .update({ is_primary: false })
      .eq("product_id", input.productId)
      .eq("is_primary", true);

    clearQuery = input.data.variantId
      ? clearQuery.eq("variant_id", input.data.variantId)
      : clearQuery.is("variant_id", null);

    await clearQuery;
  }

  const { data: created, error } = await adminClient
    .from("product_images")
    .insert({
      product_id: input.productId,
      variant_id: input.data.variantId,
      storage_path: input.data.storagePath,
      alt_text: input.data.altText,
      position: maxPos + 1,
      is_primary: shouldBePrimary,
    })
    .select("id")
    .single();

  if (error || !created) {
    return {
      ok: false,
      ...formatCatalogDbError(error, "Não foi possível vincular a imagem ao produto."),
    };
  }

  await recordAdminActionAudit({
    actor: input.actor,
    action: "catalog.product_image_added",
    entityType: "product_image",
    entityId: created.id as string,
    request: input.request,
    metadata: { productId: input.productId, storagePath: input.data.storagePath },
  });

  const refreshed = await getAdminProductDetail(input.productId);
  if (!refreshed.ok) return refreshed;
  return { ok: true, product: refreshed.product };
}

export async function patchAdminProductImages(input: {
  productId: string;
  data: z.infer<typeof productImagePatchSchema>;
  actor: AdminIdentity;
  request?: Request;
}): Promise<
  | { ok: true; product: AdminProductDetailRecord }
  | { ok: false; status: number; message: string; code?: string }
> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return { ok: false, status: 503, message: "Credenciais administrativas ausentes." };
  }

  const currentRes = await getAdminProductDetail(input.productId);
  if (!currentRes.ok) return currentRes;

  if (input.data.action === "set_primary") {
    const targetImageId = input.data.imageId;
    const target = currentRes.product.images.find((i) => i.id === targetImageId);
    if (!target) {
      return { ok: false, status: 404, message: "Imagem não encontrada." };
    }

    let clearQuery = adminClient
      .from("product_images")
      .update({ is_primary: false })
      .eq("product_id", input.productId)
      .eq("is_primary", true);

    clearQuery = target.variantId
      ? clearQuery.eq("variant_id", target.variantId)
      : clearQuery.is("variant_id", null);

    await clearQuery;

    const { error } = await adminClient
      .from("product_images")
      .update({ is_primary: true })
      .eq("id", target.id)
      .eq("product_id", input.productId);

    if (error) {
      return {
        ok: false,
        ...formatCatalogDbError(error, "Não foi possível definir a imagem principal."),
      };
    }
  } else if (input.data.action === "update_meta") {
    const { error } = await adminClient
      .from("product_images")
      .update({
        alt_text: input.data.altText,
        variant_id: input.data.variantId,
      })
      .eq("id", input.data.imageId)
      .eq("product_id", input.productId);

    if (error) {
      return {
        ok: false,
        ...formatCatalogDbError(error, "Não foi possível atualizar os metadados da imagem."),
      };
    }
  } else if (input.data.action === "reorder") {
    for (let index = 0; index < input.data.orderedIds.length; index += 1) {
      const imageId = input.data.orderedIds[index];
      const { error } = await adminClient
        .from("product_images")
        .update({ position: index })
        .eq("id", imageId)
        .eq("product_id", input.productId);

      if (error) {
        return {
          ok: false,
          ...formatCatalogDbError(error, "Não foi possível reordenar as imagens."),
        };
      }
    }
  }

  await recordAdminActionAudit({
    actor: input.actor,
    action: `catalog.product_images_${input.data.action}`,
    entityType: "product",
    entityId: input.productId,
    request: input.request,
  });

  const refreshed = await getAdminProductDetail(input.productId);
  if (!refreshed.ok) return refreshed;
  return { ok: true, product: refreshed.product };
}

export async function deleteAdminProductImage(input: {
  productId: string;
  imageId: string;
  actor: AdminIdentity;
  request?: Request;
}): Promise<
  | { ok: true; product: AdminProductDetailRecord }
  | { ok: false; status: number; message: string; code?: string }
> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return { ok: false, status: 503, message: "Credenciais administrativas ausentes." };
  }

  const currentRes = await getAdminProductDetail(input.productId);
  if (!currentRes.ok) return currentRes;

  const target = currentRes.product.images.find((i) => i.id === input.imageId);
  if (!target) {
    return { ok: false, status: 404, message: "Imagem não encontrada." };
  }

  const { error } = await adminClient
    .from("product_images")
    .delete()
    .eq("id", target.id)
    .eq("product_id", input.productId);

  if (error) {
    return {
      ok: false,
      ...formatCatalogDbError(error, "Não foi possível excluir a imagem."),
    };
  }

  await removeCatalogMediaObjects([target.storagePath]);

  if (target.isPrimary && !target.variantId) {
    const nextCandidate = currentRes.product.images.find(
      (i) => i.id !== target.id && !i.variantId,
    );
    if (nextCandidate) {
      await adminClient
        .from("product_images")
        .update({ is_primary: true })
        .eq("id", nextCandidate.id);
    }
  }

  await recordAdminActionAudit({
    actor: input.actor,
    action: "catalog.product_image_deleted",
    entityType: "product_image",
    entityId: target.id,
    request: input.request,
    metadata: { productId: input.productId, storagePath: target.storagePath },
  });

  const refreshed = await getAdminProductDetail(input.productId);
  if (!refreshed.ok) return refreshed;
  return { ok: true, product: refreshed.product };
}
