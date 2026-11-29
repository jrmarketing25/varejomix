import type { Metadata } from "next";
import { AdminPlannedModulePage } from "@/components/admin/AdminPlannedModulePage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pedidos",
};

export default async function AdminPedidosPage() {
  return (
    <AdminPlannedModulePage
      title="Pedidos"
      description="Acompanhamento de pedidos, conciliação Mercado Pago e geração de etiquetas Melhor Envio."
      allowedRoles={["admin", "expedition", "finance_fiscal", "support"]}
      databaseReadiness="Tabelas de pedidos e pagamentos ainda não criadas nesta fase; apenas reservas transacionais (public.stock_reservations) já estão versionadas."
      nextPhaseSummary="Módulo indisponível até a implementação das migrations e integrações de checkout, Mercado Pago e Melhor Envio."
    />
  );
}
