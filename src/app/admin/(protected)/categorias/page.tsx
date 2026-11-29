import type { Metadata } from "next";
import { AdminPlannedModulePage } from "@/components/admin/AdminPlannedModulePage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Categorias",
};

export default async function AdminCategoriasPage() {
  return (
    <AdminPlannedModulePage
      title="Categorias"
      description="Organização de departamentos, slugs únicos, ordem de exibição e ativação."
      allowedRoles={["admin", "catalog"]}
      databaseReadiness="Tabela public.categories criada com RLS ativa e 0 registros atuais."
      nextPhaseSummary="A gestão de categorias (criação, edição e arquivamento lógico) será habilitada na próxima etapa após o bootstrap do operador inicial."
    />
  );
}
