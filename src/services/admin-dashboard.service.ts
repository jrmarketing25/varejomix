import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/supabase/admin-auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ProductStatus, StockMovementType } from "@/types/catalog";

export type DashboardMetricStatus =
  | "ok"
  | "requires_server_credentials"
  | "error";

export interface DashboardMetricCardData {
  key:
    | "total_products"
    | "published_products"
    | "draft_products"
    | "active_categories"
    | "active_brands"
    | "low_stock_variants"
    | "out_of_stock_variants";
  label: string;
  value: number | null;
  status: DashboardMetricStatus;
  source: string;
  note: string;
}

export interface DashboardRecentProduct {
  id: string;
  name: string;
  slug: string;
  status: ProductStatus;
  updatedAt: string;
}

export interface DashboardRecentMovement {
  id: string;
  sku: string;
  productName: string;
  locationCode: string;
  movementType: StockMovementType;
  quantityDelta: number;
  reason: string;
  createdAt: string;
}

export interface AdminDashboardMetricsResult {
  cards: DashboardMetricCardData[];
  recentProducts: DashboardRecentProduct[];
  recentMovements: DashboardRecentMovement[];
  privilegedQueriesEnabled: boolean;
  checkedAtIso: string;
}

function assertServerOnlyContext(): void {
  if (typeof window !== "undefined") {
    throw new Error("admin-dashboard.service.ts só pode ser executado no servidor.");
  }
}

function buildErrorCard(
  key: DashboardMetricCardData["key"],
  label: string,
  source: string,
): DashboardMetricCardData {
  return {
    key,
    label,
    value: null,
    status: "error",
    source,
    note: "Não foi possível consultar o indicador no momento.",
  };
}

const LOW_STOCK_THRESHOLD = 5;

/**
 * Consulta métricas operacionais reais do catálogo e estoque diretamente no PostgreSQL.
 * Sem números simulados de receita, vendas ou pedidos.
 */
