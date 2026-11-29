import type { Metadata } from "next";
import { AdminPlannedModulePage } from "@/components/admin/AdminPlannedModulePage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Estoque",
};

export default async function AdminEstoquePage() {
  return (
    <AdminPlannedModulePage
      title="Estoque"
      description="Depósitos, saldos físico/reservado/disponível, entradas e ajustes via ledger imutável."
      allowedRoles={["admin", "expedition"]}
      databaseReadiness="Tabelas public.inventory_locations, inventory_balances, stock_movements (append-only) e stock_reservations criadas com funções transacionais em private.* e 0 registros."
      nextPhaseSummary="As movimentações via private.stock_entry e private.stock_adjustment ocorrerão exclusivamente no servidor via camada privilegiada autorizada após o provisionamento administrativo."
    />
  );
}
