import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductDetailView } from "@/components/catalog/ProductDetailView";
import { DepartmentNav } from "@/components/home/DepartmentNav";
import { SiteFooter } from "@/components/home/SiteFooter";
import { SiteHeader } from "@/components/home/SiteHeader";
import { TopBar } from "@/components/home/TopBar";
import { getPublicProductBySlug } from "@/services/catalog-public.service";

export const dynamic = "force-dynamic";

interface ProdutoDetailPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: ProdutoDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const product = await getPublicProductBySlug(slug);
  if (!product) {
    return { title: "Produto não encontrado — VarejoMix" };
  }

  return {
    title: product.seoTitle || `${product.name} — VarejoMix`,
    description:
      product.seoDescription ||
      product.shortDescription ||
      `${product.name} no catálogo oficial VarejoMix.`,
    ...(product.canonicalUrl ? { alternates: { canonical: product.canonicalUrl } } : {}),
  };
}

export default async function ProdutoDetailPage({ params }: ProdutoDetailPageProps) {
  const { slug } = await params;
  const product = await getPublicProductBySlug(slug);

  if (!product) {
    notFound();
  }

  const leadVariant = product.variants.find((v) => v.inStock) ?? product.variants[0];
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.shortDescription ?? product.description ?? product.name,
    sku: leadVariant?.sku,
    ...(product.brand ? { brand: { "@type": "Brand", name: product.brand.name } } : {}),
    ...(product.images.length > 0 ? { image: product.images.map((i) => i.url) } : {}),
    ...(leadVariant
      ? {
          offers: {
            "@type": "Offer",
            priceCurrency: "BRL",
            price: (leadVariant.effectivePriceCents / 100).toFixed(2),
            availability: leadVariant.inStock
              ? "https://schema.org/InStock"
              : "https://schema.org/OutOfStock",
          },
        }
      : {}),
  };

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#0B0F2D]">
      <TopBar />
      <SiteHeader />
      <DepartmentNav />

      <main className="flex-1">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <ProductDetailView product={product} />
      </main>

      <SiteFooter />
    </div>
  );
}
