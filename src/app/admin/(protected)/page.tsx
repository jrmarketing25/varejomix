import {
  AlertTriangle,
  ArrowRight,
  Database,
  FolderTree,
  Package,
  PackageCheck,
  ShieldCheck,
  Tag,
} from "lucide-react";
import Link from "next/link";
import {
  ADMIN_ROLE_LABELS,
  getNavItemsForRole,
  getRoleCapabilities,
} from "@/lib/admin/rbac";
import { requireAdmin } from "@/lib/supabase/admin-auth";
import {
  getAdminDashboardMetrics,
  type DashboardMetricCardData,
} from "@/services/admin-dashboard.service";

export const dynamic = "force-dynamic";

const CARD_ICONS: Record<DashboardMetricCardData["key"], typeof Package> = {
  total_products: Package,
  published_products: PackageCheck,
  active_categories: FolderTree,
  active_brands: Tag,
  out_of_stock_products: AlertTriangle,
};

export default async function AdminDashboardPage() {
  const admin = await requireAdmin();
  const dashboard = await getAdminDashboardMetrics();
  const permittedNav = getNavItemsForRole(admin.role).filter(
    (item) => item.href !== "/admin",
  );
  const capabilities = getRoleCapabilities(admin.role);

  return (
    <div className="space-y-6">
      {/* Banner de estado real */}
      <section className="rounded-[14px] border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#6A00FF]/20 bg-[#6A00FF]/8 px-3 py-1 text-xs font-semibold text-[#6A00FF]">
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              Conectado ao PostgreSQL real (HospedeAqui)
            </div>
            <h2 className="font-display text-lg font-bold text-[#0B0F2D] sm:text-xl">
              Resumo Real do Catálogo
            </h2>
            <p className="text-sm text-slate-600">
              Todos os números abaixo refletem o estado real do banco neste momento. Sem
              métricas simuladas de receita, pedidos ou clientes.
            </p>
          </div>

          <div className="rounded-[10px] border border-slate-200 bg-[#F5F6FA] px-4 py-2.5 text-xs text-slate-600">
            <p>
              <span className="font-semibold text-[#0B0F2D]">Operador:</span>{" "}
              {admin.email ?? admin.userId}
            </p>
            <p className="mt-0.5">
              <span className="font-semibold text-[#0B0F2D]">Perfil:</span>{" "}
              {ADMIN_ROLE_LABELS[admin.role]}
            </p>
          </div>
        </div>
      </section>

      {/* Cards de Indicadores Reais */}
      <section aria-label="Indicadores do catálogo">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {dashboard.cards.map((card) => {
            const Icon = CARD_ICONS[card.key];
            const isOk = card.status === "ok";
            const isRequiresServerCreds =
              card.status === "requires_server_credentials";

            return (
              <article
                key={card.key}
                className="flex flex-col justify-between rounded-[14px] border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                      {card.label}
                    </span>
                    <span
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${
                        isOk
                          ? "bg-[#6A00FF]/10 text-[#6A00FF]"
                          : isRequiresServerCreds
                            ? "bg-[#FF7A00]/12 text-[#FF7A00]"
                            : "bg-rose-50 text-rose-600"
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </div>

                  <p className="mt-3 font-display text-3xl font-bold text-[#0B0F2D]">
                    {isOk ? card.value : "—"}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {card.note}
                  </p>
                </div>

                <p className="mt-4 border-t border-slate-100 pt-2.5 font-mono text-[11px] text-slate-500">
                  {card.source}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      {!dashboard.privilegedQueriesEnabled ? (
        <section className="rounded-[14px] border border-[#FF7A00]/35 bg-[#FF7A00]/8 p-5 text-sm text-[#0B0F2D]">
          <p className="font-semibold">
            Consultas internas privilegiadas ainda desabilitadas neste ambiente local
          </p>
          <p className="mt-1 text-slate-700">
            Os indicadores de rascunhos/arquivados e{" "}
            <code className="rounded bg-white/80 px-1 py-0.5 font-mono text-xs">
              public.inventory_balances
            </code>{" "}
            permanecem ocultos até a habilitação controlada de credencial interna
            server-only (nunca exposta ao navegador).
          </p>
        </section>
      ) : null}

      {/* Painel RBAC + Módulos */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-[14px] border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#6A00FF]" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-[#0B0F2D]">
              Capacidades do Perfil ({ADMIN_ROLE_LABELS[admin.role]})
            </h2>
          </div>
          <p className="mt-1.5 text-xs text-slate-600">
            Autorização validada no servidor a partir de{" "}
            <code className="font-mono text-[#0B0F2D]">public.admin_users</code>.
          </p>
          <ul className="mt-4 flex flex-wrap gap-2">
            {capabilities.map((cap) => (
              <li
                key={cap}
                className="rounded-md border border-slate-200 bg-[#F5F6FA] px-2.5 py-1 font-mono text-xs text-[#0B0F2D]"
              >
                {cap}
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-[14px] border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2">
          <h2 className="font-display text-base font-bold text-[#0B0F2D]">
            Módulos Liberados para o seu Perfil
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Estrutura de rotas protegida por sessão verificada e verificação RBAC em
            cada página.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {permittedNav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="group flex items-center justify-between rounded-[10px] border border-slate-200 bg-[#F5F6FA]/70 px-4 py-3 transition-colors hover:border-[#6A00FF]/40 hover:bg-white focus-visible:outline-2 focus-visible:outline-[#6A00FF]"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0B0F2D] group-hover:text-[#6A00FF]">
                    {item.label}
                  </p>
                  <p className="truncate text-xs text-slate-500">{item.description}</p>
                </div>
                <ArrowRight
                  className="ml-3 h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#6A00FF]"
                  aria-hidden="true"
                />
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
