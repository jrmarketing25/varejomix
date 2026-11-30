import { ArrowRight, Package, Zap } from "lucide-react";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { ProductCard } from "@/components/home/ProductCard";
import type { HomeProductCard } from "@/types/catalog";

interface DailyDealsSectionProps {
  deals: HomeProductCard[];
  endsAt: string | null;
}

const DEAL_SLOT_INDEXES = [1, 2, 3, 4] as const;

export function DailyDealsSection({ deals, endsAt }: DailyDealsSectionProps) {
  const visibleDeals = deals.slice(0, 4);

  return (
    <section
      id="ofertas-do-dia"
      aria-labelledby="heading-ofertas-dia"
      className="py-6"
    >
      <Container>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2
              id="heading-ofertas-dia"
              className="flex items-center gap-2 font-display text-xl sm:text-2xl font-bold text-[#0B0F2D]"
            >
              <span>Ofertas do Dia</span>
              <Zap
                className="h-5 w-5 fill-[#FF7A00] text-[#FF7A00]"
                aria-hidden="true"
              />
            </h2>

            {endsAt ? (
              <span className="inline-flex items-center rounded-full bg-[#E11D48] px-3 py-1 text-xs font-bold text-white">
                Campanha válida até{" "}
                {new Date(endsAt).toLocaleDateString("pt-BR")}
              </span>
            ) : null}
          </div>

          <Link
            href="/produtos?destaque=ofertas"
            className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#6A00FF] hover:underline underline-offset-2 shrink-0"
          >
            <span>Ver todas as ofertas</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {visibleDeals.length > 0
            ? visibleDeals.map((deal) => (
                <ProductCard
                  key={deal.id}
                  product={deal}
                  layout="horizontal"
                />
              ))
            : DEAL_SLOT_INDEXES.map((slot) => (
                <div
                  key={slot}
                  aria-label={`Posição ${slot} de Ofertas do Dia aguardando campanha real`}
                  className="flex items-center gap-3.5 rounded-[14px] border border-dashed border-[#D8DCEB] bg-[#F5F6FA]/70 p-3.5 min-h-[120px]"
                >
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-[10px] border border-[#ECEDF4] bg-white/80">
                    <Package
                      className="h-6 w-6 text-[#6A00FF]/45"
                      aria-hidden="true"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#0B0F2D]">
                      Oferta do Dia ({slot}/4)
                    </p>
                    <p className="mt-1 text-[11px] leading-snug text-[#59607A]">
                      Exibirá oferta real quando houver campanha ativa.
                    </p>
                  </div>
                </div>
              ))}
        </div>
      </Container>
    </section>
  );
}
