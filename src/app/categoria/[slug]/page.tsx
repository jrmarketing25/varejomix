import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronRight, Package } from "lucide-react";
import { DepartmentNav } from "@/components/home/DepartmentNav";
import { ProductCard } from "@/components/home/ProductCard";
import { SiteFooter } from "@/components/home/SiteFooter";
import { SiteHeader } from "@/components/home/SiteHeader";
import { TopBar } from "@/components/home/TopBar";
import { Container } from "@/components/ui/Container";
import {
  getPublicCatalogProducts,
  getPublicCategoryBySlug,
} from "@/services/catalog-public.service";

export const dynamic = "force-dynamic";

interface CategoriaPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({
  params,
}: CategoriaPageProps): Promise<Metadata> {
  const { slug } = await params;
  const info = await getPublicCategoryBySlug(slug);
  if (!info) {
    return { title: "Categoria não encontrada — VarejoMix" };
  }

  return {
    title: info.category.seoTitle || `${info.category.name} — VarejoMix`,
    description:
      info.category.seoDescription ||
      info.category.description ||
      `Confira os produtos publicados na categoria ${info.category.name}.`,
  };
}

export default async function CategoriaPage({
  params,
  searchParams,
}: CategoriaPageProps) {
  const { slug } = await params;
  const sp = await searchParams;
  const page = typeof sp.page === "string" ? Number.parseInt(sp.page, 10) || 1 : 1;

  const info = await getPublicCategoryBySlug(slug);
  if (!info) {
    notFound();
  }

  const catalog = await getPublicCatalogProducts({
    categorySlug: info.category.slug,
    page,
    pageSize: 20,
  });

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#0B0F2D]">
      <TopBar />
      <SiteHeader />
      <DepartmentNav />

      <main className="flex-1 py-8">
        <Container className="space-y-6">
          <nav
            aria-label="Navegação estrutural"
            className="flex flex-wrap items-center gap-1.5 text-xs text-[#646B84]"
          >
            <Link href="/" className="hover:text-[#6A00FF]">
              Início
            </Link>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <Link href="/produtos" className="hover:text-[#6A00FF]">
              Produtos
            </Link>
            {info.parent && (
              <>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                <Link
                  href={`/categoria/${info.parent.slug}`}
                  className="hover:text-[#6A00FF]"
                >
                  {info.parent.name}
                </Link>
              </>
            )}
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="font-semibold text-[#0B0F2D]">{info.category.name}</span>
          </nav>

          <header className="rounded-[18px] border border-[#ECEDF4] bg-[#F5F6FA] p-6">
            <h1 className="font-display text-2xl font-extrabold text-[#0B0F2D] sm:text-3xl">
              {info.category.name}
            </h1>
            {info.category.description && (
              <p className="mt-2 max-w-3xl text-sm text-[#59607A]">
                {info.category.description}
              </p>
            )}
            {info.subcategories.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {info.subcategories.map((sub) => (
                  <Link
                    key={sub.id}
                    href={`/categoria/${sub.slug}`}
                    className="rounded-full border border-[#ECEDF4] bg-white px-3 py-1 text-xs font-semibold text-[#0B0F2D] hover:border-[#6A00FF] hover:text-[#6A00FF]"
                  >
                    {sub.name}
                  </Link>
                ))}
              </div>
            )}
          </header>

          {catalog.products.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
              {catalog.products.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          ) : (
            <div className="rounded-[16px] border border-dashed border-[#D3D8E6] bg-[#F5F6FA] p-10 text-center">
              <Package className="mx-auto h-10 w-10 text-[#9AA1B9]" aria-hidden="true" />
              <h2 className="mt-3 font-display text-base font-bold text-[#0B0F2D]">
                Nenhum produto publicado nesta categoria ainda
              </h2>
              <p className="mt-1 text-sm text-[#59607A]">
                Explore outras categorias ou confira o catálogo completo.
              </p>
            </div>
          )}
        </Container>
      </main>

      <SiteFooter />
    </div>
  );
}
