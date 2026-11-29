import type { Metadata } from "next";
import { AdminPlannedModulePage } from "@/components/admin/AdminPlannedModulePage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Cupons",
};

export default async function AdminCuponsPage() {
  return (
    <AdminPlannedModulePage
      title="Cupons"
      description="Regras promocionais, descontos percentuais/fixos, limites de uso e validade."
      allowedRoles={["admin", "catalog", "finance_fiscal"]}
      databaseReadiness="Schema de cupons ainda não criado no banco; preços promocionais por variante já suportados em public.product_variants.promo_price_cents."
      nextPhaseSummary="A criação e ativação de cupons serão implementadas em etapa dedicada após a conclusão do catálogo e checkout."
    />
  );
}