export async function getAdminDashboardMetrics(): Promise<AdminDashboardMetricsResult> {
  assertServerOnlyContext();
  await requireAdmin();

  const checkedAtIso = new Date().toISOString();
  const adminClient = createSupabaseAdminClient();

  if (adminClient) {
    const [
      totalProductsRes,
      publishedProductsRes,
      draftProductsRes,
      activeCategoriesRes,
      activeBrandsRes,
      variantsRes,
      balancesRes,
      recentProductsRes,
      recentMovementsRes,
      locationsRes,
    ] = await Promise.all([
      adminClient.from("products").select("id", { count: "exact", head: true }),
      adminClient
        .from("products")
        .select("id", { count: "exact", head: true })
        .eq("status", "published")
        .is("archived_at", null),
      adminClient
        .from("products")
        .select("id", { count: "exact", head: true })
        .eq("status", "draft")
        .is("archived_at", null),
      adminClient
        .from("categories")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true)
        .is("archived_at", null),
      adminClient
        .from("brands")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true)
        .is("archived_at", null),
      adminClient
        .from("product_variants")
        .select("id, sku, product_id, products!inner(name, archived_at)")
        .eq("is_active", true)
        .is("archived_at", null)
        .is("products.archived_at", null),
      adminClient
        .from("inventory_balances")
        .select("variant_id, available_qty"),
      adminClient
        .from("products")
        .select("id, name, slug, status, updated_at")
        .order("updated_at", { ascending: false })
        .limit(5),
      adminClient
        .from("stock_movements")
        .select("id, variant_id, location_id, movement_type, quantity_delta, reason, created_at")
        .order("created_at", { ascending: false })
        .limit(5),
      adminClient.from("inventory_locations").select("id, code"),
    ]);

    let outOfStockVariantsCard: DashboardMetricCardData;
    let lowStockVariantsCard: DashboardMetricCardData;

    const variantMetaById = new Map<string, { sku: string; productName: string }>();
    for (const v of variantsRes.data ?? []) {
      const prodRaw = Array.isArray(v.products) ? v.products[0] : v.products;
      const productName =
        prodRaw && typeof prodRaw === "object" && "name" in prodRaw
          ? String(prodRaw.name)
          : "Produto";
      variantMetaById.set(String(v.id), {
        sku: String(v.sku),
        productName,
      });
    }

    if (variantsRes.error || balancesRes.error) {
      outOfStockVariantsCard = buildErrorCard(
        "out_of_stock_variants",
        "Variantes sem estoque",
        "public.product_variants + public.inventory_balances",
      );
      lowStockVariantsCard = buildErrorCard(
        "low_stock_variants",
        "Estoque baixo (<= 5)",
        "public.inventory_balances",
      );
    } else {
      const availableByVariantId = new Map<string, number>();
      for (const bal of balancesRes.data ?? []) {
        const vid = String(bal.variant_id);
        availableByVariantId.set(
          vid,
          (availableByVariantId.get(vid) ?? 0) + Number(bal.available_qty ?? 0),
        );
      }

      let outOfStockCount = 0;
      let lowStockCount = 0;
      for (const variant of variantsRes.data ?? []) {
        const totalAvailable = availableByVariantId.get(String(variant.id)) ?? 0;
        if (totalAvailable <= 0) {
          outOfStockCount += 1;
        } else if (totalAvailable <= LOW_STOCK_THRESHOLD) {
          lowStockCount += 1;
        }
      }

      outOfStockVariantsCard = {
        key: "out_of_stock_variants",
        label: "Variantes sem estoque",
        value: outOfStockCount,
        status: "ok",
        source: "public.product_variants + public.inventory_balances",
        note:
          (variantsRes.data?.length ?? 0) === 0
            ? "Nenhuma variante ativa cadastrada."
            : "SKUs ativos com saldo disponível zerado.",
      };

      lowStockVariantsCard = {
        key: "low_stock_variants",
        label: "Estoque baixo (<= 5)",
        value: lowStockCount,
        status: "ok",
        source: "public.inventory_balances (available_qty 1..5)",
        note: "SKUs ativos próximos da ruptura de estoque.",
      };
    }

    const locationCodeById = new Map<string, string>(
      (locationsRes.data ?? []).map((loc) => [String(loc.id), String(loc.code)]),
    );

    const recentProducts: DashboardRecentProduct[] = (recentProductsRes.data ?? []).map(
      (p) => ({
        id: String(p.id),
        name: String(p.name),
        slug: String(p.slug),
        status: p.status as ProductStatus,
        updatedAt: String(p.updated_at),
      }),
    );

    const recentMovements: DashboardRecentMovement[] = (recentMovementsRes.data ?? []).map(
      (m) => {
        const meta = variantMetaById.get(String(m.variant_id));
        return {
          id: String(m.id),
          sku: meta?.sku ?? "SKU",
          productName: meta?.productName ?? "Produto",
          locationCode: locationCodeById.get(String(m.location_id)) ?? "—",
          movementType: m.movement_type as StockMovementType,
          quantityDelta: Number(m.quantity_delta),
          reason: String(m.reason),
          createdAt: String(m.created_at),
        };
      },
    );

    return {
      privilegedQueriesEnabled: true,
      checkedAtIso,
      recentProducts,
      recentMovements,
      cards: [
        totalProductsRes.error
          ? buildErrorCard("total_products", "Produtos cadastrados", "public.products")
          : {
              key: "total_products",
              label: "Produtos cadastrados",
              value: totalProductsRes.count ?? 0,
              status: "ok",
              source: "public.products",
              note: "Total de itens (publicados, rascunhos e arquivados).",
            },
        publishedProductsRes.error
          ? buildErrorCard("published_products", "Produtos publicados", "public.products")
          : {
              key: "published_products",
              label: "Produtos publicados",
              value: publishedProductsRes.count ?? 0,
              status: "ok",
              source: "public.products (published)",
              note: "Elegíveis para exibição na vitrine.",
            },
        draftProductsRes.error
          ? buildErrorCard("draft_products", "Em rascunho", "public.products")
          : {
              key: "draft_products",
              label: "Em rascunho",
              value: draftProductsRes.count ?? 0,
              status: "ok",
              source: "public.products (draft)",
              note: "Produtos em edição antes da publicação.",
            },
        activeCategoriesRes.error
          ? buildErrorCard("active_categories", "Categorias ativas", "public.categories")
          : {
              key: "active_categories",
              label: "Categorias ativas",
              value: activeCategoriesRes.count ?? 0,
              status: "ok",
              source: "public.categories",
              note: "Departamentos ativos e não arquivados.",
            },
        activeBrandsRes.error
          ? buildErrorCard("active_brands", "Marcas ativas", "public.brands")
          : {
              key: "active_brands",
              label: "Marcas ativas",
              value: activeBrandsRes.count ?? 0,
              status: "ok",
              source: "public.brands",
              note: "Marcas ativas não arquivadas.",
            },
        lowStockVariantsCard,
        outOfStockVariantsCard,
      ],
    };
  }

  const serverClient = await createServerSupabaseClient();
  if (!serverClient) {
    return {
      privilegedQueriesEnabled: false,
      checkedAtIso,
      recentProducts: [],
      recentMovements: [],
      cards: [
        buildErrorCard("total_products", "Produtos cadastrados", "public.products"),
        buildErrorCard("published_products", "Produtos publicados", "public.products"),
        buildErrorCard("draft_products", "Em rascunho", "public.products"),
        buildErrorCard("active_categories", "Categorias ativas", "public.categories"),
        buildErrorCard("active_brands", "Marcas ativas", "public.brands"),
        {
          key: "low_stock_variants",
          label: "Estoque baixo (<= 5)",
          value: null,
          status: "requires_server_credentials",
          source: "public.inventory_balances",
          note: "Disponível somente com credencial server-only.",
        },
        {
          key: "out_of_stock_variants",
          label: "Variantes sem estoque",
          value: null,
          status: "requires_server_credentials",
          source: "public.inventory_balances",
          note: "Disponível somente com credencial server-only.",
        },
      ],
    };
  }

  const [publishedRes, categoriesRes, brandsRes] = await Promise.all([
    serverClient
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("status", "published")
      .is("archived_at", null),
    serverClient
      .from("categories")
      .select("id", { count: "exact", head: true })
      .eq("is_active", true)
      .is("archived_at", null),
    serverClient
      .from("brands")
      .select("id", { count: "exact", head: true })
      .eq("is_active", true)
      .is("archived_at", null),
  ]);

  return {
    privilegedQueriesEnabled: false,
    checkedAtIso,
    recentProducts: [],
    recentMovements: [],
    cards: [
      {
        key: "total_products",
        label: "Produtos cadastrados",
        value: null,
        status: "requires_server_credentials",
        source: "public.products (inclui rascunhos)",
        note: "Requer credencial privilegiada server-only.",
      },
      publishedRes.error
        ? buildErrorCard("published_products", "Produtos publicados", "public.products")
        : {
            key: "published_products",
            label: "Produtos publicados",
            value: publishedRes.count ?? 0,
            status: "ok",
            source: "public.products (RLS authenticated)",
            note: "Contagem real sob política RLS pública.",
          },
      {
        key: "draft_products",
        label: "Em rascunho",
        value: null,
        status: "requires_server_credentials",
        source: "public.products (draft)",
        note: "Requer credencial privilegiada server-only.",
      },
      categoriesRes.error
        ? buildErrorCard("active_categories", "Categorias ativas", "public.categories")
        : {
            key: "active_categories",
            label: "Categorias ativas",
            value: categoriesRes.count ?? 0,
            status: "ok",
            source: "public.categories (RLS authenticated)",
            note: "Contagem real de categorias ativas.",
          },
      brandsRes.error
        ? buildErrorCard("active_brands", "Marcas ativas", "public.brands")
        : {
            key: "active_brands",
            label: "Marcas ativas",
            value: brandsRes.count ?? 0,
            status: "ok",
            source: "public.brands (RLS authenticated)",
            note: "Contagem real de marcas ativas.",
          },
      {
        key: "low_stock_variants",
        label: "Estoque baixo (<= 5)",
        value: null,
        status: "requires_server_credentials",
        source: "public.inventory_balances",
        note: "Disponível somente com credencial server-only.",
      },
      {
        key: "out_of_stock_variants",
        label: "Variantes sem estoque",
        value: null,
        status: "requires_server_credentials",
        source: "public.inventory_balances",
        note: "Disponível somente com credencial server-only.",
      },
    ],
  };
}
