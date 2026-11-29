import type { Metadata } from "next";
import { AdminPlannedModulePage } from "@/components/admin/AdminPlannedModulePage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Produtos",
};

export default async function AdminProdutosPage() {
  return (
    <AdminPlannedModulePage
      title="Produtos"
      description="Cadastro, edição de SKUs, preços em centavos, variações e status de publicação."
      allowedRoles={["admin", "catalog"]}
      databaseReadiness="Tabelas public.products, public.product_variants e public.product_images criadas com RLS ativa e 0 registros atuais."
      nextPhaseSummary="Os formulários e ações de cadastro e publicação de produtos serão liberados após o provisionamento do primeiro administrador e validação do fluxo administrativo server-side."
    />
  );
}
