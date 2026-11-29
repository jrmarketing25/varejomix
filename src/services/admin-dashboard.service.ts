import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/supabase/admin-auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export type DashboardMetricStatus =
  | "ok"
  | "requires_server_credentials"
  | "error";

export interface DashboardMetricCardData {
  key:
    | "total_products"
    | "published_products"
    | "active_categories"
    | "active_brands"
    | "out_of_stock_products";
  label: string;
  value: number | null;
  status: DashboardMetricStatus;
  source: string;
  note: string;
}

export interface AdminDashboardMetricsResult {
  cards: DashboardMetricCardData[];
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

/**
 * Consulta métricas reais do catálogo e estoque diretamente no PostgreSQL da HospedeAqui.
 * Exige sessão administrativa válida via `requireAdmin()` antes de qualquer query.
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
      activeCategoriesRes,
      activeBrandsRes,
      variantsRes,
      balancesRes,
    ] = await Promise.all([
      adminClient
        .from("products")
        .select("id", { count: "exact", head: true }),
      adminClient
        .from("products")
        .select("id", { count: "exact", head: true })
        .eq("status", "published")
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
        .select("id, product_id, products!inner(status, archived_at)")
        .eq("is_active", true)
        .is("archived_at", null)
        .eq("products.status", "published")
        .is("products.archived_at", null),
      adminClient
        .from("inventory_balances")
        .select("variant_id, available_qty")
        .gt("available_qty", 0),
    ]);

    let outOfStockCard: DashboardMetricCardData;
    if (variantsRes.error || balancesRes.error) {
      outOfStockCard = buildErrorCard(
        "out_of_stock_products",
        "Produtos sem estoque",
        "public.product_variants + public.inventory_balances",
      );
    } else {
      const variantsWithAvailableStock = new Set(
        (balancesRes.data ?? []).map((row) => String(row.variant_id)),
      );
      const productsWithVariants = new Set<string>();
      const productsInStock = new Set<string>();

      for (const variant of variantsRes.data ?? []) {
        const productId = String(variant.product_id);
        productsWithVariants.add(productId);
        if (variantsWithAvailableStock.has(String(variant.id))) {
          productsInStock.add(productId);
        }
      }

      let outOfStockCount = 0;
      for (const productId of productsWithVariants) {
        if (!productsInStock.has(productId)) {
          outOfStockCount += 1;
        }
      }

      outOfStockCard = {
        key: "out_of_stock_products",
        label: "Produtos sem estoque",
        value: outOfStockCount,
        status: "ok",
        source: "public.product_variants + public.inventory_balances (server-only)",
        note:
          productsWithVariants.size === 0
            ? "Nenhum produto publicado com variantes ativas cadastrado."
            : "Produtos publicados sem saldo disponível positivo.",
      };
    }

    return {
      privilegedQueriesEnabled: true,
      checkedAtIso,
      cards: [
        totalProductsRes.error
          ? buildErrorCard("total_products", "Produtos cadastrados", "public.products")
          : {
              key: "total_products",
              label: "Produtos cadastrados",
              value: totalProductsRes.count ?? 0,
              status: "ok",
              source: "public.products (consulta server-only)",
              note: "Inclui rascunhos, publicados e arquivados.",
            },
        publishedProductsRes.error
          ? buildErrorCard("published_products", "Produtos publicados", "public.products")
          : {
              key: "published_products",
              label: "Produtos publicados",
              value: publishedProductsRes.count ?? 0,
              status: "ok",
              source: "public.products (status = published)",
              note: "Produtos elegíveis para exibição na vitrine.",
            },
        activeCategoriesRes.error
          ? buildErrorCard("active_categories", "Categorias ativas", "public.categories")
          : {
              key: "active_categories",
              label: "Categorias ativas",
              value: activeCategoriesRes.count ?? 0,
              status: "ok",
              source: "public.categories (is_active = true)",
              note: "Categorias ativas não arquivadas.",
            },
        activeBrandsRes.error
          ? buildErrorCard("active_brands", "Marcas ativas", "public.brands")
          : {
              key: "active_brands",
              label: "Marcas ativas",
              value: activeBrandsRes.count ?? 0,
              status: "ok",
              source: "public.brands (is_active = true)",
              note: "Marcas ativas não arquivadas.",
            },
        outOfStockCard,
      ],
    };
  }

  // Sem credencial privilegiada server-only, consulta apenas leituras permitidas pela RLS do usuário autenticado.
  const serverClient = await createServerSupabaseClient();
  if (!serverClient) {
    return {
      privilegedQueriesEnabled: false,
      checkedAtIso,
      cards: [
        buildErrorCard("total_products", "Produtos cadastrados", "public.products"),
        buildErrorCard("published_products", "Produtos publicados", "public.products"),
        buildErrorCard("active_categories", "Categorias ativas", "public.categories"),
        buildErrorCard("active_brands", "Marcas ativas", "public.brands"),
        {
          key: "out_of_stock_products",
          label: "Produtos sem estoque",
          value: null,
          status: "requires_server_credentials",
          source: "public.inventory_balances (consulta interna autorizada)",
          note: "Disponível somente após habilitar consulta interna autorizada no servidor.",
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
    cards: [
      {
        key: "total_products",
        label: "Produtos cadastrados",
        value: null,
        status: "requires_server_credentials",
        source: "public.products (inclui draft/archived)",
        note: "Requer credencial privilegiada server-only para ler itens não publicados.",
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
        key: "out_of_stock_products",
        label: "Produtos sem estoque",
        value: null,
        status: "requires_server_credentials",
        source: "public.inventory_balances (consulta interna autorizada)",
        note: "Exibido somente com consulta interna server-only autorizada (nunca via chave pública).",
      },
    ],
  };
}
