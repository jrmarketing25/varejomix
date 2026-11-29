import type { Metadata } from "next";
import { AdminPlannedModulePage } from "@/components/admin/AdminPlannedModulePage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Marcas",
};

export default async function AdminMarcasPage() {
  return (
    <AdminPlannedModulePage
      title="Marcas"
      description="Cadastro de marcas associadas ao catálogo e controle de exibição pública."
      allowedRoles={["admin", "catalog"]}
      databaseReadiness="Tabela public.brands criada com RLS ativa e 0 registros atuais."
      nextPhaseSummary="As operações de criação, edição e desativação de marcas serão conectadas na etapa seguinte do painel."
    />
  );
}
