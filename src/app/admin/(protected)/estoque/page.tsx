import type { Metadata } from "next";
import { AdminInventoryManager } from "@/components/admin/AdminInventoryManager";
import { requireAdmin } from "@/lib/supabase/admin-auth";
import { getAdminInventoryOverview } from "@/services/admin-inventory.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Estoque",
};

export default async function AdminEstoquePage() {
  const admin = await requireAdmin(["admin", "expedition"]);
  const result = await getAdminInventoryOverview();

  return (
    <AdminInventoryManager
      overview={result.ok ? result.data : null}
      actorRole={admin.role}
      loadError={result.ok ? null : result.message}
    />
  );
}
