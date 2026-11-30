import "server-only";

import type { z } from "zod";
import { recordAdminActionAudit } from "@/lib/admin/audit";
import type {
  categoryPayloadSchema,
  categoryUpdateSchema,
} from "@/lib/admin/catalog-schemas";
import type { AdminIdentity } from "@/lib/admin/roles";
import { removeCatalogMediaObjects } from "@/lib/admin/storage";
import { buildCatalogMediaUrl, formatCatalogDbError } from "@/lib/catalog-media";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface AdminCategoryRecord {
  id: string;
  parentId: string | null;
  parentName: string | null;
  depth: number;
  name: string;
  slug: string;
  description: string | null;
  imagePath: string | null;
  imageUrl: string | null;
  iconName: string | null;
  isActive: boolean;
  sortOrder: number;
  seoTitle: string | null;
  seoDescription: string | null;
  productCount: number;
  totalProductCount: number;
  childCount: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface RawCategoryRow {
  id: string;
  parent_id: string | null;
  name: string;
  slug: string;
  description: string | null;
  image_path: string | null;
  icon_name?: string | null;
  is_active: boolean;
  sort_order: number;
  seo_title?: string | null;
  seo_description?: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

const FULL_CATEGORY_SELECT =
  "id, parent_id, name, slug, description, image_path, icon_name, is_active, sort_order, seo_title, seo_description, archived_at, created_at, updated_at";
const BASE_CATEGORY_SELECT =
  "id, parent_id, name, slug, description, image_path, is_active, sort_order, archived_at, created_at, updated_at";

function computeCategoryDepth(
  categoryId: string,
  byId: Map<string, RawCategoryRow>,
): number {
  let depth = 0;
  let current = byId.get(categoryId)?.parent_id ?? null;
  const visited = new Set<string>([categoryId]);

  while (current && !visited.has(current) && depth < 32) {
    visited.add(current);
    depth += 1;
    current = byId.get(current)?.parent_id ?? null;
  }

  return depth;
}

function wouldCreateCategoryCycle(
  categoryId: string,
  nextParentId: string | null,
  byId: Map<string, { parent_id: string | null }>,
): boolean {
  if (!nextParentId) return false;
  if (nextParentId === categoryId) return true;

  let cursor: string | null = nextParentId;
  const visited = new Set<string>();
  while (cursor && !visited.has(cursor)) {
    if (cursor === categoryId) {
      return true;
    }
    visited.add(cursor);
    cursor = byId.get(cursor)?.parent_id ?? null;
  }
  return false;
}

export async function listAdminCategories(): Promise<
  | {
      ok: true;
      categories: AdminCategoryRecord[];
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
  let rows: RawCategoryRow[] = [];

  const fullRes = await adminClient
    .from("categories")
    .select(FULL_CATEGORY_SELECT)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  if (fullRes.error) {
    const mapped = formatCatalogDbError(fullRes.error, "Falha ao listar categorias.");
    if (mapped.code === "migration_0008_required") {
      migration0008Pending = true;
      const baseRes = await adminClient
        .from("categories")
        .select(BASE_CATEGORY_SELECT)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true });
      if (baseRes.error) {
        const baseMapped = formatCatalogDbError(baseRes.error, "Falha ao listar categorias.");
        return { ok: false, ...baseMapped };
      }
      rows = (baseRes.data ?? []) as RawCategoryRow[];
    } else {
      return { ok: false, ...mapped };
    }
  } else {
    rows = (fullRes.data ?? []) as RawCategoryRow[];
  }

  const { data: productRows } = await adminClient
    .from("products")
    .select("category_id, archived_at");

  const activeProductsCount = new Map<string, number>();
  const totalProductsCount = new Map<string, number>();
  for (const product of productRows ?? []) {
    const catId = product.category_id as string;
    totalProductsCount.set(catId, (totalProductsCount.get(catId) ?? 0) + 1);
    if (!product.archived_at) {
      activeProductsCount.set(catId, (activeProductsCount.get(catId) ?? 0) + 1);
    }
  }

  const childCounts = new Map<string, number>();
  const byId = new Map<string, RawCategoryRow>();
  for (const row of rows) {
    byId.set(row.id, row);
    if (row.parent_id && !row.archived_at) {
      childCounts.set(row.parent_id, (childCounts.get(row.parent_id) ?? 0) + 1);
    }
  }

  const categories: AdminCategoryRecord[] = rows.map((row) => ({
    id: row.id,
    parentId: row.parent_id,
    parentName: row.parent_id ? (byId.get(row.parent_id)?.name ?? null) : null,
    depth: computeCategoryDepth(row.id, byId),
    name: row.name,
    slug: row.slug,
    description: row.description,
    imagePath: row.image_path,
    imageUrl: buildCatalogMediaUrl(row.image_path),
    iconName: row.icon_name ?? null,
    isActive: row.is_active,
    sortOrder: row.sort_order,
    seoTitle: row.seo_title ?? null,
    seoDescription: row.seo_description ?? null,
    productCount: activeProductsCount.get(row.id) ?? 0,
    totalProductCount: totalProductsCount.get(row.id) ?? 0,
    childCount: childCounts.get(row.id) ?? 0,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));

  return { ok: true, categories, migration0008Pending };
}

export async function createAdminCategory(input: {
  data: z.infer<typeof categoryPayloadSchema>;
  actor: AdminIdentity;
  request?: Request;
}): Promise<
  | { ok: true; category: AdminCategoryRecord }
  | { ok: false; status: number; message: string; code?: string }
> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return { ok: false, status: 503, message: "Credenciais administrativas ausentes." };
  }

  if (input.data.parentId) {
    const { data: parentRow } = await adminClient
      .from("categories")
      .select("id, archived_at")
      .eq("id", input.data.parentId)
      .maybeSingle();

    if (!parentRow || parentRow.archived_at) {
      return {
        ok: false,
        status: 400,
        message: "A categoria pai selecionada não existe ou está arquivada.",
      };
    }
  }

  const insertPayload: Record<string, unknown> = {
    parent_id: input.data.parentId,
    name: input.data.name,
    slug: input.data.slug,
    description: input.data.description,
    image_path: input.data.imagePath,
    is_active: input.data.isActive,
    sort_order: input.data.sortOrder,
  };

  if (input.data.iconName !== null || input.data.seoTitle !== null || input.data.seoDescription !== null) {
    insertPayload.icon_name = input.data.iconName;
    insertPayload.seo_title = input.data.seoTitle;
    insertPayload.seo_description = input.data.seoDescription;
  }

  const { data: created, error } = await adminClient
    .from("categories")
    .insert(insertPayload)
    .select("id")
    .single();

  if (error || !created) {
    const mapped = formatCatalogDbError(error, "Não foi possível criar a categoria.");
    return { ok: false, ...mapped };
  }

  await recordAdminActionAudit({
    actor: input.actor,
    action: "catalog.category_created",
    entityType: "category",
    entityId: created.id as string,
    request: input.request,
    metadata: { slug: input.data.slug, name: input.data.name },
  });

  const list = await listAdminCategories();
  if (!list.ok) {
    return list;
  }
  const found = list.categories.find((c) => c.id === created.id);
  if (!found) {
    return { ok: false, status: 500, message: "Categoria criada, mas não encontrada ao recarregar." };
  }

  return { ok: true, category: found };
}

