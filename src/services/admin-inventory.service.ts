import "server-only";

import type { z } from "zod";
import { recordAdminActionAudit } from "@/lib/admin/audit";
import type {
  inventoryLocationCreateSchema,
  stockAdjustmentSchema,
  stockEntrySchema,
} from "@/lib/admin/catalog-schemas";
import type { AdminIdentity } from "@/lib/admin/roles";
import { formatCatalogDbError } from "@/lib/catalog-media";
import type { StockMovementType } from "@/types/catalog";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface AdminInventoryLocationRecord {
  id: string;
  code: string;
  name: string;
  postalCode: string;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminVariantBalanceRow {
  variantId: string;
  productId: string;
  productName: string;
  productSlug: string;
  variantTitle: string;
  sku: string;
  locationId: string | null;
  locationCode: string | null;
  locationName: string | null;
  physicalQty: number;
  reservedQty: number;
  availableQty: number;
  stockState: "in_stock" | "low_stock" | "out_of_stock";
  updatedAt: string | null;
}

export interface AdminStockMovementRow {
  id: string;
  variantId: string;
  sku: string;
  productName: string;
  variantTitle: string;
  locationId: string;
  locationCode: string;
  locationName: string;
  movementType: StockMovementType;
  quantityDelta: number;
  physicalQtyBefore: number;
  physicalQtyAfter: number;
  referenceType: string | null;
  referenceId: string | null;
  idempotencyKey: string | null;
  reason: string;
  actorUserId: string | null;
  createdAt: string;
}

export interface AdminSkuOption {
  variantId: string;
  sku: string;
  productName: string;
  variantTitle: string;
}

export interface AdminInventoryOverviewResult {
  locations: AdminInventoryLocationRecord[];
  skuOptions: AdminSkuOption[];
  balances: AdminVariantBalanceRow[];
  movements: AdminStockMovementRow[];
  alerts: {
    outOfStockCount: number;
    lowStockCount: number;
    activeLocationsCount: number;
  };
}

export interface AdminInventoryFilters {
  q?: string;
  locationId?: string;
  stockState?: "all" | "in_stock" | "low_stock" | "out_of_stock";
  movementType?: "all" | StockMovementType;
}

const LOW_STOCK_THRESHOLD = 5;

export async function getAdminInventoryOverview(
  filters: AdminInventoryFilters = {},
): Promise<
  | { ok: true; data: AdminInventoryOverviewResult }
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

  const [locationsRes, variantsRes, balancesRes, movementsRes] = await Promise.all([
    adminClient
      .from("inventory_locations")
      .select("id, code, name, postal_code, is_default, is_active, created_at, updated_at")
      .order("is_default", { ascending: false })
      .order("name", { ascending: true }),
    adminClient
      .from("product_variants")
      .select("id, product_id, sku, title, is_active, archived_at, products!inner(name, slug, archived_at)")
      .is("archived_at", null)
      .is("products.archived_at", null)
      .order("sku", { ascending: true }),
    adminClient
      .from("inventory_balances")
      .select("id, variant_id, location_id, physical_qty, reserved_qty, available_qty, updated_at"),
    adminClient
      .from("stock_movements")
      .select(
        "id, variant_id, location_id, movement_type, quantity_delta, physical_qty_before, physical_qty_after, reference_type, reference_id, idempotency_key, reason, actor_user_id, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(120),
  ]);

  if (locationsRes.error || variantsRes.error || balancesRes.error || movementsRes.error) {
    const firstErr =
      locationsRes.error ?? variantsRes.error ?? balancesRes.error ?? movementsRes.error;
    return {
      ok: false,
      ...formatCatalogDbError(firstErr, "Não foi possível carregar os dados de estoque."),
    };
  }

  const locations: AdminInventoryLocationRecord[] = (locationsRes.data ?? []).map((loc) => ({
    id: String(loc.id),
    code: String(loc.code),
    name: String(loc.name),
    postalCode: String(loc.postal_code ?? "").trim(),
    isDefault: Boolean(loc.is_default),
    isActive: Boolean(loc.is_active),
    createdAt: String(loc.created_at),
    updatedAt: String(loc.updated_at),
  }));
  const locationById = new Map(locations.map((loc) => [loc.id, loc]));

  interface VariantMeta {
    variantId: string;
    productId: string;
    productName: string;
    productSlug: string;
    variantTitle: string;
    sku: string;
  }

  const variantById = new Map<string, VariantMeta>();
  const skuOptions: AdminSkuOption[] = [];

  for (const row of variantsRes.data ?? []) {
    const prodRaw = Array.isArray(row.products) ? row.products[0] : row.products;
    const productName =
      prodRaw && typeof prodRaw === "object" && "name" in prodRaw
        ? String(prodRaw.name)
        : "Produto";
    const productSlug =
      prodRaw && typeof prodRaw === "object" && "slug" in prodRaw
        ? String(prodRaw.slug)
        : "";

    const meta: VariantMeta = {
      variantId: row.id as string,
      productId: row.product_id as string,
      productName,
      productSlug,
      variantTitle: row.title as string,
      sku: row.sku as string,
    };
    variantById.set(meta.variantId, meta);
    skuOptions.push({
      variantId: meta.variantId,
      sku: meta.sku,
      productName: meta.productName,
      variantTitle: meta.variantTitle,
    });
  }

  const variantIdsWithBalances = new Set<string>();
  const rawBalances: AdminVariantBalanceRow[] = [];

  for (const bal of balancesRes.data ?? []) {
    const meta = variantById.get(bal.variant_id as string);
    if (!meta) continue;
    variantIdsWithBalances.add(meta.variantId);
    const loc = locationById.get(bal.location_id as string);
    const availableQty = Number(bal.available_qty ?? 0);
    const stockState =
      availableQty <= 0
        ? "out_of_stock"
        : availableQty <= LOW_STOCK_THRESHOLD
          ? "low_stock"
          : "in_stock";

    rawBalances.push({
      variantId: meta.variantId,
      productId: meta.productId,
      productName: meta.productName,
      productSlug: meta.productSlug,
      variantTitle: meta.variantTitle,
      sku: meta.sku,
      locationId: loc?.id ?? (bal.location_id as string),
      locationCode: loc?.code ?? null,
      locationName: loc?.name ?? null,
      physicalQty: Number(bal.physical_qty ?? 0),
      reservedQty: Number(bal.reserved_qty ?? 0),
      availableQty,
      stockState,
      updatedAt: (bal.updated_at as string | null) ?? null,
    });
  }

  // Inclui SKUs sem saldo lançado ainda para visibilidade operacional honesta
  for (const meta of variantById.values()) {
    if (!variantIdsWithBalances.has(meta.variantId)) {
      rawBalances.push({
        variantId: meta.variantId,
        productId: meta.productId,
        productName: meta.productName,
        productSlug: meta.productSlug,
        variantTitle: meta.variantTitle,
        sku: meta.sku,
        locationId: null,
        locationCode: null,
        locationName: null,
        physicalQty: 0,
        reservedQty: 0,
        availableQty: 0,
        stockState: "out_of_stock",
        updatedAt: null,
      });
    }
  }

  const outOfStockCount = rawBalances.filter((b) => b.stockState === "out_of_stock").length;
  const lowStockCount = rawBalances.filter((b) => b.stockState === "low_stock").length;

  const q = filters.q?.trim().toLowerCase() ?? "";
  const filteredBalances = rawBalances
    .filter((row) => {
      if (filters.locationId && row.locationId !== filters.locationId) return false;
      if (filters.stockState && filters.stockState !== "all" && row.stockState !== filters.stockState) {
        return false;
      }
      if (!q) return true;
      return (
        row.sku.toLowerCase().includes(q) ||
        row.productName.toLowerCase().includes(q) ||
        row.variantTitle.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => a.availableQty - b.availableQty || a.sku.localeCompare(b.sku));

  const movements: AdminStockMovementRow[] = (movementsRes.data ?? [])
    .map((m) => {
      const meta = variantById.get(m.variant_id as string);
      const loc = locationById.get(m.location_id as string);
      return {
        id: m.id as string,
        variantId: m.variant_id as string,
        sku: meta?.sku ?? "SKU removido",
        productName: meta?.productName ?? "Produto",
        variantTitle: meta?.variantTitle ?? "",
        locationId: m.location_id as string,
        locationCode: loc?.code ?? "—",
        locationName: loc?.name ?? "Depósito",
        movementType: m.movement_type as StockMovementType,
        quantityDelta: Number(m.quantity_delta),
        physicalQtyBefore: Number(m.physical_qty_before),
        physicalQtyAfter: Number(m.physical_qty_after),
        referenceType: (m.reference_type as string | null) ?? null,
        referenceId: (m.reference_id as string | null) ?? null,
        idempotencyKey: (m.idempotency_key as string | null) ?? null,
        reason: m.reason as string,
        actorUserId: (m.actor_user_id as string | null) ?? null,
        createdAt: m.created_at as string,
      };
    })
    .filter((row) => {
      if (filters.locationId && row.locationId !== filters.locationId) return false;
      if (filters.movementType && filters.movementType !== "all" && row.movementType !== filters.movementType) {
        return false;
      }
      if (!q) return true;
      return (
        row.sku.toLowerCase().includes(q) ||
        row.productName.toLowerCase().includes(q) ||
        row.reason.toLowerCase().includes(q)
      );
    });

  return {
    ok: true,
    data: {
      locations,
      skuOptions,
      balances: filteredBalances,
      movements,
    alerts: {
      outOfStockCount,
      lowStockCount,
      activeLocationsCount: locations.filter((l) => l.isActive).length,
    },
    },
  };
}

export async function createAdminInventoryLocation(input: {
  data: z.infer<typeof inventoryLocationCreateSchema>;
  actor: AdminIdentity;
  request?: Request;
}): Promise<
  | { ok: true; location: AdminInventoryLocationRecord }
  | { ok: false; status: number; message: string; code?: string }
> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return { ok: false, status: 503, message: "Credenciais administrativas ausentes." };
  }

  const { data, error } = await adminClient.rpc("admin_create_inventory_location", {
    p_code: input.data.code,
    p_name: input.data.name,
    p_postal_code: input.data.postalCode,
    p_is_default: input.data.isDefault,
    p_is_active: input.data.isActive,
    p_actor_user_id: input.actor.userId,
  });

  if (error) {
    return {
      ok: false,
      ...formatCatalogDbError(error, "Não foi possível cadastrar o depósito."),
    };
  }

  const createdRow = Array.isArray(data) ? data[0] : data;
  if (!createdRow || typeof createdRow !== "object") {
    return { ok: false, status: 500, message: "Resposta inesperada ao criar depósito." };
  }

  const raw = createdRow as Record<string, unknown>;
  const location: AdminInventoryLocationRecord = {
    id: String(raw.id),
    code: String(raw.code),
    name: String(raw.name),
    postalCode: String(raw.postal_code ?? "").trim(),
    isDefault: Boolean(raw.is_default),
    isActive: Boolean(raw.is_active),
    createdAt: String(raw.created_at),
    updatedAt: String(raw.updated_at),
  };
  await recordAdminActionAudit({
    actor: input.actor,
    action: "inventory.location_created",
    entityType: "inventory_location",
    entityId: location.id,
    request: input.request,
    metadata: { code: location.code, name: location.name },
  });

  return { ok: true, location };
}

export interface StockRpcResultRow {
  movement_id: string;
  physical_qty: number;
  reserved_qty: number;
  available_qty: number;
  applied: boolean;
}

export async function registerAdminStockEntry(input: {
  data: z.infer<typeof stockEntrySchema>;
  actor: AdminIdentity;
  request?: Request;
}): Promise<
  | { ok: true; result: StockRpcResultRow }
  | { ok: false; status: number; message: string; code?: string }
> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return { ok: false, status: 503, message: "Credenciais administrativas ausentes." };
  }

  const { data, error } = await adminClient.rpc("admin_stock_entry", {
    p_variant_id: input.data.variantId,
    p_location_id: input.data.locationId,
    p_quantity: input.data.quantity,
    p_reference_type: input.data.referenceType,
    p_reference_id: input.data.referenceId,
    p_idempotency_key: input.data.idempotencyKey,
    p_reason: input.data.reason,
    p_actor_user_id: input.actor.userId,
  });

  if (error) {
    return {
      ok: false,
      ...formatCatalogDbError(error, "Não foi possível registrar a entrada de estoque."),
    };
  }

  const row = (Array.isArray(data) ? data[0] : data) as StockRpcResultRow | undefined;
  if (!row) {
    return { ok: false, status: 500, message: "Resposta vazia da movimentação de estoque." };
  }

  await recordAdminActionAudit({
    actor: input.actor,
    action: "inventory.stock_entry",
    entityType: "stock_movement",
    entityId: row.movement_id,
    request: input.request,
    metadata: {
      variantId: input.data.variantId,
      locationId: input.data.locationId,
      quantity: input.data.quantity,
      applied: row.applied,
    },
  });

  return { ok: true, result: row };
}

