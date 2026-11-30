"use client";

import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Flame,
  Package,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { formatBrlFromCents } from "@/lib/format";
import type { AdminBrandRecord } from "@/services/admin-brands.service";
import type { AdminCategoryRecord } from "@/services/admin-categories.service";
import type { AdminProductListItem } from "@/services/admin-products.service";

interface AdminProductsListProps {
  products: AdminProductListItem[];
  total: number;
  page: number;
  totalPages: number;
  categories: AdminCategoryRecord[];
  brands: AdminBrandRecord[];
  filters: {
    q: string;
    categoryId: string;
    brandId: string;
    status: string;
    flag: string;
    stock: string;
  };
  migration0008Pending: boolean;
  loadError: string | null;
}

export function AdminProductsList({
  products,
  total,
  page,
  totalPages,
  categories,
  brands,
  filters,
  migration0008Pending,
  loadError,
}: AdminProductsListProps) {
  const router = useRouter();
  const [searchInput, setSearchInput] = useState(filters.q);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBatchBusy, setIsBatchBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const visibleIds = useMemo(() => products.map((p) => p.id), [products]);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));

  function buildFilterUrl(overrides: Partial<typeof filters> & { page?: number }): string {
    const merged = {
      q: filters.q,
      categoryId: filters.categoryId,
      brandId: filters.brandId,
      status: filters.status,
      flag: filters.flag,
      stock: filters.stock,
      page,
      ...overrides,
    };
    const sp = new URLSearchParams();
    if (merged.q.trim()) sp.set("q", merged.q.trim());
    if (merged.categoryId) sp.set("categoryId", merged.categoryId);
    if (merged.brandId) sp.set("brandId", merged.brandId);
    if (merged.status && merged.status !== "all") sp.set("status", merged.status);
    if (merged.flag && merged.flag !== "all") sp.set("flag", merged.flag);
    if (merged.stock && merged.stock !== "all") sp.set("stock", merged.stock);
    if (merged.page > 1) sp.set("page", String(merged.page));
    const qs = sp.toString();
    return qs ? `/admin/produtos?${qs}` : "/admin/produtos";
  }

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    router.push(buildFilterUrl({ q: searchInput, page: 1 }));
  }

  function toggleSelectAll() {
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  }

  function toggleOne(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function handleBulkAction(action: "publish" | "draft" | "archive" | "restore") {
    if (selectedIds.length === 0) return;
    setFeedback(null);
    setIsBatchBusy(true);

    try {
      const response = await fetch("/api/admin/products/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ ids: selectedIds, action }),
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        updatedCount?: number;
        skippedCount?: number;
        message?: string;
      } | null;

      if (!response.ok || !payload?.ok) {
        setFeedback({
          type: "error",
          message: payload?.message ?? "Não foi possível executar a ação em lote.",
        });
        return;
      }

      setSelectedIds([]);
      const skippedText =
        payload.skippedCount && payload.skippedCount > 0
          ? ` (${payload.skippedCount} ignorado(s) por não possuírem variante ativa)`
          : "";
      setFeedback({
        type: "success",
        message: `${payload.updatedCount ?? 0} produto(s) atualizado(s)${skippedText}.`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        message: "Erro de comunicação ao executar ação em lote.",
      });
    } finally {
      setIsBatchBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {loadError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{loadError}</span>
        </div>
      )}

      {migration0008Pending && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Migration 0008 pendente no banco remoto: campos de tags, canonical_url, versionamento
            otimista e upload no bucket catalog-media aguardam autorização.
          </span>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Catálogo de Produtos ({total})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Cadastre SKUs, preços em centavos, variações, dimensões logísticas, galeria e destaques.
            </p>
          </div>
          <Link
            href="/admin/produtos/novo"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#6A00FF] px-4 text-sm font-semibold text-white transition hover:bg-[#5800D6]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Novo produto</span>
          </Link>
        </div>

        <form onSubmit={handleSearchSubmit} className="mt-4 grid gap-3 md:grid-cols-6">
          <div className="relative md:col-span-2">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Nome, slug ou SKU..."
              className="h-10 w-full rounded-xl border border-slate-300 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-[#6A00FF] focus:bg-white"
            />
          </div>

          <select
            value={filters.categoryId}
            onChange={(e) => router.push(buildFilterUrl({ categoryId: e.target.value, page: 1 }))}
            className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 outline-none focus:border-[#6A00FF]"
            aria-label="Filtrar por categoria"
          >
            <option value="">Todas as categorias</option>
            {categories
              .filter((c) => !c.archivedAt)
              .map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
          </select>

          <select
            value={filters.brandId}
            onChange={(e) => router.push(buildFilterUrl({ brandId: e.target.value, page: 1 }))}
            className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 outline-none focus:border-[#6A00FF]"
            aria-label="Filtrar por marca"
          >
            <option value="">Todas as marcas</option>
            {brands
              .filter((b) => !b.archivedAt)
              .map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {brand.name}
                </option>
              ))}
          </select>

          <select
            value={filters.status}
            onChange={(e) => router.push(buildFilterUrl({ status: e.target.value, page: 1 }))}
            className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 outline-none focus:border-[#6A00FF]"
            aria-label="Filtrar por status"
          >
            <option value="all">Todos os status</option>
            <option value="published">Publicados</option>
            <option value="draft">Rascunhos</option>
            <option value="archived">Arquivados</option>
          </select>

          <div className="flex gap-2">
            <select
              value={filters.stock}
              onChange={(e) => router.push(buildFilterUrl({ stock: e.target.value, page: 1 }))}
              className="h-10 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 outline-none focus:border-[#6A00FF]"
              aria-label="Filtrar por estoque"
            >
              <option value="all">Estoque: Todos</option>
              <option value="in_stock">Em estoque</option>
              <option value="low_stock">Estoque baixo (&le; 5)</option>
              <option value="out_of_stock">Sem estoque</option>
            </select>
            <button
              type="submit"
              className="h-10 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Buscar
            </button>
          </div>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">Destaques:</span>
          {(
            [
              ["all", "Todos"],
              ["best_seller", "Mais vendidos"],
              ["daily_deal", "Ofertas do dia"],
            ] as const
          ).map(([flagKey, flagLabel]) => (
            <button
              key={flagKey}
              type="button"
              onClick={() => router.push(buildFilterUrl({ flag: flagKey, page: 1 }))}
              className={`rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                filters.flag === flagKey
                  ? "bg-[#6A00FF] text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
              }`}
            >
              {flagLabel}
            </button>
          ))}
        </div>

        {selectedIds.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#6A00FF]/25 bg-[#6A00FF]/5 px-4 py-2.5">
            <span className="text-xs font-semibold text-[#6A00FF]">
              {selectedIds.length} produto(s) selecionado(s)
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isBatchBusy}
                onClick={() => handleBulkAction("publish")}
                className="h-8 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                Publicar selecionados
              </button>
              <button
                type="button"
                disabled={isBatchBusy}
                onClick={() => handleBulkAction("draft")}
                className="h-8 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
              >
                Mover para rascunho
              </button>
              <button
                type="button"
                disabled={isBatchBusy}
                onClick={() => handleBulkAction("archive")}
                className="h-8 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 cursor-pointer"
              >
                Arquivar
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAll}
                    aria-label="Selecionar todos da página"
                    className="h-4 w-4 rounded border-slate-300 text-[#6A00FF]"
                  />
                </th>
                <th className="px-4 py-3">Produto</th>
                <th className="px-4 py-3">Categoria / Marca</th>
                <th className="px-4 py-3">Preço / SKUs</th>
                <th className="px-4 py-3">Estoque</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.map((product) => (
                <tr key={product.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3.5">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(product.id)}
                      onChange={() => toggleOne(product.id)}
                      aria-label={`Selecionar ${product.name}`}
                      className="h-4 w-4 rounded border-slate-300 text-[#6A00FF]"
                    />
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-3">
                      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                        {product.primaryImageUrl ? (
                          <Image
                            src={product.primaryImageUrl}
                            alt={product.name}
                            fill
                            sizes="48px"
                            className="object-contain p-1"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate-400">
                            <Package className="h-5 w-5" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <Link
                          href={`/admin/produtos/${product.id}/editar`}
                          className="font-semibold text-slate-900 hover:text-[#6A00FF]"
                        >
                          {product.name}
                        </Link>
                        <p className="truncate font-mono text-[11px] text-slate-500">
                          /{product.slug}
                        </p>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {product.isBestSeller && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                              <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                              Mais vendido
                            </span>
                          )}
                          {product.isDailyDeal && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700">
                              <Flame className="h-2.5 w-2.5" aria-hidden="true" />
                              Oferta do dia
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-700">
                    <p className="font-medium text-slate-800">{product.categoryName}</p>
                    <p className="text-slate-500">{product.brandName ?? "Sem marca"}</p>
                  </td>
                  <td className="px-4 py-3.5 text-xs">
                    <p className="font-bold text-slate-900">
                      {product.minPriceCents !== null
                        ? product.minPriceCents === product.maxPriceCents
                          ? formatBrlFromCents(product.minPriceCents)
                          : `${formatBrlFromCents(product.minPriceCents)} – ${formatBrlFromCents(
                              product.maxPriceCents ?? product.minPriceCents,
                            )}`
                        : "Sem preço"}
                    </p>
                    <p className="text-slate-500">
                      {product.activeVariantCount} ativa(s) / {product.variantCount} SKU(s)
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-xs">
                    {product.availableStockTotal <= 0 ? (
                      <span className="inline-flex rounded-full bg-red-100 px-2.5 py-0.5 font-semibold text-red-700">
                        Esgotado (0)
                      </span>
                    ) : product.availableStockTotal <= 5 ? (
                      <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-800">
                        Baixo ({product.availableStockTotal} disp.)
                      </span>
                    ) : (
                      <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-700">
                        {product.availableStockTotal} disp.
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-xs">
                    {product.status === "published" ? (
                      <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-700">
                        Publicado
                      </span>
                    ) : product.status === "archived" ? (
                      <span className="inline-flex rounded-full bg-slate-200 px-2.5 py-0.5 font-semibold text-slate-700">
                        Arquivado
                      </span>
                    ) : (
                      <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-800">
                        Rascunho
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Link
                        href={`/admin/produtos/${product.id}/editar`}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Editar</span>
                      </Link>
                      {product.status === "published" && (
                        <Link
                          href={`/produto/${product.slug}`}
                          target="_blank"
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-[#6A00FF] hover:bg-slate-50"
                          title="Abrir na vitrine"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  </td>
                </tr>
              ))}

              {products.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-slate-500">
                    Nenhum produto encontrado. Cadastre o primeiro produto clicando em &quot;Novo
                    produto&quot;.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <span>
              Página {page} de {totalPages} ({total} itens)
            </span>
            <div className="flex gap-2">
              {page > 1 && (
                <Link
                  href={buildFilterUrl({ page: page - 1 })}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Anterior
                </Link>
              )}
              {page < totalPages && (
                <Link
                  href={buildFilterUrl({ page: page + 1 })}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Próxima
                </Link>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
