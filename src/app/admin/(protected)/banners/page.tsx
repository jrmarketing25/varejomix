import type { Metadata } from "next";
import { AdminPlannedModulePage } from "@/components/admin/AdminPlannedModulePage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Banners",
};

export default async function AdminBannersPage() {
  return (
    <AdminPlannedModulePage
      title="Banners"
      description="Gerenciamento controlado de banners promocionais respeitando o contrato visual da vitrine."
      allowedRoles={["admin", "catalog"]}
      databaseReadiness="Assets oficiais da homepage estão congelados em src/config/home-assets.ts e public/assets/home/."
      nextPhaseSummary="Qualquer alteração dinâmica de banners dependerá de etapa futura aprovada, sem violar a identidade visual congelada da homepage."
    />
  );
}
