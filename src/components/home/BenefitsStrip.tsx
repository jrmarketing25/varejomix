import { HOME_ASSETS } from "@/config/home-assets";
import { Container } from "@/components/ui/Container";
import type { HomeBenefitItem } from "@/types/home";

const PRIMARY_BENEFITS: HomeBenefitItem[] = [
  {
    id: "frete",
    title: "Envio para todo o Brasil",
    subtitle: "Cotação via Melhor Envio",
    iconSrc: HOME_ASSETS.beneficios.frete,
  },
  {
    id: "pagamento",
    title: "Pagamento Seguro",
    subtitle: "Checkout Mercado Pago",
    iconSrc: HOME_ASSETS.beneficios.pagamento,
  },
  {
    id: "garantia",
    title: "Compra Protegida",
    subtitle: "Pedido acompanhado ponta a ponta",
    iconSrc: HOME_ASSETS.beneficios.garantia,
  },
  {
    id: "suporte",
    title: "Suporte Especializado",
    subtitle: "Antes, durante e após a compra",
    iconSrc: HOME_ASSETS.beneficios.suporte,
  },
];

export function BenefitsStrip() {
  return (
    <section aria-label="Benefícios da loja" className="py-3">
      <Container>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#ECEDF4] rounded-[14px] border border-[#ECEDF4] bg-white shadow-[0_2px_10px_rgba(11,15,45,0.03)]">
          {PRIMARY_BENEFITS.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-3.5 px-5 py-4"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.iconSrc}
                alt=""
                width={32}
                height={32}
                aria-hidden="true"
                className="h-8 w-8 shrink-0"
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#0B0F2D] leading-snug">
                  {item.title}
                </p>
                <p className="text-xs text-[#59607A] leading-snug mt-0.5">
                  {item.subtitle}
                </p>
              </div>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}
