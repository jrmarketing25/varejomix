import { HOME_ASSETS } from "@/config/home-assets";
import { Container } from "@/components/ui/Container";
import type { HomeBenefitItem } from "@/types/home";

const SECONDARY_BENEFITS: HomeBenefitItem[] = [
  {
    id: "entrega",
    title: "Entrega em todo o Brasil",
    subtitle: "Com o Melhor Envio",
    iconSrc: HOME_ASSETS.beneficios.frete,
  },
  {
    id: "pagamento-facilitado",
    title: "Pagamento Facilitado",
    subtitle: "Pix e Cartão no Mercado Pago",
    iconSrc: HOME_ASSETS.beneficios.parcelamento,
  },
  {
    id: "compra-segura",
    title: "Compra Segura",
    subtitle: "Checkout protegido",
    iconSrc: HOME_ASSETS.beneficios.garantia,
  },
  {
    id: "troca-devolucao",
    title: "Troca e Devolução",
    subtitle: "Política clara e transparente",
    iconSrc: HOME_ASSETS.beneficios.trocas,
  },
  {
    id: "atendimento",
    title: "Atendimento Humanizado",
    subtitle: "Suporte especializado",
    iconSrc: HOME_ASSETS.beneficios.suporte,
  },
];

export function FooterBenefitsStrip() {
  return (
    <section
      aria-label="Garantias e atendimento"
      className="py-6 border-t border-[#ECEDF4] mt-3 bg-white"
    >
      <Container>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5">
          {SECONDARY_BENEFITS.map((item) => (
            <div key={item.id} className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.iconSrc}
                alt=""
                width={28}
                height={28}
                aria-hidden="true"
                className="h-7 w-7 shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-[#0B0F2D] leading-snug">
                  {item.title}
                </p>
                <p className="text-[11px] sm:text-xs text-[#59607A] leading-snug">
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
