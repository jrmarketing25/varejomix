import "server-only";

import type { z } from "zod";
import { recordAdminActionAudit } from "@/lib/admin/audit";
import type { brandPayloadSchema, brandUpdateSchema } from "@/lib/admin/catalog-schemas";
import type { AdminIdentity } from "@/lib/admin/roles";
import { removeCatalogMediaObjects } from "@/lib/admin/storage";
import { buildCatalogMediaUrl, formatCatalogDbError } from "@/lib/catalog-media";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface AdminBrandRecord {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logoPath: string | null;
  logoUrl: string | null;
  websiteUrl: string | null;
  isActive: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  productCount: number;
  totalProductCount: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface RawBrandRow {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  logo_path: string | null;
  website_url?: string | null;
  is_active: boolean;
  seo_title?: string | null;
  seo_description?: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

const FULL_BRAND_SELECT =
  "id, name, slug, description, logo_path, website_url, is_active, seo_title, seo_description, archived_at, created_at, updated_at";
const BASE_BRAND_SELECT =
  "id, name, slug, logo_path, is_active, archived_at, created_at, updated_at";

export async function listAdminBrands(): Promise<
  | {
      ok: true;
      brands: AdminBrandRecord[];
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
  let rows: RawBrandRow[] = [];

  const fullRes = await adminClient
    .from("brands")
    .select(FULL_BRAND_SELECT)
    .order("name", { ascending: true });

  if (fullRes.error) {
    const mapped = formatCatalogDbError(fullRes.error, "Falha ao listar marcas.");
    if (mapped.code === "migration_0008_required") {
      migration0008Pending = true;
      const baseRes = await adminClient
        .from("brands")
        .select(BASE_BRAND_SELECT)
        .order("name", { ascending: true });
      if (baseRes.error) {
        const baseMapped = formatCatalogDbError(baseRes.error, "Falha ao listar marcas.");
        return { ok: false, ...baseMapped };
      }
      rows = (baseRes.data ?? []) as RawBrandRow[];
    } else {
      return { ok: false, ...mapped };
    }
  } else {
    rows = (fullRes.data ?? []) as RawBrandRow[];
  }

  const { data: productRows } = await adminClient
    .from("products")
    .select("brand_id, archived_at")
    .not("brand_id", "is", null);

  const activeProductsCount = new Map<string, number>();
  const totalProductsCount = new Map<string, number>();
  for (const product of productRows ?? []) {
    const brandId = product.brand_id as string | null;
    if (!brandId) continue;
    totalProductsCount.set(brandId, (totalProductsCount.get(brandId) ?? 0) + 1);
    if (!product.archived_at) {
      activeProductsCount.set(brandId, (activeProductsCount.get(brandId) ?? 0) + 1);
    }
  }

  const brands: AdminBrandRecord[] = rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? null,
    logoPath: row.logo_path,
    logoUrl: buildCatalogMediaUrl(row.logo_path),
    websiteUrl: row.website_url ?? null,
    isActive: row.is_active,
    seoTitle: row.seo_title ?? null,
    seoDescription: row.seo_description ?? null,
    productCount: activeProductsCount.get(row.id) ?? 0,
    totalProductCount: totalProductsCount.get(row.id) ?? 0,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));

  return { ok: true, brands, migration0008Pending };
}

export async function createAdminBrand(input: {
  data: z.infer<typeof brandPayloadSchema>;
  actor: AdminIdentity;
  request?: Request;
}): Promise<
  | { ok: true; brand: AdminBrandRecord }
  | { ok: false; status: number; message: string; code?: string }
> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return { ok: false, status: 503, message: "Credenciais administrativas ausentes." };
  }

  const insertPayload: Record<string, unknown> = {
    name: input.data.name,
    slug: input.data.slug,
    logo_path: input.data.logoPath,
    is_active: input.data.isActive,
  };

  if (
    input.data.description !== null ||
    input.data.websiteUrl !== null ||
    input.data.seoTitle !== null ||
    input.data.seoDescription !== null
  ) {
    insertPayload.description = input.data.description;
    insertPayload.website_url = input.data.websiteUrl;
    insertPayload.seo_title = input.data.seoTitle;
    insertPayload.seo_description = input.data.seoDescription;
  }

  const { data: created, error } = await adminClient
    .from("brands")
    .insert(insertPayload)
    .select("id")
    .single();

  if (error || !created) {
    const mapped = formatCatalogDbError(error, "Não foi possível criar a marca.");
    return { ok: false, ...mapped };
  }

  await recordAdminActionAudit({
    actor: input.actor,
    action: "catalog.brand_created",
    entityType: "brand",
    entityId: created.id as string,
    request: input.request,
    metadata: { slug: input.data.slug, name: input.data.name },
  });

  const list = await listAdminBrands();
  if (!list.ok) return list;
  const found = list.brands.find((b) => b.id === created.id);
  if (!found) {
    return { ok: false, status: 500, message: "Marca criada, mas não encontrada ao recarregar." };
  }
  return { ok: true, brand: found };
}

