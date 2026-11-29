import type { Metadata } from "next";
import { AdminPlannedModulePage } from "@/components/admin/AdminPlannedModulePage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Clientes",
};

export default async function AdminClientesPage() {
  return (
    <AdminPlannedModulePage
      title="Clientes"
      description="Consulta de cadastro, endereços de entrega e histórico operacional para atendimento."
      allowedRoles={["admin", "support"]}
      databaseReadiness="Schema comercial de clientes/perfis de compradores previsto para a fase de conta do cliente e checkout."
      nextPhaseSummary="Módulo indisponível nesta fase. Nenhuma lista ou métrica fictícia de clientes é exibida."
    />
  );
}
