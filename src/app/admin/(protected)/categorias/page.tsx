import type { Metadata } from "next";
import { AdminCategoriesManager } from "@/components/admin/AdminCategoriesManager";
import { requireAdmin } from "@/lib/supabase/admin-auth";
import { listAdminCategories } from "@/services/admin-categories.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Categorias",
};

export default async function AdminCategoriasPage() {
  await requireAdmin(["admin", "catalog"]);
  const result = await listAdminCategories();

  return (
    <AdminCategoriesManager
      initialCategories={result.ok ? result.categories : []}
      migration0008Pending={result.ok ? result.migration0008Pending : false}
      loadError={result.ok ? null : result.message}
    />
  );
}