export async function updateAdminCategory(input: {
  categoryId: string;
  data: z.infer<typeof categoryUpdateSchema>;
  actor: AdminIdentity;
  request?: Request;
}): Promise<
  | { ok: true; category: AdminCategoryRecord }
  | { ok: false; status: number; message: string; code?: string }
> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return { ok: false, status: 503, message: "Credenciais administrativas ausentes." };
  }

  const { data: allRows, error: fetchError } = await adminClient
    .from("categories")
    .select("id, parent_id, image_path, archived_at");

  if (fetchError || !allRows) {
    return { ok: false, status: 500, message: "Não foi possível verificar a árvore de categorias." };
  }

  const byId = new Map(
    allRows.map((row) => [
      row.id as string,
      {
        parent_id: row.parent_id as string | null,
        image_path: row.image_path as string | null,
        archived_at: row.archived_at as string | null,
      },
    ]),
  );

  const current = byId.get(input.categoryId);
  if (!current) {
    return { ok: false, status: 404, message: "Categoria não encontrada." };
  }

  if (input.data.parentId !== undefined) {
    if (wouldCreateCategoryCycle(input.categoryId, input.data.parentId, byId)) {
      return {
        ok: false,
        status: 400,
        message: "Hierarquia inválida: a categoria pai escolhida criaria um ciclo.",
      };
    }
    if (input.data.parentId) {
      const parentRow = byId.get(input.data.parentId);
      if (!parentRow || parentRow.archived_at) {
        return {
          ok: false,
          status: 400,
          message: "Categoria pai inexistente ou arquivada.",
        };
      }
    }
  }

  if (input.data.archiveAction === "archive") {
    const hasActiveChildren = allRows.some(
      (r) => r.parent_id === input.categoryId && !r.archived_at,
    );
    if (hasActiveChildren) {
      return {
        ok: false,
        status: 409,
        message:
          "Reatribua ou arquive as subcategorias vinculadas antes de arquivar esta categoria pai.",
      };
    }
  }

  const patch: Record<string, unknown> = {};
  if (input.data.parentId !== undefined) patch.parent_id = input.data.parentId;
  if (input.data.name !== undefined) patch.name = input.data.name;
  if (input.data.slug !== undefined) patch.slug = input.data.slug;
  if (input.data.description !== undefined) patch.description = input.data.description;
  if (input.data.imagePath !== undefined) patch.image_path = input.data.imagePath;
  if (input.data.iconName !== undefined) patch.icon_name = input.data.iconName;
  if (input.data.isActive !== undefined) patch.is_active = input.data.isActive;
  if (input.data.sortOrder !== undefined) patch.sort_order = input.data.sortOrder;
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
    .from("categories")
    .update(patch)
    .eq("id", input.categoryId);

  if (updateError) {
    const mapped = formatCatalogDbError(updateError, "Não foi possível atualizar a categoria.");
    const hasNonNull0008Field =
      (input.data.iconName !== undefined && input.data.iconName !== null) ||
      (input.data.seoTitle !== undefined && input.data.seoTitle !== null) ||
      (input.data.seoDescription !== undefined && input.data.seoDescription !== null);

    if (mapped.code === "migration_0008_required" && !hasNonNull0008Field) {
      const basePatch = { ...patch };
      delete basePatch.icon_name;
      delete basePatch.seo_title;
      delete basePatch.seo_description;

      if (Object.keys(basePatch).length === 0) {
        return { ok: false, status: 400, message: "Nenhuma alteração informada." };
      }

      const retryRes = await adminClient
        .from("categories")
        .update(basePatch)
        .eq("id", input.categoryId);
      updateError = retryRes.error;
    }
  }

  if (updateError) {
    const mapped = formatCatalogDbError(updateError, "Não foi possível atualizar a categoria.");
    return { ok: false, ...mapped };
  }

  if (
    input.data.imagePath !== undefined &&
    current.image_path &&
    current.image_path !== input.data.imagePath
  ) {
    await removeCatalogMediaObjects([current.image_path]);
  }

  await recordAdminActionAudit({
    actor: input.actor,
    action: input.data.archiveAction
      ? `catalog.category_${input.data.archiveAction}d`
      : "catalog.category_updated",
    entityType: "category",
    entityId: input.categoryId,
    request: input.request,
    metadata: { fields: Object.keys(patch) },
  });

  const list = await listAdminCategories();
  if (!list.ok) {
    return list;
  }
  const found = list.categories.find((c) => c.id === input.categoryId);
  if (!found) {
    return { ok: false, status: 404, message: "Categoria não encontrada após atualização." };
  }
  return { ok: true, category: found };
}

export async function archiveOrGuardDeleteCategory(input: {
  categoryId: string;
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
    .eq("category_id", input.categoryId);

  if ((linkedProducts ?? 0) > 0) {
    return {
      ok: false,
      status: 409,
      message:
        "Categorias vinculadas a produtos nunca são excluídas fisicamente. Use desativação ou arquivamento.",
      code: "category_has_products",
    };
  }

  const result = await updateAdminCategory({
    categoryId: input.categoryId,
    data: { archiveAction: "archive" },
    actor: input.actor,
    request: input.request,
  });

  if (!result.ok) {
    return result;
  }

  return { ok: true, archived: true };
}
