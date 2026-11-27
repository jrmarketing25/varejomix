import Image from "next/image";
import { ShieldCheck } from "lucide-react";
import { BRAND_ASSETS, HOME_ASSETS } from "@/config/home-assets";
import { Container } from "@/components/ui/Container";

const INSTITUTIONAL_LINKS = [
  { label: "Sobre a VarejoMix", href: "#sobre" },
  { label: "Política de Privacidade", href: "#privacidade" },
  { label: "Termos de Uso", href: "#termos" },
];

const HELP_LINKS = [
  { label: "Central de Ajuda", href: "#ajuda" },
  { label: "Acompanhe seu Pedido", href: "#ajuda" },
  { label: "Formas de Pagamento", href: "#pagamentos" },
  { label: "Prazos e Entrega", href: "#entrega" },
  { label: "Fale Conosco", href: "#contato" },
];

export function SiteFooter() {
  const categoryLinks = HOME_ASSETS.categorias.filter(
    (cat) => !cat.isAllCategories,
  );

  return (
    <footer
      id="ajuda"
      className="relative overflow-hidden bg-[#0B0F2D] text-white"
    >
      <picture className="absolute inset-0 h-full w-full pointer-events-none opacity-15">
        <source media="(min-width: 768px)" srcSet={HOME_ASSETS.footer.desktop} />
        <img
          src={HOME_ASSETS.footer.mobile}
          alt=""
          width={1920}
          height={650}
          loading="lazy"
          decoding="async"
          aria-hidden="true"
          className="h-full w-full object-cover"
        />
      </picture>

      <Container className="relative z-10 py-10 sm:py-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8">
          {/* Coluna 1: Marca */}
          <div className="lg:col-span-4 space-y-4">
            <Image
              src={BRAND_ASSETS.logo.sobreFundoEscuro}
              alt="VarejoMix — Utilidades, Variedades e Muito Mais"
              width={210}
              height={46}
              unoptimized
              className="h-10 w-auto object-contain"
            />
            <p className="text-xs font-semibold text-white/90">
              Utilidades, Variedades e Muito Mais
            </p>
            <p className="max-w-xs text-xs leading-relaxed text-white/75">
              E-commerce brasileiro com catálogo próprio de utilidades, casa,
              cozinha, organização, eletrônicos e variedades para todo o Brasil.
            </p>
          </div>

          {/* Coluna 2: Institucional */}
          <div className="lg:col-span-2">
            <h3 className="font-display text-sm font-bold text-white mb-3">
              Institucional
            </h3>
            <ul className="space-y-2 text-xs text-white/75">
              {INSTITUTIONAL_LINKS.map((item) => (
                <li key={item.label}>
                  <a
                    href={item.href}
                    className="inline-block rounded py-0.5 hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF7A00]"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Coluna 3: Ajuda */}
          <div className="lg:col-span-2">
            <h3 className="font-display text-sm font-bold text-white mb-3">
              Ajuda
            </h3>
            <ul className="space-y-2 text-xs text-white/75">
              {HELP_LINKS.map((item) => (
                <li key={item.label}>
                  <a
                    href={item.href}
                    className="inline-block rounded py-0.5 hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF7A00]"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Coluna 4: Categorias */}
          <div className="lg:col-span-2">
            <h3 className="font-display text-sm font-bold text-white mb-3">
              Categorias
            </h3>
            <ul className="space-y-2 text-xs text-white/75">
              {categoryLinks.map((cat) => (
                <li key={cat.slug}>
                  <a
                    href={`#categoria-${cat.slug}`}
                    className="inline-block rounded py-0.5 hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF7A00]"
                  >
                    {cat.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Coluna 5: Formas de Pagamento e Segurança */}
          <div id="pagamentos" className="lg:col-span-2 space-y-4">
            <div>
              <h3 className="font-display text-sm font-bold text-white mb-3">
                Formas de Pagamento
              </h3>
              <div className="rounded-[10px] bg-white p-3 text-[#0B0F2D]">
                <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                  <span className="rounded bg-[#F5F6FA] px-2 py-1 text-[#009EE3] border border-[#E5E7F0]">
                    Mercado Pago
                  </span>
                  <span className="rounded bg-[#F5F6FA] px-2 py-1 text-[#0B0F2D] border border-[#E5E7F0]">
                    Pix
                  </span>
                  <span className="rounded bg-[#F5F6FA] px-2 py-1 text-[#0B0F2D] border border-[#E5E7F0]">
                    Cartão de Crédito
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2.5 text-white/90">
              <ShieldCheck
                className="h-5 w-5 shrink-0 text-[#FF7A00]"
                aria-hidden="true"
              />
              <div>
                <p className="text-xs font-bold leading-tight">Compra Segura</p>
                <p className="mt-0.5 text-[11px] text-white/70 leading-snug">
                  Checkout transparente protegido
                </p>
              </div>
            </div>
          </div>
        </div>
      </Container>

      <div className="relative z-10 border-t border-white/10">
        <Container className="py-4 text-center text-xs text-white/70">
          © 2026 VarejoMix. Todos os direitos reservados.
        </Container>
      </div>
    </footer>
  );
}
