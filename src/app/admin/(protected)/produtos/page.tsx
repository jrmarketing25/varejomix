import type { Metadata } from "next";
import { AdminProductsList } from "@/components/admin/AdminProductsList";
import { requireAdmin } from "@/lib/supabase/admin-auth";
import { listAdminBrands } from "@/services/admin-brands.service";
import { listAdminCategories } from "@/services/admin-categories.service";
import { listAdminProducts } from "@/services/admin-products.service";
import type { ProductStatus } from "@/types/catalog";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Produtos",
};

interface AdminProdutosPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AdminProdutosPage({ searchParams }: AdminProdutosPageProps) {
  await requireAdmin(["admin", "catalog"]);

  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const categoryId = typeof sp.categoryId === "string" ? sp.categoryId : "";
  const brandId = typeof sp.brandId === "string" ? sp.brandId : "";
  const status = typeof sp.status === "string" ? sp.status : "all";
  const flag = typeof sp.flag === "string" ? sp.flag : "all";
  const stock = typeof sp.stock === "string" ? sp.stock : "all";
  const page = typeof sp.page === "string" ? Number.parseInt(sp.page, 10) || 1 : 1;

  const [productsRes, categoriesRes, brandsRes] = await Promise.all([
    listAdminProducts({
      q,
      categoryId: categoryId || undefined,
      brandId: brandId || undefined,
      status: (["all", "draft", "published", "archived"].includes(status)
        ? status
        : "all") as "all" | ProductStatus,
      flag: (["all", "best_seller", "daily_deal"].includes(flag) ? flag : "all") as
        | "all"
        | "best_seller"
        | "daily_deal",
      stock: (["all", "in_stock", "low_stock", "out_of_stock"].includes(stock)
        ? stock
        : "all") as "all" | "in_stock" | "low_stock" | "out_of_stock",
      page,
      pageSize: 20,
    }),
    listAdminCategories(),
    listAdminBrands(),
  ]);

  return (
    <AdminProductsList
      products={productsRes.ok ? productsRes.products : []}
      total={productsRes.ok ? productsRes.total : 0}
      page={productsRes.ok ? productsRes.page : 1}
      totalPages={productsRes.ok ? productsRes.totalPages : 1}
      categories={categoriesRes.ok ? categoriesRes.categories : []}
      brands={brandsRes.ok ? brandsRes.brands : []}
      filters={{ q, categoryId, brandId, status, flag, stock }}
      migration0008Pending={productsRes.ok ? productsRes.migration0008Pending : false}
      loadError={productsRes.ok ? null : productsRes.message}
    />
  );
}