export async function updateAdminBrand(input: {
  brandId: string;
  data: z.infer<typeof brandUpdateSchema>;
  actor: AdminIdentity;
  request?: Request;
}): Promise<
  | { ok: true; brand: AdminBrandRecord }
  | { ok: false; status: number; message: string; code?: string }
> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return { ok: false, status: 503, message: "Credenciais administrativas ausentes." };
  }

  const { data: existing, error: fetchError } = await adminClient
    .from("brands")
    .select("id, logo_path")
    .eq("id", input.brandId)
    .maybeSingle();

  if (fetchError) {
    return { ok: false, status: 500, message: "Falha ao consultar a marca." };
  }
  if (!existing) {
    return { ok: false, status: 404, message: "Marca não encontrada." };
  }

  const patch: Record<string, unknown> = {};
  if (input.data.name !== undefined) patch.name = input.data.name;
  if (input.data.slug !== undefined) patch.slug = input.data.slug;
  if (input.data.description !== undefined) patch.description = input.data.description;
  if (input.data.logoPath !== undefined) patch.logo_path = input.data.logoPath;
  if (input.data.websiteUrl !== undefined) patch.website_url = input.data.websiteUrl;
  if (input.data.isActive !== undefined) patch.is_active = input.data.isActive;
  if (input.data.seoTitle !== undefined) patch.seo_title = input.data.seoTitle;
  if (input.data.seoDescription !== undefined) patch.seo_description = input.data.seoDescription;

  if (input.data.archiveAction === "archive") {
    patch.archived_at = new Date().toISOString();
    patch.is_active = false;
  } else if (input.data.archiveAction === "restore") {
    patch.archived_at = null;
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, status: 400, message: "Nenhuma alteração informada." };
  }

  let { error: updateError } = await adminClient
    .from("brands")
    .update(patch)
    .eq("id", input.brandId);

  if (updateError) {
    const mapped = formatCatalogDbError(updateError, "Não foi possível atualizar a marca.");
    const hasNonNull0008Field =
      (input.data.description !== undefined && input.data.description !== null) ||
      (input.data.websiteUrl !== undefined && input.data.websiteUrl !== null) ||
      (input.data.seoTitle !== undefined && input.data.seoTitle !== null) ||
      (input.data.seoDescription !== undefined && input.data.seoDescription !== null);

    if (mapped.code === "migration_0008_required" && !hasNonNull0008Field) {
      const basePatch = { ...patch };
      delete basePatch.description;
      delete basePatch.website_url;
      delete basePatch.seo_title;
      delete basePatch.seo_description;

      if (Object.keys(basePatch).length === 0) {
        return { ok: false, status: 400, message: "Nenhuma alteração informada." };
      }

      const retryRes = await adminClient
        .from("brands")
        .update(basePatch)
        .eq("id", input.brandId);
      updateError = retryRes.error;
    }
  }

  if (updateError) {
    const mapped = formatCatalogDbError(updateError, "Não foi possível atualizar a marca.");
    return { ok: false, ...mapped };
  }

  if (
    input.data.logoPath !== undefined &&
    existing.logo_path &&
    existing.logo_path !== input.data.logoPath
  ) {
    await removeCatalogMediaObjects([existing.logo_path as string]);
  }

  await recordAdminActionAudit({
    actor: input.actor,
    action: input.data.archiveAction
      ? `catalog.brand_${input.data.archiveAction}d`
      : "catalog.brand_updated",
    entityType: "brand",
    entityId: input.brandId,
    request: input.request,
    metadata: { fields: Object.keys(patch) },
  });

  const list = await listAdminBrands();
  if (!list.ok) return list;
  const found = list.brands.find((b) => b.id === input.brandId);
  if (!found) {
    return { ok: false, status: 404, message: "Marca não encontrada após atualização." };
  }
  return { ok: true, brand: found };
}

export async function archiveOrGuardDeleteBrand(input: {
  brandId: string;
  actor: AdminIdentity;
  request?: Request;
}): Promise<
  | { ok: true; archived: boolean }
  | { ok: false; status: number; message: string; code?: string }
> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return { ok: false, status: 503, message: "Credenciais administrativas ausentes." };
  }

  const { count: linkedProducts } = await adminClient
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("brand_id", input.brandId);

  if ((linkedProducts ?? 0) > 0) {
    return {
      ok: false,
      status: 409,
      message:
        "Marcas vinculadas a produtos nunca são excluídas fisicamente. Use desativação ou arquivamento.",
      code: "brand_has_products",
    };
  }

  const result = await updateAdminBrand({
    brandId: input.brandId,
    data: { archiveAction: "archive" },
    actor: input.actor,
    request: input.request,
  });

  if (!result.ok) {
    return result;
  }

  return { ok: true, archived: true };
}
