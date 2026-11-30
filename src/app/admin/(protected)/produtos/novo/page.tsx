import type { Metadata } from "next";
import { AdminProductEditor } from "@/components/admin/AdminProductEditor";
import { requireAdmin } from "@/lib/supabase/admin-auth";
import { listAdminBrands } from "@/services/admin-brands.service";
import { listAdminCategories } from "@/services/admin-categories.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Novo Produto",
};

export default async function AdminNovoProdutoPage() {
  await requireAdmin(["admin", "catalog"]);

  const [categoriesRes, brandsRes] = await Promise.all([
    listAdminCategories(),
    listAdminBrands(),
  ]);

  return (
    <AdminProductEditor
      mode="create"
      product={null}
      categories={categoriesRes.ok ? categoriesRes.categories : []}
      brands={brandsRes.ok ? brandsRes.brands : []}
      migration0008Pending={
        (categoriesRes.ok && categoriesRes.migration0008Pending) ||
        (brandsRes.ok && brandsRes.migration0008Pending)
      }
    />
  );
}
