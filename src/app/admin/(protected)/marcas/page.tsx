import type { Metadata } from "next";
import { AdminBrandsManager } from "@/components/admin/AdminBrandsManager";
import { requireAdmin } from "@/lib/supabase/admin-auth";
import { listAdminBrands } from "@/services/admin-brands.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Marcas",
};

export default async function AdminMarcasPage() {
  await requireAdmin(["admin", "catalog"]);
  const result = await listAdminBrands();

  return (
    <AdminBrandsManager
      initialBrands={result.ok ? result.brands : []}
      migration0008Pending={result.ok ? result.migration0008Pending : false}
      loadError={result.ok ? null : result.message}
    />
  );
}
