"use client";

import {
  CheckCircle2,
  ChevronRight,
  Package,
  Scale,
  ShieldCheck,
  Tag,
  XCircle,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ProductCard } from "@/components/home/ProductCard";
import { Container } from "@/components/ui/Container";
import { formatBrlFromCents } from "@/lib/format";
import type { PublicProductDetail } from "@/services/catalog-public.service";

interface ProductDetailViewProps {
  product: PublicProductDetail;
}

export function ProductDetailView({ product }: ProductDetailViewProps) {
  const defaultVariant = useMemo(
    () => product.variants.find((v) => v.inStock) ?? product.variants[0],
    [product.variants],
  );
  const [selectedVariantId, setSelectedVariantId] = useState(defaultVariant?.id ?? "");
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);

  const selectedVariant =
    product.variants.find((v) => v.id === selectedVariantId) ?? product.variants[0];

  const activeImage = product.images[selectedImageIndex] ?? product.images[0] ?? null;

  function handleSelectVariant(variantId: string) {
    setSelectedVariantId(variantId);
    const matchingImageIndex = product.images.findIndex((img) => img.variantId === variantId);
    if (matchingImageIndex >= 0) {
      setSelectedImageIndex(matchingImageIndex);
    }
  }

  const hasPromo =
    selectedVariant &&
    selectedVariant.promoPriceCents !== null &&
    selectedVariant.promoPriceCents < selectedVariant.priceCents;

  const discountPercent =
    selectedVariant && hasPromo
      ? Math.max(
          1,
          Math.round(
            ((selectedVariant.priceCents - selectedVariant.effectivePriceCents) /
              selectedVariant.priceCents) *
              100,
          ),
        )
      : null;

  return (
    <Container className="py-8">
      {/* Breadcrumbs */}
      <nav aria-label="Navegação estrutural" className="mb-6 flex flex-wrap items-center gap-1.5 text-xs text-[#646B84]">
        <Link href="/" className="hover:text-[#6A00FF]">
          Início
        </Link>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <Link href="/produtos" className="hover:text-[#6A00FF]">
          Produtos
        </Link>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <Link href={`/categoria/${product.category.slug}`} className="hover:text-[#6A00FF]">
          {product.category.name}
        </Link>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="font-semibold text-[#0B0F2D]">{product.name}</span>
      </nav>

      {/* Bloco Principal */}
      <div className="grid gap-8 lg:grid-cols-12">
        {/* Galeria */}
        <div className="space-y-3 lg:col-span-6">
          <div className="relative aspect-square w-full overflow-hidden rounded-[18px] border border-[#ECEDF4] bg-[#F5F6FA]">
            {activeImage ? (
              <Image
                src={activeImage.url}
                alt={activeImage.altText || product.name}
                fill
                sizes="(min-width: 1024px) 45vw, 95vw"
                priority
                className="object-contain p-4"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-[#9AA1B9]">
                <Package className="h-14 w-14" aria-hidden="true" />
                <span className="text-xs font-medium">Imagem do produto não cadastrada</span>
              </div>
            )}
          </div>

          {product.images.length > 1 && (
            <div className="grid grid-cols-5 gap-2.5 sm:grid-cols-6">
              {product.images.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setSelectedImageIndex(idx)}
                  aria-label={`Ver imagem ${idx + 1} de ${product.name}`}
                  className={`relative aspect-square overflow-hidden rounded-[10px] border bg-[#F5F6FA] cursor-pointer transition ${
                    idx === selectedImageIndex
                      ? "border-[#6A00FF] ring-2 ring-[#6A00FF]/20"
                      : "border-[#ECEDF4] hover:border-[#6A00FF]/40"
                  }`}
                >
                  <Image
                    src={img.url}
                    alt={img.altText || product.name}
                    fill
                    sizes="90px"
                    className="object-contain p-1"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Informações de Compra / Especificação */}
        <div className="space-y-5 lg:col-span-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {product.brand && (
                <Link
                  href={`/produtos?marca=${encodeURIComponent(product.brand.slug)}`}
                  className="inline-flex items-center gap-1 rounded-full border border-[#ECEDF4] bg-[#F5F6FA] px-3 py-1 text-xs font-semibold text-[#0B0F2D] hover:border-[#6A00FF]/40"
                >
                  <Tag className="h-3 w-3 text-[#6A00FF]" aria-hidden="true" />
                  <span>{product.brand.name}</span>
                </Link>
              )}
              {product.isDailyDeal && (
                <span className="rounded-full bg-[#FF7A00] px-2.5 py-0.5 text-[11px] font-bold text-white">
                  Oferta do dia
                </span>
              )}
              {product.isBestSeller && (
                <span className="rounded-full bg-[#6A00FF] px-2.5 py-0.5 text-[11px] font-bold text-white">
                  Mais vendido
                </span>
              )}
            </div>

            <h1 className="font-display text-2xl font-extrabold text-[#0B0F2D] sm:text-3xl">
              {product.name}
            </h1>

            {selectedVariant && (
              <p className="font-mono text-xs text-[#646B84]">
                SKU: <span className="font-semibold text-[#0B0F2D]">{selectedVariant.sku}</span>
                {selectedVariant.gtin ? ` · EAN/GTIN: ${selectedVariant.gtin}` : ""}
              </p>
            )}

            {product.shortDescription && (
              <p className="text-sm leading-relaxed text-[#59607A]">{product.shortDescription}</p>
            )}
          </div>

          {selectedVariant && (
            <div className="rounded-[16px] border border-[#ECEDF4] bg-[#F5F6FA]/70 p-5">
              {hasPromo && (
                <div className="mb-1 flex items-center gap-2">
                  <span className="text-sm text-[#646B84] line-through">
                    {formatBrlFromCents(selectedVariant.priceCents)}
                  </span>
                  {discountPercent ? (
                    <span className="rounded bg-[#E11D48] px-2 py-0.5 text-xs font-bold text-white">
                      -{discountPercent}%
                    </span>
                  ) : null}
                </div>
              )}

              <p className="font-display text-3xl font-extrabold text-[#0B0F2D]">
                {formatBrlFromCents(selectedVariant.effectivePriceCents)}
              </p>

              <div className="mt-3 flex items-center gap-2 text-xs font-semibold">
                {selectedVariant.inStock ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Disponível em estoque para envio imediato
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-200 px-3 py-1 text-slate-700">
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Variante temporariamente indisponível
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Seletor de variantes */}
          {product.variants.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wide text-[#0B0F2D]">
                {product.variants.length > 1 ? "Escolha a variação" : "Opção disponível"}
              </p>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((variant) => {
                  const active = variant.id === selectedVariant?.id;
                  const attrSummary = Object.entries(variant.attributes)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(" · ");
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => handleSelectVariant(variant.id)}
                      className={`rounded-[12px] border px-3.5 py-2 text-left text-xs transition cursor-pointer ${
                        active
                          ? "border-[#6A00FF] bg-[#6A00FF]/8 text-[#6A00FF] ring-2 ring-[#6A00FF]/15"
                          : "border-[#ECEDF4] bg-white text-[#0B0F2D] hover:border-[#6A00FF]/40"
                      }`}
                    >
                      <p className="font-bold">{variant.title}</p>
                      {attrSummary && <p className="mt-0.5 text-[11px] opacity-80">{attrSummary}</p>}
                      <p className="mt-0.5 font-semibold">
                        {formatBrlFromCents(variant.effectivePriceCents)}
                        {!variant.inStock ? " · Indisponível" : ""}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Especificações logísticas reais */}
          {selectedVariant && (
            <div className="rounded-[14px] border border-[#ECEDF4] bg-white p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#0B0F2D]">
                <Scale className="h-4 w-4 text-[#6A00FF]" aria-hidden="true" />
                <span>Dimensões e Especificações da Embalagem</span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div className="rounded-lg bg-[#F5F6FA] p-2.5">
                  <dt className="text-[#646B84]">Peso</dt>
                  <dd className="mt-0.5 font-bold text-[#0B0F2D]">
                    {selectedVariant.weightGrams} g
                  </dd>
                </div>
                <div className="rounded-lg bg-[#F5F6FA] p-2.5">
                  <dt className="text-[#646B84]">Altura</dt>
                  <dd className="mt-0.5 font-bold text-[#0B0F2D]">
                    {selectedVariant.heightCm} cm
                  </dd>
                </div>
                <div className="rounded-lg bg-[#F5F6FA] p-2.5">
                  <dt className="text-[#646B84]">Largura</dt>
                  <dd className="mt-0.5 font-bold text-[#0B0F2D]">
                    {selectedVariant.widthCm} cm
                  </dd>
                </div>
                <div className="rounded-lg bg-[#F5F6FA] p-2.5">
                  <dt className="text-[#646B84]">Comprimento</dt>
                  <dd className="mt-0.5 font-bold text-[#0B0F2D]">
                    {selectedVariant.lengthCm} cm
                  </dd>
                </div>
              </dl>
            </div>
          )}

          <div className="flex items-start gap-2.5 rounded-[14px] border border-[#ECEDF4] bg-[#F5F6FA] p-4 text-xs text-[#59607A]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#6A00FF]" aria-hidden="true" />
            <span>
              Produto cadastrado no catálogo oficial VarejoMix com saldo e dimensões reais
              preparadas para a etapa de carrinho e checkout.
            </span>
          </div>
        </div>
      </div>

      {/* Descrição completa e ficha técnica */}
      {product.description && (
        <section className="mt-10 rounded-[18px] border border-[#ECEDF4] bg-white p-6">
          <h2 className="font-display text-lg font-bold text-[#0B0F2D]">
            Descrição e Detalhes do Produto
          </h2>
          <div className="mt-3 whitespace-pre-line text-sm leading-relaxed text-[#59607A]">
            {product.description}
          </div>
        </section>
      )}

      {/* Produtos relacionados */}
      {product.relatedProducts.length > 0 && (
        <section className="mt-10">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-[#0B0F2D]">
              Produtos Relacionados em {product.category.name}
            </h2>
            <Link
              href={`/categoria/${product.category.slug}`}
              className="text-xs font-semibold text-[#6A00FF] hover:underline"
            >
              Ver categoria completa
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {product.relatedProducts.map((rel) => (
              <ProductCard key={rel.id} product={rel} />
            ))}
          </div>
        </section>
      )}
    </Container>
  );
}
