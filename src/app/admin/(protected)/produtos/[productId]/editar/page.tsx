import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AdminProductEditor } from "@/components/admin/AdminProductEditor";
import { requireAdmin } from "@/lib/supabase/admin-auth";
import { listAdminBrands } from "@/services/admin-brands.service";
import { listAdminCategories } from "@/services/admin-categories.service";
import { getAdminProductDetail } from "@/services/admin-products.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Editar Produto",
};

interface AdminEditarProdutoPageProps {
  params: Promise<{ productId: string }>;
}

export default async function AdminEditarProdutoPage({
  params,
}: AdminEditarProdutoPageProps) {
  await requireAdmin(["admin", "catalog"]);
  const { productId } = await params;

  if (!z.string().uuid().safeParse(productId).success) {
    notFound();
  }

  const [detailRes, categoriesRes, brandsRes] = await Promise.all([
    getAdminProductDetail(productId),
    listAdminCategories(),
    listAdminBrands(),
  ]);

  if (!detailRes.ok) {
    if (detailRes.status === 404) {
      notFound();
    }
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        {detailRes.message}
      </div>
    );
  }

  return (
    <AdminProductEditor
      mode="edit"
      product={detailRes.product}
      categories={categoriesRes.ok ? categoriesRes.categories : []}
      brands={brandsRes.ok ? brandsRes.brands : []}
      migration0008Pending={detailRes.migration0008Pending}
    />
  );
}
