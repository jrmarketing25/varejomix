import type { Metadata } from "next";
import Link from "next/link";
import { Package, Search } from "lucide-react";
import { DepartmentNav } from "@/components/home/DepartmentNav";
import { ProductCard } from "@/components/home/ProductCard";
import { SiteFooter } from "@/components/home/SiteFooter";
import { SiteHeader } from "@/components/home/SiteHeader";
import { TopBar } from "@/components/home/TopBar";
import { Container } from "@/components/ui/Container";
import { getPublicCatalogProducts } from "@/services/catalog-public.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Catálogo de Produtos — VarejoMix",
  description: "Explore os produtos oficiais disponíveis na vitrine VarejoMix.",
};

interface ProdutosPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ProdutosPage({ searchParams }: ProdutosPageProps) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const categorySlug = typeof sp.categoria === "string" ? sp.categoria : "";
  const brandSlug = typeof sp.marca === "string" ? sp.marca : "";
  const rawDestaque = typeof sp.destaque === "string" ? sp.destaque : "";
  const rawSort = typeof sp.sort === "string" ? sp.sort : "recentes";
  const page = typeof sp.page === "string" ? Number.parseInt(sp.page, 10) || 1 : 1;

  const destaque =
    rawDestaque === "mais-vendidos" || rawDestaque === "ofertas" ? rawDestaque : "";
  const sort = (["recentes", "menor-preco", "maior-preco", "nome"].includes(rawSort)
    ? rawSort
    : "recentes") as "recentes" | "menor-preco" | "maior-preco" | "nome";

  const catalog = await getPublicCatalogProducts({
    q,
    categorySlug,
    brandSlug,
    destaque,
    sort,
    page,
    pageSize: 20,
  });

  function buildPageHref(nextPage: number): string {
    const next = new URLSearchParams();
    if (q.trim()) next.set("q", q.trim());
    if (categorySlug) next.set("categoria", categorySlug);
    if (brandSlug) next.set("marca", brandSlug);
    if (destaque) next.set("destaque", destaque);
    if (sort !== "recentes") next.set("sort", sort);
    if (nextPage > 1) next.set("page", String(nextPage));
    const qs = next.toString();
    return qs ? `/produtos?${qs}` : "/produtos";
  }

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#0B0F2D]">
      <TopBar />
      <SiteHeader />
      <DepartmentNav />

      <main className="flex-1 py-8">
        <Container className="space-y-6">
          <div className="flex flex-col gap-2 border-b border-[#ECEDF4] pb-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="font-display text-2xl font-extrabold text-[#0B0F2D] sm:text-3xl">
                {destaque === "mais-vendidos"
                  ? "Mais Vendidos"
                  : destaque === "ofertas"
                    ? "Ofertas do Dia"
                    : "Catálogo de Produtos"}
              </h1>
              <p className="mt-1 text-sm text-[#59607A]">
                {catalog.total} produto(s) encontrado(s) no catálogo publicado.
              </p>
            </div>
            <Link
              href="/"
              className="text-xs font-semibold text-[#6A00FF] hover:underline"
            >
              Voltar para a vitrine principal
            </Link>
          </div>

          {/* Barra de filtros GET */}
          <form
            action="/produtos"
            method="GET"
            className="grid gap-3 rounded-[16px] border border-[#ECEDF4] bg-[#F5F6FA] p-4 sm:grid-cols-2 lg:grid-cols-6"
          >
            <div className="relative lg:col-span-2">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#646B84]"
                aria-hidden="true"
              />
              <input
                type="search"
                name="q"
                defaultValue={q}
                placeholder="Buscar produto ou SKU..."
                className="h-10 w-full rounded-[10px] border border-[#ECEDF4] bg-white pl-9 pr-3 text-sm text-[#0B0F2D] outline-none focus:border-[#6A00FF]"
              />
            </div>

            <select
              name="categoria"
              defaultValue={categorySlug}
              aria-label="Filtrar por categoria"
              className="h-10 rounded-[10px] border border-[#ECEDF4] bg-white px-3 text-xs font-medium text-[#0B0F2D]"
            >
              <option value="">Todas as categorias</option>
              {catalog.categories.map((cat) => (
                <option key={cat.id} value={cat.slug}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              name="marca"
              defaultValue={brandSlug}
              aria-label="Filtrar por marca"
              className="h-10 rounded-[10px] border border-[#ECEDF4] bg-white px-3 text-xs font-medium text-[#0B0F2D]"
            >
              <option value="">Todas as marcas</option>
              {catalog.brands.map((brand) => (
                <option key={brand.id} value={brand.slug}>
                  {brand.name}
                </option>
              ))}
            </select>

            <select
              name="sort"
              defaultValue={sort}
              aria-label="Ordenar produtos"
              className="h-10 rounded-[10px] border border-[#ECEDF4] bg-white px-3 text-xs font-medium text-[#0B0F2D]"
            >
              <option value="recentes">Mais recentes</option>
              <option value="menor-preco">Menor preço</option>
              <option value="maior-preco">Maior preço</option>
              <option value="nome">Ordem alfabética</option>
            </select>

            <div className="flex gap-2">
              {destaque && <input type="hidden" name="destaque" value={destaque} />}
              <button
                type="submit"
                className="h-10 flex-1 rounded-[10px] bg-[#6A00FF] px-4 text-xs font-bold text-white hover:bg-[#5800D6] cursor-pointer"
              >
                Filtrar
              </button>
              <Link
                href="/produtos"
                className="inline-flex h-10 items-center justify-center rounded-[10px] border border-[#ECEDF4] bg-white px-3 text-xs font-semibold text-[#59607A] hover:text-[#0B0F2D]"
              >
                Limpar
              </Link>
            </div>
          </form>

          {catalog.products.length > 0 ? (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
                {catalog.products.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>

              {catalog.totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-[#ECEDF4] pt-4 text-xs text-[#646B84]">
                  <span>
                    Página {catalog.page} de {catalog.totalPages}
                  </span>
                  <div className="flex gap-2">
                    {catalog.page > 1 && (
                      <Link
                        href={buildPageHref(catalog.page - 1)}
                        className="rounded-lg border border-[#ECEDF4] px-3 py-1.5 font-semibold text-[#0B0F2D] hover:border-[#6A00FF]"
                      >
                        Anterior
                      </Link>
                    )}
                    {catalog.page < catalog.totalPages && (
                      <Link
                        href={buildPageHref(catalog.page + 1)}
                        className="rounded-lg border border-[#ECEDF4] px-3 py-1.5 font-semibold text-[#0B0F2D] hover:border-[#6A00FF]"
                      >
                        Próxima
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="rounded-[16px] border border-dashed border-[#D3D8E6] bg-[#F5F6FA] p-10 text-center">
              <Package className="mx-auto h-10 w-10 text-[#9AA1B9]" aria-hidden="true" />
              <h2 className="mt-3 font-display text-base font-bold text-[#0B0F2D]">
                Nenhum produto publicado disponível neste filtro
              </h2>
              <p className="mt-1 text-sm text-[#59607A]">
                Assim que produtos forem publicados no painel administrativo, eles aparecerão
                aqui em tempo real.
              </p>
            </div>
          )}
        </Container>
      </main>

      <SiteFooter />
    </div>
  );
}
