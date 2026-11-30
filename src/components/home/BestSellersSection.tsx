import { ArrowRight, Flame, Package } from "lucide-react";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { ProductCard } from "@/components/home/ProductCard";
import type { HomeProductCard } from "@/types/catalog";

interface BestSellersSectionProps {
  products: HomeProductCard[];
}

const DESKTOP_SLOT_INDEXES = [1, 2, 3, 4, 5] as const;

export function BestSellersSection({ products }: BestSellersSectionProps) {
  const visibleProducts = products.slice(0, 5);

  return (
    <section
      id="mais-vendidos"
      aria-labelledby="heading-mais-vendidos"
      className="py-6"
    >
      <Container>
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2
            id="heading-mais-vendidos"
            className="flex items-center gap-2 font-display text-xl sm:text-2xl font-bold text-[#0B0F2D]"
          >
            <span>Mais Vendidos</span>
            <Flame className="h-5 w-5 text-[#FF7A00]" aria-hidden="true" />
          </h2>

          <Link
            href="/produtos?destaque=mais-vendidos"
            className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#6A00FF] hover:underline underline-offset-2 shrink-0"
          >
            <span>Ver todos</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          {visibleProducts.length > 0
            ? visibleProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  layout="vertical"
                />
              ))
            : DESKTOP_SLOT_INDEXES.map((slot) => (
                <div
                  key={slot}
                  aria-label={`Posição ${slot} de Mais Vendidos aguardando catálogo real`}
                  className="flex min-h-[290px] flex-col justify-between rounded-[14px] border border-dashed border-[#D8DCEB] bg-[#F5F6FA]/70 p-4 text-center"
                >
                  <div className="flex h-36 w-full items-center justify-center rounded-[10px] bg-white/80 border border-[#ECEDF4]">
                    <Package
                      className="h-8 w-8 text-[#6A00FF]/45"
                      aria-hidden="true"
                    />
                  </div>
                  <div className="py-3">
                    <p className="text-xs font-semibold text-[#0B0F2D]">
                      Mais Vendidos ({slot}/5)
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#59607A]">
                      Espaço preparado para produto real do catálogo.
                    </p>
                  </div>
                  <div className="h-1.5 w-16 mx-auto rounded-full bg-[#E2E5F0]" />
                </div>
              ))}
        </div>
      </Container>
    </section>
  );
}
