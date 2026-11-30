import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Database,
  FileEdit,
  FolderTree,
  Package,
  PackageCheck,
  Plus,
  ShieldCheck,
  Tag,
  TrendingDown,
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
  draft_products: FileEdit,
  active_categories: FolderTree,
  active_brands: Tag,
  low_stock_variants: TrendingDown,
  out_of_stock_variants: AlertTriangle,
};

export default async function AdminDashboardPage() {
  const admin = await requireAdmin();
  const dashboard = await getAdminDashboardMetrics();
  const permittedNav = getNavItemsForRole(admin.role).filter(
    (item) => item.href !== "/admin",
  );
  const capabilities = getRoleCapabilities(admin.role);
  const canWriteCatalog = admin.role === "admin" || admin.role === "catalog";
  const canAccessInventory = admin.role === "admin" || admin.role === "expedition";

  return (
    <div className="space-y-6">
      {/* Banner de estado real + Atalhos rápidos */}
      <section className="rounded-[14px] border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#6A00FF]/20 bg-[#6A00FF]/8 px-3 py-1 text-xs font-semibold text-[#6A00FF]">
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              Operação em tempo real no PostgreSQL (HospedeAqui)
            </div>
            <h2 className="font-display text-lg font-bold text-[#0B0F2D] sm:text-xl">
              Painel Operacional do Catálogo &amp; Estoque
            </h2>
            <p className="text-sm text-slate-600">
              Indicadores e movimentações abaixo refletem exclusivamente registros reais do
              banco neste instante.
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

        {(canWriteCatalog || canAccessInventory) && (
          <div className="mt-5 flex flex-wrap gap-2.5 border-t border-slate-100 pt-4">
            {canWriteCatalog && (
              <>
                <Link
                  href="/admin/produtos/novo"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#6A00FF] px-3.5 text-xs font-semibold text-white transition hover:bg-[#5800D6]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Novo produto</span>
                </Link>
                <Link
                  href="/admin/categorias"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FolderTree className="h-3.5 w-3.5 text-[#6A00FF]" aria-hidden="true" />
                  <span>Gerenciar categorias</span>
                </Link>
                <Link
                  href="/admin/marcas"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Tag className="h-3.5 w-3.5 text-[#6A00FF]" aria-hidden="true" />
                  <span>Gerenciar marcas</span>
                </Link>
              </>
            )}
            {canAccessInventory && (
              <Link
                href="/admin/estoque"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Boxes className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                <span>Movimentar estoque</span>
              </Link>
            )}
          </div>
        )}
      </section>

      {/* Cards de Indicadores Reais */}
      <section aria-label="Indicadores do catálogo">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          {dashboard.cards.map((card) => {
            const Icon = CARD_ICONS[card.key];
            const isOk = card.status === "ok";
            const isRequiresServerCreds =
              card.status === "requires_server_credentials";
            const isAlertCard =
              (card.key === "low_stock_variants" || card.key === "out_of_stock_variants") &&
              isOk &&
              (card.value ?? 0) > 0;

            return (
              <article
                key={card.key}
                className="flex flex-col justify-between rounded-[14px] border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                      {card.label}
                    </span>
                    <span
                      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                        isAlertCard
                          ? "bg-amber-100 text-amber-700"
                          : isOk
                            ? "bg-[#6A00FF]/10 text-[#6A00FF]"
                            : isRequiresServerCreds
                              ? "bg-[#FF7A00]/12 text-[#FF7A00]"
                              : "bg-rose-50 text-rose-600"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>

                  <p className="mt-2.5 font-display text-2xl font-bold text-[#0B0F2D]">
                    {isOk ? card.value : "—"}
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                    {card.note}
                  </p>
                </div>

                <p className="mt-3 truncate border-t border-slate-100 pt-2 font-mono text-[10px] text-slate-400">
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
            Consultas internas privilegiadas desabilitadas neste ambiente
          </p>
          <p className="mt-1 text-slate-700">
            Rascunhos e{" "}
            <code className="rounded bg-white/80 px-1 py-0.5 font-mono text-xs">
              public.inventory_balances
            </code>{" "}
            exigem credencial server-only ativa.
          </p>
        </section>
      ) : null}

      {/* Produtos atualizados recentemente & Movimentações recentes */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-[14px] border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#0B0F2D]">
              Produtos Atualizados Recentemente
            </h2>
            {canWriteCatalog && (
              <Link
                href="/admin/produtos"
                className="text-xs font-semibold text-[#6A00FF] hover:underline"
              >
                Ver todos
              </Link>
            )}
          </div>

          {dashboard.recentProducts.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
              Nenhum produto cadastrado até o momento.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-xs">
              {dashboard.recentProducts.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0">
                    {canWriteCatalog ? (
                      <Link
                        href={`/admin/produtos/${item.id}/editar`}
                        className="font-semibold text-slate-900 hover:text-[#6A00FF] truncate block"
                      >
                        {item.name}
                      </Link>
                    ) : (
                      <p className="font-semibold text-slate-900 truncate">{item.name}</p>
                    )}
                    <p className="font-mono text-[11px] text-slate-500">/{item.slug}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 font-semibold ${
                      item.status === "published"
                        ? "bg-emerald-100 text-emerald-700"
                        : item.status === "archived"
                          ? "bg-slate-200 text-slate-700"
                          : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {item.status === "published"
                      ? "Publicado"
                      : item.status === "archived"
                        ? "Arquivado"
                        : "Rascunho"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-[14px] border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#0B0F2D]">
              Movimentações Recentes de Estoque
            </h2>
            {canAccessInventory && (
              <Link
                href="/admin/estoque"
                className="text-xs font-semibold text-[#6A00FF] hover:underline"
              >
                Abrir estoque
              </Link>
            )}
          </div>

          {dashboard.recentMovements.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
              Nenhuma movimentação registrada no ledger de estoque.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-xs">
              {dashboard.recentMovements.map((mov) => (
                <li
                  key={mov.id}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">
                      <span className="font-mono text-[#6A00FF]">{mov.sku}</span> ·{" "}
                      {mov.productName}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">
                      {mov.locationCode} · {mov.reason}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 font-mono font-bold ${
                      mov.quantityDelta > 0 ? "text-emerald-700" : "text-red-700"
                    }`}
                  >
                    {mov.quantityDelta > 0 ? `+${mov.quantityDelta}` : mov.quantityDelta}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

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
            Navegação administrativa protegida por sessão verificada e verificação RBAC em
            cada rota.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {permittedNav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="group flex items-center justify-between rounded-[10px] border border-slate-200 bg-[#F5F6FA]/70 px-4 py-3 transition-colors hover:border-[#6A00FF]/40 hover:bg-white focus-visible:outline-2 focus-visible:outline-[#6A00FF]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-[#0B0F2D] group-hover:text-[#6A00FF]">
                      {item.label}
                    </p>
                    {item.phase === "planned" && (
                      <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        Em breve
                      </span>
                    )}
                  </div>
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