export async function registerAdminStockAdjustment(input: {
  data: z.infer<typeof stockAdjustmentSchema>;
  actor: AdminIdentity;
  request?: Request;
}): Promise<
  | { ok: true; result: StockRpcResultRow }
  | { ok: false; status: number; message: string; code?: string }
> {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return { ok: false, status: 503, message: "Credenciais administrativas ausentes." };
  }

  const { data, error } = await adminClient.rpc("admin_stock_adjustment", {
    p_variant_id: input.data.variantId,
    p_location_id: input.data.locationId,
    p_quantity_delta: input.data.quantityDelta,
    p_reference_type: input.data.referenceType,
    p_reference_id: input.data.referenceId,
    p_idempotency_key: input.data.idempotencyKey,
    p_reason: input.data.reason,
    p_actor_user_id: input.actor.userId,
  });

  if (error) {
    return {
      ok: false,
      ...formatCatalogDbError(error, "Não foi possível registrar o ajuste de estoque."),
    };
  }

  const row = (Array.isArray(data) ? data[0] : data) as StockRpcResultRow | undefined;
  if (!row) {
    return { ok: false, status: 500, message: "Resposta vazia do ajuste de estoque." };
  }

  await recordAdminActionAudit({
    actor: input.actor,
    action: "inventory.stock_adjustment",
    entityType: "stock_movement",
    entityId: row.movement_id,
    request: input.request,
    metadata: {
      variantId: input.data.variantId,
      locationId: input.data.locationId,
      quantityDelta: input.data.quantityDelta,
      applied: row.applied,
    },
  });

  return { ok: true, result: row };
}
